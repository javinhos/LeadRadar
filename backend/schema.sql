-- =============================================================================
-- LeadRadar — Supabase Database Schema
-- Run this in: Supabase Dashboard → SQL Editor
-- =============================================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";


-- =============================================================================
-- TABLES
-- =============================================================================

-- Users (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email           TEXT UNIQUE NOT NULL,
  credits         INTEGER NOT NULL DEFAULT 5,
  plan            TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'pro')),
  stripe_customer_id      TEXT UNIQUE,
  stripe_subscription_id  TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Scans (each keyword search = 1 scan = 1 credit)
CREATE TABLE IF NOT EXISTS public.scans (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  keyword         TEXT NOT NULL,
  leads_found     INTEGER NOT NULL DEFAULT 0,
  credits_used    INTEGER NOT NULL DEFAULT 1,
  sources         TEXT[] DEFAULT ARRAY['reddit'],
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Leads (individual scored posts)
CREATE TABLE IF NOT EXISTS public.leads (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  scan_id         UUID REFERENCES public.scans(id) ON DELETE SET NULL,
  post_id         TEXT NOT NULL,
  keyword         TEXT NOT NULL,
  source          TEXT NOT NULL DEFAULT 'reddit',
  title           TEXT NOT NULL,
  url             TEXT NOT NULL,
  subreddit       TEXT,
  ai_score        INTEGER NOT NULL CHECK (ai_score >= 0 AND ai_score <= 100),
  pain_points     TEXT[] DEFAULT '{}',
  suggested_reply TEXT,
  is_contacted    BOOLEAN DEFAULT FALSE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cache (prevent duplicate API calls)
CREATE TABLE IF NOT EXISTS public.cache (
  key             TEXT PRIMARY KEY,
  value           JSONB NOT NULL,
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_leads_user_id    ON public.leads(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_score      ON public.leads(ai_score DESC);
CREATE INDEX IF NOT EXISTS idx_leads_created    ON public.leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scans_user_id    ON public.scans(user_id);
CREATE INDEX IF NOT EXISTS idx_cache_expires    ON public.cache(expires_at);


-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

ALTER TABLE public.users  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scans  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads  ENABLE ROW LEVEL SECURITY;

-- Users: can only read/update their own row
CREATE POLICY "users_own_data"  ON public.users  FOR ALL  USING (auth.uid() = id);

-- Scans: users see only their own scans
CREATE POLICY "scans_own_data"  ON public.scans  FOR ALL  USING (auth.uid() = user_id);

-- Leads: users see only their own leads
CREATE POLICY "leads_own_data"  ON public.leads  FOR ALL  USING (auth.uid() = user_id);

-- Cache: open read (public data), service-key-only writes enforced at app layer
CREATE POLICY "cache_read_all"  ON public.cache  FOR SELECT USING (true);


-- =============================================================================
-- FUNCTIONS
-- =============================================================================

-- Decrement credits safely (prevents going negative)
CREATE OR REPLACE FUNCTION decrement_credits(user_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.users
  SET credits = GREATEST(credits - 1, 0),
      updated_at = NOW()
  WHERE id = user_id AND credits > 0;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient credits or user not found';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- Auto-create user profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, credits, plan)
  VALUES (NEW.id, NEW.email, 5, 'free')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- Trigger: create user profile on auth signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- =============================================================================
-- SEED DATA (optional - for testing)
-- =============================================================================

-- Uncomment to create a test user
-- INSERT INTO public.users (id, email, credits, plan)
-- VALUES ('00000000-0000-0000-0000-000000000001', 'test@leadradar.io', 100, 'starter');
