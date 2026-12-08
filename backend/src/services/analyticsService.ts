import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { DeviceConnectionStatus } from '../router/types.js';
import { ValidationError } from '../utils/errors.js';
import type { PortalService } from './portalService.js';
import type { RouterSyncService } from './routerSyncService.js';
import type { SecurityEventService } from './securityEventService.js';

export type AnalyticsDatePreset = '24h' | '7d' | '30d' | 'custom';

export interface DateWindow {
  preset: AnalyticsDatePreset;
  from: string;
  to: string;
}

export function resolveDateWindow(input: {
  range?: AnalyticsDatePreset;
  from?: string;
  to?: string;
}): DateWindow {
  const now = new Date();
  const preset = input.range ?? (input.from || input.to ? 'custom' : '7d');

  if (preset === 'custom') {
    const fromIso =
      input.from ?? new Date(now.getTime() - 7 * 86400_000).toISOString();
    const toIso = input.to ?? now.toISOString();
    if (Date.parse(fromIso) > Date.parse(toIso)) {
      throw new ValidationError('`from` timestamp must be <= `to` timestamp');
    }
    return { preset: 'custom', from: fromIso, to: toIso };
  }

  const hours = preset === '24h' ? 24 : preset === '30d' ? 24 * 30 : 24 * 7;
  return {
    preset,
    from: new Date(now.getTime() - hours * 3600_000).toISOString(),
    to: now.toISOString(),
  };
}

export class AnalyticsService {
  private readonly routerService: RouterSyncService;
  private readonly securityEvents: SecurityEventService;
  private readonly portalService: PortalService;

  constructor(
    routerService: RouterSyncService,
    securityEvents: SecurityEventService,
    portalService: PortalService
  ) {
    this.routerService = routerService;
    this.securityEvents = securityEvents;
    this.portalService = portalService;
  }

  public getOverview(window: DateWindow) {
    const { devices, summary } = this.routerService.getDevices();
    const routerCfg = this.routerService.getConfiguration();
    const events = this.routerService.getRecentConnectionEvents(500);
    const syncLogs = this.routerService.getRecentSyncLogs(100);
    const securitySummary = this.securityEvents.getSummary(window.from, window.to);

    const eventsInRange = events.filter(
      (e) => e.occurredAt >= window.from && e.occurredAt <= window.to
    );
    const syncsInRange = syncLogs.filter(
      (s) => s.completedAt >= window.from && s.completedAt <= window.to
    );
    const newDevicesDiscovered = devices.filter(
      (d) => d.first_detected >= window.from && d.first_detected <= window.to
    ).length;

    const totalObservedConnections = eventsInRange.filter(
      (e) => e.eventType === 'discovered' || e.eventType === 'online'
    ).length;

    const hasHistoricalData =
      devices.length > 0 || eventsInRange.length > 0 || syncsInRange.length > 0;

    return {
      dateRange: window,
      metrics: {
        totalDiscoveredDevices: summary.total,
        onlineDevices: summary.online,
        offlineDevices: summary.offline,
        unknownDevices: summary.unknown,
        totalObservedConnections,
        newDevicesDiscovered,
        securityEventsCount: securitySummary.total,
      },
      routerSyncHealth: {
        routerName: routerCfg.routerName,
        integrationType: routerCfg.integrationType,
        connectionStatus: routerCfg.connectionStatus,
        syncStatus: routerCfg.syncStatus,
        lastSuccessfulSync: routerCfg.lastSuccessfulSync,
        lastFailedSync: routerCfg.lastFailedSync,
        successfulSyncsInRange: syncsInRange.filter((s) => s.status === 'success')
          .length,
        failedSyncsInRange: syncsInRange.filter((s) => s.status === 'failed')
          .length,
      },
      securitySummary,
      historicalDataStatus: hasHistoricalData ? 'available' : 'incomplete',
      historicalDataNote: hasHistoricalData
        ? 'Calculated strictly from stored router, device observation, and security event records.'
        : 'No historical router or device telemetry recorded for the selected date range yet.',
    };
  }

  public async getTrafficAnalytics(window: DateWindow) {
    const capabilities = await this.routerService.getCapabilities();
    const supabase = tryGetSupabaseAdminClient();

    if (supabase && capabilities.trafficStats) {
      const { data, error } = await supabase
        .from('network_usage')
        .select('device_id, bucket_start, bucket_end, rx_bytes, tx_bytes')
        .gte('bucket_start', window.from)
        .lte('bucket_end', window.to)
        .order('bucket_start', { ascending: true })
        .limit(200);

      if (!error && data && data.length > 0) {
        const downloadBytes = data.reduce((sum, r) => sum + Number(r.rx_bytes), 0);
        const uploadBytes = data.reduce((sum, r) => sum + Number(r.tx_bytes), 0);
        return {
          dateRange: window,
          trafficSupported: true,
          totalTrafficBytes: downloadBytes + uploadBytes,
          downloadBytes,
          uploadBytes,
          series: data.map((r) => ({
            timestamp: String(r.bucket_start),
            downloadBytes: Number(r.rx_bytes),
            uploadBytes: Number(r.tx_bytes),
          })),
          perDeviceTraffic: [],
          unavailableReason: null,
        };
      }
    }

    // Never estimate or invent traffic values; distinguish unavailable (null) from 0
    return {
      dateRange: window,
      trafficSupported: false,
      totalTrafficBytes: null,
      downloadBytes: null,
      uploadBytes: null,
      series: [],
      perDeviceTraffic: [],
      unavailableReason: capabilities.trafficStats
        ? 'Router supports traffic statistics, but no measured usage buckets exist in the selected range.'
        : 'Configured router integration does not expose verified traffic-accounting data. Unavailable metrics are omitted rather than estimated.',
    };
  }

  public getDeviceSessionHistory(filters: {
    search?: string;
    ipAddress?: string;
    macAddress?: string;
    hostname?: string;
    status?: 'all' | DeviceConnectionStatus;
    from?: string;
    to?: string;
    page: number;
    limit: number;
  }) {
    const { devices } = this.routerService.getDevices();
    const q = filters.search?.trim().toLowerCase() ?? '';

    const enriched = devices
      .map((dev) => {
        const hist = this.routerService.getDeviceHistory(dev.id);
        const obsInRange = hist.observations.filter((o) => {
          if (filters.from && o.observedAt < filters.from) return false;
          if (filters.to && o.observedAt > filters.to) return false;
          return true;
        });

        const eventsInRange = hist.connectionEvents.filter((e) => {
          if (filters.from && e.occurredAt < filters.from) return false;
          if (filters.to && e.occurredAt > filters.to) return false;
          return true;
        });

        // Compute reliable online session duration ONLY from verified online -> offline/last_seen events (never DHCP lease duration)
        let measurableDurationSeconds: number | null = null;
        const firstOnline = [...eventsInRange]
          .reverse()
          .find((e) => e.newStatus === 'online');
        const subsequentOffline = firstOnline
          ? eventsInRange.find(
              (e) =>
                e.occurredAt > firstOnline.occurredAt &&
                e.newStatus === 'offline'
            )
          : null;

        if (firstOnline && subsequentOffline) {
          measurableDurationSeconds = Math.max(
            0,
            Math.round(
              (Date.parse(subsequentOffline.occurredAt) -
                Date.parse(firstOnline.occurredAt)) /
                1000
            )
          );
        }

        return {
          deviceId: dev.id,
          ipAddress: dev.ip_address,
          macAddress: dev.mac_address,
          hostname: dev.hostname,
          connectionStatus: dev.connection_status,
          firstObserved: dev.first_detected,
          lastObserved: dev.last_seen ?? dev.last_sync,
          onlineObservations: obsInRange.filter(
            (o) => o.connectionStatus === 'online'
          ).length,
          offlineObservations: obsInRange.filter(
            (o) => o.connectionStatus === 'offline'
          ).length,
          measurableSessionDurationSeconds: measurableDurationSeconds,
          detectionSource: dev.source,
        };
      })
      .filter((item) => {
        if (
          filters.status &&
          filters.status !== 'all' &&
          item.connectionStatus !== filters.status
        ) {
          return false;
        }
        if (
          filters.ipAddress &&
          !item.ipAddress.toLowerCase().includes(filters.ipAddress.toLowerCase())
        ) {
          return false;
        }
        if (
          filters.macAddress &&
          !(item.macAddress ?? '')
            .toLowerCase()
            .includes(filters.macAddress.toLowerCase())
        ) {
          return false;
        }
        if (
          filters.hostname &&
          !(item.hostname ?? '')
            .toLowerCase()
            .includes(filters.hostname.toLowerCase())
        ) {
          return false;
        }
        if (filters.from && item.lastObserved < filters.from) return false;
        if (filters.to && item.firstObserved > filters.to) return false;
        if (!q) return true;
        return (
          item.deviceId.toLowerCase().includes(q) ||
          item.ipAddress.toLowerCase().includes(q) ||
          (item.macAddress ?? '').toLowerCase().includes(q) ||
          (item.hostname ?? '').toLowerCase().includes(q)
        );
      });

    const start = (filters.page - 1) * filters.limit;
    return {
      items: enriched.slice(start, start + filters.limit),
      total: enriched.length,
      page: filters.page,
      limit: filters.limit,
    };
  }

  public getConnectionTimeline(options: {
    from?: string;
    to?: string;
    page: number;
    limit: number;
  }) {
    const deviceEvents = this.routerService
      .getRecentConnectionEvents(300)
      .map((e) => ({
        id: e.id,
        eventType: e.eventType,
        deviceId: e.deviceId as string | null,
        ipAddress: e.ipAddress as string | null,
        macAddress: e.macAddress,
        source: e.source,
        summary: `${e.eventType.toUpperCase()} (${e.newStatus}) — ${e.reason}`,
        timestamp: e.occurredAt,
      }));

    const syncTimeline = this.routerService.getRecentSyncLogs(100).map((s, idx) => ({
      id: `sync-${s.completedAt}-${idx}`,
      eventType:
        s.status === 'success'
          ? 'router_sync_completed'
          : s.status === 'failed'
            ? 'router_sync_failed'
            : 'router_sync_skipped',
      deviceId: null,
      ipAddress: null,
      macAddress: null,
      source: `router_sync:${s.syncType}`,
      summary:
        s.status === 'success'
          ? `Router sync completed (${s.devicesDiscovered} devices: ${s.onlineCount} online, ${s.offlineCount} offline, ${s.unknownCount} unknown)`
          : `Router sync ${s.status}${s.errorMessage ? `: ${s.errorMessage}` : ''}`,
      timestamp: s.completedAt,
    }));

    const combined = [...deviceEvents, ...syncTimeline]
      .filter((item) => {
        if (options.from && item.timestamp < options.from) return false;
        if (options.to && item.timestamp > options.to) return false;
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const start = (options.page - 1) * options.limit;
    return {
      items: combined.slice(start, start + options.limit),
      total: combined.length,
      page: options.page,
      limit: options.limit,
    };
  }

  public async getPortalConsentReportSlice(window: DateWindow) {
    const history = await this.portalService.getConsentHistory({
      page: 1,
      limit: 500,
    });
    const inRange = history.items.filter(
      (c) => c.consentTimestamp >= window.from && c.consentTimestamp <= window.to
    );
    return {
      items: inRange,
      total: inRange.length,
      source: history.source,
    };
  }
}
