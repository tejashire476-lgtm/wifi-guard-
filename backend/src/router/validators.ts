import { isIP } from 'node:net';
import type { DhcpLeaseRecord } from './types.js';

const MAC_REGEX = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;
const ZERO_MAC = '00:00:00:00:00:00';
const BROADCAST_MAC = 'FF:FF:FF:FF:FF:FF';

export function normalizeIpAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 45) return null;
  return isIP(trimmed) !== 0 ? trimmed : null;
}

export function normalizeMacAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!MAC_REGEX.test(trimmed)) return null;
  const upper = trimmed.replace(/-/g, ':').toUpperCase();
  if (upper === ZERO_MAC || upper === BROADCAST_MAC) return null;
  return upper;
}

export function sanitizeHostname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed === '?' || trimmed === '-') {
    return null;
  }
  const cleaned = trimmed.replace(/[\x00-\x1F\x7F<>]/g, '').slice(0, 128);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Parses OpenWrt dnsmasq lease file (`/tmp/dhcp.leases`) lines:
 * `<expiry_epoch> <mac> <ip> <hostname> <client_id>`
 */
export function parseDnsmasqLeases(
  rawText: string,
  nowMs = Date.now(),
  rawSource: DhcpLeaseRecord['rawSource'] = 'openwrt_ssh'
): { leases: DhcpLeaseRecord[]; warnings: string[] } {
  const warnings: string[] = [];
  const byKey = new Map<string, DhcpLeaseRecord>();

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const parts = lines[idx]!.split(/\s+/);
    if (parts.length < 4) {
      warnings.push(`Line ${idx + 1}: malformed DHCP lease entry skipped`);
      continue;
    }

    const expiryEpochSec = Number(parts[0]);
    const mac = normalizeMacAddress(parts[1]);
    const ip = normalizeIpAddress(parts[2]);
    const hostname = sanitizeHostname(parts[3]);

    if (!ip) {
      warnings.push(`Line ${idx + 1}: invalid IP address skipped`);
      continue;
    }
    if (!mac) {
      warnings.push(`Line ${idx + 1}: invalid MAC address skipped (${ip})`);
      continue;
    }

    let leaseExpiresAt: string | null = null;
    let leaseStatus: DhcpLeaseRecord['leaseStatus'] = 'unknown';

    if (Number.isFinite(expiryEpochSec) && expiryEpochSec > 0) {
      const expiresMs = expiryEpochSec * 1000;
      leaseExpiresAt = new Date(expiresMs).toISOString();
      leaseStatus = expiresMs > nowMs ? 'active' : 'expired';
    } else if (expiryEpochSec === 0) {
      leaseStatus = 'active'; // Static lease (0 = infinite in dnsmasq)
    }

    const dedupeKey = `${mac}|${ip}`;
    const existing = byKey.get(dedupeKey);
    const candidate: DhcpLeaseRecord = {
      ipAddress: ip,
      macAddress: mac,
      hostname,
      leaseExpiresAt,
      leaseStatus,
      rawSource,
    };

    // Deduplicate: prefer active lease over expired, or newer expiry
    if (!existing) {
      byKey.set(dedupeKey, candidate);
    } else if (
      existing.leaseStatus !== 'active' &&
      candidate.leaseStatus === 'active'
    ) {
      byKey.set(dedupeKey, candidate);
    } else if (
      candidate.leaseExpiresAt &&
      (!existing.leaseExpiresAt ||
        candidate.leaseExpiresAt > existing.leaseExpiresAt)
    ) {
      byKey.set(dedupeKey, candidate);
    }
  }

  return {
    leases: Array.from(byKey.values()),
    warnings,
  };
}

/**
 * Parses manually exported DHCP lease JSON arrays (Standard Router fallback).
 */
export function parseImportedDhcpLeases(
  entries: Array<{
    ipAddress?: unknown;
    macAddress?: unknown;
    hostname?: unknown;
    expiresAt?: unknown;
  }>,
  nowMs = Date.now()
): { leases: DhcpLeaseRecord[]; warnings: string[] } {
  const warnings: string[] = [];
  const deduped = new Map<string, DhcpLeaseRecord>();

  entries.forEach((entry, index) => {
    const ip = normalizeIpAddress(entry.ipAddress);
    if (!ip) {
      warnings.push(`Entry ${index + 1}: invalid IP address skipped`);
      return;
    }
    const mac =
      entry.macAddress !== undefined && entry.macAddress !== null
        ? normalizeMacAddress(entry.macAddress)
        : null;
    if (entry.macAddress && !mac) {
      warnings.push(`Entry ${index + 1}: invalid MAC address ignored (${ip})`);
    }
    const hostname = sanitizeHostname(entry.hostname);

    let leaseExpiresAt: string | null = null;
    let leaseStatus: DhcpLeaseRecord['leaseStatus'] = 'unknown';
    if (typeof entry.expiresAt === 'string' && entry.expiresAt.trim()) {
      const parsedMs = Date.parse(entry.expiresAt);
      if (Number.isFinite(parsedMs)) {
        leaseExpiresAt = new Date(parsedMs).toISOString();
        leaseStatus = parsedMs > nowMs ? 'active' : 'expired';
      }
    }

    const key = `${mac ?? 'no-mac'}|${ip}`;
    deduped.set(key, {
      ipAddress: ip,
      macAddress: mac,
      hostname,
      leaseExpiresAt,
      leaseStatus,
      rawSource: 'standard_export',
    });
  });

  return {
    leases: Array.from(deduped.values()),
    warnings,
  };
}

/**
 * Validates router API / gateway URLs against SSRF targets such as cloud metadata IPs
 * (169.254.0.0/16, fe80::) and unsupported schemes.
 */
export function validateSafeRouterUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Router URL must use http or https protocol');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Router URL must not embed inline credentials');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host.startsWith('169.254.') ||
    host === '0.0.0.0' ||
    host === 'metadata.google.internal' ||
    host.startsWith('fe80:') ||
    host.startsWith('[fe80:')
  ) {
    throw new Error('Blocked unsafe link-local or metadata router URL target');
  }
  return parsed;
}
