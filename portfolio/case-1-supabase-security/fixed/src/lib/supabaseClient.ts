// FIXED: Browser client uses ONLY public anon key; all access enforced by Supabase RLS
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing public Supabase environment variables.");
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function fetchMyInvoices() {
  // With RLS enabled, Supabase automatically restricts rows to auth.uid() = user_id
  const { data, error } = await supabase
    .from("client_invoices")
    .select("id, customer_email, amount_cents, status, created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data;
}
