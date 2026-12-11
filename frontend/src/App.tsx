import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { useAuth } from './contexts/AuthContext';
import type { Role } from './types';
import LoginPage from './pages/LoginPage';
import AdminPage from './pages/AdminPage';
import GeneralSchedulePage from './pages/GeneralSchedulePage';
import PresidencyPage from './pages/PresidencyPage';
import ChangePasswordPage from './pages/ChangePasswordPage';

interface PrivateRouteProps {
  children: ReactNode;
  roles?: Role[];
}

function PrivateRoute({ children, roles }: PrivateRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="flex items-center justify-center py-16 text-sm text-muted">Carregando...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/escala-geral" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/escala-geral" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/escala-geral" element={<GeneralSchedulePage />} />
        <Route
  path="/admin"
  element={
    <PrivateRoute roles={['ADMIN']}>
      <AdminPage />
    </PrivateRoute>
  }
/>
        <Route
          path="/presidente"
          element={
            <PrivateRoute roles={['PRESIDENT', 'ADMIN']}>
              <PresidencyPage />
            </PrivateRoute>
          }
        />
        <Route
          path="/trocar-senha"
          element={
            <PrivateRoute roles={['ADMIN', 'PRESIDENT']}>
              <ChangePasswordPage />
            </PrivateRoute>
          }
        />
        <Route path="*" element={<Navigate to="/escala-geral" replace />} />
      </Routes>
    </Layout>
  );
}
