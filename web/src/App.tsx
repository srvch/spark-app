import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { AppShell } from './features/shell/AppShell';
import { LegacyPanel } from './features/shell/LegacyPanel';
import { BrowsePanel } from './features/sparks/BrowsePanel';
import { AdminReports } from './pages/AdminReports';
import { CreateSpark } from './pages/CreateSpark';
import { Inbox } from './pages/Inbox';
import { Login } from './pages/Login';
import { SparkDetail } from './pages/SparkDetail';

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
        <Route path="create" element={legacy(<CreateSpark />)} />
        <Route path="sparks/:id" element={legacy(<SparkDetail />)} />
        <Route path="inbox" element={legacy(<Inbox />)} />
        <Route path="admin" element={legacy(<AdminReports />)} />
      </Route>
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
