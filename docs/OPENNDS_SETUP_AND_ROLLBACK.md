# OpenNDS Captive Portal Setup, Firewall & Rollback Guide — WiFi Guard (Phase 6)

> **Important:** Never modify production router firewall or OpenNDS configuration automatically without explicit operator approval and a verified backup.

---

## 1. Router & OpenWrt Compatibility Checklist

Before installing OpenNDS on hardware:
1. Confirm the router runs **OpenWrt 22.03+** or **23.05+** (`cat /etc/openwrt_release`).
2. Verify sufficient flash/overlay storage (`df -h /overlay`, minimum ~2 MB free for `opennds` and `php`/`openssl` utilities if needed).
3. Verify `nftables` / `fw4` (OpenWrt 22.03+) or `iptables` compatibility.
4. Use a dedicated guest/isolated bridge interface (e.g., `br-guest`) rather than locking out your primary management LAN.

---

## 2. Backup Before Installation (Mandatory)

SSH into your authorized OpenWrt router and create backups first:
```sh
sysupgrade -b /tmp/openwrt-pre-opennds-backup.tar.gz
cp /etc/config/firewall /etc/config/firewall.bak
cp /etc/config/network /etc/config/network.bak
```

---

## 3. OpenNDS Installation & Configuration Steps

1. Update package index and install OpenNDS:
   ```sh
   opkg update
   opkg install opennds
   ```
2. Back up default OpenNDS config:
   ```sh
   cp /etc/config/opennds /etc/config/opennds.default.bak
   ```
3. Configure `/etc/config/opennds` using [scripts/opennds/opennds.conf](../scripts/opennds/opennds.conf):
   - Set `gatewayinterface` to your guest VLAN/bridge (`br-guest`).
   - Set `fasremotefqdn` / `fasremoteip` and `faspath '/portal'` pointing to your WiFi Guard portal host.
   - Set `fas_secure_enabled '2'` (or `'1'` for HTTPS SHA-256 `hid`) and set `faskey` to match `OPENNDS_FAS_KEY` in `wifi-guard/backend/.env`.
   - Set `sessiontimeout '3600'` to match `OPENNDS_SESSION_TIMEOUT_SECONDS`.
4. Verify firewall zone (`guest` zone forward to `wan`, allowing DNS/DHCP/portal port `2050` + backend HTTPS `443` pre-auth).
5. Restart OpenNDS and verify status:
   ```sh
   /etc/init.d/opennds enable
   /etc/init.d/opennds restart
   ndsctl status
   ```

---

## 4. Supabase Migrations (Phase 6)

Execute in Supabase SQL Editor (`nmgkxsqbnguxxujsfbaz`):
1. `database/migrations/005_phase6_captive_portal.sql`
2. `database/policies/006_phase6_portal_rls.sql`

---

## 5. Rollback Procedure

If captive portal redirection causes connectivity issues or needs removal:

1. Immediately stop and disable OpenNDS:
   ```sh
   /etc/init.d/opennds stop
   /etc/init.d/opennds disable
   ```
2. Restore original firewall/network configs if modified:
   ```sh
   cp /etc/config/firewall.bak /etc/config/firewall
   cp /etc/config/network.bak /etc/config/network
   /etc/init.d/network reload
   /etc/init.d/firewall restart
   ```
3. Optionally remove the package:
   ```sh
   opkg remove opennds
   ```
4. Verify standard client connectivity before leaving the maintenance window.
