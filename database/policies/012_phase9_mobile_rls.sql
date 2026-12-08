-- =============================================================================
-- WiFi Guard - Migration 012: Row Level Security for Phase 9 Mobile Companion
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Ensures strict device ownership isolation and server-side admin scoping.
-- =============================================================================

ALTER TABLE public.registered_mobile_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobile_device_history ENABLE ROW LEVEL SECURITY;

-- 1. registered_mobile_devices
-- Users can read their own device registrations; admins can read according to server-side role
DROP POLICY IF EXISTS "wg_mobile_devices_select_own_or_admin" ON public.registered_mobile_devices;
CREATE POLICY "wg_mobile_devices_select_own_or_admin"
  ON public.registered_mobile_devices FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- Users can only register devices for themselves
DROP POLICY IF EXISTS "wg_mobile_devices_insert_own" ON public.registered_mobile_devices;
CREATE POLICY "wg_mobile_devices_insert_own"
  ON public.registered_mobile_devices FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can only update their own registered device status/telemetry
DROP POLICY IF EXISTS "wg_mobile_devices_update_own" ON public.registered_mobile_devices;
CREATE POLICY "wg_mobile_devices_update_own"
  ON public.registered_mobile_devices FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Users can only delete/deregister their own registered device
DROP POLICY IF EXISTS "wg_mobile_devices_delete_own" ON public.registered_mobile_devices;
CREATE POLICY "wg_mobile_devices_delete_own"
  ON public.registered_mobile_devices FOR DELETE
  USING (auth.uid() = user_id);

-- 2. mobile_device_history (append-only; users see only their own, admins may audit)
DROP POLICY IF EXISTS "wg_mobile_history_select_own_or_admin" ON public.mobile_device_history;
CREATE POLICY "wg_mobile_history_select_own_or_admin"
  ON public.mobile_device_history FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "wg_mobile_history_insert_own" ON public.mobile_device_history;
CREATE POLICY "wg_mobile_history_insert_own"
  ON public.mobile_device_history FOR INSERT
  WITH CHECK (auth.uid() = user_id);
