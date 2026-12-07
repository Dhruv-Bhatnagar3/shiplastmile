// FIXED: Raw-body Stripe signature verification + idempotent event tracking + cancellation sync
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig || !webhookSecret) {
    return NextResponse.json({ error: "Missing Stripe signature or secret" }, { status: 400 });
  }

  // 1. Read exact raw text body BEFORE parsing so HMAC signature validation succeeds
  const rawBody = await req.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    return NextResponse.json({ error: `Webhook signature failed: ${message}` }, { status: 400 });
  }

  // 2. Idempotency guard: claim event.id atomically via UNIQUE primary key
  const { error: dedupeErr } = await supabase
    .from("stripe_events")
    .insert({ id: event.id, type: event.type });

  if (dedupeErr) {
    // Postgres unique violation (23505) => already processed safely
    if (dedupeErr.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Failed to record event" }, { status: 500 });
  }

  // 3. Process subscription lifecycle events
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      const planId = session.metadata?.plan_id || "pro_monthly";
      if (userId) {
        await supabase.from("subscriptions").upsert(
          {
            user_id: userId,
            stripe_customer_id: String(session.customer || ""),
            stripe_subscription_id: String(session.subscription || ""),
            plan_id: planId,
            status: "active",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      }
      break;
    }

    case "customer.subscription.deleted":
    case "invoice.payment_failed": {
      const obj = event.data.object as { customer?: string };
      if (obj.customer) {
        await supabase
          .from("subscriptions")
          .update({
            status: event.type === "customer.subscription.deleted" ? "canceled" : "past_due",
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_customer_id", String(obj.customer));
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
