import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { z, type ZodSchema } from 'zod';
import { ValidationError } from '../utils/errors.js';

const NO_CONTROL_CHARS = /^[^\x00-\x1F\x7F]*$/;

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const emailSchema = z
  .string()
  .trim()
  .email('Must be a valid email address')
  .max(254, 'Email address exceeds maximum length');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const searchQuerySchema = paginationQuerySchema.extend({
  search: z
    .string()
    .trim()
    .max(120, 'Search query too long')
    .regex(NO_CONTROL_CHARS, 'Invalid characters in search parameter')
    .optional(),
  status: z.enum(['all', 'online', 'offline']).default('all'),
});

export const dateRangeQuerySchema = paginationQuerySchema
  .extend({
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    eventType: z
      .string()
      .trim()
      .max(80)
      .regex(/^[A-Za-z0-9_:-]*$/, 'Invalid eventType format')
      .optional(),
    severity: z.enum(['info', 'warning', 'critical']).optional(),
  })
  .refine(
    (data) => {
      if (data.from && data.to) {
        return new Date(data.from).getTime() <= new Date(data.to).getTime();
      }
      return true;
    },
    { message: '`from` timestamp must be earlier than or equal to `to` timestamp', path: ['from'] }
  );

export const authVerifyBodySchema = z
  .object({
    accessToken: z.string().min(20).max(4096).optional(),
    email: emailSchema.optional(),
  })
  .strict();

export const deviceIdParamSchema = z.object({
  id: uuidSchema,
});

export const logIdParamSchema = z.object({
  id: uuidSchema,
});

export const userRoleUpdateBodySchema = z
  .object({
    userId: uuidSchema,
    role: z.enum(['admin', 'network_operator', 'viewer']),
  })
  .strict();

export const routerConfigUpdateBodySchema = z
  .object({
    routerName: z.string().trim().min(1).max(80).optional(),
    routerIp: z
      .string()
      .trim()
      .refine((v) => isIP(v) !== 0, 'Must be a valid IPv4 or IPv6 address')
      .nullable()
      .optional(),
    routerBrand: z.string().trim().min(1).max(60).optional(),
    routerModel: z.string().trim().min(1).max(80).optional(),
    integrationType: z
      .enum([
        'openwrt_ubus',
        'openwrt_ssh',
        'standard_router',
        'local_os_discovery',
        'not_configured',
      ])
      .optional(),
    pollingIntervalSeconds: z.coerce.number().int().min(15).max(3600).optional(),
  })
  .strict();

export const dhcpImportBodySchema = z
  .object({
    leases: z
      .array(
        z.object({
          ipAddress: z.string().trim().max(45),
          macAddress: z.string().trim().max(32).nullable().optional(),
          hostname: z.string().trim().max(128).nullable().optional(),
          expiresAt: z.string().trim().max(64).nullable().optional(),
        })
      )
      .max(500),
  })
  .strict();

export const portalStatusQuerySchema = z.object({
  fas: z.string().trim().max(4096).optional(),
  iv: z.string().trim().max(128).optional(),
  tok: z.string().trim().max(256).optional(),
  hid: z.string().trim().max(128).optional(),
  initPreview: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const portalSessionQuerySchema = z.object({
  sessionId: uuidSchema.optional(),
});

export const portalConsentBodySchema = z
  .object({
    accepted: z.boolean(),
    privacyPolicyAccepted: z.boolean(),
    usagePolicyAccepted: z.boolean(),
    policyVersion: z.string().trim().min(1).max(32),
    portalSessionId: uuidSchema.optional(),
  })
  .strict();

export const portalDisconnectBodySchema = z
  .object({
    portalSessionId: uuidSchema.optional(),
  })
  .strict();

export const portalPolicyUpdateBodySchema = z
  .object({
    policyVersion: z.string().trim().min(1).max(32).optional(),
    welcomeMessage: z.string().trim().min(10).max(500).optional(),
    adminContact: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

const DEVICE_KEY_REGEX = /^dev-[a-f0-9]{12}$/;

export const monitoringDeviceIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .refine(
      (val) =>
        z.string().uuid().safeParse(val).success || DEVICE_KEY_REGEX.test(val),
      'Must be a valid device identifier (UUID or dev-<hex12>)'
    ),
});

export const monitoringDevicesQuerySchema = paginationQuerySchema.extend({
  search: z
    .string()
    .trim()
    .max(120, 'Search query too long')
    .regex(NO_CONTROL_CHARS, 'Invalid characters in search parameter')
    .optional(),
  status: z.enum(['all', 'online', 'offline', 'unknown']).default('all'),
  routerId: uuidSchema.optional(),
  sortBy: z.enum(['last_seen', 'first_detected']).default('last_seen'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Phase 8 Validators
export const analyticsDateRangeQuerySchema = z
  .object({
    range: z.enum(['24h', '7d', '30d', 'custom']).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .refine(
    (d) =>
      !(d.from && d.to) ||
      new Date(d.from).getTime() <= new Date(d.to).getTime(),
    { message: '`from` must be <= `to`', path: ['from'] }
  );

export const analyticsDevicesQuerySchema = paginationQuerySchema
  .extend({
    search: z.string().trim().max(120).regex(NO_CONTROL_CHARS).optional(),
    ipAddress: z.string().trim().max(45).optional(),
    macAddress: z.string().trim().max(32).optional(),
    hostname: z.string().trim().max(128).optional(),
    status: z.enum(['all', 'online', 'offline', 'unknown']).default('all'),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .refine(
    (d) =>
      !(d.from && d.to) ||
      new Date(d.from).getTime() <= new Date(d.to).getTime(),
    { message: '`from` must be <= `to`', path: ['from'] }
  );

export const securityEventsQuerySchema = paginationQuerySchema
  .extend({
    severity: z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED']).optional(),
    category: z.string().trim().max(60).optional(),
    search: z.string().trim().max(120).regex(NO_CONTROL_CHARS).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .refine(
    (d) =>
      !(d.from && d.to) ||
      new Date(d.from).getTime() <= new Date(d.to).getTime(),
    { message: '`from` must be <= `to`', path: ['from'] }
  );

export const securityEventStatusUpdateSchema = z
  .object({
    status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const consentHistoryQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).regex(NO_CONTROL_CHARS).optional(),
  policyVersion: z.string().trim().max(32).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

export const notificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const reportGenerateBodySchema = z
  .object({
    reportType: z.enum([
      'network_overview',
      'device_activity',
      'security_events',
      'captive_portal',
    ]),
    format: z.enum(['pdf', 'csv']),
    range: z.enum(['24h', '7d', '30d', 'custom']).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

const mobileRegistrationIdSchema = z
  .string()
  .trim()
  .min(8, 'registrationId must be at least 8 characters')
  .max(128, 'registrationId must not exceed 128 characters')
  .regex(/^[A-Za-z0-9_-]+$/, 'registrationId contains invalid characters');

const mobileTelemetryFields = {
  batteryLevel: z.coerce.number().int().min(0).max(100).nullable().optional(),
  chargingStatus: z
    .enum(['charging', 'discharging', 'full', 'not_charging', 'unknown'])
    .nullable()
    .optional(),
  batteryHealth: z
    .string()
    .trim()
    .max(40)
    .regex(NO_CONTROL_CHARS)
    .nullable()
    .optional(),
  availableStorage: z.coerce.number().int().min(0).nullable().optional(),
  totalStorage: z.coerce.number().int().min(0).nullable().optional(),
  networkStatus: z
    .enum(['connected', 'disconnected', 'unknown'])
    .nullable()
    .optional(),
  connectionType: z
    .enum(['wifi', 'cellular', 'ethernet', 'none', 'unknown'])
    .nullable()
    .optional(),
  internetAvailable: z.boolean().nullable().optional(),
};

export const mobileRegisterBodySchema = z
  .object({
    registrationId: mobileRegistrationIdSchema,
    manufacturer: z.string().trim().min(1).max(80).regex(NO_CONTROL_CHARS),
    model: z.string().trim().min(1).max(80).regex(NO_CONTROL_CHARS),
    androidVersion: z.string().trim().min(1).max(32).regex(NO_CONTROL_CHARS),
    sdkVersion: z.coerce.number().int().min(1).max(99).nullable().optional(),
    appVersion: z.string().trim().min(1).max(40).regex(NO_CONTROL_CHARS),
    userApproved: z.boolean(),
    telemetry: z.object(mobileTelemetryFields).strict().optional(),
  })
  .strict();

export const mobileDeviceQuerySchema = z.object({
  registrationId: mobileRegistrationIdSchema.optional(),
  userId: uuidSchema.optional(),
});

export const mobileStatusUpdateBodySchema = z
  .object({
    registrationId: mobileRegistrationIdSchema.optional(),
    androidVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(NO_CONTROL_CHARS)
      .optional(),
    sdkVersion: z.coerce.number().int().min(1).max(99).nullable().optional(),
    appVersion: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(NO_CONTROL_CHARS)
      .optional(),
    ...mobileTelemetryFields,
  })
  .strict();

export const mobileSyncBodySchema = z
  .object({
    registrationId: mobileRegistrationIdSchema.optional(),
    androidVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(NO_CONTROL_CHARS)
      .optional(),
    sdkVersion: z.coerce.number().int().min(1).max(99).nullable().optional(),
    appVersion: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(NO_CONTROL_CHARS)
      .optional(),
    syncTrigger: z.enum(['manual', 'background']).optional(),
    ...mobileTelemetryFields,
  })
  .strict();

export const mobileHistoryQuerySchema = z.object({
  registrationId: mobileRegistrationIdSchema.optional(),
  userId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const pairingSessionCreateBodySchema = z
  .object({
    targetRegistrationId: mobileRegistrationIdSchema.optional(),
    ttlSeconds: z.coerce.number().int().min(60).max(600).optional(),
  })
  .strict();

export const pairingApproveBodySchema = z
  .object({
    pairingToken: z.string().trim().min(16).max(256),
    registrationId: mobileRegistrationIdSchema,
    deviceLabel: z.string().trim().min(1).max(80).regex(NO_CONTROL_CHARS).optional(),
    userApproved: z.boolean(),
  })
  .strict();

export const pairingRejectBodySchema = z
  .object({
    pairingToken: z.string().trim().min(16).max(256),
    reason: z.string().trim().max(240).regex(NO_CONTROL_CHARS).optional(),
  })
  .strict();

export const remoteSupportCreateBodySchema = z
  .object({
    pairedDeviceId: uuidSchema.optional(),
    pairingSessionId: uuidSchema.optional(),
    ttlSeconds: z.coerce.number().int().min(120).max(1800).optional(),
  })
  .strict()
  .refine(
    (d) => Boolean(d.pairedDeviceId || d.pairingSessionId),
    { message: 'Either pairedDeviceId or pairingSessionId must be supplied' }
  );

export const remoteSupportApproveBodySchema = z
  .object({
    userApproved: z.boolean(),
    mediaProjectionGranted: z.boolean().optional(),
    registrationId: mobileRegistrationIdSchema.optional(),
  })
  .strict();

export const remoteSupportEndOrRejectBodySchema = z
  .object({
    reason: z.string().trim().max(240).regex(NO_CONTROL_CHARS).optional(),
  })
  .strict();

export const securityAuditReportQuerySchema = z.object({
  severity: z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  category: z.string().trim().max(80).regex(NO_CONTROL_CHARS).optional(),
  status: z.enum(['FIXED', 'OPEN']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

export const securityAuditExportQuerySchema = securityAuditReportQuerySchema.extend({
  format: z.enum(['pdf', 'csv', 'json']).default('pdf'),
});

export function validateRequest(schemas: {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}) {
  return function validateMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction
  ) {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          return next(
            new ValidationError(
              'Invalid route parameters',
              parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              }))
            )
          );
        }
        req.params = parsed.data as Record<string, string>;
      }

      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          return next(
            new ValidationError(
              'Invalid query parameters',
              parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              }))
            )
          );
        }
        resQueryAttach(req, parsed.data);
      }

      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          return next(
            new ValidationError(
              'Invalid request body',
              parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              }))
            )
          );
        }
        req.body = parsed.data;
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function resQueryAttach(req: Request, parsedQuery: unknown) {
  (req as Request & { validatedQuery?: unknown }).validatedQuery = parsedQuery;
}

export function getValidatedQuery<T>(req: Request): T {
  return (req as Request & { validatedQuery?: T }).validatedQuery as T;
}
