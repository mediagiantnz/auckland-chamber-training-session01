import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './lib/auth';
import { TopBar } from './components/TopBar';
import { LoginPage } from './pages/LoginPage';
import { WorkspacesPage } from './pages/WorkspacesPage';
import { WorkspaceDetailPage } from './pages/WorkspaceDetailPage';
import { PackageEditorPage } from './pages/PackageEditorPage';
import { StatsPage } from './pages/StatsPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuth((s) => s.token);
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-paper-50">
      <TopBar />
      <main>{children}</main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/"
        element={<Navigate to="/workspaces" replace />}
      />

      <Route
        path="/workspaces"
        element={
          <RequireAuth>
            <Shell>
              <WorkspacesPage />
            </Shell>
          </RequireAuth>
        }
      />
      <Route
        path="/workspaces/:id"
        element={
          <RequireAuth>
            <Shell>
              <WorkspaceDetailPage />
            </Shell>
          </RequireAuth>
        }
      />
      <Route
        path="/packages/:id"
        element={
          <RequireAuth>
            <Shell>
              <PackageEditorPage />
            </Shell>
          </RequireAuth>
        }
      />
      <Route
        path="/stats"
        element={
          <RequireAuth>
            <Shell>
              <StatsPage />
            </Shell>
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/workspaces" replace />} />
    </Routes>
  );
}
