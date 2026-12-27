/** Neither id is secret. */
export const PRODUCTION_DB = {
  id: "4aeee495-c355-4db3-9a7c-90df81949a2e",
  name: "aceface",
};
export const PREVIEW_DB = {
  id: "a9ef6692-d929-4048-8361-bb52eebddef7",
  name: "aceface-preview",
};

/** Neither id is secret. */
export const PRODUCTION_HYPERDRIVE = {
  id: "625974fe010e4449ac4015b42522c7b2",
};
export const PREVIEW_HYPERDRIVE = {
  id: "65036b7cd9474ed6a299c9e760e878aa",
};

/** The preview branch's id at PlanetScale, which is in its logins' usernames. Not secret. */
export const PREVIEW_BRANCH_ID = "v1ozemm2j5k3";

/** Where both Postgres databases are, so the Worker runs beside them. */
export const POSTGRES_REGION = "aws:us-east-1";

/** Public. Its hostnames are the live ones, so local pages need Turnstile's test key, 1x00000000000000000000AA. */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAG8wMxjN7pe5X1CP";
