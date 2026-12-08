-- =============================================================================
-- WiFi Guard - Migration 005: Phase 6 Captive Portal Tables (OpenNDS)
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Non-destructive & idempotent; preserves existing tables and records.
-- =============================================================================

-- 1. Captive Portal Policies (Versioned Welcome, Privacy & Usage Disclosures)
CREATE TABLE IF NOT EXISTS public.portal_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id UUID REFERENCES public.wifi_networks(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version TEXT NOT NULL,
  network_name TEXT NOT NULL,
  welcome_message TEXT NOT NULL,
  privacy_policy_content JSONB NOT NULL,
  usage_policy_content JSONB NOT NULL,
  admin_contact TEXT NOT NULL,
  retention_disclosure TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Captive Portal Guest Sessions
CREATE TABLE IF NOT EXISTS public.portal_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID REFERENCES public.portal_policies(id) ON DELETE RESTRICT,
  network_id UUID REFERENCES public.wifi_networks(id) ON DELETE SET NULL,
  network_session_id TEXT NOT NULL,
  fas_token_hash TEXT UNIQUE,
  session_status TEXT NOT NULL DEFAULT 'pending_consent'
    CHECK (session_status IN ('pending_consent', 'authenticated', 'disconnected', 'expired', 'rejected')),
  opennds_verified BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  disconnected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Captive Portal Explicit Consent Records (Minimal data; no unnecessary PII)
CREATE TABLE IF NOT EXISTS public.portal_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portal_session_id UUID NOT NULL REFERENCES public.portal_sessions(id) ON DELETE CASCADE,
  policy_id UUID REFERENCES public.portal_policies(id) ON DELETE RESTRICT,
  policy_version TEXT NOT NULL,
  acceptance_status TEXT NOT NULL CHECK (acceptance_status IN ('accepted', 'declined')),
  network_session_id TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'captive_portal_access_only'
    CHECK (scope = 'captive_portal_access_only'),
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_portal_consent_session_version UNIQUE (portal_session_id, policy_version)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_portal_policies_owner ON public.portal_policies(owner_id);
CREATE INDEX IF NOT EXISTS idx_portal_policies_active ON public.portal_policies(is_active);
CREATE INDEX IF NOT EXISTS idx_portal_sessions_status ON public.portal_sessions(session_status, expires_at);
CREATE INDEX IF NOT EXISTS idx_portal_consents_session ON public.portal_consents(portal_session_id);
CREATE INDEX IF NOT EXISTS idx_portal_consents_consented_at ON public.portal_consents(consented_at DESC);
