# Case Study 2: Fixing Broken Stripe Webhooks, Price Tampering & Deploy Redirects

## The Problem ("Before")
A subscription web app generated with an AI builder worked in local test mode, then failed completely when deployed to Vercel:
1. **Price Tampering Exploit (`app/api/checkout/route.ts`):** Checkout accepted `unit_amount: body.amount` directly from the client browser, letting anyone purchase a $49 plan for $1.
2. **Hardcoded `localhost:3000` Redirects:** Paid users landed on a dead `localhost:3000` URL after Stripe Checkout instead of their live dashboard.
3. **Unsigned Stripe Webhook (`app/api/webhooks/stripe/route.ts`):** Parsed `await req.json()` without calling `stripe.webhooks.constructEvent()`—allowing forged POST requests to grant free Pro access.
4. **No Idempotency or Cancellation Sync:** Stripe webhook retries double-credited accounts, and canceled subscriptions never revoked access.

## What We Fixed ("After")
- **Server-Side Auth & Price Whitelist:** Checkout verifies the user's Supabase JWT server-side and maps a validated `planId` to server-configured Stripe `STRIPE_PRICE_*` IDs.
- **Env-Driven Redirects:** Replaced hardcoded URLs with `NEXT_PUBLIC_APP_URL` validation.
- **Raw-Body Webhook Verification + Idempotency:** Reads `await req.text()`, validates `stripe-signature` via `stripe.webhooks.constructEvent()`, atomically records `event.id` in `public.stripe_events` (ignoring `23505` duplicate retries), and handles both activation (`checkout.session.completed`) and revocation (`customer.subscription.deleted` / `invoice.payment_failed`).
- **Locked Billing Tables:** Added `subscriptions` and `stripe_events` migrations with RLS enabled so clients can only read their own status and never mutate billing rows directly.

## Verified Outcome
- Static audit scanner (`audit-runner.mjs`): **8 issues (3 Critical, 2 High, 2 Medium, 1 Low) → 0 issues**.
- Tampered price request (`planId: "hack"`) returns `400 Invalid plan selected`.
- Unsigned webhook POST returns `400 Webhook signature failed`.
- Replayed identical Stripe event ID returns `{ received: true, duplicate: true }` with zero double-crediting.
