-- =============================================================================
-- WiFi Guard - Migration 007: Phase 7 Live Device Monitoring Extensions
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Reuses Phase 5 tables (routers, network_devices, device_observations, router_sync_logs)
-- and adds device_connection_events + searchable indexes non-destructively.
-- =============================================================================

-- Extend existing network_devices with optional client identifier & metadata
ALTER TABLE public.network_devices
  ADD COLUMN IF NOT EXISTS device_name TEXT,
  ADD COLUMN IF NOT EXISTS client_identifier TEXT,
  ADD COLUMN IF NOT EXISTS router_name TEXT,
  ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;

-- Search & sort indexes on network_devices
CREATE INDEX IF NOT EXISTS idx_network_devices_ip
  ON public.network_devices(ip_address);
CREATE INDEX IF NOT EXISTS idx_network_devices_mac
  ON public.network_devices(mac_address);
CREATE INDEX IF NOT EXISTS idx_network_devices_hostname
  ON public.network_devices(hostname);
CREATE INDEX IF NOT EXISTS idx_network_devices_last_seen
  ON public.network_devices(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_network_devices_first_detected
  ON public.network_devices(first_detected_at DESC);

-- Actual connection transition events (distinct from periodic device_observations)
CREATE TABLE IF NOT EXISTS public.device_connection_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  router_id UUID NOT NULL REFERENCES public.routers(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES public.network_devices(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('discovered', 'online', 'offline', 'status_changed', 'removed')),
  previous_status TEXT
    CHECK (previous_status IS NULL OR previous_status IN ('online', 'offline', 'unknown')),
  new_status TEXT NOT NULL
    CHECK (new_status IN ('online', 'offline', 'unknown')),
  ip_address INET,
  mac_address MACADDR,
  source TEXT NOT NULL,
  reason TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_connection_events_device
  ON public.device_connection_events(device_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_connection_events_router
  ON public.device_connection_events(router_id, occurred_at DESC);
