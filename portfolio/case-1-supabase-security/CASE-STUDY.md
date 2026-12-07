# Case Study 1: Locking Down Cross-Tenant Data Leaks in an AI-Built SaaS (Lovable + Supabase)

## The Problem ("Before")
A B2B invoicing MVP built with an AI app builder looked ready to launch—signup worked, invoices saved cleanly, and the dashboard rendered fast. A 25-point pre-launch audit uncovered **4 critical production blockers** that would have exposed every customer's financial data on day one:

1. **Master Key Exposed in Browser (`src/lib/supabaseClient.ts`):** `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` was bundled directly into client-side JavaScript, bypassing all database security rules.
2. **Missing Row-Level Security (`supabase/migrations/001_init.sql`):** The `client_invoices` table had RLS completely disabled—any user with the public anon key could query every tenant's invoices.
3. **Permissive `USING (true)` Policy + Self-Upgrade Hole (`profiles`):** Any authenticated user could update their own `plan` to `'pro'` or `is_admin` to `true` directly from DevTools.
4. **Unauthenticated Admin API Route (`app/api/admin/upgrade/route.ts`):** Trusted `body.userId` with zero JWT or admin-role verification.

## What We Fixed ("After")
- **Branch-safe remediation:** Verified DB snapshot first and shipped all changes on an isolated PR branch.
- **Key isolation & rotation:** Stripped `service_role` from all client files, switched browser client strictly to `NEXT_PUBLIC_SUPABASE_ANON_KEY`, moved privileged operations to server-only `SUPABASE_SERVICE_ROLE_KEY`, and rotated the exposed key.
- **Strict Supabase RLS + Trigger Guard:** Enabled RLS on every public table (`auth.uid() = user_id`) and added a `BEFORE UPDATE` trigger blocking non-service-role edits to `plan` and `is_admin`.
- **Verified Server Auth:** Admin endpoint now validates the bearer JWT via `supabase.auth.getUser()`, checks `is_admin` in Postgres, and whitelists allowed plans.
- **Hardened Deploy Config:** Added `.gitignore` `.env` exclusions and baseline HTTP security headers in `vercel.json`.

## Verified Outcome
- Static audit scanner (`audit-runner.mjs`): **8 issues (6 Critical, 1 High, 1 Low) → 0 issues**.
- Cross-tenant data leak test: User A querying User B's invoice ID now returns `[]` (0 rows).
- Direct client attempt to escalate `is_admin = true` rejected by Postgres trigger.
