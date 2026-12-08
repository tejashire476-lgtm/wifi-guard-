import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import {
  getServerConfig,
  isSupabaseServerConfigured,
  type ServerConfig,
} from './config/env.js';
import {
  createErrorHandler,
  notFoundHandler,
} from './middleware/errorHandler.js';
import { createApiRateLimiter } from './middleware/rateLimiters.js';
import { createApiRouter } from './routes/apiRouter.js';
import { verifySupabaseAccessToken } from './services/authService.js';
import type { NotificationService } from './services/notificationService.js';
import type { MobileDeviceService } from './services/mobileDeviceService.js';
import type { PairingService } from './services/pairingService.js';
import type { RemoteSupportService } from './services/remoteSupportService.js';
import type { PortalService } from './services/portalService.js';
import type { RouterSyncService } from './services/routerSyncService.js';
import type { SecurityEventService } from './services/securityEventService.js';
import type { TokenVerifierFn } from './types/index.js';
import { ForbiddenError } from './utils/errors.js';

export interface CreateAppOptions {
  config?: Partial<ServerConfig>;
  tokenVerifier?: TokenVerifierFn;
  routerService?: RouterSyncService;
  portalService?: PortalService;
  securityEventService?: SecurityEventService;
  notificationService?: NotificationService;
  mobileDeviceService?: MobileDeviceService;
  pairingService?: PairingService;
  remoteSupportService?: RemoteSupportService;
}

export function createApp(options: CreateAppOptions = {}) {
  const baseConfig = getServerConfig();
  const config: ServerConfig = {
    ...baseConfig,
    ...options.config,
  };
  const tokenVerifier = options.tokenVerifier ?? verifySupabaseAccessToken;

  const app = express();
  app.disable('x-powered-by');

  // HTTP Security Headers (strict CSP, referrer policy, and no-store on API data)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          scriptSrc: ["'self'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Strict CORS with explicit allowed origins
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          // Allow non-browser / same-origin health probes and test runners
          return callback(null, true);
        }
        if (config.corsAllowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new ForbiddenError(`CORS origin denied: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Request size limits to prevent oversized payload attacks
  app.use(express.json({ limit: config.bodyLimit }));
  app.use(express.urlencoded({ extended: false, limit: config.bodyLimit }));

  // Root Health Check Endpoint (safe status for load balancers & containers)
  app.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        service: 'wifi-guard-backend',
        environment: config.nodeEnv,
        supabaseConfigured: isSupabaseServerConfigured(),
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Global API Rate Limiting
  app.use(
    '/api',
    createApiRateLimiter({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMax,
    })
  );

  // REST API Routes
  app.use(
    '/api',
    createApiRouter({
      tokenVerifier,
      authRateLimitMax: config.authRateLimitMax,
      rateLimitWindowMs: config.rateLimitWindowMs,
      routerIntegrationMode: config.routerIntegrationMode,
      routerService: options.routerService,
      portalService: options.portalService,
      securityEventService: options.securityEventService,
      notificationService: options.notificationService,
      mobileDeviceService: options.mobileDeviceService,
      pairingService: options.pairingService,
      remoteSupportService: options.remoteSupportService,
    })
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(config.nodeEnv));

  return { app, config, tokenVerifier };
}
