// FIXED: Verifies caller JWT server-side, checks admin role in DB, uses server-only key
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const ALLOWED_PLANS = new Set(["free", "starter", "pro"]);

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY; // Server-only, NEVER NEXT_PUBLIC_
  if (!url || !serviceKey) {
    throw new Error("Server Supabase configuration missing.");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = getAdminClient();

  // 1. Verify caller identity strictly via Supabase Auth JWT verification
  const { data: userData, error: authErr } = await adminClient.auth.getUser(token);
  if (authErr || !userData?.user) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  // 2. Verify caller is actually an admin in the database
  const { data: callerProfile } = await adminClient
    .from("profiles")
    .select("is_admin")
    .eq("id", userData.user.id)
    .single();

  if (!callerProfile?.is_admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // 3. Validate input strictly
  const payload = await req.json();
  const targetUserId = typeof payload.targetUserId === "string" ? payload.targetUserId : "";
  const plan = typeof payload.plan === "string" ? payload.plan : "";

  if (!targetUserId || !ALLOWED_PLANS.has(plan)) {
    return NextResponse.json({ error: "Invalid targetUserId or plan" }, { status: 400 });
  }

  const { error } = await adminClient
    .from("profiles")
    .update({ plan })
    .eq("id", targetUserId);

  if (error) {
    return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, targetUserId, plan });
}
