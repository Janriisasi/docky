import { Suspense, lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { isStandalone } from '@/pwa/install';
import { PageLoader } from './ui';
const Landing = lazy(() => import('@/pages/landing/Landing'));
/** Logged-out visitors to "/" in a browser see the landing page; in the installed PWA or on any other URL they go to log in. */
export function RequireAuth({ children }) {
  const { session, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <PageLoader label="Opening DocKy" />;
  if (!session) {
    if (loc.pathname === '/' && !isStandalone())
      return (
        <Suspense fallback={<PageLoader label="Opening DocKy" />}>
          <Landing />
        </Suspense>
      );
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  }
  return <>{children}</>;
}
export function RequireCompany({ children }) {
  const { profile, loading } = useAuth();
  if (loading) return <PageLoader label="Opening DocKy" />;
  if (!profile?.company_id) return <Navigate to="/no-company" replace />;
  return <>{children}</>;
}
export function RequireAdmin({ children }) {
  const { isAdmin, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}
/** Login/signup pages bounce signed-in users home. */
export function GuestOnly({ children }) {
  const { session, loading } = useAuth();
  const params = new URLSearchParams(useLocation().search);
  if (loading) return <PageLoader />;
  if (session) return <Navigate to={params.get('next') || '/'} replace />;
  return <>{children}</>;
}
