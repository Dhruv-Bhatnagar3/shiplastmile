// BROKEN EXAMPLE: Trusts client-supplied price/amount & hardcodes localhost redirect
import { NextResponse } from "next/server";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(req: Request) {
  const body = await req.json();

  // BUG 1: Trusts userId from request body without verifying session
  // BUG 2: Trusts unit_amount directly from client body (user can pass 100 cents for $99 plan!)
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: body.planName || "Pro Plan" },
          unit_amount: body.amount,
        },
        quantity: 1,
      },
    ],
    metadata: { userId: body.userId },
    // BUG 3: Hardcoded localhost URL breaks production redirects
    success_url: "http://localhost:3000/dashboard?paid=true",
    cancel_url: "http://localhost:3000/pricing",
  });

  return NextResponse.json({ url: session.url });
}
