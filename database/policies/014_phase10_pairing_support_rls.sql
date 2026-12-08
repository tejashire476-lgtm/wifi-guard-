-- =============================================================================
-- WiFi Guard - Migration 014: Row Level Security for Phase 10 Pairing & Support
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Default-deny RLS enforcing strict user ownership & immutable audit trails.
-- =============================================================================

ALTER TABLE public.device_pairing_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remote_support_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remote_support_audit_events ENABLE ROW LEVEL SECURITY;

-- 1. device_pairing_sessions
DROP POLICY IF EXISTS "wg_pairing_sessions_owner_select" ON public.device_pairing_sessions;
CREATE POLICY "wg_pairing_sessions_owner_select"
  ON public.device_pairing_sessions FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "wg_pairing_sessions_owner_insert" ON public.device_pairing_sessions;
CREATE POLICY "wg_pairing_sessions_owner_insert"
  ON public.device_pairing_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wg_pairing_sessions_owner_update" ON public.device_pairing_sessions;
CREATE POLICY "wg_pairing_sessions_owner_update"
  ON public.device_pairing_sessions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. remote_support_sessions
DROP POLICY IF EXISTS "wg_remote_support_owner_select" ON public.remote_support_sessions;
CREATE POLICY "wg_remote_support_owner_select"
  ON public.remote_support_sessions FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "wg_remote_support_owner_insert" ON public.remote_support_sessions;
CREATE POLICY "wg_remote_support_owner_insert"
  ON public.remote_support_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wg_remote_support_owner_update" ON public.remote_support_sessions;
CREATE POLICY "wg_remote_support_owner_update"
  ON public.remote_support_sessions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. remote_support_audit_events (append-only; users see only their own events)
DROP POLICY IF EXISTS "wg_remote_support_audit_owner_select" ON public.remote_support_audit_events;
CREATE POLICY "wg_remote_support_audit_owner_select"
  ON public.remote_support_audit_events FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );
