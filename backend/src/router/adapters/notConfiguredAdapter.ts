import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DhcpDiscoveryResult,
  RouterAdapter,
  RouterCapabilities,
  RouterConnectionTestResult,
  RouterInterfaceInfo,
} from '../types.js';

export class NotConfiguredRouterAdapter implements RouterAdapter {
  public readonly integrationType = 'not_configured' as const;

  public async testConnection(): Promise<RouterConnectionTestResult> {
    return {
      reachable: false,
      authenticated: false,
      status: 'not_configured',
      latencyMs: null,
      message:
        'Router integration is not configured. Configure ROUTER_INTEGRATION_MODE and authorized router settings on the backend.',
      checkedAt: new Date().toISOString(),
    };
  }

  public async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: false,
      connectedClients: false,
      interfaceStatus: false,
      arpNeighbors: false,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons: ['No router integration adapter configured yet.'],
    };
  }

  public async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    return {
      leases: [],
      warnings: ['Router integration not configured'],
      sourceAvailable: false,
    };
  }

  public async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    return [];
  }

  public async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    return [];
  }

  public async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    return [];
  }
}
