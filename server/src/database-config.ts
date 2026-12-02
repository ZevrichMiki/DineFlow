export function isSupabaseDatabaseHost(hostname: string) {
  return (
    hostname.endsWith('.pooler.supabase.com') || /^db\.[a-z0-9-]+\.supabase\.co$/.test(hostname)
  );
}

export function databaseConnectionString(value: string) {
  const url = new URL(value);
  if (isSupabaseDatabaseHost(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full');
    url.searchParams.set('sslrootcert', 'server/certs/supabase-ca.crt');
  }
  return url.toString();
}
