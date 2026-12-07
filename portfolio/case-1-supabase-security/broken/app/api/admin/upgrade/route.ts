// BROKEN EXAMPLE: Trusts body.userId without verifying caller session or admin role
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const adminClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  const body = await req.json();
  // BUG 4: Anyone on the internet can POST { userId, plan: "pro" } and upgrade any account
  const { error } = await adminClient
    .from("profiles")
    .update({ plan: body.plan, is_admin: body.is_admin ?? false })
    .eq("id", body.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
