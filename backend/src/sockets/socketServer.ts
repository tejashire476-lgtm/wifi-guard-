import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { extractBearerToken } from '../middleware/auth.js';
import { auditService } from '../services/auditService.js';
import {
  type RemoteSupportService,
  remoteSupportService,
} from '../services/remoteSupportService.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../types/index.js';
import { UnauthorizedError } from '../utils/errors.js';
import { logInfo, logWarn } from '../utils/logger.js';

export interface VerifiedSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

export interface WiFiGuardSocketHub {
  io: SocketIOServer;
  emitDeviceDiscovered: (payload: {
    deviceId: string;
    networkId: string;
    ipAddress: string;
    status: string;
    timestamp: string;
  }) => void;
  emitDeviceOnline: (payload: {
    deviceId: string;
    networkId: string;
    timestamp: string;
  }) => void;
  emitDeviceOffline: (payload: {
    deviceId: string;
    networkId: string;
    timestamp: string;
  }) => void;
  emitDeviceUpdated: (payload: {
    deviceId: string;
    networkId: string;
    status: string;
    timestamp: string;
  }) => void;
  emitDeviceRemoved: (payload: {
    deviceId: string;
    networkId: string;
    timestamp: string;
  }) => void;
  emitMonitoringStatus: (payload: {
    routerConnectionStatus: string;
    syncStatus: string;
    stale: boolean;
    lastSuccessfulSync: string | null;
    timestamp: string;
  }) => void;
  emitNetworkStatus: (payload: {
    database: string;
    routerIntegration: string;
    timestamp: string;
  }) => void;
  emitSecurityAlert: (payload: {
    eventType: string;
    severity: 'info' | 'warning' | 'critical';
    summary: string;
    timestamp: string;
  }) => void;
}

export function createSocketServer(options: {
  httpServer: HttpServer;
  corsAllowedOrigins: string[];
  tokenVerifier: TokenVerifierFn;
  remoteSupportService?: RemoteSupportService;
}): WiFiGuardSocketHub {
  const activeSupportService =
    options.remoteSupportService ?? remoteSupportService;
  const io = new SocketIOServer(options.httpServer, {
    cors: {
      origin: options.corsAllowedOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Handshake Authentication Middleware
  io.use(async (socket: VerifiedSocket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token.trim()
        : null;
    const headerToken = extractBearerToken(
      typeof socket.handshake.headers?.authorization === 'string'
        ? socket.handshake.headers.authorization
        : undefined
    );
    const token = authToken || headerToken;

    if (!token) {
      await auditService.record({
        userId: null,
        eventType: 'WS_UNAUTHORIZED_CONNECTION',
        actionResult: 'denied',
        resourceId: 'socket.io',
        category: 'Authentication',
        severity: 'warning',
      });
      return next(new UnauthorizedError('WebSocket authentication token required'));
    }

    try {
      const user = await options.tokenVerifier(token);
      if (
        user.tokenExpiresAt !== null &&
        user.tokenExpiresAt * 1000 <= Date.now()
      ) {
        return next(new UnauthorizedError('WebSocket access token expired'));
      }
      socket.data.user = user;
      return next();
    } catch {
      await auditService.record({
        userId: null,
        eventType: 'WS_INVALID_TOKEN',
        actionResult: 'failure',
        resourceId: 'socket.io',
        category: 'Authentication',
        severity: 'warning',
      });
      return next(new UnauthorizedError('Invalid WebSocket access token'));
    }
  });

  io.on('connection', (socket: VerifiedSocket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // Room-based authorization derived strictly from server-verified role & user ID
    void socket.join(`user:${user.id}`);
    void socket.join(`role:${user.role}`);
    void socket.join('authenticated');

    logInfo('ws:client_connected', {
      socketId: socket.id,
      userId: user.id,
      role: user.role,
    });

    socket.emit('connection:status', {
      connected: true,
      userId: user.id,
      role: user.role,
      rooms: [`user:${user.id}`, `role:${user.role}`],
      timestamp: new Date().toISOString(),
    });

    socket.on(
      'webrtc:join',
      async (
        payload: { sessionId?: string; sessionCredential?: string },
        ack?: (res: { joined: boolean; error?: string }) => void
      ) => {
        const sessionId =
          typeof payload?.sessionId === 'string' ? payload.sessionId.trim() : '';
        const sessionCredential =
          typeof payload?.sessionCredential === 'string'
            ? payload.sessionCredential.trim()
            : undefined;

        if (!sessionId) {
          ack?.({ joined: false, error: 'Missing sessionId' });
          return;
        }

        const check = await activeSupportService.authorizeSignalingAccess(
          user.id,
          sessionId,
          sessionCredential
        );

        if (!check.allowed) {
          socket.emit('webrtc:error', {
            sessionId,
            error: check.reason ?? 'Unauthorized signaling room join',
          });
          ack?.({
            joined: false,
            error: check.reason ?? 'Unauthorized signaling room join',
          });
          return;
        }

        const room = `support:${sessionId}`;
        await socket.join(room);
        socket.to(room).emit('webrtc:peer-joined', {
          sessionId,
          userId: user.id,
          timestamp: new Date().toISOString(),
        });
        ack?.({ joined: true });
      }
    );

    const relaySignaling = async (
      eventName: 'webrtc:offer' | 'webrtc:answer' | 'webrtc:ice-candidate',
      payload: Record<string, unknown>
    ) => {
      const sessionId =
        typeof payload?.sessionId === 'string' ? payload.sessionId.trim() : '';
      const room = `support:${sessionId}`;
      if (!sessionId || !socket.rooms.has(room)) {
        socket.emit('webrtc:error', {
          sessionId,
          error: 'Socket is not joined to this authorized support room',
        });
        return;
      }
      const check = await activeSupportService.authorizeSignalingAccess(
        user.id,
        sessionId
      );
      if (!check.allowed) {
        socket.leave(room);
        socket.emit('webrtc:error', {
          sessionId,
          error: check.reason ?? 'Support session credential invalidated',
        });
        return;
      }
      socket.to(room).emit(eventName, {
        ...payload,
        fromUserId: user.id,
        timestamp: new Date().toISOString(),
      });
    };

    socket.on('webrtc:offer', (payload: Record<string, unknown>) => {
      void relaySignaling('webrtc:offer', payload ?? {});
    });
    socket.on('webrtc:answer', (payload: Record<string, unknown>) => {
      void relaySignaling('webrtc:answer', payload ?? {});
    });
    socket.on('webrtc:ice-candidate', (payload: Record<string, unknown>) => {
      void relaySignaling('webrtc:ice-candidate', payload ?? {});
    });

    socket.on('webrtc:leave', (payload: { sessionId?: string }) => {
      const sessionId =
        typeof payload?.sessionId === 'string' ? payload.sessionId.trim() : '';
      if (sessionId) {
        const room = `support:${sessionId}`;
        void socket.leave(room);
        socket.to(room).emit('webrtc:peer-left', {
          sessionId,
          userId: user.id,
          timestamp: new Date().toISOString(),
        });
      }
    });

    socket.on('disconnect', (reason) => {
      logWarn('ws:client_disconnected', {
        socketId: socket.id,
        userId: user.id,
        reason,
      });
    });
  });

  // Verified backend event emitters ONLY (never generates fake live device events)
  return {
    io,
    emitDeviceDiscovered: (payload) => {
      io.to(['role:admin', 'role:network_operator']).emit('device:discovered', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitDeviceOnline: (payload) => {
      io.to(['role:admin', 'role:network_operator']).emit('device:online', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitDeviceOffline: (payload) => {
      io.to(['role:admin', 'role:network_operator']).emit('device:offline', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitDeviceUpdated: (payload) => {
      io.to(['role:admin', 'role:network_operator']).emit('device:updated', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitDeviceRemoved: (payload) => {
      io.to(['role:admin', 'role:network_operator']).emit('device:removed', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitMonitoringStatus: (payload) => {
      io.to('authenticated').emit('monitoring:status', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitNetworkStatus: (payload) => {
      io.to('authenticated').emit('network:status', {
        eventId: randomUUID(),
        ...payload,
      });
    },
    emitSecurityAlert: (payload) => {
      // Restricted strictly to Admin room
      io.to('role:admin').emit('security:alert', {
        eventId: randomUUID(),
        ...payload,
      });
    },
  };
}
