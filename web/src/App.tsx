import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { Login } from './pages/Login';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<RequireAuth><h1 className="page">Sparks near you</h1></RequireAuth>} />
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
