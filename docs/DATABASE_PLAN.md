# Database Plan — WiFi Guard (Supabase / PostgreSQL)

> **Phase 1 Status:** Schema and RLS strategies are planned and documented below. No production database tables or migrations have been executed yet.

## 1. Entity Relationship Overview

```mermaid
erDiagram
    users ||--o{ wifi_networks : owns
    users ||--o{ consent_records : grants
    users ||--o{ security_logs : triggers
    wifi_networks ||--o{ devices : observes
    devices ||--o{ device_sessions : logs
    devices ||--o{ paired_devices : links
    devices ||--o{ network_usage : records
    paired_devices ||--o{ remote_sessions : participates_in
    users ||--o{ remote_sessions : initiates
```

## 2. Planned Tables

### 2.1 `users`
Application user profile table linked 1:1 with `auth.users` in Supabase.
- **Key Fields:** `id` (UUID PK, references `auth.users.id`), `email`, `full_name`, `role` (`admin` | `support_operator` | `end_user`), `created_at`, `updated_at`.

### 2.2 `wifi_networks`
Authorized networks registered by an administrator.
- **Key Fields:** `id` (UUID PK), `owner_id` (UUID FK -> `users.id`), `name`, `ssid`, `router_type` (`openwrt`), `gateway_ip` (INET), `subnet_cidr` (CIDR), `captive_portal_enabled` (BOOLEAN), `created_at`, `updated_at`.

### 2.3 `devices`
Known devices observed on an authorized Wi-Fi network (or paired directly).
- **Key Fields:** `id` (UUID PK), `network_id` (UUID FK -> `wifi_networks.id`), `mac_address` (MACADDR), `hostname` (TEXT), `last_local_ip` (INET), `vendor_oui` (TEXT), `device_type` (TEXT), `first_seen_at`, `last_seen_at`, `is_authorized` (BOOLEAN).
- **Constraints:** Unique composite `(network_id, mac_address)`.

### 2.4 `device_sessions`
Individual network connection intervals observed via DHCP/ARP telemetry.
- **Key Fields:** `id` (UUID PK), `device_id` (UUID FK -> `devices.id`), `network_id` (UUID FK -> `wifi_networks.id`), `local_ip` (INET), `connected_at`, `disconnected_at` (nullable while active), `lease_expires_at`, `connection_status` (`active` | `expired` | `disconnected`).

### 2.5 `consent_records`
Explicit, versioned, auditable user consent records.
- **Key Fields:** `id` (UUID PK), `user_id` (UUID FK -> `users.id`), `device_id` (UUID FK -> `devices.id`, nullable), `network_id` (UUID FK -> `wifi_networks.id`), `consent_type` (`captive_portal_terms` | `device_monitoring` | `remote_support`), `policy_version` (TEXT), `granted` (BOOLEAN), `granted_at`, `revoked_at` (nullable), `ip_address` (INET), `user_agent` (TEXT).

### 2.6 `paired_devices`
Android companion devices linked via explicit QR-code pairing.
- **Key Fields:** `id` (UUID PK), `device_id` (UUID FK -> `devices.id`, nullable if paired off-LAN), `owner_user_id` (UUID FK -> `users.id`), `android_device_label` (TEXT), `app_version` (TEXT), `public_key_fingerprint` (TEXT), `pairing_status` (`active` | `revoked`), `paired_at`, `revoked_at` (nullable), `last_heartbeat_at`.

### 2.7 `remote_sessions`
Permission-based WebRTC remote screen-sharing support sessions.
- **Key Fields:** `id` (UUID PK), `paired_device_id` (UUID FK -> `paired_devices.id`), `operator_user_id` (UUID FK -> `users.id`), `consent_record_id` (UUID FK -> `consent_records.id`), `status` (`requested` | `approved` | `rejected` | `active` | `ended` | `expired`), `requested_at`, `approved_at`, `started_at`, `ended_at`, `end_reason` (TEXT), `screen_share_only` (BOOLEAN DEFAULT true).

### 2.8 `network_usage`
Time-bucketed network traffic metrics collected from authorized router counters.
- **Key Fields:** `id` (UUID PK), `network_id` (UUID FK -> `wifi_networks.id`), `device_id` (UUID FK -> `devices.id`), `bucket_start` (TIMESTAMPTZ), `bucket_end` (TIMESTAMPTZ), `rx_bytes` (BIGINT), `tx_bytes` (BIGINT).

### 2.9 `security_logs`
Immutable audit log for security-sensitive actions.
- **Key Fields:** `id` (UUID PK), `actor_user_id` (UUID FK -> `users.id`, nullable for system), `network_id` (UUID FK -> `wifi_networks.id`, nullable), `device_id` (UUID FK -> `devices.id`, nullable), `event_type` (TEXT), `severity` (`info` | `warning` | `critical`), `summary` (TEXT), `metadata` (JSONB), `source_ip` (INET), `created_at` (TIMESTAMPTZ).

## 3. Row-Level Security (RLS) Strategy

1. **Default Deny:** Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` on all 9 tables.
2. **Ownership Scoping:**
   - `wifi_networks`: Select/Insert/Update/Delete restricted to `owner_id = auth.uid()`.
   - `devices`, `device_sessions`, `network_usage`: Accessible only when the parent `wifi_networks.owner_id = auth.uid()`.
   - `paired_devices`: Accessible to `owner_user_id = auth.uid()` and authorized network owners via explicit policy joins.
   - `consent_records`: Users can view and revoke their own consent records (`user_id = auth.uid()`); network owners can verify consent status for their networks.
   - `remote_sessions`: Visible only to the `operator_user_id` and the `paired_devices.owner_user_id`.
3. **Append-Only Security Logs:**
   - `security_logs` inserts are performed exclusively by the trusted backend using `SUPABASE_SERVICE_ROLE_KEY` (which bypasses RLS safely on the server).
   - Authenticated users may `SELECT` logs scoped to their own `network_id` or `actor_user_id`, with **no** `UPDATE` or `DELETE` policies permitted.
4. **Never Expose Service Role Key:** `SUPABASE_SERVICE_ROLE_KEY` is strictly confined to `backend/` environment variables.
