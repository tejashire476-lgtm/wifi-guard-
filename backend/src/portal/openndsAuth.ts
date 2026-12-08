import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError } from '../utils/errors.js';

export interface OpenNdsFasContext {
  clientIp: string | null;
  clientMac: string | null;
  gatewayName: string | null;
  gatewayUrl: string | null;
  originUrl: string | null;
  tok: string;
  hid: string;
  fasTokenHash: string;
  openndsVerified: boolean;
}

export interface SignedPortalTokenPayload {
  sid: string;
  nsid: string;
  exp: number;
}

function getPortalSigningSecret(): string {
  const configured =
    process.env.PORTAL_SESSION_SECRET?.trim() ||
    process.env.SESSION_ENCRYPTION_KEY?.trim() ||
    '';
  if (configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'PORTAL_SESSION_SECRET (min 16 chars) is required in production'
    );
  }
  // Ephemeral process-local secret only for non-production local testing
  return EPHEMERAL_DEV_PORTAL_SECRET;
}

const EPHEMERAL_DEV_PORTAL_SECRET = createHash('sha256')
  .update(`wifi-guard-dev-portal-${process.pid}-${Date.now()}`)
  .digest('hex');

export function signPortalSessionToken(
  payload: SignedPortalTokenPayload
): string {
  const secret = getPortalSigningSecret();
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyPortalSessionToken(
  token: string
): SignedPortalTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new UnauthorizedError('Malformed portal session token');
  }
  const [body, sig] = parts;
  if (!body || !sig) {
    throw new UnauthorizedError('Malformed portal session token');
  }

  const secret = getPortalSigningSecret();
  const expectedSig = createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');

  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    throw new UnauthorizedError('Invalid portal session token signature');
  }

  let parsed: SignedPortalTokenPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SignedPortalTokenPayload;
  } catch {
    throw new UnauthorizedError('Unreadable portal session token payload');
  }

  if (
    !parsed.sid ||
    !parsed.nsid ||
    typeof parsed.exp !== 'number' ||
    parsed.exp * 1000 <= Date.now()
  ) {
    throw new UnauthorizedError('Portal session token has expired');
  }

  return parsed;
}

/**
 * Computes OpenNDS FAS Level 1/2 `hid` hash: sha256(tok + faskey)
 */
export function computeOpenNdsHid(tok: string, fasKey: string): string {
  return createHash('sha256').update(`${tok}${fasKey}`).digest('hex');
}

/**
 * Parses and cryptographically verifies OpenNDS FAS query payload (`fas`, optional `iv`).
 * Never trusts client-submitted IP/MAC/tok without matching OPENNDS_FAS_KEY verification.
 */
export function verifyOpenNdsFasRequest(input: {
  fas?: string;
  iv?: string;
  tok?: string;
  hid?: string;
  fasKey?: string;
}): OpenNdsFasContext {
  const fasKey = input.fasKey ?? process.env.OPENNDS_FAS_KEY?.trim() ?? '';
  if (!fasKey) {
    throw new UnauthorizedError(
      'OpenNDS FAS key (OPENNDS_FAS_KEY) is not configured on the backend'
    );
  }

  let queryString = '';
  if (input.fas && input.iv) {
    // OpenNDS FAS Secure Level 2: AES-256-CBC encrypted base64 payload
    const key = createHash('sha256').update(fasKey).digest();
    const ivBuf = Buffer.from(input.iv, 'hex');
    if (ivBuf.length !== 16) {
      throw new UnauthorizedError('Invalid OpenNDS FAS initialization vector');
    }
    try {
      const decipher = createDecipheriv('aes-256-cbc', key, ivBuf);
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(input.fas, 'base64')),
        decipher.final(),
      ]);
      queryString = decrypted.toString('utf8');
    } catch {
      throw new UnauthorizedError('Failed to decrypt OpenNDS FAS payload');
    }
  } else if (input.fas) {
    // OpenNDS FAS Secure Level 1: base64-encoded key=value query string
    queryString = Buffer.from(input.fas, 'base64').toString('utf8');
  } else if (input.tok && input.hid) {
    queryString = `tok=${encodeURIComponent(input.tok)}&hid=${encodeURIComponent(input.hid)}`;
  } else {
    throw new UnauthorizedError('Missing OpenNDS FAS authentication parameters');
  }

  // OpenNDS uses `, ` or `&` depending on version/configuration
  const normalizedQuery = queryString.replace(/,\s+/g, '&');
  const params = new URLSearchParams(normalizedQuery);
  const tok = params.get('tok')?.trim() ?? '';
  const hid = params.get('hid')?.trim().toLowerCase() ?? '';

  if (!tok || !hid) {
    throw new UnauthorizedError('OpenNDS FAS payload missing tok or hid');
  }

  const expectedHid = computeOpenNdsHid(tok, fasKey).toLowerCase();
  const hidBuf = Buffer.from(hid, 'utf8');
  const expectedBuf = Buffer.from(expectedHid, 'utf8');

  if (hidBuf.length !== expectedBuf.length || !timingSafeEqual(hidBuf, expectedBuf)) {
    throw new UnauthorizedError('OpenNDS FAS hid signature verification failed');
  }

  const fasTokenHash = createHash('sha256')
    .update(`${tok}:${hid}`)
    .digest('hex');

  return {
    clientIp: params.get('clientip')?.trim() || null,
    clientMac: params.get('clientmac')?.trim() || null,
    gatewayName: params.get('gatewayname')?.trim() || null,
    gatewayUrl: params.get('gatewayurl')?.trim() || null,
    originUrl: params.get('originurl')?.trim() || null,
    tok,
    hid,
    fasTokenHash,
    openndsVerified: true,
  };
}
