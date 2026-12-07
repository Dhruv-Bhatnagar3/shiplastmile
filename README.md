# ShipLastMile — Production Finishing & 25-Point Audit Scanner for AI-Built Apps

Live site: **https://dhruv-bhatnagar3.github.io/shiplastmile/**

Open-source static pre-flight scanner + before/after production rescue case studies for apps started with **Lovable, Bolt, Replit, Base44, and Claude Code** (Supabase + Stripe + Vercel stack).

## Run the 25-Point Pre-Flight Scanner (Zero Dependencies)

Requires Node.js 18+:

```bash
node audit/audit-runner.mjs /path/to/your-app --out audit-report.md
```

### What It Checks Automatically
- **Secrets & Env Hygiene:** Hardcoded Stripe/OpenAI/Anthropic keys, `NEXT_PUBLIC_*` / `VITE_*` secret prefixes, committed `.env` files, missing `.gitignore` rules
- **Supabase Security & RLS:** Client-side `service_role` usage, tables created without `ENABLE ROW LEVEL SECURITY`, overly permissive `USING (true)` / `WITH CHECK (true)` policies
- **Auth & API Safety:** Server routes trusting client-supplied `userId` without verifying session JWT
- **Stripe Billing Integrity:** Missing `stripe.webhooks.constructEvent()`, JSON parsing before raw-body signature verification, missing `event.id` idempotency guards, client-supplied checkout prices
- **Deployment Hygiene:** Hardcoded `localhost` redirect URLs, missing HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`)

## Before / After Case Studies
- **Case 1 — Supabase RLS & Exposed Master Key:** [`portfolio/case-1-supabase-security/CASE-STUDY.md`](./portfolio/case-1-supabase-security/CASE-STUDY.md) (8 issues → 0 issues)
- **Case 2 — Stripe Webhooks, Price Tampering & Deploy Redirects:** [`portfolio/case-2-stripe-deploy/CASE-STUDY.md`](./portfolio/case-2-stripe-deploy/CASE-STUDY.md) (8 issues → 0 issues)

## Full Manual Checklist
See [`audit/25-point-audit-checklist.md`](./audit/25-point-audit-checklist.md) for the complete 25-point production launch review.

---
*Need a fixed-price rescue, 25-point audit, or 5-day launch sprint? Visit [ShipLastMile](https://dhruv-bhatnagar3.github.io/shiplastmile/).*
