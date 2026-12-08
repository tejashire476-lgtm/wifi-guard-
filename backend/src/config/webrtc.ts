import { createHmac } from 'node:crypto';

export interface IceServerEntry {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface WebRtcIceConfigResult {
  iceServers: IceServerEntry[];
  turnConfigured: boolean;
  credentialExpiresAt: string;
}

/**
 * Generates session-scoped WebRTC ICE server entries.
 * Never exposes WEBRTC_TURN_SHARED_SECRET; only issues time-limited HMAC-SHA1 TURN tokens.
 */
export function buildSessionIceConfig(options: {
  sessionId: string;
  userId: string;
  ttlSeconds?: number;
}): WebRtcIceConfigResult {
  const stunRaw =
    process.env.WEBRTC_STUN_URLS?.trim() || 'stun:stun.l.google.com:19302';
  const stunUrls = stunRaw
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  const turnRaw = process.env.WEBRTC_TURN_URLS?.trim() || '';
  const turnUrls = turnRaw
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const turnSecret = process.env.WEBRTC_TURN_SHARED_SECRET?.trim() || '';

  const ttlSeconds = Math.max(
    60,
    Math.min(
      3600,
      options.ttlSeconds ?? Number(process.env.WEBRTC_TURN_TTL_SECONDS || 600)
    )
  );
  const expiryEpoch = Math.floor(Date.now() / 1000) + ttlSeconds;
  const credentialExpiresAt = new Date(expiryEpoch * 1000).toISOString();

  const iceServers: IceServerEntry[] = [];
  if (stunUrls.length > 0) {
    iceServers.push({ urls: stunUrls });
  }

  let turnConfigured = false;
  if (turnUrls.length > 0 && turnSecret.length >= 16) {
    const ephemeralUsername = `${expiryEpoch}:${options.sessionId}:${options.userId}`;
    const ephemeralCredential = createHmac('sha1', turnSecret)
      .update(ephemeralUsername)
      .digest('base64');

    iceServers.push({
      urls: turnUrls,
      username: ephemeralUsername,
      credential: ephemeralCredential,
    });
    turnConfigured = true;
  }

  return {
    iceServers,
    turnConfigured,
    credentialExpiresAt,
  };
}
