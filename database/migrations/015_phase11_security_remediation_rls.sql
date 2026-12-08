-- =============================================================================
-- WiFi Guard - Migration 015: Phase 11 Security Remediation (RLS Role Lock)
-- Target Supabase Project Ref: nmgkxsqbnguxxujsfbaz
-- Remediates FINDING-01 (HIGH): Prevents authenticated users from escalating
-- their own `role` via direct PostgREST `UPDATE public.users`.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.wg_prevent_self_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Allow server-side service_role (admin API via SUPABASE_SECRET_KEY) or superuser SQL editor only
    IF COALESCE(current_setting('request.jwt.claim.role', true), '') NOT IN ('service_role', '') THEN
      RAISE EXCEPTION 'Insufficient privileges: role changes require server-side administrator API'
        USING ERRCODE = '42501';
    END IF;
    -- When called inside Supabase PostgREST as an authenticated end user, auth.role() = 'authenticated'
    IF auth.role() = 'authenticated' THEN
      RAISE EXCEPTION 'Insufficient privileges: users cannot modify their own role'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wg_prevent_self_role_escalation ON public.users;
CREATE TRIGGER trg_wg_prevent_self_role_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.wg_prevent_self_role_escalation();
