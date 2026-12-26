/** The Postgres `pnpm db:up` starts. Its passwords are made up, and it listens on this machine only. */
export const LOCAL_CONTAINER = "aceface-postgres";
export const LOCAL_PORT = 54_320;
export const LOCAL_ADMIN_PASSWORD = "throwaway";
export const LOCAL_ADMIN_URL = `postgres://postgres:${LOCAL_ADMIN_PASSWORD}@127.0.0.1:${LOCAL_PORT}/postgres`;

export const DEV_DATABASE = "aceface_dev";
export const OWNER = { user: "aceface_owner", password: "throwaway-owner" };
export const WORKER = { user: "aceface_worker", password: "throwaway-worker" };

export function databaseUrl(
  adminUrl: string,
  { user, password }: { readonly user: string; readonly password: string },
  database: string,
): string {
  const { host } = new URL(adminUrl);
  return `postgres://${user}:${password}@${host}/${database}`;
}
