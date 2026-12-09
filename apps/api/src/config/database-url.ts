/**
 * Database connection strings. Locally they come straight from .env (DATABASE_URL,
 * APP_DATABASE_URL). In AWS, ECS injects the parts separately (host from Terraform,
 * user and password from Secrets Manager), and they are assembled here so that
 * passwords with special characters are encoded correctly.
 */
function build(user: string, password: string): string {
  const host = process.env.DB_HOST;
  const port = process.env.DB_PORT ?? '5432';
  const name = process.env.DB_NAME ?? 'artha';
  const sslmode = process.env.DB_SSLMODE ?? 'require';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${name}?sslmode=${sslmode}`;
}

/** Connection for the API: the artha_app role, subject to row-level security. */
export function appDatabaseUrl(): string | undefined {
  if (process.env.APP_DATABASE_URL) return process.env.APP_DATABASE_URL;
  if (process.env.DB_HOST && process.env.APP_DB_PASSWORD) {
    return build(process.env.APP_DB_USER ?? 'artha_app', process.env.APP_DB_PASSWORD);
  }
  return process.env.DATABASE_URL;
}

/** Connection for migrations: the database owner. */
export function ownerDatabaseUrl(): string | undefined {
  if (process.env.DB_HOST && process.env.DB_OWNER_USER && process.env.DB_OWNER_PASSWORD) {
    return build(process.env.DB_OWNER_USER, process.env.DB_OWNER_PASSWORD);
  }
  return process.env.DATABASE_URL;
}
