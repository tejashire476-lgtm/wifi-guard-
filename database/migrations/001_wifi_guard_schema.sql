-- =============================================================================
-- WiFi Guard - Migration 001: Core Schema (Non-Destructive & Idempotent)
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Safe for existing Supabase projects: uses IF NOT EXISTS and never drops tables.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Application User Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'support_operator', 'end_user')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Authorized Wi-Fi Networks (OpenWrt / OpenNDS)
CREATE TABLE IF NOT EXISTS public.wifi_networks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ssid TEXT NOT NULL,
  router_type TEXT NOT NULL DEFAULT 'openwrt',
  router_model TEXT NOT NULL DEFAULT 'OpenWrt Compatible',
  gateway_ip INET NOT NULL,
  subnet_cidr CIDR NOT NULL,
  integration_mode TEXT NOT NULL DEFAULT 'OpenWrt ubus (HTTPS)',
  integration_status TEXT NOT NULL DEFAULT 'Configured',
  dhcp_status TEXT NOT NULL DEFAULT 'Standby',
  config_status TEXT NOT NULL DEFAULT 'Valid',
  captive_portal_enabled BOOLEAN NOT NULL DEFAULT false,
  portal_config JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Observed / Authorized Network Devices
CREATE TABLE IF NOT EXISTS public.devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id UUID NOT NULL REFERENCES public.wifi_networks(id) ON DELETE CASCADE,
  mac_address MACADDR,
  hostname TEXT,
  device_name TEXT NOT NULL,
  last_local_ip INET,
  vendor_oui TEXT,
  device_type TEXT NOT NULL DEFAULT 'Unknown',
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_authorized BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT uq_devices_network_mac UNIQUE (network_id, mac_address)
);

-- 4. Network Connection Sessions
CREATE TABLE IF NOT EXISTS public.device_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  network_id UUID NOT NULL REFERENCES public.wifi_networks(id) ON DELETE CASCADE,
  local_ip INET NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  disconnected_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  connection_status TEXT NOT NULL DEFAULT 'active' CHECK (connection_status IN ('active', 'expired', 'disconnected'))
);

-- 5. Explicit User Consent Records
CREATE TABLE IF NOT EXISTS public.consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  network_id UUID NOT NULL REFERENCES public.wifi_networks(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL CHECK (consent_type IN ('captive_portal_terms', 'device_monitoring', 'remote_support')),
  policy_version TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  ip_address INET,
  user_agent TEXT
);

-- 6. Paired Android Companion Devices
CREATE TABLE IF NOT EXISTS public.paired_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  android_device_label TEXT NOT NULL,
  android_version TEXT,
  app_version TEXT,
  public_key_fingerprint TEXT,
  pairing_status TEXT NOT NULL DEFAULT 'active' CHECK (pairing_status IN ('active', 'revoked')),
  paired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ
);

-- 7. Consent-Gated Remote Screen-Sharing Sessions
CREATE TABLE IF NOT EXISTS public.remote_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paired_device_id UUID NOT NULL REFERENCES public.paired_devices(id) ON DELETE CASCADE,
  operator_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_record_id UUID NOT NULL REFERENCES public.consent_records(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'active', 'ended', 'expired')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  end_reason TEXT,
  screen_share_only BOOLEAN NOT NULL DEFAULT true CHECK (screen_share_only = true)
);

-- 8. Time-Bucketed Network Usage Statistics
CREATE TABLE IF NOT EXISTS public.network_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id UUID NOT NULL REFERENCES public.wifi_networks(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  bucket_start TIMESTAMPTZ NOT NULL,
  bucket_end TIMESTAMPTZ NOT NULL,
  rx_bytes BIGINT NOT NULL DEFAULT 0 CHECK (rx_bytes >= 0),
  tx_bytes BIGINT NOT NULL DEFAULT 0 CHECK (tx_bytes >= 0)
);

-- 9. Immutable Security & Audit Logs
CREATE TABLE IF NOT EXISTS public.security_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  network_id UUID REFERENCES public.wifi_networks(id) ON DELETE SET NULL,
  device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'Security Alerts',
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'acknowledged', 'action_required')),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_ip INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful Indexes (Idempotent)
CREATE INDEX IF NOT EXISTS idx_wifi_networks_owner ON public.wifi_networks(owner_id);
CREATE INDEX IF NOT EXISTS idx_devices_network ON public.devices(network_id);
CREATE INDEX IF NOT EXISTS idx_device_sessions_device ON public.device_sessions(device_id);
CREATE INDEX IF NOT EXISTS idx_device_sessions_network ON public.device_sessions(network_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_user ON public.consent_records(user_id);
CREATE INDEX IF NOT EXISTS idx_paired_devices_owner ON public.paired_devices(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_remote_sessions_operator ON public.remote_sessions(operator_user_id);
CREATE INDEX IF NOT EXISTS idx_network_usage_network_bucket ON public.network_usage(network_id, bucket_start DESC);
CREATE INDEX IF NOT EXISTS idx_security_logs_created ON public.security_logs(created_at DESC);

-- Auto-sync profile row when a new auth user signs up (non-destructive)
CREATE OR REPLACE FUNCTION public.handle_wifi_guard_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_wifi_guard ON auth.users;
CREATE TRIGGER on_auth_user_created_wifi_guard
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_wifi_guard_new_user();
