import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { CloudAuthModal } from './components/CloudAuthModal';
import { SupabaseAuthProvider } from './context/SupabaseAuthContext';
import { AndroidPairingPage } from './pages/AndroidPairingPage';
import { CaptivePortalPage } from './pages/CaptivePortalPage';
import { ConnectedDevicesPage } from './pages/ConnectedDevicesPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeviceDetailsPage } from './pages/DeviceDetailsPage';
import { DeviceSessionsPage } from './pages/DeviceSessionsPage';
import { GuestPortalPage } from './pages/GuestPortalPage';
import { NetworkAnalyticsPage } from './pages/NetworkAnalyticsPage';
import { NetworkManagementPage } from './pages/NetworkManagementPage';
import { PortalPolicyViewPage } from './pages/PortalPolicyViewPage';
import { RemoteSupportPage } from './pages/RemoteSupportPage';
import { SecurityLogsPage } from './pages/SecurityLogsPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <SupabaseAuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <CloudAuthModal />
        <Routes>
          <Route path="/portal" element={<GuestPortalPage />} />
          <Route
            path="/portal/privacy"
            element={<PortalPolicyViewPage type="privacy" />}
          />
          <Route
            path="/portal/usage"
            element={<PortalPolicyViewPage type="usage" />}
          />
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="devices" element={<ConnectedDevicesPage />} />
            <Route path="devices/:id" element={<DeviceDetailsPage />} />
            <Route path="networks" element={<NetworkManagementPage />} />
            <Route path="captive-portal" element={<CaptivePortalPage />} />
            <Route path="sessions" element={<DeviceSessionsPage />} />
            <Route path="analytics" element={<NetworkAnalyticsPage />} />
            <Route path="security-logs" element={<SecurityLogsPage />} />
            <Route path="android-pairing" element={<AndroidPairingPage />} />
            <Route path="remote-support" element={<RemoteSupportPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SupabaseAuthProvider>
  );
}

export default App;
