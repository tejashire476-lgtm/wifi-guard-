import { LocalDiscoveryAdapter } from './adapters/localDiscoveryAdapter.js';
import { NotConfiguredRouterAdapter } from './adapters/notConfiguredAdapter.js';
import { OpenWrtRouterAdapter } from './adapters/openwrtAdapter.js';
import { StandardRouterAdapter } from './adapters/standardRouterAdapter.js';
import type { RouterAdapter, RouterIntegrationType } from './types.js';

export function resolveIntegrationTypeFromEnv(
  raw?: string
): RouterIntegrationType {
  switch (raw?.trim().toLowerCase()) {
    case 'openwrt_ubus':
    case 'ubus':
      return 'openwrt_ubus';
    case 'openwrt_ssh':
    case 'ssh':
      return 'openwrt_ssh';
    case 'standard_router':
    case 'standard':
      return 'standard_router';
    case 'local_os_discovery':
    case 'local':
      return 'local_os_discovery';
    default:
      return 'not_configured';
  }
}

export function createRouterAdapterFromConfig(options: {
  integrationType: RouterIntegrationType;
  routerIp: string | null;
}): RouterAdapter {
  const mode = options.integrationType;

  if (mode === 'openwrt_ubus') {
    const ubusUrl = process.env.ROUTER_UBUS_URL?.trim() ?? '';
    const username = process.env.ROUTER_UBUS_USERNAME?.trim() ?? '';
    const password = process.env.ROUTER_UBUS_PASSWORD ?? '';
    if (!ubusUrl || !username || !password) {
      return new NotConfiguredRouterAdapter();
    }
    return new OpenWrtRouterAdapter({
      mode: 'openwrt_ubus',
      ubusUrl,
      username,
      password,
    });
  }

  if (mode === 'openwrt_ssh') {
    const host = (options.routerIp || process.env.ROUTER_HOST)?.trim() ?? '';
    const port = Number(process.env.ROUTER_PORT ?? 22);
    const username = process.env.ROUTER_SSH_USER?.trim() ?? '';
    const privateKeyPath =
      process.env.ROUTER_SSH_PRIVATE_KEY_PATH?.trim() ?? '';
    const knownHostsPath =
      process.env.ROUTER_SSH_KNOWN_HOSTS_PATH?.trim() ?? '';
    if (!host || !username || !privateKeyPath || !knownHostsPath) {
      return new NotConfiguredRouterAdapter();
    }
    return new OpenWrtRouterAdapter({
      mode: 'openwrt_ssh',
      host,
      port: Number.isInteger(port) && port > 0 ? port : 22,
      username,
      privateKeyPath,
      knownHostsPath,
    });
  }

  if (mode === 'standard_router') {
    if (!options.routerIp) {
      return new NotConfiguredRouterAdapter();
    }
    return new StandardRouterAdapter({
      routerIp: options.routerIp,
      officialApiUrl: process.env.ROUTER_OFFICIAL_API_URL?.trim() || null,
    });
  }

  if (mode === 'local_os_discovery') {
    return new LocalDiscoveryAdapter();
  }

  return new NotConfiguredRouterAdapter();
}
