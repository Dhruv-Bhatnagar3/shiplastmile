# 25-Point Production Launch-Ready Audit Checklist
**Target Stack:** Lovable / Bolt / Replit / Base44 front-ends + Supabase + Stripe + Vercel / Netlify  
**Delivery Cap:** 3 hours ($349 Launch-Ready Audit) — identifies all 25 items, fixes critical blockers (exposed keys + broken RLS/auth), and scopes remaining production hardening into a 5-day Sprint.

---

## Category A: Secrets, Keys & Environment Hygiene (Points 1–5)
1. **No `service_role` or secret keys in client bundles:** Scan for `SUPABASE_SERVICE_ROLE_KEY`, `sk_live_`, `sk_test_`, `whsec_`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` inside `src/`, `app/`, `components/`, `public/`, or `VITE_*` / `NEXT_PUBLIC_*` variables.
2. **`.env` files excluded from Git & history:** Verify `.env`, `.env.local`, and `.env.production` are in `.gitignore` and not committed in recent git history.
3. **Server-only API proxy for third-party AI/API calls:** Confirm LLM/external API calls happen in Edge Functions / Next.js Route Handlers (using the client's own API keys), never directly from browser `fetch()`.
4. **Environment parity (Dev vs. Prod):** Verify production env vars are configured in Vercel/Netlify/Supabase without hardcoded `localhost:3000` fallbacks in auth/webhook URLs.
5. **Key rotation checklist prepared:** If any live secret was ever committed or exposed in client JS, document exact rotation steps for the founder.

## Category B: Supabase Database & Row-Level Security (Points 6–11)
6. **RLS enabled on every `public` table:** Confirm `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` is active on all user-facing tables (Lovable/Bolt frequently create tables with RLS disabled).
7. **No permissive `USING (true)` write/read policies on private tables:** Audit `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies to ensure `auth.uid() = user_id` (or proper org-membership checks) prevents cross-tenant data leaks.
8. **Storage bucket policies locked down:** Verify Supabase Storage buckets containing user uploads aren't publicly listable/writable without ownership checks.
9. **RPC / Database functions protected:** Confirm `SECURITY DEFINER` functions set `search_path = public` and validate `auth.uid()` before mutating rows.
10. **Role & privilege escalation blocked:** Ensure users cannot modify their own `role`, `plan`, `is_admin`, or `credits` column via direct Supabase client `.update()` calls.
11. **Automated backups & migration discipline:** Verify schema changes live in versioned SQL migrations (not untracked UI edits) and confirm Supabase backup / PITR status.

## Category C: Authentication & Authorization (Points 12–15)
12. **Server-side auth enforcement on all API routes:** Every sensitive API route / Edge Function verifies the JWT/session server-side—never trusts `userId` sent in the JSON request body.
13. **Auth redirect URLs & email templates configured:** Production domain added to Supabase Auth Site URL & Redirect URLs; custom SMTP configured (not Supabase's rate-limited default mailer).
14. **Admin/protected routes guarded properly:** Both UI routes and underlying API/DB layers verify admin status (not just hiding a button in React).
15. **Session refresh & logout behavior tested:** Sign-up, login, password reset, OAuth callback, and sign-out tested end-to-end in an incognito browser against production URLs.

## Category D: Stripe Payments & Billing Integrity (Points 16–20)
16. **Webhook signature verification using raw request body:** Confirm `stripe.webhooks.constructEvent(rawBody, sig, webhookSecret)` runs against the unparsed raw body—rejecting unsigned forged events.
17. **Server-side price & plan lookup (no client price tampering):** Checkout sessions use server-defined Stripe `price_id` values—never trusting a `price` or `amount` passed from the browser.
18. **Idempotent webhook fulfillment:** Handling `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted` safely ignores duplicate deliveries without double-crediting users.
19. **Subscription downgrade / cancellation revocation:** Verify access or credits actually revoke when a subscription is canceled or payment fails (`invoice.payment_failed`).
20. **Live-mode readiness & Customer Portal:** Confirm live Stripe keys, live webhook endpoint registered for exact required events, and Stripe Customer Portal enabled for self-serve billing updates.

## Category E: Production Deployment, Reliability & Smoke Tests (Points 21–25)
21. **Clean production build & TypeScript/lint sanity:** `npm run build` succeeds without bypassing critical runtime failures; no dead imports or missing env crashes on boot.
22. **Error monitoring & alerting connected:** Sentry (or equivalent) captures client + server exceptions with source maps or readable stack traces.
23. **Basic abuse & rate protection:** Public endpoints (AI generation, contact forms, signup triggers) have rate limiting and input validation (e.g., Zod) to prevent API bill blowups.
24. **XSS / injection & HTTP security headers:** Audit `dangerouslySetInnerHTML`, raw SQL interpolation, and add baseline headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) in `vercel.json` / `next.config`.
25. **Core user journey smoke test:** Full live-URL walkthrough (Landing → Signup → Core Action → Checkout → Webhook → Protected Data) verified with zero console/network 500 errors and delivered as a handoff Loom video.

---

## Client Audit Report Template

```markdown
# Launch-Ready Production Audit — [App Name]
**Prepared for:** [Founder Name]  
**Date:** [YYYY-MM-DD]  
**Repository / Branch Audited:** `[repo]` (`audit/launch-ready-[date]`)

## Executive Summary
- **Overall Launch Readiness:** [Not Ready / Needs Critical Fixes / Ready with Minor Polish]
- **Critical Issues Found (Blocker):** [X] (of which [Y] were fixed during this audit)
- **High-Priority Issues Found:** [X]
- **Medium / Polish Items:** [X]

## Critical Findings (Fixed in This Audit)
### 1. [Finding Title — e.g., Exposed Supabase Service Role Key in Client Bundle]
- **Where:** `path/to/file.ts:42`
- **Risk:** Anyone inspecting browser network/JS could read/write all user records bypassing RLS.
- **Action Taken:** Moved logic to server API route, removed client key reference, created rotation instructions.

## Remaining Issues (Scoped for 5-Day Launch Sprint)
| # | Severity | Area | Finding | Est. Effort |
|---|----------|------|---------|-------------|
| 1 | High | Stripe | Webhook missing idempotency check | 2 hrs |
| 2 | Medium | Ops | No Sentry error tracking or custom SMTP | 2 hrs |

## Recommended Next Step
- **Option A:** Take this report and fix remaining items internally.
- **Option B:** **5-Day Launch-Ready Sprint ($1,500)** — I resolve every item above on a dedicated branch, verify payments & auth end-to-end, connect monitoring, and deliver a recorded handoff walkthrough. (Your $349 audit fee can be credited toward the sprint if booked within 7 days.)

*Note: This report reflects a point-in-time engineering and security configuration review of the reviewed codebase, not a formal security certification or penetration test.*
```
