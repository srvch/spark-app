import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { Layout } from './components/Layout';
import { AdminReports } from './pages/AdminReports';
import { Browse } from './pages/Browse';
import { CreateSpark } from './pages/CreateSpark';
import { Inbox } from './pages/Inbox';
import { Login } from './pages/Login';
import { SparkDetail } from './pages/SparkDetail';

const protectedPage = (el: JSX.Element) => <RequireAuth><Layout>{el}</Layout></RequireAuth>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={protectedPage(<Browse />)} />
      <Route path="/create" element={protectedPage(<CreateSpark />)} />
      <Route path="/sparks/:id" element={protectedPage(<SparkDetail />)} />
      <Route path="/inbox" element={protectedPage(<Inbox />)} />
      <Route path="/admin" element={protectedPage(<AdminReports />)} />
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
