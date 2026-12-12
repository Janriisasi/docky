import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui';
import { AuthShell } from './AuthShell';
export default function NoCompany() {
  const { profile, signOut, refreshProfile } = useAuth();
  if (profile?.company_id) return <Navigate to="/" replace />;
  return (
    <AuthShell
      title="You need an invitation to join a company"
      subtitle="DocKy accounts belong to a company. Ask your company admin to invite this email address, then open the link in the invitation email."
    >
      <div className="card-edge p-4 text-[15px]">
        Signed in as <b className="break-all">{profile?.email}</b>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="primary" icon="refresh" onClick={() => refreshProfile()}>
          I've accepted an invitation
        </Button>
        <Button icon="logout" onClick={signOut}>
          Log out
        </Button>
      </div>
    </AuthShell>
  );
}
