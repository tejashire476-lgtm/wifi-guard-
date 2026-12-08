export type DeviceStatus = 'online' | 'offline';
export type DeviceType = 'Android Phone' | 'Laptop' | 'Tablet' | 'Desktop' | 'IoT Sensor';
export type ConsentStatus = 'granted' | 'pending' | 'revoked';
export type PairingStatus = 'paired' | 'not_paired' | 'expired';

export interface DemoDevice {
  id: string;
  name: string;
  localIp: string;
  macAddress: string | null;
  hostname: string | null;
  deviceType: DeviceType;
  status: DeviceStatus;
  connectionTime: string;
  connectedSince: string;
  networkId: string;
  networkName: string;
  signalStrengthDbm: number | null;
  rxMb: number;
  txMb: number;
  consentStatus: ConsentStatus;
  consentPolicyVersion: string;
  pairingStatus: PairingStatus;
  vendor: string;
}

export interface DemoNetwork {
  id: string;
  name: string;
  ssid: string;
  routerModel: string;
  routerIp: string;
  subnetCidr: string;
  integrationMode: 'OpenWrt ubus (HTTPS)' | 'OpenWrt SSH Key' | 'OpenNDS + OpenWrt';
  integrationStatus: 'Preview Ready' | 'Awaiting Phase 5' | 'Not Configured';
  dhcpStatus: 'Active (Preview)' | 'Standby' | 'Unavailable';
  lastSync: string;
  configStatus: 'Valid' | 'Needs Review' | 'Draft';
  captivePortalEnabled: boolean;
}

export interface DemoSession {
  id: string;
  deviceId: string;
  deviceName: string;
  ipAddress: string;
  startTime: string;
  endTime: string | null;
  status: 'active' | 'ended' | 'expired';
  consentRecordId: string;
  consentGranted: boolean;
  networkName: string;
}

export type SecurityLogCategory =
  | 'Authentication'
  | 'Device Connection'
  | 'Consent'
  | 'Remote Sessions'
  | 'Security Alerts';

export type LogSeverity = 'info' | 'warning' | 'critical';
export type LogStatus = 'recorded' | 'acknowledged' | 'action_required';

export interface DemoSecurityLog {
  id: string;
  category: SecurityLogCategory;
  eventType: string;
  timestamp: string;
  device: string;
  user: string;
  description: string;
  severity: LogSeverity;
  status: LogStatus;
}

export interface UsagePoint {
  label: string;
  downloadMb: number;
  uploadMb: number;
  connectedDevices: number;
}

export interface CaptivePortalConfig {
  networkName: string;
  welcomeMessage: string;
  privacyPolicy: string;
  usagePolicy: string;
  continueButtonLabel: string;
  continueActionNote: string;
  disconnectButtonLabel: string;
  disconnectActionNote: string;
  recordTimestamp: boolean;
  recordPolicyVersion: boolean;
  requireExplicitCheckbox: boolean;
  policyVersion: string;
}

export interface DemoPairedAndroidDevice {
  id: string;
  label: string;
  androidVersion: string;
  appVersion: string;
  registrationStatus: 'Registered (Preview)' | 'Pending Scan' | 'Revoked';
  authorizationStatus: 'Authorized — Per-Session Prompt Required' | 'Awaiting Confirmation' | 'Revoked';
  pairedAt: string;
  lastHeartbeat: string;
  consentVersion: string;
}

export interface DemoNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  severity: LogSeverity;
  read: boolean;
}
