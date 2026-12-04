import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

const missing = [
  ...(url ? [] : ["VITE_SUPABASE_URL"]),
  ...(anonKey ? [] : ["VITE_SUPABASE_ANON_KEY"]),
];

let client: SupabaseClient | null = null;
let invalid: string | null = null;

if (url && anonKey) {
  try {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (error) {
    invalid =
      error instanceof Error ? error.message : "The Supabase URL or anon key could not be parsed.";
  }
}

export interface SupabaseConfigIssue {
  missing: string[];
  invalid: string | null;
}

export const supabase = client;

export const supabaseConfigIssue: SupabaseConfigIssue | null = client ? null : { missing, invalid };
