-- =============================================================================
-- WiFi Guard - Migration 008: Row Level Security for Phase 7 Monitoring
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- =============================================================================

ALTER TABLE public.device_connection_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wg_device_connection_events_owner_select" ON public.device_connection_events;
CREATE POLICY "wg_device_connection_events_owner_select"
  ON public.device_connection_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.routers r
      WHERE r.id = device_connection_events.router_id AND r.owner_id = auth.uid()
    )
  );
