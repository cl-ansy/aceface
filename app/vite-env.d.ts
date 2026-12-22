interface ImportMetaEnv {
  readonly VITE_TABLE_CONNECTION?: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
