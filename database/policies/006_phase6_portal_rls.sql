-- =============================================================================
-- WiFi Guard - Migration 006: Row Level Security for Phase 6 Captive Portal
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Ensures guests CANNOT read other guests' consent or session records.
-- =============================================================================

ALTER TABLE public.portal_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_consents ENABLE ROW LEVEL SECURITY;

-- 1. portal_policies
-- Active policies are readable on the portal welcome screen; management restricted to owner.
DROP POLICY IF EXISTS "wg_portal_policies_public_active_select" ON public.portal_policies;
CREATE POLICY "wg_portal_policies_public_active_select"
  ON public.portal_policies FOR SELECT
  USING (is_active = true OR auth.uid() = owner_id);

DROP POLICY IF EXISTS "wg_portal_policies_owner_write" ON public.portal_policies;
CREATE POLICY "wg_portal_policies_owner_write"
  ON public.portal_policies FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- 2. portal_sessions
-- Anonymous/guest browsers CANNOT query portal_sessions directly via Supabase client.
-- Guests interact strictly through backend signed-token endpoints.
-- Authenticated network/policy owners can inspect sessions for their networks.
DROP POLICY IF EXISTS "wg_portal_sessions_owner_select" ON public.portal_sessions;
CREATE POLICY "wg_portal_sessions_owner_select"
  ON public.portal_sessions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = portal_sessions.network_id AND wn.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.portal_policies pp
      WHERE pp.id = portal_sessions.policy_id AND pp.owner_id = auth.uid()
    )
  );

-- 3. portal_consents
-- Anonymous/guest browsers CANNOT read any consent records from Supabase directly.
-- Authenticated owners can read consent records linked to their policies/networks.
DROP POLICY IF EXISTS "wg_portal_consents_owner_select" ON public.portal_consents;
CREATE POLICY "wg_portal_consents_owner_select"
  ON public.portal_consents FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.portal_policies pp
      WHERE pp.id = portal_consents.policy_id AND pp.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.portal_sessions ps
      JOIN public.wifi_networks wn ON wn.id = ps.network_id
      WHERE ps.id = portal_consents.portal_session_id AND wn.owner_id = auth.uid()
    )
  );
