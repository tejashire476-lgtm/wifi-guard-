-- =============================================================================
-- WiFi Guard - Migration 004: Row Level Security for Phase 5 Router Tables
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Least-privilege owner scoping; no anonymous access.
-- =============================================================================

ALTER TABLE public.routers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.router_sync_logs ENABLE ROW LEVEL SECURITY;

-- 1. routers (owner-scoped)
DROP POLICY IF EXISTS "wg_routers_owner_all" ON public.routers;
CREATE POLICY "wg_routers_owner_all"
  ON public.routers FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- 2. network_devices (scoped via routers.owner_id)
DROP POLICY IF EXISTS "wg_network_devices_owner_select" ON public.network_devices;
CREATE POLICY "wg_network_devices_owner_select"
  ON public.network_devices FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.routers r
      WHERE r.id = network_devices.router_id AND r.owner_id = auth.uid()
    )
  );

-- 3. device_observations (read-only for router owner; backend writes with secret key)
DROP POLICY IF EXISTS "wg_device_observations_owner_select" ON public.device_observations;
CREATE POLICY "wg_device_observations_owner_select"
  ON public.device_observations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.routers r
      WHERE r.id = device_observations.router_id AND r.owner_id = auth.uid()
    )
  );

-- 4. router_sync_logs (read-only for router owner; backend writes with secret key)
DROP POLICY IF EXISTS "wg_router_sync_logs_owner_select" ON public.router_sync_logs;
CREATE POLICY "wg_router_sync_logs_owner_select"
  ON public.router_sync_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.routers r
      WHERE r.id = router_sync_logs.router_id AND r.owner_id = auth.uid()
    )
  );
