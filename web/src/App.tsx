import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { AppShell } from './features/shell/AppShell';
import { LegacyPanel } from './features/shell/LegacyPanel';
import { BrowsePanel } from './features/sparks/BrowsePanel';
import { AdminReports } from './pages/AdminReports';
import { CreateSpark } from './features/sparks/CreateSpark';
import { Inbox } from './features/inbox/Inbox';
import { Login } from './features/auth/Login';
import { SparkDetail } from './features/sparks/SparkDetail';

const legacy = (el: JSX.Element) => <LegacyPanel>{el}</LegacyPanel>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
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
        <Route path="inbox" element={<Inbox />} />
        <Route path="admin" element={legacy(<AdminReports />)} />
      </Route>
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
