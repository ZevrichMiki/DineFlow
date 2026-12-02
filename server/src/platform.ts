type Environment = Record<string, string | undefined>;

export function isHostedVercel(env: Environment) {
  return env.VERCEL === '1' && env.VERCEL_ENV !== 'development';
}

function deploymentOrigin(host: string) {
  const parsed = new URL(`https://${host}`);
  if (parsed.host !== host || parsed.pathname !== '/' || parsed.username || parsed.password) {
    throw new Error('Vercel deployment URLs must be hostnames without credentials or paths.');
  }
  return parsed.origin;
}

export function resolveAppOrigin(env: Environment) {
  return isHostedVercel(env) && env.VERCEL_URL ? deploymentOrigin(env.VERCEL_URL) : env.APP_ORIGIN;
}

export function resolveTrustedOrigins(env: Environment, origin: string) {
  const allowed = new Set([origin]);
  if (isHostedVercel(env)) {
    if (env.VERCEL_BRANCH_URL) allowed.add(deploymentOrigin(env.VERCEL_BRANCH_URL));
    if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
      allowed.add(deploymentOrigin(env.VERCEL_PROJECT_PRODUCTION_URL));
    }
    if (env.APP_ORIGIN?.startsWith('https://')) allowed.add(new URL(env.APP_ORIGIN).origin);
  }
  return allowed;
}
