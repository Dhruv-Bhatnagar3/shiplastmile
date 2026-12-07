-- BROKEN EXAMPLE (Typical AI-builder migration — DO NOT DEPLOY)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  plan text NOT NULL DEFAULT 'free',
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- BUG 2: RLS enabled, but USING (true) lets ANY user read & update ANY user's profile (including is_admin/plan!)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all access" ON public.profiles
  FOR ALL USING (true) WITH CHECK (true);

-- BUG 3: Table created with NO Row-Level Security enabled at all
CREATE TABLE IF NOT EXISTS public.client_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  customer_email text NOT NULL,
  amount_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now()
);
