import { ProfilePage } from './features/trust/ProfilePage';
import { HostDashboard } from './features/host/HostDashboard';
import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { AppShell } from './features/shell/AppShell';
import { BrowsePanel } from './features/sparks/BrowsePanel';
import { AdminReports } from './features/admin/AdminReports';
import { CreateSpark } from './features/sparks/CreateSpark';
import { Inbox } from './features/inbox/Inbox';
import { Profile } from './features/profile/Profile';
import { PublicSpark } from './features/public/PublicSpark';
import { Login } from './features/auth/Login';
import { SparkDetail } from './features/sparks/SparkDetail';
import { SparkChatPage } from './features/chat/SparkChatPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/join/:id" element={<PublicSpark />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<BrowsePanel />} />
        <Route path="create" element={<CreateSpark />} />
        <Route path="sparks/:id" element={<SparkDetail />} />
        <Route path="sparks/:id/chat" element={<SparkChatPage />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="profile" element={<Profile />} />
        <Route path="host" element={<HostDashboard />} />
        <Route path="admin" element={<AdminReports />} />
        <Route path="people/:id" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<p className="sp-center sp-muted">Page not found</p>} />
    </Routes>
  );
}
