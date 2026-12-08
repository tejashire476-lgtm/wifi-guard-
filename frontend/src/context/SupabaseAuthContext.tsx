import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Socket } from 'socket.io-client';
import {
  BackendApiError,
  fetchBackendHealth,
  logoutBackendSession,
  verifyBackendSession,
  type BackendHealthStatus,
  type BackendVerifiedUser,
} from '../services/backendApiClient';
import {
  createAuthenticatedSocket,
  type LiveSocketEvent,
  type MonitoringSocketEventType,
} from '../services/socketClient';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';

export type CloudConnectionState =
  | 'missing_key'
  | 'signed_out'
  | 'connected'
  | 'schema_error';

export type WsConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

interface SupabaseAuthContextValue {
  isConfigured: boolean;
  user: User | null;
  session: Session | null;
  loading: boolean;
  connectionState: CloudConnectionState;
  lastDbError: string | null;
  setLastDbError: (msg: string | null) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  backendHealth: BackendHealthStatus | null;
  backendOnline: boolean;
  backendUser: BackendVerifiedUser | null;
  backendError: string | null;
  sessionExpiredNotice: string | null;
  wsStatus: WsConnectionState;
  wsEvents: LiveSocketEvent[];
  socket: Socket | null;
  refreshBackendHealth: () => Promise<void>;
  handleApiError: (err: unknown) => string;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const SupabaseAuthContext = createContext<SupabaseAuthContextValue | null>(null);

export function SupabaseAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [lastDbError, setLastDbError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [backendUser, setBackendUser] = useState<BackendVerifiedUser | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(
    null
  );
  const [wsStatus, setWsStatus] = useState<WsConnectionState>('disconnected');
  const [wsEvents, setWsEvents] = useState<LiveSocketEvent[]>([]);
  const [activeSocket, setActiveSocket] = useState<Socket | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());

  const refreshBackendHealth = useCallback(async () => {
    try {
      const health = await fetchBackendHealth();
      setBackendHealth(health);
      setBackendOnline(true);
      setBackendError(null);
    } catch {
      setBackendHealth(null);
      setBackendOnline(false);
    }
  }, []);

  const handleApiError = useCallback(
    (err: unknown): string => {
      if (err instanceof BackendApiError && err.status === 401) {
        setSessionExpiredNotice(
          'Your session expired or was terminated. Please sign in again.'
        );
        setBackendUser(null);
        if (supabase) {
          void supabase.auth.signOut();
        }
        setAuthModalOpen(true);
        return err.message;
      }
      return err instanceof Error ? err.message : 'Unexpected API error';
    },
    []
  );

  useEffect(() => {
    void refreshBackendHealth();
  }, [refreshBackendHealth]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setLastDbError(error.message);
      }
      setSession(data.session ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLastDbError(null);
      if (nextSession) {
        setSessionExpiredNotice(null);
      } else {
        setBackendUser(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Verify access token with Express backend & open authenticated Socket.IO stream
  useEffect(() => {
    const token = session?.access_token;
    if (!token || !backendOnline) {
      setWsStatus('disconnected');
      return;
    }

    let active = true;
    void verifyBackendSession(token)
      .then((res) => {
        if (!active) return;
        setBackendUser(res.user);
        setBackendError(null);
      })
      .catch((err) => {
        if (!active) return;
        const msg = handleApiError(err);
        setBackendError(msg);
      });

    setWsStatus('connecting');
    const socket = createAuthenticatedSocket(token);
    setActiveSocket(socket);

    const pushEvent = (
      type: MonitoringSocketEventType,
      payload: Record<string, unknown>
    ) => {
      const eventId =
        typeof payload.eventId === 'string' && payload.eventId
          ? payload.eventId
          : `${type}:${JSON.stringify(payload)}`;

      if (seenEventIdsRef.current.has(eventId)) {
        return; // Duplicate event prevention
      }
      seenEventIdsRef.current.add(eventId);
      if (seenEventIdsRef.current.size > 300) {
        const first = seenEventIdsRef.current.values().next().value;
        if (first) seenEventIdsRef.current.delete(first);
      }

      setWsEvents((prev) => [
        { eventId, type, payload, receivedAt: new Date().toISOString() },
        ...prev.slice(0, 29),
      ]);
    };

    socket.on('connect', () => {
      if (active) setWsStatus('connected');
    });
    socket.on('disconnect', () => {
      if (active) setWsStatus('disconnected');
    });
    socket.on('connect_error', () => {
      if (active) setWsStatus('error');
    });

    const eventNames: MonitoringSocketEventType[] = [
      'connection:status',
      'device:discovered',
      'device:online',
      'device:offline',
      'device:updated',
      'device:removed',
      'monitoring:status',
      'network:status',
      'security:alert',
      'notification:new',
      'pairing:status',
      'support:request',
      'support:state',
    ];
    for (const evt of eventNames) {
      socket.on(evt, (payload: Record<string, unknown>) => {
        pushEvent(evt, payload ?? {});
      });
    }

    return () => {
      active = false;
      setActiveSocket(null);
      socket.disconnect();
    };
  }, [session?.access_token, backendOnline, handleApiError]);

  async function signIn(email: string, password: string) {
    if (!supabase) {
      return { error: 'Supabase publishable key is not configured.' };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    setSessionExpiredNotice(null);
    setAuthModalOpen(false);
    return { error: null };
  }

  async function signUp(email: string, password: string, fullName?: string) {
    if (!supabase) {
      return {
        error: 'Supabase publishable key is not configured.',
        needsConfirmation: false,
      };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: fullName ? { data: { full_name: fullName } } : undefined,
    });
    if (error) return { error: error.message, needsConfirmation: false };
    const needsConfirmation = !data.session;
    if (!needsConfirmation) {
      setSessionExpiredNotice(null);
      setAuthModalOpen(false);
    }
    return { error: null, needsConfirmation };
  }

  async function signOut() {
    if (session?.access_token && backendOnline) {
      try {
        await logoutBackendSession(session.access_token);
      } catch {
        // Ignore if session already expired
      }
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    setBackendUser(null);
    setLastDbError(null);
    setWsEvents([]);
    seenEventIdsRef.current.clear();
  }

  const connectionState: CloudConnectionState = !isSupabaseConfigured
    ? 'missing_key'
    : lastDbError
      ? 'schema_error'
      : session?.user
        ? 'connected'
        : 'signed_out';

  return (
    <SupabaseAuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        user: session?.user ?? null,
        session,
        loading,
        connectionState,
        lastDbError,
        setLastDbError,
        authModalOpen,
        setAuthModalOpen,
        backendHealth,
        backendOnline,
        backendUser,
        backendError,
        sessionExpiredNotice,
        wsStatus,
        wsEvents,
        socket: activeSocket,
        refreshBackendHealth,
        handleApiError,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </SupabaseAuthContext.Provider>
  );
}

export function useSupabaseAuth() {
  const ctx = useContext(SupabaseAuthContext);
  if (!ctx) {
    throw new Error('useSupabaseAuth must be used inside SupabaseAuthProvider');
  }
  return ctx;
}
