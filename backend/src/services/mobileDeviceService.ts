import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { AuthenticatedUser } from '../types/index.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { auditService } from './auditService.js';
import { notificationService } from './notificationService.js';
import { securityEventService } from './securityEventService.js';

export type MobileRegistrationStatus = 'active' | 'deregistered';
export type MobileChargingStatus =
  | 'charging'
  | 'discharging'
  | 'full'
  | 'not_charging'
  | 'unknown';
export type MobileNetworkStatus = 'connected' | 'disconnected' | 'unknown';
export type MobileConnectionType =
  | 'wifi'
  | 'cellular'
  | 'ethernet'
  | 'none'
  | 'unknown';
export type MobileSyncStatus = 'pending' | 'success' | 'failed';

export interface MobileDeviceTelemetryInput {
  batteryLevel?: number | null;
  chargingStatus?: MobileChargingStatus | null;
  batteryHealth?: string | null;
  availableStorage?: number | null;
  totalStorage?: number | null;
  networkStatus?: MobileNetworkStatus | null;
  connectionType?: MobileConnectionType | null;
  internetAvailable?: boolean | null;
}

export interface RegisteredMobileDevice {
  id: string;
  userId: string;
  registrationId: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  sdkVersion: number | null;
  appVersion: string;
  registrationStatus: MobileRegistrationStatus;
  batteryLevel: number | null;
  chargingStatus: MobileChargingStatus | null;
  batteryHealth: string | null;
  availableStorage: number | null;
  totalStorage: number | null;
  usedStorage: number | null;
  storageUsagePercent: number | null;
  networkStatus: MobileNetworkStatus | null;
  connectionType: MobileConnectionType | null;
  internetAvailable: boolean | null;
  syncStatus: MobileSyncStatus;
  lastSyncAt: string | null;
  registeredAt: string;
  deregisteredAt: string | null;
  createdAt: string;
  updatedAt: string;
  persistenceMode: 'supabase' | 'memory';
}

export interface MobileHistoryEntry {
  id: string;
  mobileDeviceId: string;
  userId: string;
  registrationId: string;
  eventType:
    | 'registered'
    | 'status_updated'
    | 'synced'
    | 'deregistered'
    | 'duplicate_blocked'
    | 'ownership_denied';
  manufacturer: string | null;
  model: string | null;
  androidVersion: string | null;
  appVersion: string | null;
  batteryLevel: number | null;
  chargingStatus: MobileChargingStatus | null;
  availableStorage: number | null;
  totalStorage: number | null;
  networkStatus: MobileNetworkStatus | null;
  connectionType: MobileConnectionType | null;
  syncStatus: MobileSyncStatus | null;
  details: Record<string, unknown>;
  recordedAt: string;
}

export interface RegisterMobileDeviceInput {
  registrationId: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  sdkVersion?: number | null;
  appVersion: string;
  userApproved: boolean;
  telemetry?: MobileDeviceTelemetryInput;
}

function computeStorageMetrics(
  availableStorage: number | null,
  totalStorage: number | null
): { usedStorage: number | null; storageUsagePercent: number | null } {
  if (availableStorage === null || totalStorage === null) {
    return { usedStorage: null, storageUsagePercent: null };
  }
  if (availableStorage > totalStorage) {
    throw new ValidationError(
      'availableStorage cannot exceed totalStorage'
    );
  }
  const usedStorage = totalStorage - availableStorage;
  const storageUsagePercent =
    totalStorage > 0
      ? Math.round((usedStorage / totalStorage) * 10000) / 100
      : null;
  return { usedStorage, storageUsagePercent };
}

export class MobileDeviceService {
  private readonly devicesByRegistrationId = new Map<
    string,
    RegisteredMobileDevice
  >();
  private readonly history: MobileHistoryEntry[] = [];

  private async persistDeviceToSupabase(
    device: RegisteredMobileDevice
  ): Promise<void> {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;

    await supabase.from('registered_mobile_devices').upsert(
      {
        id: device.id,
        user_id: device.userId,
        registration_id: device.registrationId,
        manufacturer: device.manufacturer,
        model: device.model,
        android_version: device.androidVersion,
        sdk_version: device.sdkVersion,
        app_version: device.appVersion,
        registration_status: device.registrationStatus,
        battery_level: device.batteryLevel,
        charging_status: device.chargingStatus,
        battery_health: device.batteryHealth,
        available_storage: device.availableStorage,
        total_storage: device.totalStorage,
        used_storage: device.usedStorage,
        storage_usage_percent: device.storageUsagePercent,
        network_status: device.networkStatus,
        connection_type: device.connectionType,
        internet_available: device.internetAvailable,
        sync_status: device.syncStatus,
        last_sync_at: device.lastSyncAt,
        registered_at: device.registeredAt,
        deregistered_at: device.deregisteredAt,
        created_at: device.createdAt,
        updated_at: device.updatedAt,
      },
      { onConflict: 'registration_id' }
    );
  }

  private async appendHistory(entry: MobileHistoryEntry): Promise<void> {
    this.history.unshift(entry);
    if (this.history.length > 500) {
      this.history.length = 500;
    }

    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;

    await supabase.from('mobile_device_history').insert({
      id: entry.id,
      mobile_device_id: entry.mobileDeviceId,
      user_id: entry.userId,
      registration_id: entry.registrationId,
      event_type: entry.eventType,
      manufacturer: entry.manufacturer,
      model: entry.model,
      android_version: entry.androidVersion,
      app_version: entry.appVersion,
      battery_level: entry.batteryLevel,
      charging_status: entry.chargingStatus,
      available_storage: entry.availableStorage,
      total_storage: entry.totalStorage,
      network_status: entry.networkStatus,
      connection_type: entry.connectionType,
      sync_status: entry.syncStatus,
      details: entry.details,
      recorded_at: entry.recordedAt,
    });
  }

  private async recordOwnershipDenial(
    actor: AuthenticatedUser,
    targetDevice: RegisteredMobileDevice,
    action: string
  ): Promise<never> {
    await auditService.record({
      userId: actor.id,
      eventType: 'MOBILE_OWNERSHIP_DENIED',
      actionResult: 'denied',
      resourceId: targetDevice.registrationId,
      category: 'Security Alerts',
      severity: 'warning',
      safeMetadata: {
        action,
        ownerUserId: targetDevice.userId,
      },
    });

    await securityEventService.record({
      category: 'Authorization',
      severity: 'MEDIUM',
      sourceComponent: 'mobileDeviceService',
      relatedUserId: actor.id,
      description: `User ${actor.email ?? actor.id} attempted unauthorized ${action} on another user's mobile device registration.`,
      detectionRule: 'RULE_MOBILE_DEVICE_OWNERSHIP_VIOLATION',
      dedupeKey: `mobile_owner:${actor.id}:${targetDevice.registrationId}:${action}`,
    });

    await notificationService.notify({
      recipientRole: 'admin',
      category: 'unauthorized_api_access',
      severity: 'MEDIUM',
      title: 'Unauthorized Mobile Device Access Attempt',
      message: `Cross-user access blocked on registration ${targetDevice.registrationId} during ${action}.`,
      dedupeKey: `notif_mobile_owner:${actor.id}:${targetDevice.registrationId}`,
    });

    throw new ForbiddenError(
      'You are not authorized to access or modify another user’s registered device'
    );
  }

  private async resolveOwnedDevice(
    actor: AuthenticatedUser,
    registrationId?: string,
    options: { allowAdminRead?: boolean; targetUserId?: string; action: string } = {
      action: 'read',
    }
  ): Promise<RegisteredMobileDevice> {
    if (options.targetUserId && options.targetUserId !== actor.id) {
      if (!(options.allowAdminRead && actor.role === 'admin')) {
        await auditService.record({
          userId: actor.id,
          eventType: 'MOBILE_OWNERSHIP_DENIED',
          actionResult: 'denied',
          resourceId: options.targetUserId,
          category: 'Security Alerts',
          severity: 'warning',
          safeMetadata: { action: options.action },
        });
        throw new ForbiddenError(
          'You are not authorized to inspect another user’s registered devices'
        );
      }
    }

    if (registrationId) {
      const found = this.devicesByRegistrationId.get(registrationId);
      if (!found) {
        throw new NotFoundError('Registered mobile device not found');
      }
      if (
        found.userId !== actor.id &&
        !(options.allowAdminRead && actor.role === 'admin')
      ) {
        await this.recordOwnershipDenial(actor, found, options.action);
      }
      return found;
    }

    const scopeUserId =
      options.allowAdminRead && actor.role === 'admin' && options.targetUserId
        ? options.targetUserId
        : actor.id;

    const activeForUser = Array.from(
      this.devicesByRegistrationId.values()
    ).find(
      (d) =>
        d.userId === scopeUserId && d.registrationStatus === 'active'
    );

    if (!activeForUser) {
      throw new NotFoundError('No active registered mobile device found for user');
    }

    return activeForUser;
  }

  public async registerDevice(
    actor: AuthenticatedUser,
    input: RegisterMobileDeviceInput
  ): Promise<RegisteredMobileDevice> {
    if (!input.userApproved) {
      throw new ValidationError(
        'Explicit authenticated user approval is required before device registration'
      );
    }

    const existingByRegId = this.devicesByRegistrationId.get(
      input.registrationId
    );
    if (existingByRegId) {
      if (existingByRegId.userId !== actor.id) {
        await this.recordOwnershipDenial(
          actor,
          existingByRegId,
          'register_existing_id'
        );
      }
      if (existingByRegId.registrationStatus === 'active') {
        await this.appendHistory({
          id: randomUUID(),
          mobileDeviceId: existingByRegId.id,
          userId: actor.id,
          registrationId: existingByRegId.registrationId,
          eventType: 'duplicate_blocked',
          manufacturer: input.manufacturer,
          model: input.model,
          androidVersion: input.androidVersion,
          appVersion: input.appVersion,
          batteryLevel: existingByRegId.batteryLevel,
          chargingStatus: existingByRegId.chargingStatus,
          availableStorage: existingByRegId.availableStorage,
          totalStorage: existingByRegId.totalStorage,
          networkStatus: existingByRegId.networkStatus,
          connectionType: existingByRegId.connectionType,
          syncStatus: existingByRegId.syncStatus,
          details: { reason: 'duplicate_registration_id' },
          recordedAt: new Date().toISOString(),
        });
        await auditService.record({
          userId: actor.id,
          eventType: 'MOBILE_DEVICE_DUPLICATE_BLOCKED',
          actionResult: 'denied',
          resourceId: existingByRegId.registrationId,
          category: 'Device Connection',
          severity: 'warning',
        });
        throw new ConflictError(
          'This device registrationId is already registered and active'
        );
      }
    }

    // Prevent duplicate active registration for same user + manufacturer + model
    const duplicateModel = Array.from(
      this.devicesByRegistrationId.values()
    ).find(
      (d) =>
        d.userId === actor.id &&
        d.registrationStatus === 'active' &&
        d.manufacturer.toLowerCase() === input.manufacturer.toLowerCase() &&
        d.model.toLowerCase() === input.model.toLowerCase()
    );

    if (duplicateModel) {
      await auditService.record({
        userId: actor.id,
        eventType: 'MOBILE_DEVICE_DUPLICATE_BLOCKED',
        actionResult: 'denied',
        resourceId: duplicateModel.registrationId,
        category: 'Device Connection',
        severity: 'warning',
        safeMetadata: {
          manufacturer: input.manufacturer,
          model: input.model,
        },
      });
      throw new ConflictError(
        'An active registration already exists for this device model. Deregister the existing registration before creating a new one.',
        { existingRegistrationId: duplicateModel.registrationId }
      );
    }

    const availableStorage = input.telemetry?.availableStorage ?? null;
    const totalStorage = input.telemetry?.totalStorage ?? null;
    const { usedStorage, storageUsagePercent } = computeStorageMetrics(
      availableStorage,
      totalStorage
    );

    const now = new Date().toISOString();
    const persistenceMode = tryGetSupabaseAdminClient()
      ? 'supabase'
      : 'memory';

    const device: RegisteredMobileDevice = {
      id: existingByRegId?.id ?? randomUUID(),
      userId: actor.id,
      registrationId: input.registrationId,
      manufacturer: input.manufacturer,
      model: input.model,
      androidVersion: input.androidVersion,
      sdkVersion: input.sdkVersion ?? null,
      appVersion: input.appVersion,
      registrationStatus: 'active',
      batteryLevel: input.telemetry?.batteryLevel ?? null,
      chargingStatus: input.telemetry?.chargingStatus ?? null,
      batteryHealth: input.telemetry?.batteryHealth ?? null,
      availableStorage,
      totalStorage,
      usedStorage,
      storageUsagePercent,
      networkStatus: input.telemetry?.networkStatus ?? null,
      connectionType: input.telemetry?.connectionType ?? null,
      internetAvailable: input.telemetry?.internetAvailable ?? null,
      syncStatus: input.telemetry ? 'success' : 'pending',
      lastSyncAt: input.telemetry ? now : null,
      registeredAt: now,
      deregisteredAt: null,
      createdAt: existingByRegId?.createdAt ?? now,
      updatedAt: now,
      persistenceMode,
    };

    this.devicesByRegistrationId.set(device.registrationId, device);
    await this.persistDeviceToSupabase(device);

    await this.appendHistory({
      id: randomUUID(),
      mobileDeviceId: device.id,
      userId: actor.id,
      registrationId: device.registrationId,
      eventType: 'registered',
      manufacturer: device.manufacturer,
      model: device.model,
      androidVersion: device.androidVersion,
      appVersion: device.appVersion,
      batteryLevel: device.batteryLevel,
      chargingStatus: device.chargingStatus,
      availableStorage: device.availableStorage,
      totalStorage: device.totalStorage,
      networkStatus: device.networkStatus,
      connectionType: device.connectionType,
      syncStatus: device.syncStatus,
      details: { userApproved: true },
      recordedAt: now,
    });

    await auditService.record({
      userId: actor.id,
      eventType: 'MOBILE_DEVICE_REGISTERED',
      actionResult: 'success',
      resourceId: device.registrationId,
      category: 'Device Connection',
      severity: 'info',
      safeMetadata: {
        manufacturer: device.manufacturer,
        model: device.model,
        androidVersion: device.androidVersion,
        appVersion: device.appVersion,
      },
    });

    return device;
  }

  public async getDeviceOverview(
    actor: AuthenticatedUser,
    query: { registrationId?: string; userId?: string } = {}
  ): Promise<{
    device: RegisteredMobileDevice | null;
    devices: RegisteredMobileDevice[];
  }> {
    if (query.userId && query.userId !== actor.id && actor.role !== 'admin') {
      await auditService.record({
        userId: actor.id,
        eventType: 'MOBILE_OWNERSHIP_DENIED',
        actionResult: 'denied',
        resourceId: query.userId,
        category: 'Security Alerts',
        severity: 'warning',
      });
      throw new ForbiddenError(
        'You are not authorized to access another user’s registered devices'
      );
    }

    if (query.registrationId) {
      const target = await this.resolveOwnedDevice(actor, query.registrationId, {
        allowAdminRead: true,
        targetUserId: query.userId,
        action: 'read_device',
      });
      return { device: target, devices: [target] };
    }

    const scopeUserId =
      actor.role === 'admin' && query.userId ? query.userId : actor.id;

    const devices = Array.from(this.devicesByRegistrationId.values())
      .filter((d) => d.userId === scopeUserId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const active =
      devices.find((d) => d.registrationStatus === 'active') ?? null;

    return { device: active, devices };
  }

  public async getDeviceStatus(
    actor: AuthenticatedUser,
    registrationId?: string
  ): Promise<RegisteredMobileDevice> {
    return this.resolveOwnedDevice(actor, registrationId, {
      allowAdminRead: true,
      action: 'read_status',
    });
  }

  public async updateDeviceStatus(
    actor: AuthenticatedUser,
    input: MobileDeviceTelemetryInput & {
      registrationId?: string;
      androidVersion?: string;
      sdkVersion?: number | null;
      appVersion?: string;
    }
  ): Promise<RegisteredMobileDevice> {
    const existing = await this.resolveOwnedDevice(actor, input.registrationId, {
      allowAdminRead: false,
      action: 'update_status',
    });

    if (existing.registrationStatus !== 'active') {
      throw new ConflictError(
        'Cannot update status for a deregistered device. Re-register first.'
      );
    }

    const availableStorage =
      input.availableStorage !== undefined
        ? input.availableStorage
        : existing.availableStorage;
    const totalStorage =
      input.totalStorage !== undefined
        ? input.totalStorage
        : existing.totalStorage;
    const { usedStorage, storageUsagePercent } = computeStorageMetrics(
      availableStorage,
      totalStorage
    );

    const now = new Date().toISOString();
    const updated: RegisteredMobileDevice = {
      ...existing,
      androidVersion: input.androidVersion ?? existing.androidVersion,
      sdkVersion:
        input.sdkVersion !== undefined ? input.sdkVersion : existing.sdkVersion,
      appVersion: input.appVersion ?? existing.appVersion,
      batteryLevel:
        input.batteryLevel !== undefined
          ? input.batteryLevel
          : existing.batteryLevel,
      chargingStatus:
        input.chargingStatus !== undefined
          ? input.chargingStatus
          : existing.chargingStatus,
      batteryHealth:
        input.batteryHealth !== undefined
          ? input.batteryHealth
          : existing.batteryHealth,
      availableStorage,
      totalStorage,
      usedStorage,
      storageUsagePercent,
      networkStatus:
        input.networkStatus !== undefined
          ? input.networkStatus
          : existing.networkStatus,
      connectionType:
        input.connectionType !== undefined
          ? input.connectionType
          : existing.connectionType,
      internetAvailable:
        input.internetAvailable !== undefined
          ? input.internetAvailable
          : existing.internetAvailable,
      updatedAt: now,
    };

    this.devicesByRegistrationId.set(updated.registrationId, updated);
    await this.persistDeviceToSupabase(updated);

    await this.appendHistory({
      id: randomUUID(),
      mobileDeviceId: updated.id,
      userId: actor.id,
      registrationId: updated.registrationId,
      eventType: 'status_updated',
      manufacturer: updated.manufacturer,
      model: updated.model,
      androidVersion: updated.androidVersion,
      appVersion: updated.appVersion,
      batteryLevel: updated.batteryLevel,
      chargingStatus: updated.chargingStatus,
      availableStorage: updated.availableStorage,
      totalStorage: updated.totalStorage,
      networkStatus: updated.networkStatus,
      connectionType: updated.connectionType,
      syncStatus: updated.syncStatus,
      details: {},
      recordedAt: now,
    });

    await auditService.record({
      userId: actor.id,
      eventType: 'MOBILE_DEVICE_STATUS_UPDATED',
      actionResult: 'success',
      resourceId: updated.registrationId,
      category: 'Device Connection',
      severity: 'info',
    });

    return updated;
  }

  public async syncDevice(
    actor: AuthenticatedUser,
    input: MobileDeviceTelemetryInput & {
      registrationId?: string;
      androidVersion?: string;
      sdkVersion?: number | null;
      appVersion?: string;
      syncTrigger?: 'manual' | 'background';
    }
  ): Promise<{
    device: RegisteredMobileDevice;
    syncedAt: string;
    syncStatus: 'success';
  }> {
    const existing = await this.resolveOwnedDevice(actor, input.registrationId, {
      allowAdminRead: false,
      action: 'sync_device',
    });

    if (existing.registrationStatus !== 'active') {
      throw new ConflictError(
        'Cannot synchronize a deregistered mobile device'
      );
    }

    const availableStorage =
      input.availableStorage !== undefined
        ? input.availableStorage
        : existing.availableStorage;
    const totalStorage =
      input.totalStorage !== undefined
        ? input.totalStorage
        : existing.totalStorage;
    const { usedStorage, storageUsagePercent } = computeStorageMetrics(
      availableStorage,
      totalStorage
    );

    const now = new Date().toISOString();
    const synced: RegisteredMobileDevice = {
      ...existing,
      androidVersion: input.androidVersion ?? existing.androidVersion,
      sdkVersion:
        input.sdkVersion !== undefined ? input.sdkVersion : existing.sdkVersion,
      appVersion: input.appVersion ?? existing.appVersion,
      batteryLevel:
        input.batteryLevel !== undefined
          ? input.batteryLevel
          : existing.batteryLevel,
      chargingStatus:
        input.chargingStatus !== undefined
          ? input.chargingStatus
          : existing.chargingStatus,
      batteryHealth:
        input.batteryHealth !== undefined
          ? input.batteryHealth
          : existing.batteryHealth,
      availableStorage,
      totalStorage,
      usedStorage,
      storageUsagePercent,
      networkStatus:
        input.networkStatus !== undefined
          ? input.networkStatus
          : existing.networkStatus,
      connectionType:
        input.connectionType !== undefined
          ? input.connectionType
          : existing.connectionType,
      internetAvailable:
        input.internetAvailable !== undefined
          ? input.internetAvailable
          : existing.internetAvailable,
      syncStatus: 'success',
      lastSyncAt: now,
      updatedAt: now,
    };

    this.devicesByRegistrationId.set(synced.registrationId, synced);
    await this.persistDeviceToSupabase(synced);

    await this.appendHistory({
      id: randomUUID(),
      mobileDeviceId: synced.id,
      userId: actor.id,
      registrationId: synced.registrationId,
      eventType: 'synced',
      manufacturer: synced.manufacturer,
      model: synced.model,
      androidVersion: synced.androidVersion,
      appVersion: synced.appVersion,
      batteryLevel: synced.batteryLevel,
      chargingStatus: synced.chargingStatus,
      availableStorage: synced.availableStorage,
      totalStorage: synced.totalStorage,
      networkStatus: synced.networkStatus,
      connectionType: synced.connectionType,
      syncStatus: 'success',
      details: { trigger: input.syncTrigger ?? 'manual' },
      recordedAt: now,
    });

    await auditService.record({
      userId: actor.id,
      eventType: 'MOBILE_DEVICE_SYNCED',
      actionResult: 'success',
      resourceId: synced.registrationId,
      category: 'Device Connection',
      severity: 'info',
      safeMetadata: {
        trigger: input.syncTrigger ?? 'manual',
        networkStatus: synced.networkStatus,
        connectionType: synced.connectionType,
      },
    });

    return {
      device: synced,
      syncedAt: now,
      syncStatus: 'success',
    };
  }

  public async deregisterDevice(
    actor: AuthenticatedUser,
    registrationId?: string
  ): Promise<RegisteredMobileDevice> {
    const existing = await this.resolveOwnedDevice(actor, registrationId, {
      allowAdminRead: false,
      action: 'deregister_device',
    });

    if (existing.registrationStatus === 'deregistered') {
      throw new ConflictError('Device registration is already deregistered');
    }

    const now = new Date().toISOString();
    const deregistered: RegisteredMobileDevice = {
      ...existing,
      registrationStatus: 'deregistered',
      deregisteredAt: now,
      updatedAt: now,
    };

    this.devicesByRegistrationId.set(deregistered.registrationId, deregistered);
    await this.persistDeviceToSupabase(deregistered);

    await this.appendHistory({
      id: randomUUID(),
      mobileDeviceId: deregistered.id,
      userId: actor.id,
      registrationId: deregistered.registrationId,
      eventType: 'deregistered',
      manufacturer: deregistered.manufacturer,
      model: deregistered.model,
      androidVersion: deregistered.androidVersion,
      appVersion: deregistered.appVersion,
      batteryLevel: deregistered.batteryLevel,
      chargingStatus: deregistered.chargingStatus,
      availableStorage: deregistered.availableStorage,
      totalStorage: deregistered.totalStorage,
      networkStatus: deregistered.networkStatus,
      connectionType: deregistered.connectionType,
      syncStatus: deregistered.syncStatus,
      details: {},
      recordedAt: now,
    });

    await auditService.record({
      userId: actor.id,
      eventType: 'MOBILE_DEVICE_DEREGISTERED',
      actionResult: 'success',
      resourceId: deregistered.registrationId,
      category: 'Device Connection',
      severity: 'info',
    });

    return deregistered;
  }

  public async getDeviceHistory(
    actor: AuthenticatedUser,
    query: { registrationId?: string; userId?: string; limit?: number } = {}
  ): Promise<MobileHistoryEntry[]> {
    if (query.userId && query.userId !== actor.id && actor.role !== 'admin') {
      await auditService.record({
        userId: actor.id,
        eventType: 'MOBILE_OWNERSHIP_DENIED',
        actionResult: 'denied',
        resourceId: query.userId,
        category: 'Security Alerts',
        severity: 'warning',
      });
      throw new ForbiddenError(
        'You are not authorized to inspect another user’s device history'
      );
    }

    if (query.registrationId) {
      await this.resolveOwnedDevice(actor, query.registrationId, {
        allowAdminRead: true,
        targetUserId: query.userId,
        action: 'read_history',
      });
    }

    const scopeUserId =
      actor.role === 'admin' && query.userId ? query.userId : actor.id;
    const limit = query.limit ?? 50;

    return this.history
      .filter((item) => {
        if (item.userId !== scopeUserId) return false;
        if (query.registrationId && item.registrationId !== query.registrationId) {
          return false;
        }
        return true;
      })
      .slice(0, limit);
  }
}

export const mobileDeviceService = new MobileDeviceService();
