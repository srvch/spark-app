import { Route, Routes } from 'react-router-dom';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<h1>Sign in</h1>} />
      <Route path="/" element={<h1>Sparks near you</h1>} />
      <Route path="*" element={<p>Page not found</p>} />
    </Routes>
  );
}
