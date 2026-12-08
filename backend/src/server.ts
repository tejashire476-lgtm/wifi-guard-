import http from 'node:http';
import { createApp } from './app.js';
import { isSupabaseServerConfigured } from './config/env.js';
import { createSocketServer } from './sockets/socketServer.js';
import { logInfo } from './utils/logger.js';

const { app, config, tokenVerifier } = createApp();
const httpServer = http.createServer(app);

createSocketServer({
  httpServer,
  corsAllowedOrigins: config.corsAllowedOrigins,
  tokenVerifier,
});

httpServer.listen(config.port, () => {
  logInfo('wifi_guard_backend_started', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    supabaseConfigured: isSupabaseServerConfigured(),
    routerIntegration: config.routerIntegrationMode,
    corsAllowedOrigins: config.corsAllowedOrigins,
  });
});

function shutdown(signal: string) {
  logInfo('wifi_guard_backend_stopping', { signal });
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
