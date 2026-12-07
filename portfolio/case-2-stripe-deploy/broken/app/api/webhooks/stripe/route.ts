// BROKEN EXAMPLE: Missing Stripe webhook signature verification & idempotency
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  // BUG 4: Calls req.json() directly with NO stripe.webhooks.constructEvent() check!
  // Anyone can curl this endpoint with a fake checkout.session.completed payload and get free Pro!
  const event = await req.json();

  if (event.type === "checkout.session.completed") {
    const userId = event.data?.object?.metadata?.userId;
    // BUG 5: No event.id deduplication — Stripe retries will add +100 credits multiple times
    await supabase.rpc("add_user_credits", { p_user_id: userId, p_amount: 100 });
  }

  return NextResponse.json({ received: true });
}
