// BROKEN EXAMPLE (Typical AI-builder output — DO NOT DEPLOY)
import { createClient } from "@supabase/supabase-js";

// BUG 1: Exposes master service_role key to every browser visitor via NEXT_PUBLIC_
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!;

export const supabase = createClient(supabaseUrl, supabaseKey);

export async function fetchAllInvoices() {
  // Runs in the browser with service_role privileges, returning every tenant's invoices
  const { data, error } = await supabase.from("client_invoices").select("*");
  if (error) throw error;
  return data;
}
