import { isSupabaseServerConfigured } from '../config/env.js';
import type { NormalizedNetworkDevice } from '../router/types.js';
import { NotFoundError } from '../utils/errors.js';
import type { PortalService } from './portalService.js';
import type { RouterSyncService } from './routerSyncService.js';

export interface MonitoringDevicesQuery {
  page: number;
  limit: number;
  search?: string;
  status: 'all' | 'online' | 'offline' | 'unknown';
  routerId?: string;
  sortBy: 'last_seen' | 'first_detected';
  sortOrder: 'asc' | 'desc';
}

export class MonitoringService {
  private readonly routerService: RouterSyncService;
  private readonly portalService?: PortalService;

  constructor(routerService: RouterSyncService, portalService?: PortalService) {
    this.routerService = routerService;
    this.portalService = portalService;
  }

  public getOverview() {
    const routerStatus = this.routerService.getStatusSummary();
    const staleInfo = this.routerService.getStaleStatus();
    const recentEvents = this.routerService.getRecentConnectionEvents(10);

    // Count active network sessions strictly from confirmed online devices + active leases (never expired DHCP leases)
    const devices = this.routerService.getDevices().devices;
    const activeNetworkSessions = devices.filter(
      (d) =>
        d.connection_status === 'online' ||
        (d.evidence.dhcp_lease_status === 'active' &&
          d.connection_status !== 'offline')
    ).length;

    return {
      summary: {
        totalDiscoveredDevices: routerStatus.summary.total,
        onlineDevices: routerStatus.summary.online,
        offlineDevices: routerStatus.summary.offline,
        unknownDevices: routerStatus.summary.unknown,
        activeNetworkSessions,
      },
      router: {
        id: routerStatus.id,
        routerName: routerStatus.routerName,
        routerIp: routerStatus.routerIp,
        integrationType: routerStatus.integrationType,
        connectionStatus: routerStatus.connectionStatus,
        syncStatus: routerStatus.syncStatus,
        lastSuccessfulSync: routerStatus.lastSuccessfulSync,
        lastFailedSync: routerStatus.lastFailedSync,
        lastError: routerStatus.lastError,
      },
      stale: staleInfo.stale,
      staleReason: staleInfo.staleReason,
      recentEvents,
      recentSyncLogs: this.routerService.getRecentSyncLogs(10),
    };
  }

  public listDevices(query: MonitoringDevicesQuery) {
    const all = this.routerService.getDevices().devices;
    const staleInfo = this.routerService.getStaleStatus();
    const searchTerm = query.search?.trim().toLowerCase() ?? '';

    const filtered = all.filter((dev) => {
      if (query.status !== 'all' && dev.connection_status !== query.status) {
        return false;
      }
      if (query.routerId && dev.router_id !== query.routerId) {
        return false;
      }
      if (!searchTerm) return true;
      return (
        dev.ip_address.toLowerCase().includes(searchTerm) ||
        (dev.mac_address ?? '').toLowerCase().includes(searchTerm) ||
        (dev.hostname ?? '').toLowerCase().includes(searchTerm) ||
        (dev.device_name ?? '').toLowerCase().includes(searchTerm)
      );
    });

    const sorted = [...filtered].sort((a: NormalizedNetworkDevice, b: NormalizedNetworkDevice) => {
      const valA =
        query.sortBy === 'first_detected'
          ? a.first_detected
          : (a.last_seen ?? a.last_sync);
      const valB =
        query.sortBy === 'first_detected'
          ? b.first_detected
          : (b.last_seen ?? b.last_sync);
      const cmp = valA.localeCompare(valB);
      return query.sortOrder === 'asc' ? cmp : -cmp;
    });

    const start = (query.page - 1) * query.limit;
    const items = sorted.slice(start, start + query.limit);

    return {
      items,
      total: sorted.length,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(sorted.length / query.limit)),
      stale: staleInfo.stale,
      staleReason: staleInfo.staleReason,
      lastSuccessfulSync: this.routerService.getConfiguration().lastSuccessfulSync,
    };
  }

  public getDeviceById(deviceId: string) {
    const device = this.routerService.getDeviceById(deviceId);
    if (!device) {
      throw new NotFoundError('Monitored device not found');
    }
    const history = this.routerService.getDeviceHistory(deviceId);
    const staleInfo = this.routerService.getStaleStatus();

    return {
      device,
      observations: history.observations.slice(0, 20),
      connectionEvents: history.connectionEvents.slice(0, 20),
      stale: staleInfo.stale,
      staleReason: staleInfo.staleReason,
    };
  }

  public getDeviceHistory(
    deviceId: string,
    options: { page: number; limit: number }
  ) {
    const device = this.routerService.getDeviceById(deviceId);
    if (!device) {
      throw new NotFoundError('Monitored device not found');
    }
    const history = this.routerService.getDeviceHistory(deviceId);
    const start = (options.page - 1) * options.limit;

    return {
      deviceId,
      firstDetected: device.first_detected,
      lastSeen: device.last_seen,
      connectionEvents: history.connectionEvents.slice(start, start + options.limit),
      totalConnectionEvents: history.connectionEvents.length,
      observations: history.observations.slice(start, start + options.limit),
      totalObservations: history.observations.length,
      syncLogs: history.syncLogs,
    };
  }

  public getStatus() {
    const cfg = this.routerService.getConfiguration();
    const staleInfo = this.routerService.getStaleStatus();
    return {
      monitoringService: 'healthy',
      databaseConfigured: isSupabaseServerConfigured(),
      routerIntegration: cfg.integrationType,
      routerConnectionStatus: cfg.connectionStatus,
      routerAvailable: cfg.connectionStatus === 'connected',
      syncStatus: cfg.syncStatus,
      pollingIntervalSeconds: cfg.pollingIntervalSeconds,
      lastSuccessfulSync: cfg.lastSuccessfulSync,
      lastFailedSync: cfg.lastFailedSync,
      lastError: cfg.lastError,
      stale: staleInfo.stale,
      staleReason: staleInfo.staleReason,
      openndsConfigured: Boolean(process.env.OPENNDS_FAS_KEY?.trim()),
      portalPolicyVersion: this.portalService?.getPolicies().policyVersion ?? null,
      checkedAt: new Date().toISOString(),
    };
  }

  public getStatistics() {
    const devices = this.routerService.getDevices().devices;
    const syncLogs = this.routerService.getRecentSyncLogs(50);

    const bySource = {
      router: devices.filter((d) => d.source === 'router').length,
      combined: devices.filter((d) => d.source === 'combined').length,
      dhcp_only: devices.filter((d) => d.source === 'dhcp_only').length,
      arp_neighbor: devices.filter((d) => d.source === 'arp_neighbor').length,
    };

    const byStatus = {
      online: devices.filter((d) => d.connection_status === 'online').length,
      offline: devices.filter((d) => d.connection_status === 'offline').length,
      unknown: devices.filter((d) => d.connection_status === 'unknown').length,
    };

    return {
      totalDevices: devices.length,
      byStatus,
      bySource,
      syncSummary: {
        totalRuns: syncLogs.length,
        successfulRuns: syncLogs.filter((l) => l.status === 'success').length,
        failedRuns: syncLogs.filter((l) => l.status === 'failed').length,
        skippedRuns: syncLogs.filter((l) => l.status === 'skipped').length,
      },
      stale: this.routerService.getStaleStatus().stale,
      generatedAt: new Date().toISOString(),
    };
  }
}
