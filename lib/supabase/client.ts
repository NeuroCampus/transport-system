import { createClient as createSupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const SUPABASE_SCHEMA = import.meta.env.VITE_SUPABASE_SCHEMA || 'transport';

let clientInstance: ReturnType<typeof createSupabaseClient<any, any>> | null = null;

export function createClient() {
  if (!clientInstance) {
    clientInstance = createSupabaseClient(supabaseUrl, supabaseAnonKey, {
      db: {
        schema: SUPABASE_SCHEMA,
      },
    });
  }
  return clientInstance;
}

export const supabase = createClient();
