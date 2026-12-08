-- =============================================================================
-- WiFi Guard - Migration 010: Row Level Security for Phase 8 Tables
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Prevents unauthorized modification/deletion of security & audit records.
-- =============================================================================

ALTER TABLE public.network_analytics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_event_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wg_analytics_snapshots_owner_select" ON public.network_analytics_snapshots;
CREATE POLICY "wg_analytics_snapshots_owner_select"
  ON public.network_analytics_snapshots FOR SELECT
  USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "wg_security_events_owner_select" ON public.security_events;
CREATE POLICY "wg_security_events_owner_select"
  ON public.security_events FOR SELECT
  USING (auth.uid() = owner_id OR auth.uid() = related_user_id);

DROP POLICY IF EXISTS "wg_security_event_history_owner_select" ON public.security_event_history;
CREATE POLICY "wg_security_event_history_owner_select"
  ON public.security_event_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.security_events se
      WHERE se.id = security_event_history.event_id AND se.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "wg_notifications_recipient_select" ON public.notifications;
CREATE POLICY "wg_notifications_recipient_select"
  ON public.notifications FOR SELECT
  USING (auth.uid() = recipient_user_id);

DROP POLICY IF EXISTS "wg_notifications_recipient_update" ON public.notifications;
CREATE POLICY "wg_notifications_recipient_update"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = recipient_user_id)
  WITH CHECK (auth.uid() = recipient_user_id);

DROP POLICY IF EXISTS "wg_generated_reports_owner_select" ON public.generated_reports;
CREATE POLICY "wg_generated_reports_owner_select"
  ON public.generated_reports FOR SELECT
  USING (auth.uid() = generated_by_user_id);
