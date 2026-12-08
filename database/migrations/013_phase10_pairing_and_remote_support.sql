-- =============================================================================
-- WiFi Guard - Migration 013: Phase 10 Secure Device Pairing & Remote Support
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Non-destructive & idempotent. Reuses paired_devices and registered_mobile_devices.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Link paired_devices to registered_mobile_devices cleanly if not yet linked
ALTER TABLE IF EXISTS public.paired_devices
  ADD COLUMN IF NOT EXISTS mobile_device_id UUID REFERENCES public.registered_mobile_devices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS registration_id TEXT,
  ADD COLUMN IF NOT EXISTS pairing_session_id UUID,
  ADD COLUMN IF NOT EXISTS manufacturer TEXT,
  ADD COLUMN IF NOT EXISTS model TEXT;

-- 2. Single-Use, Short-Lived Device Pairing Sessions
CREATE TABLE IF NOT EXISTS public.device_pairing_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mobile_device_id UUID REFERENCES public.registered_mobile_devices(id) ON DELETE SET NULL,
  target_registration_id TEXT,
  paired_device_id UUID REFERENCES public.paired_devices(id) ON DELETE SET NULL,
  pairing_token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED')),
  requested_by_email TEXT,
  device_label TEXT,
  manufacturer TEXT,
  model TEXT,
  android_version TEXT,
  app_version TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pairing_sessions_user_status
  ON public.device_pairing_sessions (user_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_pairing_sessions_target_reg
  ON public.device_pairing_sessions (target_registration_id);

-- 3. Consent-Gated WebRTC Remote Support Sessions
CREATE TABLE IF NOT EXISTS public.remote_support_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pairing_session_id UUID REFERENCES public.device_pairing_sessions(id) ON DELETE SET NULL,
  paired_device_id UUID REFERENCES public.paired_devices(id) ON DELETE SET NULL,
  registration_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'ACTIVE', 'ENDED', 'EXPIRED')),
  session_token_hash TEXT NOT NULL,
  credential_expires_at TIMESTAMPTZ NOT NULL,
  screen_share_only BOOLEAN NOT NULL DEFAULT true CHECK (screen_share_only = true),
  media_projection_granted BOOLEAN NOT NULL DEFAULT false,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  end_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_remote_support_user_status
  ON public.remote_support_sessions (user_id, status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_remote_support_registration
  ON public.remote_support_sessions (registration_id, requested_at DESC);

-- 4. Immutable Pairing & Remote Support Security Audit Events
CREATE TABLE IF NOT EXISTS public.remote_support_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  pairing_session_id UUID REFERENCES public.device_pairing_sessions(id) ON DELETE SET NULL,
  support_session_id UUID REFERENCES public.remote_support_sessions(id) ON DELETE SET NULL,
  registration_id TEXT,
  event_type TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'rejected', 'denied', 'expired', 'revoked', 'ended')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_remote_support_audit_user_time
  ON public.remote_support_audit_events (user_id, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'wg_set_updated_at') THEN
    DROP TRIGGER IF EXISTS trg_pairing_sessions_updated_at ON public.device_pairing_sessions;
    CREATE TRIGGER trg_pairing_sessions_updated_at
      BEFORE UPDATE ON public.device_pairing_sessions
      FOR EACH ROW
      EXECUTE FUNCTION public.wg_set_updated_at();

    DROP TRIGGER IF EXISTS trg_remote_support_sessions_updated_at ON public.remote_support_sessions;
    CREATE TRIGGER trg_remote_support_sessions_updated_at
      BEFORE UPDATE ON public.remote_support_sessions
      FOR EACH ROW
      EXECUTE FUNCTION public.wg_set_updated_at();
  END IF;
END $$;
