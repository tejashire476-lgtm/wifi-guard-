-- =============================================================================
-- WiFi Guard - Migration 009: Phase 8 Analytics, Security Events & Reports
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Reuses Phase 5-7 tables; non-destructive & idempotent.
-- =============================================================================

-- 1. Network Analytics Snapshots
CREATE TABLE IF NOT EXISTS public.network_analytics_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  router_id UUID REFERENCES public.routers(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  window_label TEXT NOT NULL,
  total_devices INTEGER NOT NULL DEFAULT 0 CHECK (total_devices >= 0),
  online_devices INTEGER NOT NULL DEFAULT 0 CHECK (online_devices >= 0),
  offline_devices INTEGER NOT NULL DEFAULT 0 CHECK (offline_devices >= 0),
  unknown_devices INTEGER NOT NULL DEFAULT 0 CHECK (unknown_devices >= 0),
  total_connections INTEGER NOT NULL DEFAULT 0 CHECK (total_connections >= 0),
  new_devices INTEGER NOT NULL DEFAULT 0 CHECK (new_devices >= 0),
  security_events_count INTEGER NOT NULL DEFAULT 0 CHECK (security_events_count >= 0),
  traffic_supported BOOLEAN NOT NULL DEFAULT false,
  rx_bytes BIGINT CHECK (rx_bytes IS NULL OR rx_bytes >= 0),
  tx_bytes BIGINT CHECK (tx_bytes IS NULL OR tx_bytes >= 0),
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Structured Security Events (Facts separated from assessments)
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  event_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_component TEXT NOT NULL,
  related_device_id TEXT,
  related_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  detection_rule TEXT NOT NULL,
  investigation_status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (investigation_status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED')),
  resolution_note TEXT,
  dedupe_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Append-Only Security Event Investigation Audit History
CREATE TABLE IF NOT EXISTS public.security_event_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.security_events(id) ON DELETE CASCADE,
  changed_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  previous_status TEXT NOT NULL CHECK (previous_status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED')),
  new_status TEXT NOT NULL CHECK (new_status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED')),
  note TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Role-Based In-Dashboard Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_role TEXT NOT NULL CHECK (recipient_role IN ('admin', 'network_operator', 'viewer')),
  recipient_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  dedupe_key TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Generated PDF / CSV Report Metadata (Never stores credentials or tokens)
CREATE TABLE IF NOT EXISTS public.generated_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generated_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL
    CHECK (report_type IN ('network_overview', 'device_activity', 'security_events', 'captive_portal')),
  format TEXT NOT NULL CHECK (format IN ('pdf', 'csv')),
  title TEXT NOT NULL,
  date_from TIMESTAMPTZ NOT NULL,
  date_to TIMESTAMPTZ NOT NULL,
  data_source TEXT NOT NULL,
  file_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_captured
  ON public.network_analytics_snapshots(captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_severity_status
  ON public.security_events(severity, investigation_status, event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_security_event_history_event
  ON public.security_event_history(event_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_role_read
  ON public.notifications(recipient_role, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generated_reports_created
  ON public.generated_reports(created_at DESC);
