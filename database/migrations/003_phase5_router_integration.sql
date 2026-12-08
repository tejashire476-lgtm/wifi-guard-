-- =============================================================================
-- WiFi Guard - Migration 003: Phase 5 Real Router Integration Tables
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Non-destructive & idempotent; never stores router passwords or SSH keys.
-- =============================================================================

-- 1. Authorized Routers (Configuration metadata only — zero credentials stored)
CREATE TABLE IF NOT EXISTS public.routers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  router_name TEXT NOT NULL,
  router_ip INET,
  router_brand TEXT NOT NULL DEFAULT 'OpenWrt / Generic',
  router_model TEXT NOT NULL DEFAULT 'Not Specified',
  integration_type TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (integration_type IN ('openwrt_ubus', 'openwrt_ssh', 'standard_router', 'local_os_discovery', 'not_configured')),
  connection_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (connection_status IN ('connected', 'disconnected', 'unauthorized', 'not_configured', 'error')),
  configuration_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (configuration_status IN ('configured', 'draft', 'invalid', 'not_configured')),
  polling_interval_seconds INTEGER NOT NULL DEFAULT 60 CHECK (polling_interval_seconds >= 15),
  last_successful_sync TIMESTAMPTZ,
  last_failed_sync TIMESTAMPTZ,
  last_error TEXT,
  capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Discovered Network Devices from Authorized Router Telemetry
CREATE TABLE IF NOT EXISTS public.network_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  router_id UUID NOT NULL REFERENCES public.routers(id) ON DELETE CASCADE,
  device_key TEXT NOT NULL,
  ip_address INET NOT NULL,
  mac_address MACADDR,
  hostname TEXT,
  connection_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (connection_status IN ('online', 'offline', 'unknown')),
  source TEXT NOT NULL DEFAULT 'router'
    CHECK (source IN ('router', 'dhcp_only', 'arp_neighbor', 'combined')),
  dhcp_lease_present BOOLEAN NOT NULL DEFAULT false,
  dhcp_lease_status TEXT NOT NULL DEFAULT 'none'
    CHECK (dhcp_lease_status IN ('active', 'expired', 'unknown', 'none')),
  router_client_connected BOOLEAN NOT NULL DEFAULT false,
  arp_recently_observed BOOLEAN NOT NULL DEFAULT false,
  first_detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_network_devices_router_key UNIQUE (router_id, device_key)
);

-- 3. Time-Stamped Device Observation Snapshots
CREATE TABLE IF NOT EXISTS public.device_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  router_id UUID NOT NULL REFERENCES public.routers(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES public.network_devices(id) ON DELETE CASCADE,
  observed_ip INET NOT NULL,
  observed_mac MACADDR,
  observed_hostname TEXT,
  connection_status TEXT NOT NULL CHECK (connection_status IN ('online', 'offline', 'unknown')),
  source TEXT NOT NULL,
  dhcp_lease_expires_at TIMESTAMPTZ,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Router Synchronization Audit & Job Logs
CREATE TABLE IF NOT EXISTS public.router_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  router_id UUID NOT NULL REFERENCES public.routers(id) ON DELETE CASCADE,
  triggered_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sync_type TEXT NOT NULL CHECK (sync_type IN ('manual', 'scheduled')),
  status TEXT NOT NULL CHECK (status IN ('started', 'success', 'failed', 'skipped')),
  devices_discovered INTEGER NOT NULL DEFAULT 0 CHECK (devices_discovered >= 0),
  online_count INTEGER NOT NULL DEFAULT 0 CHECK (online_count >= 0),
  offline_count INTEGER NOT NULL DEFAULT 0 CHECK (offline_count >= 0),
  unknown_count INTEGER NOT NULL DEFAULT 0 CHECK (unknown_count >= 0),
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_routers_owner ON public.routers(owner_id);
CREATE INDEX IF NOT EXISTS idx_network_devices_router ON public.network_devices(router_id);
CREATE INDEX IF NOT EXISTS idx_network_devices_status ON public.network_devices(router_id, connection_status);
CREATE INDEX IF NOT EXISTS idx_device_observations_device ON public.device_observations(device_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_router_sync_logs_router ON public.router_sync_logs(router_id, started_at DESC);
