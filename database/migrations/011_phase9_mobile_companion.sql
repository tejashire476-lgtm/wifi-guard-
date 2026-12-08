-- =============================================================================
-- WiFi Guard - Migration 011: Phase 9 Android Companion Application Schema
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Non-destructive & idempotent. Stores only explicitly approved device metadata.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Registered Mobile Companion Devices
CREATE TABLE IF NOT EXISTS public.registered_mobile_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  registration_id TEXT NOT NULL UNIQUE,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  android_version TEXT NOT NULL,
  sdk_version INTEGER,
  app_version TEXT NOT NULL,
  registration_status TEXT NOT NULL DEFAULT 'active'
    CHECK (registration_status IN ('active', 'deregistered')),
  battery_level INTEGER
    CHECK (battery_level IS NULL OR (battery_level >= 0 AND battery_level <= 100)),
  charging_status TEXT
    CHECK (charging_status IS NULL OR charging_status IN ('charging', 'discharging', 'full', 'not_charging', 'unknown')),
  battery_health TEXT,
  available_storage BIGINT
    CHECK (available_storage IS NULL OR available_storage >= 0),
  total_storage BIGINT
    CHECK (total_storage IS NULL OR total_storage >= 0),
  used_storage BIGINT
    CHECK (used_storage IS NULL OR used_storage >= 0),
  storage_usage_percent NUMERIC(5,2)
    CHECK (storage_usage_percent IS NULL OR (storage_usage_percent >= 0 AND storage_usage_percent <= 100)),
  network_status TEXT
    CHECK (network_status IS NULL OR network_status IN ('connected', 'disconnected', 'unknown')),
  connection_type TEXT
    CHECK (connection_type IS NULL OR connection_type IN ('wifi', 'cellular', 'ethernet', 'none', 'unknown')),
  internet_available BOOLEAN,
  sync_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (sync_status IN ('pending', 'success', 'failed')),
  last_sync_at TIMESTAMPTZ,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deregistered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_mobile_user_id
  ON public.registered_mobile_devices (user_id, registration_status);

CREATE INDEX IF NOT EXISTS idx_reg_mobile_last_sync
  ON public.registered_mobile_devices (last_sync_at DESC);

-- Prevent duplicate active registrations for the same user & device hardware signature
CREATE UNIQUE INDEX IF NOT EXISTS uq_reg_mobile_active_user_model
  ON public.registered_mobile_devices (user_id, lower(manufacturer), lower(model), registration_id)
  WHERE registration_status = 'active';

-- 2. Mobile Registration & Sync History (Append-Only Audit Trail)
CREATE TABLE IF NOT EXISTS public.mobile_device_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mobile_device_id UUID REFERENCES public.registered_mobile_devices(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  registration_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('registered', 'status_updated', 'synced', 'deregistered', 'duplicate_blocked', 'ownership_denied')),
  manufacturer TEXT,
  model TEXT,
  android_version TEXT,
  app_version TEXT,
  battery_level INTEGER,
  charging_status TEXT,
  available_storage BIGINT,
  total_storage BIGINT,
  network_status TEXT,
  connection_type TEXT,
  sync_status TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mobile_history_user_time
  ON public.mobile_device_history (user_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_mobile_history_reg_time
  ON public.mobile_device_history (registration_id, recorded_at DESC);

-- Updated_at trigger reuse
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'wg_set_updated_at') THEN
    DROP TRIGGER IF EXISTS trg_reg_mobile_updated_at ON public.registered_mobile_devices;
    CREATE TRIGGER trg_reg_mobile_updated_at
      BEFORE UPDATE ON public.registered_mobile_devices
      FOR EACH ROW
      EXECUTE FUNCTION public.wg_set_updated_at();
  END IF;
END $$;
