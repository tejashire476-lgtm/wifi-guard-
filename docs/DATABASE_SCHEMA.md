# WiFi Guard — Database Schema & RLS Overview

Target Supabase Project: `https://nmgkxsqbnguxxujsfbaz.supabase.co` (`nmgkxsqbnguxxujsfbaz`).

## Migration Execution Order (`database/`)

| Order | Migration / Policy File | Key Tables & Security Controls |
|-------|--------------------------|-------------------------------|
| 1 | `001_wifi_guard_schema.sql` & `002_wifi_guard_rls.sql` | `users`, `wifi_networks`, `devices`, `device_sessions`, `consent_records`, `paired_devices`, `remote_sessions`, `network_usage`, `security_logs` + owner-scoped RLS |
| 2 | `003_phase5_router_integration.sql` & `004_phase5_router_rls.sql` | `routers`, `router_sync_logs`, `device_connection_events` |
| 3 | `005_phase6_captive_portal.sql` & `006_phase6_portal_rls.sql` | `portal_policies`, `portal_sessions`, `portal_consents` (guest cross-read blocked) |
| 4 | `007_phase7_device_monitoring.sql` & `008_phase7_monitoring_rls.sql` | `device_observations` & monitoring indices |
| 5 | `009_phase8_analytics_security_reports.sql` & `010_phase8_rls.sql` | `network_analytics_snapshots`, `security_events`, `security_event_history`, `notifications`, `generated_reports` |
| 6 | `011_phase9_mobile_companion.sql` & `012_phase9_mobile_rls.sql` | `registered_mobile_devices`, `mobile_device_history` (strict user isolation) |
| 7 | `013_phase10_pairing_and_remote_support.sql` & `014_phase10_pairing_support_rls.sql` | `device_pairing_sessions`, `remote_support_sessions`, `remote_support_audit_events` |
| 8 | `015_phase11_security_remediation_rls.sql` | `BEFORE UPDATE` trigger `wg_prevent_self_role_escalation` blocking client-side `public.users.role` edits |

## Supabase Manual Dashboard Checklist
1. **Run SQL Scripts Safely:** Execute `001`–`015` in the Supabase SQL Editor without dropping any pre-existing tables or user data.
2. **Authentication Providers:** Ensure Email/Password auth is enabled under Authentication -> Providers; set Site URL and Redirect URLs to your staging/production Netlify domains.
3. **Storage Buckets:** WiFi Guard generates PDF/CSV/JSON reports dynamically on the backend rather than storing files in public buckets, avoiding public bucket exposure.
4. **Backups & Recovery:** Enable automated Point-in-Time Recovery (PITR) or daily scheduled Postgres backups in Supabase Project Settings -> Database Backups, and store exported configuration templates outside version control.
