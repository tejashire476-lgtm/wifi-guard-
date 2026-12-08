import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load backend/.env first, then fallback to repo root .env without overriding already set vars
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PLACEHOLDER_SECRET = 'CONFIGURE_SECURELY_ON_SERVER_ONLY';

export interface BackendSupabaseEnv {
  supabaseUrl: string;
  supabaseSecretKey: string;
}

export interface ServerConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsAllowedOrigins: string[];
  bodyLimit: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authRateLimitMax: number;
  routerIntegrationMode: string;
}

export function isSupabaseServerConfigured(): boolean {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? '';
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY?.trim() ?? '';
  return Boolean(
    supabaseUrl &&
      supabaseSecretKey &&
      supabaseSecretKey !== PLACEHOLDER_SECRET
  );
}

export function getSupabaseServerEnv(): BackendSupabaseEnv {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? '';
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY?.trim() ?? '';

  if (!supabaseUrl) {
    throw new Error('Missing SUPABASE_URL in backend environment.');
  }
  if (!supabaseSecretKey || supabaseSecretKey === PLACEHOLDER_SECRET) {
    throw new Error(
      'Missing valid SUPABASE_SECRET_KEY in backend environment (configure server-side only).'
    );
  }

  return { supabaseUrl, supabaseSecretKey };
}

export function getServerConfig(): ServerConfig {
  const rawEnv = process.env.NODE_ENV?.trim();
  const nodeEnv =
    rawEnv === 'production' || rawEnv === 'test' ? rawEnv : 'development';

  const parsedPort = Number(process.env.APP_PORT ?? process.env.PORT ?? 4000);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 4000;

  const rawOrigins =
    process.env.CORS_ALLOWED_ORIGIN?.trim() ||
    'http://localhost:5173,http://127.0.0.1:5173';
  const corsAllowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    port,
    corsAllowedOrigins,
    bodyLimit: '100kb',
    rateLimitWindowMs: 15 * 60 * 1000,
    rateLimitMax: 200,
    authRateLimitMax: 30,
    routerIntegrationMode:
      process.env.ROUTER_INTEGRATION_MODE?.trim() || 'not_configured',
  };
}
