import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import {
  createRouterAdapterFromConfig,
  resolveIntegrationTypeFromEnv,
} from '../router/adapterFactory.js';
import { StandardRouterAdapter } from '../router/adapters/standardRouterAdapter.js';
import { correlateObservedDevices } from '../router/deviceDetector.js';
import type {
  DeviceConnectionEventRecord,
  DeviceObservationRecord,
  DhcpDiscoveryResult,
  NormalizedNetworkDevice,
  RouterAdapter,
  RouterCapabilities,
  RouterConfigurationPublic,
  RouterConnectionTestResult,
  RouterIntegrationType,
} from '../router/types.js';
import { normalizeIpAddress } from '../router/validators.js';
import type { WiFiGuardSocketHub } from '../sockets/socketServer.js';
import { ConflictError, ValidationError } from '../utils/errors.js';
import { logInfo, logWarn } from '../utils/logger.js';
import { auditService } from './auditService.js';
import { notificationService } from './notificationService.js';
import { securityEventService } from './securityEventService.js';

const DEFAULT_ROUTER_ID = '00000000-0000-4000-8000-000000000001';
const MIN_POLLING_INTERVAL_SECONDS = 15;

export class RouterSyncService {
  private adapter: RouterAdapter;
  private socketHub: WiFiGuardSocketHub | null = null;
  private pollingTimer: NodeJS.Timeout | null = null;
  private isSyncing = false;

  private config: RouterConfigurationPublic;
  private latestLeases: DhcpDiscoveryResult = {
    leases: [],
    warnings: [],
    sourceAvailable: false,
  };
  private devicesById = new Map<string, NormalizedNetworkDevice>();
  private connectionEvents: DeviceConnectionEventRecord[] = [];
  private observationsByDevice = new Map<string, DeviceObservationRecord[]>();
  private syncLogs: Array<{
    syncType: 'manual' | 'scheduled';
    status: 'success' | 'failed' | 'skipped';
    devicesDiscovered: number;
    onlineCount: number;
    offlineCount: number;
    unknownCount: number;
    errorMessage: string | null;
    completedAt: string;
  }> = [];

  constructor(customAdapter?: RouterAdapter) {
    const initialIntegration = resolveIntegrationTypeFromEnv(
      process.env.ROUTER_INTEGRATION_MODE
    );
    const rawHost = process.env.ROUTER_HOST?.trim() || null;
    const validIp = rawHost ? normalizeIpAddress(rawHost) : null;
    const pollingRaw = Number(process.env.ROUTER_SYNC_INTERVAL_SECONDS ?? 60);
    const pollingIntervalSeconds =
      Number.isFinite(pollingRaw) && pollingRaw >= MIN_POLLING_INTERVAL_SECONDS
        ? Math.floor(pollingRaw)
        : 60;

    this.config = {
      id: DEFAULT_ROUTER_ID,
      routerName:
        process.env.ROUTER_NAME?.trim() || 'Authorized Primary Router',
      routerIp: validIp,
      routerBrand: process.env.ROUTER_BRAND?.trim() || 'OpenWrt / Generic',
      routerModel: process.env.ROUTER_MODEL?.trim() || 'Not Specified',
      integrationType: customAdapter
        ? customAdapter.integrationType
        : initialIntegration,
      connectionStatus:
        customAdapter || initialIntegration !== 'not_configured'
          ? 'disconnected'
          : 'not_configured',
      configurationStatus:
        customAdapter || initialIntegration !== 'not_configured'
          ? 'configured'
          : 'not_configured',
      pollingIntervalSeconds,
      lastSuccessfulSync: null,
      lastFailedSync: null,
      lastError: null,
      syncStatus:
        customAdapter || initialIntegration !== 'not_configured'
          ? 'idle'
          : 'not_configured',
      hardwareVerified: false,
    };

    this.adapter =
      customAdapter ??
      createRouterAdapterFromConfig({
        integrationType: this.config.integrationType,
        routerIp: this.config.routerIp,
      });
  }

  public attachSocketHub(hub: WiFiGuardSocketHub) {
    this.socketHub = hub;
  }

  public setAdapterForTests(adapter: RouterAdapter, routerIp = '192.168.1.1') {
    this.adapter = adapter;
    this.config = {
      ...this.config,
      routerIp,
      integrationType: adapter.integrationType,
      configurationStatus:
        adapter.integrationType === 'not_configured'
          ? 'not_configured'
          : 'configured',
      connectionStatus:
        adapter.integrationType === 'not_configured'
          ? 'not_configured'
          : 'disconnected',
      syncStatus:
        adapter.integrationType === 'not_configured'
          ? 'not_configured'
          : 'idle',
      lastError: null,
      lastSuccessfulSync: null,
      lastFailedSync: null,
    };
    this.devicesById.clear();
    this.connectionEvents = [];
    this.observationsByDevice.clear();
    this.latestLeases = { leases: [], warnings: [], sourceAvailable: false };
    this.syncLogs = [];
  }

  public getStaleStatus(): { stale: boolean; staleReason: string | null } {
    if (this.config.integrationType === 'not_configured') {
      return {
        stale: true,
        staleReason: 'Router integration is not configured yet.',
      };
    }
    if (this.config.syncStatus === 'failed' || this.config.connectionStatus === 'disconnected') {
      return {
        stale: true,
        staleReason:
          this.config.lastError ||
          'Router connectivity lost; showing last known device state.',
      };
    }
    if (!this.config.lastSuccessfulSync) {
      return {
        stale: true,
        staleReason: 'Awaiting initial router synchronization.',
      };
    }
    const ageMs = Date.now() - Date.parse(this.config.lastSuccessfulSync);
    const maxFreshMs = Math.max(this.config.pollingIntervalSeconds * 2, 120) * 1000;
    if (ageMs > maxFreshMs) {
      return {
        stale: true,
        staleReason: 'Last successful synchronization exceeded freshness window.',
      };
    }
    return { stale: false, staleReason: null };
  }

  public getDeviceById(deviceId: string): NormalizedNetworkDevice | null {
    return this.devicesById.get(deviceId) ?? null;
  }

  public getDeviceHistory(deviceId: string) {
    return {
      connectionEvents: this.connectionEvents.filter((e) => e.deviceId === deviceId),
      observations: this.observationsByDevice.get(deviceId) ?? [],
      syncLogs: this.syncLogs.slice(0, 20),
    };
  }

  public getRecentConnectionEvents(limit = 25) {
    return this.connectionEvents.slice(0, limit);
  }

  public getRecentSyncLogs(limit = 20) {
    return this.syncLogs.slice(0, limit);
  }

  public getConfiguration(): RouterConfigurationPublic {
    return { ...this.config };
  }

  public updateConfiguration(patch: {
    routerName?: string;
    routerIp?: string | null;
    routerBrand?: string;
    routerModel?: string;
    integrationType?: RouterIntegrationType;
    pollingIntervalSeconds?: number;
  }): RouterConfigurationPublic {
    if (patch.routerIp !== undefined && patch.routerIp !== null) {
      const normalized = normalizeIpAddress(patch.routerIp);
      if (!normalized) {
        throw new ValidationError('Invalid router IP address');
      }
      this.config.routerIp = normalized;
    } else if (patch.routerIp === null) {
      this.config.routerIp = null;
    }

    if (patch.routerName !== undefined) this.config.routerName = patch.routerName;
    if (patch.routerBrand !== undefined) this.config.routerBrand = patch.routerBrand;
    if (patch.routerModel !== undefined) this.config.routerModel = patch.routerModel;
    if (patch.pollingIntervalSeconds !== undefined) {
      this.config.pollingIntervalSeconds = Math.max(
        MIN_POLLING_INTERVAL_SECONDS,
        Math.floor(patch.pollingIntervalSeconds)
      );
    }
    if (patch.integrationType !== undefined) {
      this.config.integrationType = patch.integrationType;
    }

    this.config.configurationStatus =
      this.config.integrationType === 'not_configured'
        ? 'not_configured'
        : 'configured';

    this.adapter = createRouterAdapterFromConfig({
      integrationType: this.config.integrationType,
      routerIp: this.config.routerIp,
    });

    if (this.pollingTimer) {
      this.startPolling();
    }

    return this.getConfiguration();
  }

  public async testConnection(
    actorUserId?: string
  ): Promise<RouterConnectionTestResult> {
    const result = await this.adapter.testConnection();
    this.config.connectionStatus = result.status;
    this.config.hardwareVerified = result.reachable && result.authenticated;
    if (!result.reachable || !result.authenticated) {
      this.config.lastError = result.message;
    } else {
      this.config.lastError = null;
    }

    await auditService.record({
      userId: actorUserId ?? null,
      eventType: 'ROUTER_CONNECTION_TEST',
      actionResult: result.authenticated ? 'success' : 'failure',
      resourceId: this.config.id,
      category: 'Device Connection',
      severity: result.authenticated ? 'info' : 'warning',
      safeMetadata: {
        integrationType: this.config.integrationType,
        status: result.status,
      },
    });

    return result;
  }

  public getCapabilities(): Promise<RouterCapabilities> {
    return this.adapter.getCapabilities();
  }

  public getDhcpLeases(): DhcpDiscoveryResult {
    return {
      leases: [...this.latestLeases.leases],
      warnings: [...this.latestLeases.warnings],
      sourceAvailable: this.latestLeases.sourceAvailable,
    };
  }

  public importStandardDhcpLeases(
    entries: Array<{
      ipAddress?: unknown;
      macAddress?: unknown;
      hostname?: unknown;
      expiresAt?: unknown;
    }>
  ) {
    if (!(this.adapter instanceof StandardRouterAdapter)) {
      throw new ValidationError(
        'Manual DHCP lease import is only available when integrationType is standard_router'
      );
    }
    const parsed = this.adapter.importLeases(entries);
    this.latestLeases = {
      leases: parsed.leases,
      warnings: parsed.warnings,
      sourceAvailable: parsed.leases.length > 0,
    };
    return parsed;
  }

  public getDevices() {
    const devices = Array.from(this.devicesById.values());
    return {
      devices,
      summary: {
        total: devices.length,
        online: devices.filter((d) => d.connection_status === 'online').length,
        offline: devices.filter((d) => d.connection_status === 'offline').length,
        unknown: devices.filter((d) => d.connection_status === 'unknown').length,
      },
      lastSuccessfulSync: this.config.lastSuccessfulSync,
      syncStatus: this.config.syncStatus,
    };
  }

  public getStatusSummary() {
    const summary = this.getDevices().summary;
    return {
      ...this.getConfiguration(),
      summary,
      recentSyncLogs: this.syncLogs.slice(0, 10),
    };
  }

  public async syncNow(
    syncType: 'manual' | 'scheduled' = 'manual',
    actorUserId?: string
  ) {
    if (this.isSyncing) {
      if (syncType === 'manual') {
        throw new ConflictError('A router synchronization job is already running');
      }
      this.syncLogs.unshift({
        syncType,
        status: 'skipped',
        devicesDiscovered: 0,
        onlineCount: 0,
        offlineCount: 0,
        unknownCount: 0,
        errorMessage: 'Skipped overlapping scheduled sync',
        completedAt: new Date().toISOString(),
      });
      return null;
    }

    this.isSyncing = true;
    this.config.syncStatus = 'syncing';
    const syncTimestamp = new Date().toISOString();

    try {
      const conn = await this.adapter.testConnection();
      const wasDisconnected = this.config.connectionStatus === 'disconnected';
      this.config.connectionStatus = conn.status;
      this.config.hardwareVerified = conn.reachable && conn.authenticated;

      if (!conn.reachable || !conn.authenticated) {
        throw new Error(conn.message);
      }

      if (wasDisconnected && this.config.lastFailedSync) {
        this.connectionEvents.unshift({
          id: randomUUID(),
          deviceId: this.config.id,
          routerId: this.config.id,
          eventType: 'online',
          previousStatus: 'offline',
          newStatus: 'online',
          ipAddress: this.config.routerIp ?? '0.0.0.0',
          macAddress: null,
          source: 'router_health',
          reason: 'Router reconnected and passed authentication check',
          occurredAt: syncTimestamp,
        });
      }

      const [leasesResult, clients, arpNeighbors] = await Promise.all([
        this.adapter.getDhcpLeases(),
        this.adapter.getConnectedClients(),
        this.adapter.getArpNeighbors(),
      ]);

      this.latestLeases = leasesResult;

      const normalized = correlateObservedDevices({
        leases: leasesResult.leases,
        connectedClients: clients,
        arpNeighbors,
        previousDevices: this.devicesById,
        syncTimestamp,
        routerId: this.config.id,
        routerName: this.config.routerName,
      });

      const previousCopy = new Map(this.devicesById);
      const nextMap = new Map<string, NormalizedNetworkDevice>();
      let newDiscoveredCount = 0;
      for (const dev of normalized) {
        nextMap.set(dev.id, dev);

        // Store periodic observation snapshot
        const obsList = this.observationsByDevice.get(dev.id) ?? [];
        obsList.unshift({
          id: randomUUID(),
          deviceId: dev.id,
          routerId: this.config.id,
          observedIp: dev.ip_address,
          observedMac: dev.mac_address,
          observedHostname: dev.hostname,
          connectionStatus: dev.connection_status,
          source: dev.source,
          evidence: dev.evidence,
          observedAt: syncTimestamp,
        });
        this.observationsByDevice.set(dev.id, obsList.slice(0, 50));

        // Record actual state transitions separately from periodic observations
        const prev = previousCopy.get(dev.id);
        if (!prev) {
          newDiscoveredCount += 1;
          this.connectionEvents.unshift({
            id: randomUUID(),
            deviceId: dev.id,
            routerId: this.config.id,
            eventType: 'discovered',
            previousStatus: null,
            newStatus: dev.connection_status,
            ipAddress: dev.ip_address,
            macAddress: dev.mac_address,
            source: dev.source,
            reason: dev.evidence.status_reason,
            occurredAt: syncTimestamp,
          });
          this.socketHub?.emitDeviceDiscovered({
            deviceId: dev.id,
            networkId: this.config.id,
            ipAddress: dev.ip_address,
            status: dev.connection_status,
            timestamp: syncTimestamp,
          });
        } else {
          if (prev.ip_address !== dev.ip_address) {
            this.connectionEvents.unshift({
              id: randomUUID(),
              deviceId: dev.id,
              routerId: this.config.id,
              eventType: 'status_changed',
              previousStatus: prev.connection_status,
              newStatus: dev.connection_status,
              ipAddress: dev.ip_address,
              macAddress: dev.mac_address,
              source: dev.source,
              reason: `Device IP changed from ${prev.ip_address} to ${dev.ip_address}`,
              occurredAt: syncTimestamp,
            });
          }
          if (prev.connection_status !== dev.connection_status) {
            const eventType: DeviceConnectionEventRecord['eventType'] =
              dev.connection_status === 'online'
                ? 'online'
                : dev.connection_status === 'offline'
                  ? 'offline'
                  : 'status_changed';
            this.connectionEvents.unshift({
              id: randomUUID(),
              deviceId: dev.id,
              routerId: this.config.id,
              eventType,
              previousStatus: prev.connection_status,
              newStatus: dev.connection_status,
              ipAddress: dev.ip_address,
              macAddress: dev.mac_address,
              source: dev.source,
              reason: dev.evidence.status_reason,
              occurredAt: syncTimestamp,
            });
          }
        }
      }

      if (newDiscoveredCount >= 10) {
        await securityEventService.record({
          category: 'Network Discovery',
          severity: 'MEDIUM',
          sourceComponent: 'routerSyncService',
          description: `${newDiscoveredCount} new devices discovered in a single synchronization cycle.`,
          detectionRule: 'RULE_UNUSUAL_DEVICE_DISCOVERY (>=10 per sync)',
          dedupeKey: `unusual_discovery:${this.config.id}`,
        });
      }

      // Detect removed devices (only on successful sync)
      for (const [prevId, prevDev] of previousCopy.entries()) {
        if (!nextMap.has(prevId)) {
          this.connectionEvents.unshift({
            id: randomUUID(),
            deviceId: prevId,
            routerId: this.config.id,
            eventType: 'removed',
            previousStatus: prevDev.connection_status,
            newStatus: 'offline',
            ipAddress: prevDev.ip_address,
            macAddress: prevDev.mac_address,
            source: prevDev.source,
            reason: 'No longer present in latest router telemetry',
            occurredAt: syncTimestamp,
          });
          this.socketHub?.emitDeviceRemoved({
            deviceId: prevId,
            networkId: this.config.id,
            timestamp: syncTimestamp,
          });
        }
      }

      this.connectionEvents = this.connectionEvents.slice(0, 300);
      this.devicesById = nextMap;

      // Emit verified Socket.IO events ONLY for actual observed status changes
      if (this.socketHub) {
        for (const dev of normalized) {
          const prev = previousCopy.get(dev.id);
          if (!prev || prev.connection_status !== dev.connection_status) {
            if (dev.connection_status === 'online') {
              this.socketHub.emitDeviceOnline({
                deviceId: dev.id,
                networkId: this.config.id,
                timestamp: syncTimestamp,
              });
            } else if (dev.connection_status === 'offline') {
              this.socketHub.emitDeviceOffline({
                deviceId: dev.id,
                networkId: this.config.id,
                timestamp: syncTimestamp,
              });
            }
          }
          this.socketHub.emitDeviceUpdated({
            deviceId: dev.id,
            networkId: this.config.id,
            status: dev.connection_status,
            timestamp: syncTimestamp,
          });
        }
        this.socketHub.emitNetworkStatus({
          database: tryGetSupabaseAdminClient() ? 'connected' : 'not_configured',
          routerIntegration: this.config.integrationType,
          timestamp: syncTimestamp,
        });
        this.socketHub.emitMonitoringStatus({
          routerConnectionStatus: this.config.connectionStatus,
          syncStatus: 'success',
          stale: false,
          lastSuccessfulSync: syncTimestamp,
          timestamp: syncTimestamp,
        });
      }

      this.config.lastSuccessfulSync = syncTimestamp;
      this.config.lastError = null;
      this.config.syncStatus = 'success';

      const counts = {
        total: normalized.length,
        online: normalized.filter((d) => d.connection_status === 'online').length,
        offline: normalized.filter((d) => d.connection_status === 'offline').length,
        unknown: normalized.filter((d) => d.connection_status === 'unknown').length,
      };

      this.syncLogs.unshift({
        syncType,
        status: 'success',
        devicesDiscovered: counts.total,
        onlineCount: counts.online,
        offlineCount: counts.offline,
        unknownCount: counts.unknown,
        errorMessage: null,
        completedAt: syncTimestamp,
      });
      this.syncLogs = this.syncLogs.slice(0, 50);

      await this.persistSyncToSupabase({
        syncType,
        status: 'success',
        devices: normalized,
        counts,
        errorMessage: null,
        startedAt: syncTimestamp,
        completedAt: new Date().toISOString(),
        actorUserId,
      });

      await auditService.record({
        userId: actorUserId ?? null,
        eventType: 'ROUTER_SYNC_COMPLETED',
        actionResult: 'success',
        resourceId: this.config.id,
        category: 'Device Connection',
        severity: 'info',
        safeMetadata: { syncType, ...counts },
      });

      logInfo('router:sync_completed', { syncType, ...counts });
      return this.getDevices();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Router synchronization failed';
      const failedAt = new Date().toISOString();
      this.config.lastFailedSync = failedAt;
      this.config.lastError = msg;
      this.config.syncStatus =
        this.config.integrationType === 'not_configured'
          ? 'not_configured'
          : 'failed';

      this.syncLogs.unshift({
        syncType,
        status: 'failed',
        devicesDiscovered: 0,
        onlineCount: 0,
        offlineCount: 0,
        unknownCount: 0,
        errorMessage: msg,
        completedAt: failedAt,
      });
      this.syncLogs = this.syncLogs.slice(0, 50);

      await this.persistSyncToSupabase({
        syncType,
        status: 'failed',
        devices: [],
        counts: { total: 0, online: 0, offline: 0, unknown: 0 },
        errorMessage: msg,
        startedAt: syncTimestamp,
        completedAt: failedAt,
        actorUserId,
      });

      await auditService.record({
        userId: actorUserId ?? null,
        eventType: 'ROUTER_SYNC_FAILED',
        actionResult: 'failure',
        resourceId: this.config.id,
        category: 'Security Alerts',
        severity: 'warning',
        safeMetadata: { syncType, reason: msg },
      });

      logWarn('router:sync_failed', { syncType, reason: msg });
      await securityEventService.record({
        category: 'Router Health',
        severity: 'HIGH',
        sourceComponent: 'routerSyncService',
        description: `Router synchronization failed (${syncType}): ${msg}`,
        detectionRule: 'RULE_UNEXPECTED_ROUTER_DISCONNECT',
        dedupeKey: `router_sync_fail:${this.config.id}`,
      });
      await notificationService.notify({
        recipientRole: 'admin',
        category: 'router_sync_failed',
        severity: 'HIGH',
        title: 'Router Synchronization Failed',
        message: `Router '${this.config.routerName}' sync failed: ${msg}`,
        dedupeKey: `notif_router_fail:${this.config.id}`,
      });
      this.socketHub?.emitMonitoringStatus({
        routerConnectionStatus: this.config.connectionStatus,
        syncStatus: this.config.syncStatus,
        stale: true,
        lastSuccessfulSync: this.config.lastSuccessfulSync,
        timestamp: failedAt,
      });
      throw err;
    } finally {
      this.isSyncing = false;
    }
  }

  public startPolling() {
    this.stopPolling();
    if (this.config.integrationType === 'not_configured') {
      return;
    }
    const intervalMs = this.config.pollingIntervalSeconds * 1000;
    this.pollingTimer = setInterval(() => {
      void this.syncNow('scheduled').catch(() => {
        // Recorded in lastFailedSync & audit logs
      });
    }, intervalMs);
    this.pollingTimer.unref();
  }

  public stopPolling() {
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  private async persistSyncToSupabase(input: {
    syncType: 'manual' | 'scheduled';
    status: 'success' | 'failed';
    devices: NormalizedNetworkDevice[];
    counts: { total: number; online: number; offline: number; unknown: number };
    errorMessage: string | null;
    startedAt: string;
    completedAt: string;
    actorUserId?: string;
  }) {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase || !input.actorUserId) {
      return;
    }

    try {
      const capabilities = await this.adapter.getCapabilities();
      await supabase.from('routers').upsert(
        {
          id: this.config.id,
          owner_id: input.actorUserId,
          router_name: this.config.routerName,
          router_ip: this.config.routerIp,
          router_brand: this.config.routerBrand,
          router_model: this.config.routerModel,
          integration_type: this.config.integrationType,
          connection_status: this.config.connectionStatus,
          configuration_status: this.config.configurationStatus,
          polling_interval_seconds: this.config.pollingIntervalSeconds,
          last_successful_sync: this.config.lastSuccessfulSync,
          last_failed_sync: this.config.lastFailedSync,
          last_error: this.config.lastError,
          capabilities,
          updated_at: input.completedAt,
        },
        { onConflict: 'id' }
      );

      for (const dev of input.devices) {
        const { data: upserted } = await supabase
          .from('network_devices')
          .upsert(
            {
              router_id: this.config.id,
              device_key: dev.id,
              ip_address: dev.ip_address,
              mac_address: dev.mac_address,
              hostname: dev.hostname,
              connection_status: dev.connection_status,
              source: dev.source,
              dhcp_lease_present: dev.evidence.dhcp_lease_present,
              dhcp_lease_status: dev.evidence.dhcp_lease_status,
              router_client_connected: dev.evidence.router_client_connected,
              arp_recently_observed: dev.evidence.arp_recently_observed,
              first_detected_at: dev.first_detected,
              last_seen_at: dev.last_seen,
              last_sync_at: dev.last_sync,
            },
            { onConflict: 'router_id,device_key' }
          )
          .select('id')
          .maybeSingle();

        if (upserted?.id) {
          await supabase.from('device_observations').insert({
            router_id: this.config.id,
            device_id: upserted.id,
            observed_ip: dev.ip_address,
            observed_mac: dev.mac_address,
            observed_hostname: dev.hostname,
            connection_status: dev.connection_status,
            source: dev.source,
            evidence: dev.evidence,
            observed_at: dev.last_sync,
          });
        }
      }

      await supabase.from('router_sync_logs').insert({
        router_id: this.config.id,
        triggered_by_user_id: input.actorUserId,
        sync_type: input.syncType,
        status: input.status,
        devices_discovered: input.counts.total,
        online_count: input.counts.online,
        offline_count: input.counts.offline,
        unknown_count: input.counts.unknown,
        error_message: input.errorMessage,
        started_at: input.startedAt,
        completed_at: input.completedAt,
      });
    } catch (err) {
      logWarn('router:supabase_persist_failed', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
    }
  }
}

export const routerSyncService = new RouterSyncService();
