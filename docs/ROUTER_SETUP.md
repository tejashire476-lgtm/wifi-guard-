# Router Setup Documentation — WiFi Guard (Phase 5)

WiFi Guard connects **only** to authorized, administrator-owned routers and local interfaces. Router credentials are never stored in frontend code, browser bundles, logs, or database tables.

---

## 1. Supported Integration Modes

Set `ROUTER_INTEGRATION_MODE` in `wifi-guard/backend/.env` to one of:

| Mode | Description | Capabilities |
| :--- | :--- | :--- |
| `openwrt_ubus` | OpenWrt JSON-RPC (`uhttpd-mod-ubus`) over HTTPS | DHCP leases, wireless `hostapd` connected clients, interface status |
| `openwrt_ssh` | Hardened SSH using Ed25519 key + `known_hosts` | DHCP leases (`/tmp/dhcp.leases`), `ip -j neigh`, `network.interface` |
| `standard_router` | Manual gateway config + DHCP lease JSON import | Reachability check + imported DHCP leases; unsupported features reported |
| `local_os_discovery` | Local host OS ARP/neighbor table (`arp -a` / `ip neigh`) | Local neighbor IP/MAC discovery only |
| `not_configured` | Default safe state | Reports honest `not_configured` status until setup |

---

## 2. OpenWrt `ubus` HTTPS Setup (Recommended)

1. On your OpenWrt router, ensure `uhttpd-mod-ubus` and HTTPS (`luci-ssl`) are enabled.
2. Create a least-privilege RPC user (e.g., `wifiguard-ro`) with read-only ACL access to `system`, `network.interface`, `luci-rpc`, `uci`, and `hostapd.*`.
3. Configure `wifi-guard/backend/.env`:
   ```env
   ROUTER_INTEGRATION_MODE=openwrt_ubus
   ROUTER_NAME=Main-OpenWrt-Gateway
   ROUTER_BRAND=GL.iNet
   ROUTER_MODEL=GL-MT6000
   ROUTER_HOST=192.168.1.1
   ROUTER_UBUS_URL=https://192.168.1.1/ubus
   ROUTER_UBUS_USERNAME=wifiguard-ro
   ROUTER_UBUS_PASSWORD=<your-secure-rpc-password>
   ROUTER_SYNC_INTERVAL_SECONDS=60
   ```

---

## 3. OpenWrt Hardened SSH Setup (Alternative)

1. Generate an Ed25519 key pair on the backend host and add the public key to `/etc/dropbear/authorized_keys` on your OpenWrt router.
2. Pin the router's SSH host key into a `known_hosts` file using `ssh-keyscan` (strictly verified via `StrictHostKeyChecking=yes`).
3. Configure `wifi-guard/backend/.env`:
   ```env
   ROUTER_INTEGRATION_MODE=openwrt_ssh
   ROUTER_HOST=192.168.1.1
   ROUTER_PORT=22
   ROUTER_SSH_USER=root
   ROUTER_SSH_PRIVATE_KEY_PATH=/secure/path/id_ed25519
   ROUTER_SSH_KNOWN_HOSTS_PATH=/secure/path/known_hosts
   ```
   Command execution is strictly restricted to read-only allowlisted commands via `execFile` (zero shell interpolation).

---

## 4. Standard Router Setup

1. Set `ROUTER_INTEGRATION_MODE=standard_router` and `ROUTER_HOST=<gateway-ip>` in `backend/.env`.
2. Export DHCP leases from your router admin UI and import them via `POST /api/router/dhcp-import`.
3. WiFi Guard will clearly label unsupported features (such as live `hostapd` client lists) and will never guess passwords or mark DHCP leases as `online` without reachability evidence.

---

## 5. Supabase Migrations for Phase 5

Execute these two idempotent SQL scripts in your Supabase SQL Editor (`nmgkxsqbnguxxujsfbaz`):
1. `database/migrations/003_phase5_router_integration.sql`
2. `database/policies/004_phase5_router_rls.sql`
