-- =============================================================================
-- WiFi Guard - Migration 002: Row Level Security (RLS) Policies
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Default-deny RLS on all 9 WiFi Guard tables with ownership scoping.
-- =============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wifi_networks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paired_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remote_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;

-- 1. users
DROP POLICY IF EXISTS "wg_users_select_own" ON public.users;
CREATE POLICY "wg_users_select_own"
  ON public.users FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "wg_users_update_own" ON public.users;
CREATE POLICY "wg_users_update_own"
  ON public.users FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. wifi_networks (owner CRUD)
DROP POLICY IF EXISTS "wg_wifi_networks_owner_all" ON public.wifi_networks;
CREATE POLICY "wg_wifi_networks_owner_all"
  ON public.wifi_networks FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- 3. devices (scoped via wifi_networks.owner_id)
DROP POLICY IF EXISTS "wg_devices_owner_all" ON public.devices;
CREATE POLICY "wg_devices_owner_all"
  ON public.devices FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = devices.network_id AND wn.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = devices.network_id AND wn.owner_id = auth.uid()
    )
  );

-- 4. device_sessions (scoped via wifi_networks.owner_id)
DROP POLICY IF EXISTS "wg_device_sessions_owner_all" ON public.device_sessions;
CREATE POLICY "wg_device_sessions_owner_all"
  ON public.device_sessions FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = device_sessions.network_id AND wn.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = device_sessions.network_id AND wn.owner_id = auth.uid()
    )
  );

-- 5. consent_records (user owns own consent; network owner can read)
DROP POLICY IF EXISTS "wg_consent_select_scoped" ON public.consent_records;
CREATE POLICY "wg_consent_select_scoped"
  ON public.consent_records FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = consent_records.network_id AND wn.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "wg_consent_insert_own" ON public.consent_records;
CREATE POLICY "wg_consent_insert_own"
  ON public.consent_records FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wg_consent_update_own" ON public.consent_records;
CREATE POLICY "wg_consent_update_own"
  ON public.consent_records FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. paired_devices
DROP POLICY IF EXISTS "wg_paired_devices_owner_all" ON public.paired_devices;
CREATE POLICY "wg_paired_devices_owner_all"
  ON public.paired_devices FOR ALL
  USING (auth.uid() = owner_user_id)
  WITH CHECK (auth.uid() = owner_user_id);

-- 7. remote_sessions (visible to operator or paired device owner)
DROP POLICY IF EXISTS "wg_remote_sessions_scoped" ON public.remote_sessions;
CREATE POLICY "wg_remote_sessions_scoped"
  ON public.remote_sessions FOR SELECT
  USING (
    auth.uid() = operator_user_id
    OR EXISTS (
      SELECT 1 FROM public.paired_devices pd
      WHERE pd.id = remote_sessions.paired_device_id AND pd.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "wg_remote_sessions_operator_insert" ON public.remote_sessions;
CREATE POLICY "wg_remote_sessions_operator_insert"
  ON public.remote_sessions FOR INSERT
  WITH CHECK (auth.uid() = operator_user_id);

-- 8. network_usage (scoped via wifi_networks.owner_id)
DROP POLICY IF EXISTS "wg_network_usage_owner_select" ON public.network_usage;
CREATE POLICY "wg_network_usage_owner_select"
  ON public.network_usage FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = network_usage.network_id AND wn.owner_id = auth.uid()
    )
  );

-- 9. security_logs (append-only: server writes via secret/service_role key;
-- authenticated users can only SELECT their own or owned-network logs; no UPDATE/DELETE)
DROP POLICY IF EXISTS "wg_security_logs_scoped_select" ON public.security_logs;
CREATE POLICY "wg_security_logs_scoped_select"
  ON public.security_logs FOR SELECT
  USING (
    auth.uid() = actor_user_id
    OR EXISTS (
      SELECT 1 FROM public.wifi_networks wn
      WHERE wn.id = security_logs.network_id AND wn.owner_id = auth.uid()
    )
  );
