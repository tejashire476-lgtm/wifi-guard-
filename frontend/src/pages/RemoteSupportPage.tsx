import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Headphones,
  MicOff,
  Monitor,
  PhoneOff,
  RefreshCw,
  ShieldAlert,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  endRemoteSupportSession,
  fetchPairingOverview,
  fetchRemoteSupportAuditEvents,
  fetchRemoteSupportSessionDetail,
  fetchRemoteSupportSessions,
  requestRemoteSupportSession,
  type IceServerConfig,
  type PairedDeviceEntry,
  type RemoteSupportAuditEntry,
  type RemoteSupportSession,
} from '../services/backendApiClient';

function supportTone(status: string): 'green' | 'amber' | 'rose' | 'blue' | 'slate' {
  switch (status) {
    case 'ACTIVE':
      return 'green';
    case 'APPROVED':
      return 'blue';
    case 'REQUESTED':
      return 'amber';
    case 'REJECTED':
    case 'EXPIRED':
    case 'ENDED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function RemoteSupportPage() {
  const { session, socket, handleApiError, setAuthModalOpen } = useSupabaseAuth();
  const accessToken = session?.access_token ?? '';

  const [pairedDevices, setPairedDevices] = useState<PairedDeviceEntry[]>([]);
  const [selectedPairedId, setSelectedPairedId] = useState<string>('');
  const [sessions, setSessions] = useState<RemoteSupportSession[]>([]);
  const [auditEvents, setAuditEvents] = useState<RemoteSupportAuditEntry[]>([]);
  const [activeSession, setActiveSession] = useState<RemoteSupportSession | null>(null);
  const [sessionCredential, setSessionCredential] = useState<string>('');
  const [iceServers, setIceServers] = useState<IceServerConfig[]>([]);
  const [turnConfigured, setTurnConfigured] = useState<boolean>(false);

  const [iceConnectionState, setIceConnectionState] = useState<string>('idle');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);

  const closeWebRtcPeer = useCallback(() => {
    if (peerRef.current) {
      peerRef.current.onicecandidate = null;
      peerRef.current.ontrack = null;
      peerRef.current.onconnectionstatechange = null;
      peerRef.current.close();
      peerRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasRemoteStream(false);
    setIceConnectionState('closed');
  }, []);

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [pairingOverview, supportList, audits] = await Promise.all([
        fetchPairingOverview(accessToken),
        fetchRemoteSupportSessions(accessToken),
        fetchRemoteSupportAuditEvents(accessToken),
      ]);
      const activePaired = pairingOverview.pairedDevices.filter(
        (d) => d.pairingStatus === 'active'
      );
      setPairedDevices(activePaired);
      if (!selectedPairedId && activePaired.length > 0) {
        setSelectedPairedId(activePaired[0].id);
      }
      setSessions(supportList.sessions);
      setAuditEvents(audits.events);

      if (activeSession) {
        const refreshed = supportList.sessions.find((s) => s.id === activeSession.id);
        if (refreshed) {
          setActiveSession(refreshed);
          if (refreshed.status === 'ENDED' || refreshed.status === 'REJECTED' || refreshed.status === 'EXPIRED') {
            closeWebRtcPeer();
          }
        }
      }
    } catch (err) {
      setError(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeSession, closeWebRtcPeer, handleApiError, selectedPairedId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'ACTIVE' || !activeSession.startedAt) {
      setElapsedSeconds(0);
      return;
    }
    const updateElapsed = () => {
      const startedMs = new Date(activeSession.startedAt!).getTime();
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    };
    updateElapsed();
    const timer = setInterval(updateElapsed, 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  useEffect(() => {
    if (!socket) return;

    const onSupportState = (updated: RemoteSupportSession) => {
      setActiveSession((prev) => (prev?.id === updated.id ? updated : prev));
      if (updated.status === 'ENDED' || updated.status === 'REJECTED' || updated.status === 'EXPIRED') {
        closeWebRtcPeer();
      } else if (
        (updated.status === 'APPROVED' || updated.status === 'ACTIVE') &&
        accessToken &&
        updated.id === activeSession?.id
      ) {
        void fetchRemoteSupportSessionDetail(accessToken, updated.id)
          .then((res) => {
            setIceServers(res.iceServers);
            setTurnConfigured(res.turnConfigured);
          })
          .catch(() => undefined);
      }
      void loadAll();
    };

    const onWebRtcOffer = async (payload: { sessionId: string; sdp: string; type?: RTCSdpType }) => {
      if (!activeSession || payload.sessionId !== activeSession.id) return;
      try {
        closeWebRtcPeer();
        const pc = new RTCPeerConnection({
          iceServers: iceServers.map((s) => ({
            urls: s.urls,
            username: s.username,
            credential: s.credential,
          })),
        });
        peerRef.current = pc;

        pc.ontrack = (event) => {
          const [remoteStream] = event.streams;
          if (videoRef.current && remoteStream) {
            videoRef.current.srcObject = remoteStream;
            setHasRemoteStream(true);
          }
        };

        pc.onconnectionstatechange = () => {
          setIceConnectionState(pc.connectionState);
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit('webrtc:ice-candidate', {
              sessionId: activeSession.id,
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
            });
          }
        };

        await pc.setRemoteDescription({ type: payload.type ?? 'offer', sdp: payload.sdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', {
          sessionId: activeSession.id,
          type: answer.type,
          sdp: answer.sdp,
        });
        setIceConnectionState('negotiating');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'WebRTC answer negotiation failed');
      }
    };

    const onIceCandidate = async (payload: {
      sessionId: string;
      candidate: string;
      sdpMid?: string | null;
      sdpMLineIndex?: number | null;
    }) => {
      if (!activeSession || payload.sessionId !== activeSession.id || !peerRef.current) return;
      try {
        await peerRef.current.addIceCandidate(
          new RTCIceCandidate({
            candidate: payload.candidate,
            sdpMid: payload.sdpMid ?? undefined,
            sdpMLineIndex: payload.sdpMLineIndex ?? undefined,
          })
        );
      } catch {
        // Ignore stale candidate during teardown
      }
    };

    const onWebRtcError = (payload: { sessionId?: string; error?: string }) => {
      if (payload?.error) setError(payload.error);
    };

    socket.on('support:state', onSupportState);
    socket.on('webrtc:offer', onWebRtcOffer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    socket.on('webrtc:error', onWebRtcError);

    return () => {
      socket.off('support:state', onSupportState);
      socket.off('webrtc:offer', onWebRtcOffer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      socket.off('webrtc:error', onWebRtcError);
    };
  }, [socket, activeSession, accessToken, iceServers, closeWebRtcPeer, loadAll]);

  useEffect(() => {
    if (
      !socket ||
      !activeSession ||
      !sessionCredential ||
      (activeSession.status !== 'APPROVED' && activeSession.status !== 'ACTIVE')
    ) {
      return;
    }

    socket.emit(
      'webrtc:join',
      { sessionId: activeSession.id, sessionCredential },
      (ack: { joined: boolean; error?: string }) => {
        if (!ack?.joined) {
          setError(ack?.error ?? 'Failed to join authorized signaling room');
        } else {
          setIceConnectionState('room_joined_awaiting_offer');
        }
      }
    );

    return () => {
      socket.emit('webrtc:leave', { sessionId: activeSession.id });
    };
  }, [socket, activeSession, sessionCredential]);

  useEffect(() => {
    return () => closeWebRtcPeer();
  }, [closeWebRtcPeer]);

  async function handleRequestSupport() {
    if (!accessToken) {
      setAuthModalOpen(true);
      return;
    }
    if (!selectedPairedId) {
      setError('Select an actively paired Android device first.');
      return;
    }
    setRequesting(true);
    setError(null);
    closeWebRtcPeer();
    try {
      const res = await requestRemoteSupportSession(accessToken, {
        pairedDeviceId: selectedPairedId,
        ttlSeconds: 600,
      });
      setActiveSession(res.session);
      setSessionCredential(res.sessionCredential);
      setIceServers(res.iceServers);
      setTurnConfigured(res.turnConfigured);
      setIceConnectionState('awaiting_android_approval');
      await loadAll();
    } catch (err) {
      setError(handleApiError(err));
    } finally {
      setRequesting(false);
    }
  }

  async function handleEndSession() {
    if (!accessToken || !activeSession) return;
    setError(null);
    try {
      const res = await endRemoteSupportSession(
        accessToken,
        activeSession.id,
        'Ended by dashboard operator'
      );
      setActiveSession(res.session);
      setSessionCredential('');
      closeWebRtcPeer();
      await loadAll();
    } catch (err) {
      setError(handleApiError(err));
    }
  }

  const durMins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const durSecs = String(elapsedSeconds % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consent-Based Remote Support"
        subtitle="Authorized WebRTC Android screen-sharing sessions with strict per-session device-owner MediaProjection approval."
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge
              label={turnConfigured ? 'STUN + Ephemeral TURN' : 'STUN Configured (TURN Unconfigured)'}
              tone={turnConfigured ? 'green' : 'amber'}
            />
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading || !accessToken}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="wg-panel space-y-4 rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Headphones className="h-4 w-4 text-emerald-400" />
            Remote Support Controls
          </h2>

          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Select Actively Paired Android Device
            </label>
            <select
              value={selectedPairedId}
              onChange={(e) => setSelectedPairedId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {pairedDevices.length === 0 ? (
                <option value="">No active paired devices</option>
              ) : (
                pairedDevices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceLabel} ({d.registrationId})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs">
            <p className="font-semibold text-slate-200">Enforced Security Guardrails</p>
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Explicit Android owner approval required</span>
            </div>
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Android OS MediaProjection dialog mandatory</span>
            </div>
            <div className="flex items-center gap-2 text-sky-300">
              <MicOff className="h-3.5 w-3.5 shrink-0" />
              <span>Microphone capture disabled</span>
            </div>
            <div className="flex items-center gap-2 text-sky-300">
              <VideoOff className="h-3.5 w-3.5 shrink-0" />
              <span>Camera capture disabled (screen-share only)</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRequestSupport()}
            disabled={requesting || !selectedPairedId || !accessToken}
            className="w-full rounded-lg border border-emerald-400/50 bg-emerald-400/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
          >
            {requesting ? 'Requesting...' : 'Request Screen-Share Support'}
          </button>

          {activeSession &&
            (activeSession.status === 'REQUESTED' ||
              activeSession.status === 'APPROVED' ||
              activeSession.status === 'ACTIVE') && (
              <button
                type="button"
                onClick={() => void handleEndSession()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                End Support Session
              </button>
            )}
        </section>

        <section className="wg-panel-glow flex flex-col justify-between rounded-xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">Live WebRTC Screen Viewer</h2>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 font-mono text-xs text-slate-300">
                <Clock className="h-3.5 w-3.5 text-sky-400" />
                {durMins}:{durSecs}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-slate-400">
                <Wifi className="h-3.5 w-3.5" />
                {iceConnectionState}
              </span>
              <StatusBadge
                label={activeSession?.status ?? 'IDLE'}
                tone={supportTone(activeSession?.status ?? 'IDLE')}
                dot={activeSession?.status === 'ACTIVE'}
              />
            </div>
          </div>

          <div className="relative mt-4 flex min-h-72 items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`max-h-[420px] w-full object-contain ${hasRemoteStream ? 'block' : 'hidden'}`}
            />
            {!hasRemoteStream && (
              <div className="p-6 text-center text-xs text-slate-400">
                <Monitor className="mx-auto mb-2 h-10 w-10 text-slate-600" />
                <p className="font-medium text-slate-200">
                  {activeSession
                    ? `Session ${activeSession.status} (${activeSession.deviceLabel})`
                    : 'No active screen-sharing session'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Stream appears only after the Android owner approves the request and grants the system MediaProjection prompt.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Support Session History</h2>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-400">No support sessions recorded.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div>
                    <p className="font-semibold text-white">{s.deviceLabel}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {new Date(s.requestedAt).toLocaleString()}
                      {s.endReason ? ` • ${s.endReason}` : ''}
                    </p>
                  </div>
                  <StatusBadge label={s.status} tone={supportTone(s.status)} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="wg-panel rounded-xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Pairing & Support Audit Events</h2>
          {auditEvents.length === 0 ? (
            <p className="text-xs text-slate-400">No audit events recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {auditEvents.slice(0, 10).map((evt) => (
                <div
                  key={evt.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div>
                    <p className="font-mono text-[11px] text-emerald-300">{evt.eventType}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(evt.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge
                    label={evt.outcome.toUpperCase()}
                    tone={evt.outcome === 'success' ? 'green' : evt.outcome === 'ended' ? 'blue' : 'rose'}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
