/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_DATA_MODE?: "rest" | "supabase";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
