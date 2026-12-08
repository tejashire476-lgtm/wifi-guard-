import { io, type Socket } from 'socket.io-client';

export const BACKEND_WS_URL =
  import.meta.env.VITE_WS_URL?.trim().replace(/\/$/, '') ||
  'http://localhost:4000';

export interface LiveSocketEvent {
  type:
    | 'connection:status'
    | 'device:online'
    | 'device:offline'
    | 'device:updated'
    | 'network:status'
    | 'security:alert';
  payload: Record<string, unknown>;
  receivedAt: string;
}

export function createAuthenticatedSocket(accessToken: string): Socket {
  return io(BACKEND_WS_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
  });
}
