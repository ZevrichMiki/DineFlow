let csrf = '';
let refreshing: Promise<boolean> | null = null;
export function setCsrf(value: string) {
  csrf = value;
}
export type ApiResult<T> = { data: T; meta?: { page: number; limit: number; total: number } };
export async function apiResult<T = any>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  retry = true,
): Promise<ApiResult<T>> {
  const form = options.body instanceof FormData;
  const response = await fetch('/api' + path, {
    credentials: 'include',
    method: options.method ?? 'GET',
    headers: {
      ...(!form && options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...options.headers,
    },
    body: options.body
      ? form
        ? (options.body as FormData)
        : JSON.stringify(options.body)
      : undefined,
  });
  if (response.status === 401 && retry && (!path.startsWith('/auth') || path === '/auth/me')) {
    if (!refreshing)
      refreshing = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
        .then((r) => r.ok)
        .finally(() => {
          refreshing = null;
        });
    if (await refreshing) return apiResult<T>(path, options, false);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? 'Unable to complete the request.');
  return data;
}
export async function api<T = any>(
  path: string,
  options: Parameters<typeof apiResult>[1] = {},
): Promise<T> {
  return (await apiResult<T>(path, options)).data;
}
