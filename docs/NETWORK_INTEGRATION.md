# Network & Router Integration Plan — WiFi Guard

> **Phase 1 Constraint:** No router firmware, network configuration, or live network probing is executed in Phase 1. This document defines compatibility requirements and integration architecture for future phases.

## 1. Router Compatibility Assessment

Consumer ISP-supplied and closed-firmware routers generally **do not** expose stable, programmable management APIs or allow captive portal customization. Therefore:

- WiFi Guard **does not assume** an ordinary home router supports OpenWrt or a management API.
- Full router-level monitoring and captive portal integration require an **administrator-owned OpenWrt-compatible router** (or dedicated OpenWrt VM/lab gateway) explicitly configured by its owner.
- In environments without OpenWrt hardware, future phases may support an explicit, user-authorized **read-only lab test mode** using documented OpenWrt router schemas without misrepresenting simulated data as live hardware.

## 2. Telemetry & Capability Requirements

| Requirement | OpenWrt Mechanism | Notes & Limitations |
| :--- | :--- | :--- |
| **DHCP Lease Discovery** | Read `/tmp/dhcp.leases` or `ubus call luci-rpc getDHCPLeases` | Provides lease expiry, MAC, IPv4, and client-supplied hostname. |
| **Connected-Device Detection** | `ubus call hostapd.<iface> get_clients` + `ip neigh show` | Distinguishes currently associated Wi-Fi stations from stale DHCP leases. |
| **Local IP Identification** | `ip neigh` (ARP/NDP) + DHCP lease correlation | Maps MAC addresses to active local IPv4/IPv6 addresses. |
| **Available MAC Addresses** | `hostapd` station dump & ARP table | Subject to OS MAC randomization (iOS/Android randomized private Wi-Fi MACs). |
| **Hostname Detection** | DHCP Option 12 hostname from `dnsmasq` leases | May be empty or generic (`android-xxxx`) depending on client OS privacy settings. |
| **Network Traffic Statistics** | `ubus call network.interface.<iface> status` / `nftables` or `nlbwmon` counters | Per-interface totals natively; per-device byte counters require `nlbwmon` or `nftables` accounting rules on OpenWrt. |
| **Captive Portal Support** | **OpenNDS** with Forward Authentication Service (FAS) | Redirects unauthenticated clients to a consent/terms portal before firewall allowance. |

## 3. OpenWrt Integration Modes

### 3.1 `ubus` over HTTPS (Recommended for Managed Gateways)
- Uses OpenWrt's JSON-RPC `ubus` endpoint (`uhttpd-mod-ubus`) protected by TLS and an explicit, least-privilege RPC ACL user (`wifiguard-ro`).
- Read-only permissions scoped strictly to `luci-rpc`, `network.interface`, and `hostapd.*`.

### 3.2 Hardened SSH Polling (Fallback)
- Connects using dedicated Ed25519 SSH key authentication (`ROUTER_SSH_PRIVATE_KEY_PATH`) with strict host-key verification.
- Executes a narrow set of read-only commands (e.g., `cat /tmp/dhcp.leases`, `ip -j neigh`).
- Password-based SSH is discouraged in production.

## 4. OpenNDS Captive Portal Integration

**OpenNDS** is the standard lightweight captive portal package for OpenWrt:
- Intercepts initial HTTP/HTTPS captive-portal detection probes on the guest/monitored VLAN.
- Passes client token, MAC, and gateway metadata to WiFi Guard's backend via **FAS (Forward Authentication Service)** using HMAC/SHA-256 verification (`OPENNDS_FAS_KEY`).
- Presents a clear **Network Monitoring & Terms Disclosure** page where the user must explicitly accept consent before OpenNDS marks the client as authenticated (`ndsctl auth`).
- Users who decline are **not** monitored or granted unauthorized bypasses.

## 5. Authorization Guardrails

- Router host, credentials, and keys are supplied solely by the network administrator via backend `.env` configuration.
- WiFi Guard will never attempt default-credential guessing, port scanning, ARP spoofing, DNS hijacking, or unauthorized firmware modification.
