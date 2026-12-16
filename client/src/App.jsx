import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageLoader } from './components/ui';
import { InstallPromptModal } from './pwa/InstallPromptModal';
import { AppLayout } from './components/AppLayout';
import { GuestOnly, RequireAdmin, RequireAuth, RequireCompany } from './components/Guards';
import Login from './pages/auth/Login';
import Signup from './pages/auth/Signup';
import VerifyEmail from './pages/auth/VerifyEmail';
import Invite from './pages/auth/Invite';
import Onboarding from './pages/auth/Onboarding';
import Dashboard from './pages/Dashboard';
import Documents from './pages/Documents';
import NewDocument from './pages/NewDocument';
import Review from './pages/Review';
import Assistant from './pages/Assistant';
import Trash from './pages/Trash';
import Users from './pages/admin/Users';
import Audit from './pages/admin/Audit';
import Settings from './pages/Settings';
// The detail page pulls in the PDF renderer, so load it only when a document is opened.
const Landing = lazy(() => import('./pages/landing/Landing'));
const DocumentDetail = lazy(() => import('./pages/DocumentDetail'));
export default function App() {
  return (
    <>
      <InstallPromptModal />
      <Routes>
      <Route
        path="/login"
        element={
          <GuestOnly>
            <Login />
          </GuestOnly>
        }
      />
      <Route
        path="/signup"
        element={
          <GuestOnly>
            <Signup />
          </GuestOnly>
        }
      />
      <Route
        path="/welcome"
        element={
          <Suspense fallback={<PageLoader />}>
            <Landing />
          </Suspense>
        }
      />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/invite/:token" element={<Invite />} />
      {/* Open to visitors too: signed-out people see the "get started" choices, signed-in people their setup step. */}
      <Route path="/onboarding" element={<Onboarding />} />
      <Route path="/no-company" element={<Navigate to="/onboarding" replace />} />

      <Route
        element={
          <RequireAuth>
            <RequireCompany>
              <AppLayout />
            </RequireCompany>
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="documents" element={<Documents />} />
        <Route path="documents/new" element={<NewDocument />} />
        <Route
          path="documents/:id"
          element={
            <Suspense fallback={<PageLoader label="Opening document" />}>
              <DocumentDetail />
            </Suspense>
          }
        />
        <Route path="review" element={<Review />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="trash" element={<Trash />} />
        <Route
          path="admin/users"
          element={
            <RequireAdmin>
              <Users />
            </RequireAdmin>
          }
        />
        <Route
          path="admin/audit"
          element={
            <RequireAdmin>
              <Audit />
            </RequireAdmin>
          }
        />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}