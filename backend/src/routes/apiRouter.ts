import { Router } from 'express';
import { isSupabaseServerConfigured } from '../config/env.js';
import { createAnalyticsController } from '../controllers/analyticsController.js';
import { createAuthController } from '../controllers/authController.js';
import { devicesController } from '../controllers/devicesController.js';
import { logsController } from '../controllers/logsController.js';
import { createMonitoringController } from '../controllers/monitoringController.js';
import { createMobileController } from '../controllers/mobileController.js';
import { networkController } from '../controllers/networkController.js';
import { createNotificationsController } from '../controllers/notificationsController.js';
import { createPairingController } from '../controllers/pairingController.js';
import { createPortalController } from '../controllers/portalController.js';
import { createRemoteSupportController } from '../controllers/remoteSupportController.js';
import { createReportsController } from '../controllers/reportsController.js';
import { createRouterController } from '../controllers/routerController.js';
import { createSecurityController } from '../controllers/securityController.js';
import { usersController } from '../controllers/usersController.js';
import {
  createRequireAuth,
  requirePermission,
  requireRole,
} from '../middleware/auth.js';
import { createAuthRateLimiter } from '../middleware/rateLimiters.js';
import { AnalyticsService } from '../services/analyticsService.js';
import {
  type MobileDeviceService,
  mobileDeviceService,
} from '../services/mobileDeviceService.js';
import {
  type PairingService,
  pairingService,
} from '../services/pairingService.js';
import {
  type RemoteSupportService,
  remoteSupportService,
} from '../services/remoteSupportService.js';
import { MonitoringService } from '../services/monitoringService.js';
import {
  type NotificationService,
  notificationService,
} from '../services/notificationService.js';
import type { PortalService } from '../services/portalService.js';
import { portalService } from '../services/portalService.js';
import { ReportService } from '../services/reportService.js';
import type { RouterSyncService } from '../services/routerSyncService.js';
import { routerSyncService } from '../services/routerSyncService.js';
import {
  type SecurityEventService,
  securityEventService,
} from '../services/securityEventService.js';
import type { TokenVerifierFn } from '../types/index.js';
import {
  analyticsDateRangeQuerySchema,
  analyticsDevicesQuerySchema,
  authVerifyBodySchema,
  consentHistoryQuerySchema,
  dateRangeQuerySchema,
  deviceIdParamSchema,
  dhcpImportBodySchema,
  logIdParamSchema,
  mobileDeviceQuerySchema,
  mobileHistoryQuerySchema,
  mobileRegisterBodySchema,
  mobileStatusUpdateBodySchema,
  mobileSyncBodySchema,
  monitoringDeviceIdParamSchema,
  monitoringDevicesQuerySchema,
  notificationsQuerySchema,
  paginationQuerySchema,
  pairingApproveBodySchema,
  pairingRejectBodySchema,
  pairingSessionCreateBodySchema,
  portalConsentBodySchema,
  portalDisconnectBodySchema,
  portalPolicyUpdateBodySchema,
  portalSessionQuerySchema,
  portalStatusQuerySchema,
  remoteSupportApproveBodySchema,
  remoteSupportCreateBodySchema,
  remoteSupportEndOrRejectBodySchema,
  reportGenerateBodySchema,
  routerConfigUpdateBodySchema,
  searchQuerySchema,
  securityAuditExportQuerySchema,
  securityAuditReportQuerySchema,
  securityEventsQuerySchema,
  securityEventStatusUpdateSchema,
  userRoleUpdateBodySchema,
  uuidSchema,
  validateRequest,
} from '../validators/schemas.js';
import { z } from 'zod';

export function createApiRouter(options: {
  tokenVerifier: TokenVerifierFn;
  authRateLimitMax: number;
  rateLimitWindowMs: number;
  routerIntegrationMode: string;
  routerService?: RouterSyncService;
  portalService?: PortalService;
  securityEventService?: SecurityEventService;
  notificationService?: NotificationService;
  mobileDeviceService?: MobileDeviceService;
  pairingService?: PairingService;
  remoteSupportService?: RemoteSupportService;
}) {
  const router = Router();
  const requireAuth = createRequireAuth(options.tokenVerifier);
  const authController = createAuthController(options.tokenVerifier);
  const activeRouterService = options.routerService ?? routerSyncService;
  const routerController = createRouterController(activeRouterService);
  const activePortalService = options.portalService ?? portalService;
  const portalController = createPortalController(activePortalService);
  const activeSecurityEvents =
    options.securityEventService ?? securityEventService;
  const activeNotifications =
    options.notificationService ?? notificationService;
  const analyticsService = new AnalyticsService(
    activeRouterService,
    activeSecurityEvents,
    activePortalService
  );
  const reportService = new ReportService(analyticsService, activeSecurityEvents);

  const monitoringController = createMonitoringController(
    new MonitoringService(activeRouterService, activePortalService)
  );
  const analyticsController = createAnalyticsController(analyticsService);
  const securityController = createSecurityController(activeSecurityEvents);
  const notificationsController = createNotificationsController(activeNotifications);
  const reportsController = createReportsController(reportService);
  const activeMobileService =
    options.mobileDeviceService ?? mobileDeviceService;
  const mobileController = createMobileController(activeMobileService);
  const mobileWriteLimiter = createAuthRateLimiter({
    windowMs: options.rateLimitWindowMs,
    max: Math.max(options.authRateLimitMax * 2, 40),
  });
  const activePairingService = options.pairingService ?? pairingService;
  const activeRemoteSupportService =
    options.remoteSupportService ?? remoteSupportService;
  const pairingController = createPairingController(activePairingService);
  const remoteSupportController = createRemoteSupportController(
    activeRemoteSupportService,
    activePairingService
  );
  const uuidIdParamSchema = z.object({ id: uuidSchema });
  const authLimiter = createAuthRateLimiter({
    windowMs: options.rateLimitWindowMs,
    max: options.authRateLimitMax,
  });

  // Public Health Endpoint
  router.get('/health', (_req, res) => {
    const routerConfig = activeRouterService.getConfiguration();
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        service: 'wifi-guard-backend',
        supabaseConfigured: isSupabaseServerConfigured(),
        routerIntegration: routerConfig.integrationType,
        routerConnectionStatus: routerConfig.connectionStatus,
        phase5Pending: routerConfig.integrationType === 'not_configured',
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Authentication Endpoints
  router.post(
    '/auth/verify',
    authLimiter,
    validateRequest({ body: authVerifyBodySchema }),
    authController.verify
  );
  router.post('/auth/logout', authLimiter, requireAuth, authController.logout);
  router.get('/auth/me', requireAuth, authController.me);

  // Device Endpoints (Admin & Network Operator; Viewer restricted)
  router.get(
    '/devices',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ query: searchQuerySchema }),
    devicesController.list
  );
  router.get(
    '/devices/:id',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ params: deviceIdParamSchema }),
    devicesController.getById
  );
  router.get(
    '/devices/:id/history',
    requireAuth,
    requirePermission('devices:history'),
    validateRequest({ params: deviceIdParamSchema, query: dateRangeQuerySchema }),
    devicesController.history
  );

  // Network Endpoints
  router.get(
    '/network/status',
    requireAuth,
    requirePermission('network:status'),
    networkController.status
  );
  router.get(
    '/network/statistics',
    requireAuth,
    requirePermission('network:statistics'),
    networkController.statistics
  );

  // Security Logs & Audit Endpoints (Admin only)
  router.get(
    '/logs',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ query: dateRangeQuerySchema }),
    logsController.listLogs
  );
  router.get(
    '/logs/:id',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ params: logIdParamSchema }),
    logsController.getLogById
  );
  router.get(
    '/audit',
    requireAuth,
    requireRole('admin'),
    requirePermission('audit:read'),
    validateRequest({ query: dateRangeQuerySchema }),
    logsController.listAudit
  );

  // User Role Management (Admin only)
  router.patch(
    '/users/role',
    requireAuth,
    requireRole('admin'),
    requirePermission('users:manage'),
    validateRequest({ body: userRoleUpdateBodySchema }),
    usersController.updateRole
  );

  // Phase 5: Real Wi-Fi Router Integration Endpoints
  router.get(
    '/router/status',
    requireAuth,
    requirePermission('network:status'),
    routerController.status
  );
  router.get(
    '/router/capabilities',
    requireAuth,
    requirePermission('network:status'),
    routerController.getCapabilities
  );
  router.get(
    '/router/configuration',
    requireAuth,
    requirePermission('devices:read'),
    routerController.getConfiguration
  );
  router.patch(
    '/router/configuration',
    requireAuth,
    requireRole('admin'),
    requirePermission('network:manage'),
    validateRequest({ body: routerConfigUpdateBodySchema }),
    routerController.updateConfiguration
  );
  router.post(
    '/router/test-connection',
    requireAuth,
    requirePermission('network:statistics'),
    routerController.testConnection
  );
  router.get(
    '/router/dhcp-leases',
    requireAuth,
    requirePermission('devices:read'),
    routerController.getDhcpLeases
  );
  router.post(
    '/router/dhcp-import',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ body: dhcpImportBodySchema }),
    routerController.importDhcpLeases
  );
  router.get(
    '/router/devices',
    requireAuth,
    requirePermission('devices:read'),
    routerController.getDevices
  );
  router.post(
    '/router/sync',
    requireAuth,
    requirePermission('devices:read'),
    routerController.sync
  );

  // Phase 6: Captive Portal (OpenNDS FAS & Guest Session Endpoints)
  router.get(
    '/portal/status',
    authLimiter,
    validateRequest({ query: portalStatusQuerySchema }),
    portalController.getStatus
  );
  router.get('/portal/policies', portalController.getPolicies);
  router.put(
    '/portal/policies',
    requireAuth,
    requireRole('admin'),
    requirePermission('network:manage'),
    validateRequest({ body: portalPolicyUpdateBodySchema }),
    portalController.updatePolicies
  );
  router.post(
    '/portal/consent',
    authLimiter,
    validateRequest({ body: portalConsentBodySchema }),
    portalController.submitConsent
  );
  router.get(
    '/portal/session',
    validateRequest({ query: portalSessionQuerySchema }),
    portalController.getSession
  );
  router.post(
    '/portal/disconnect',
    authLimiter,
    validateRequest({ body: portalDisconnectBodySchema }),
    portalController.disconnect
  );
  router.get(
    '/portal/consent-history',
    requireAuth,
    requireRole('admin'),
    requirePermission('audit:read'),
    validateRequest({ query: consentHistoryQuerySchema }),
    portalController.getConsentHistory
  );

  // Phase 7: Live Device Monitoring Dashboard APIs
  router.get(
    '/monitoring/overview',
    requireAuth,
    requirePermission('dashboard:read'),
    monitoringController.overview
  );
  router.get(
    '/monitoring/devices',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ query: monitoringDevicesQuerySchema }),
    monitoringController.listDevices
  );
  router.get(
    '/monitoring/devices/:id',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ params: monitoringDeviceIdParamSchema }),
    monitoringController.getDeviceById
  );
  router.get(
    '/monitoring/devices/:id/history',
    requireAuth,
    requirePermission('devices:history'),
    validateRequest({
      params: monitoringDeviceIdParamSchema,
      query: paginationQuerySchema,
    }),
    monitoringController.getDeviceHistory
  );
  router.get(
    '/monitoring/status',
    requireAuth,
    requirePermission('network:status'),
    monitoringController.status
  );
  router.get(
    '/monitoring/statistics',
    requireAuth,
    requirePermission('network:statistics'),
    monitoringController.statistics
  );

  // Phase 8: Network Analytics, Security Events, Notifications & Reports
  router.get(
    '/analytics/overview',
    requireAuth,
    requirePermission('dashboard:read'),
    validateRequest({ query: analyticsDateRangeQuerySchema }),
    analyticsController.overview
  );
  router.get(
    '/analytics/traffic',
    requireAuth,
    requirePermission('network:statistics'),
    validateRequest({ query: analyticsDateRangeQuerySchema }),
    analyticsController.traffic
  );
  router.get(
    '/analytics/devices',
    requireAuth,
    requirePermission('devices:read'),
    validateRequest({ query: analyticsDevicesQuerySchema }),
    analyticsController.devices
  );
  router.get(
    '/analytics/connections',
    requireAuth,
    requirePermission('devices:history'),
    validateRequest({ query: dateRangeQuerySchema }),
    analyticsController.connections
  );

  router.get(
    '/security/events',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ query: securityEventsQuerySchema }),
    securityController.listEvents
  );
  router.get(
    '/security/events/:id',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ params: uuidIdParamSchema }),
    securityController.getEventById
  );
  router.patch(
    '/security/events/:id/status',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({
      params: uuidIdParamSchema,
      body: securityEventStatusUpdateSchema,
    }),
    securityController.updateEventStatus
  );
  router.get(
    '/security/audit-report',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ query: securityAuditReportQuerySchema }),
    securityController.getAuditReport
  );
  router.get(
    '/security/audit-report/export',
    requireAuth,
    requireRole('admin'),
    requirePermission('logs:read'),
    validateRequest({ query: securityAuditExportQuerySchema }),
    securityController.exportAuditReport
  );

  router.get(
    '/notifications',
    requireAuth,
    requirePermission('dashboard:read'),
    validateRequest({ query: notificationsQuerySchema }),
    notificationsController.list
  );
  router.patch(
    '/notifications/:id/read',
    requireAuth,
    requirePermission('dashboard:read'),
    validateRequest({ params: uuidIdParamSchema }),
    notificationsController.markRead
  );

  router.post(
    '/reports/generate',
    requireAuth,
    requireRole('admin', 'network_operator'),
    validateRequest({ body: reportGenerateBodySchema }),
    reportsController.generate
  );
  router.get(
    '/reports',
    requireAuth,
    requireRole('admin', 'network_operator'),
    reportsController.list
  );
  router.get(
    '/reports/:id/download',
    requireAuth,
    requireRole('admin', 'network_operator'),
    validateRequest({ params: uuidIdParamSchema }),
    reportsController.download
  );

  // Phase 9: Android Companion Mobile Device Endpoints
  router.post(
    '/mobile/register',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ body: mobileRegisterBodySchema }),
    mobileController.register
  );
  router.get(
    '/mobile/device',
    requireAuth,
    validateRequest({ query: mobileDeviceQuerySchema }),
    mobileController.getDevice
  );
  router.get(
    '/mobile/device/status',
    requireAuth,
    validateRequest({ query: mobileDeviceQuerySchema }),
    mobileController.getStatus
  );
  router.patch(
    '/mobile/device/status',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ body: mobileStatusUpdateBodySchema }),
    mobileController.updateStatus
  );
  router.post(
    '/mobile/device/sync',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ body: mobileSyncBodySchema }),
    mobileController.sync
  );
  router.delete(
    '/mobile/device/registration',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ query: mobileDeviceQuerySchema }),
    mobileController.deregister
  );
  router.get(
    '/mobile/device/history',
    requireAuth,
    validateRequest({ query: mobileHistoryQuerySchema }),
    mobileController.getHistory
  );

  // Phase 10: Secure Device Pairing & Consent-Based Remote Support
  router.post(
    '/pairing/sessions',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ body: pairingSessionCreateBodySchema }),
    pairingController.createSession
  );
  router.get('/pairing/devices', requireAuth, pairingController.listAll);
  router.get(
    '/pairing/sessions/:id',
    requireAuth,
    validateRequest({ params: uuidIdParamSchema }),
    pairingController.getSession
  );
  router.post(
    '/pairing/sessions/:id/approve',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ params: uuidIdParamSchema, body: pairingApproveBodySchema }),
    pairingController.approveSession
  );
  router.post(
    '/pairing/sessions/:id/reject',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ params: uuidIdParamSchema, body: pairingRejectBodySchema }),
    pairingController.rejectSession
  );
  router.post(
    '/pairing/sessions/:id/revoke',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ params: uuidIdParamSchema }),
    pairingController.revokeSession
  );

  router.post(
    '/remote-support/sessions',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({ body: remoteSupportCreateBodySchema }),
    remoteSupportController.createSession
  );
  router.get(
    '/remote-support/sessions',
    requireAuth,
    remoteSupportController.listSessions
  );
  router.get(
    '/remote-support/audit-events',
    requireAuth,
    remoteSupportController.listAuditEvents
  );
  router.get(
    '/remote-support/sessions/:id',
    requireAuth,
    validateRequest({ params: uuidIdParamSchema }),
    remoteSupportController.getSession
  );
  router.post(
    '/remote-support/sessions/:id/approve',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({
      params: uuidIdParamSchema,
      body: remoteSupportApproveBodySchema,
    }),
    remoteSupportController.approveSession
  );
  router.post(
    '/remote-support/sessions/:id/reject',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({
      params: uuidIdParamSchema,
      body: remoteSupportEndOrRejectBodySchema,
    }),
    remoteSupportController.rejectSession
  );
  router.post(
    '/remote-support/sessions/:id/end',
    mobileWriteLimiter,
    requireAuth,
    validateRequest({
      params: uuidIdParamSchema,
      body: remoteSupportEndOrRejectBodySchema,
    }),
    remoteSupportController.endSession
  );

  return router;
}
