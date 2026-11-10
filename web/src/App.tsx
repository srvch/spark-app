import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { Layout } from './components/Layout';
import { Browse } from './pages/Browse';
import { Login } from './pages/Login';

const protectedPage = (el: JSX.Element) => <RequireAuth><Layout>{el}</Layout></RequireAuth>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={protectedPage(<Browse />)} />
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
