import { io, type Socket } from 'socket.io-client';

export const BACKEND_WS_URL =
  import.meta.env.VITE_WS_URL?.trim().replace(/\/$/, '') ||
  'http://localhost:4000';

export type MonitoringSocketEventType =
  | 'connection:status'
  | 'device:discovered'
  | 'device:online'
  | 'device:offline'
  | 'device:updated'
  | 'device:removed'
  | 'monitoring:status'
  | 'network:status'
  | 'security:alert'
  | 'notification:new'
  | 'pairing:status'
  | 'support:request'
  | 'support:state';

export interface LiveSocketEvent {
  eventId: string;
  type: MonitoringSocketEventType;
  payload: Record<string, unknown>;
  receivedAt: string;
}

export function createAuthenticatedSocket(accessToken: string): Socket {
  return io(BACKEND_WS_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 2000,
  });
}
