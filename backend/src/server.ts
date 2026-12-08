import http from 'node:http';
import { createApp } from './app.js';
import { isSupabaseServerConfigured } from './config/env.js';
import { notificationService } from './services/notificationService.js';
import { pairingService } from './services/pairingService.js';
import { remoteSupportService } from './services/remoteSupportService.js';
import { routerSyncService } from './services/routerSyncService.js';
import { createSocketServer } from './sockets/socketServer.js';
import { logInfo } from './utils/logger.js';

const { app, config, tokenVerifier } = createApp();
const httpServer = http.createServer(app);

const socketHub = createSocketServer({
  httpServer,
  corsAllowedOrigins: config.corsAllowedOrigins,
  tokenVerifier,
});

routerSyncService.attachSocketHub(socketHub);
notificationService.attachSocketHub(socketHub);
pairingService.attachSocketHub(socketHub);
remoteSupportService.attachSocketHub(socketHub);
routerSyncService.startPolling();

httpServer.listen(config.port, () => {
  const routerConfig = routerSyncService.getConfiguration();
  logInfo('wifi_guard_backend_started', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    supabaseConfigured: isSupabaseServerConfigured(),
    routerIntegration: routerConfig.integrationType,
    corsAllowedOrigins: config.corsAllowedOrigins,
  });
});

function shutdown(signal: string) {
  logInfo('wifi_guard_backend_stopping', { signal });
  routerSyncService.stopPolling();
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
