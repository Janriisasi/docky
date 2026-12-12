import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { rpcError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Button, ButtonLink, PageLoader } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { AuthShell, FormError } from './AuthShell';
export default function Invite() {
  const { token = '' } = useParams();
  const { session, profile, refreshProfile, signOut, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const inv = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_invitation', { p_token: token });
      if (error) throw rpcError(error);
      return data?.[0] ?? null;
    },
  });
  if (inv.isLoading || authLoading) return <PageLoader label="Checking your invitation" />;
  const i = inv.data;
  if (!i) {
    return (
      <AuthShell
        title="Invitation not found"
        subtitle="The link may be incomplete. Ask your admin to send a new invitation."
      >
        <ButtonLink to="/login" variant="primary">
          Go to log in
        </ButtonLink>
      </AuthShell>
    );
  }
  const alreadyIn = profile?.company_id && i.status === 'accepted';
  const wrongUser = session && profile && profile.email.toLowerCase() !== i.email.toLowerCase();
  const accept = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('accept_invitation', { p_token: token });
    if (error) {
      setBusy(false);
      return setError(rpcError(error).message);
    }
    await refreshProfile();
    toast.success(`Welcome to ${i.company_name}`);
    navigate('/', { replace: true });
  };
  return (
    <AuthShell
      title={`Join ${i.company_name}`}
      subtitle={<>You're invited as {i.role === 'reviewer' ? 'a reviewer' : 'an employee'}.</>}
    >
      <div className="card-edge mb-6">
        <div className="flex items-center justify-between px-4 pb-1.5 pt-3 text-[13px] font-bold text-steel">
          <span>Invitation</span>
          <span>{i.status === 'pending' ? `Expires ${fmtDate(i.expires_at)}` : i.status}</span>
        </div>
        <div className="h-[2px] bg-margin/80" />
        <dl
          className="ruled grid grid-cols-[6rem_1fr] px-4 pb-2 text-[15px] leading-[28px]"
          style={{ backgroundPosition: '0 0' }}
        >
          <dt className="text-steel">Company</dt>
          <dd className="font-bold">{i.company_name}</dd>
          <dt className="text-steel">Role</dt>
          <dd className="font-bold capitalize">{i.role}</dd>
          <dt className="text-steel">Email</dt>
          <dd className="break-all font-bold">{i.email}</dd>
        </dl>
      </div>

      <FormError message={error} />

      {alreadyIn && !wrongUser ? (
        <ButtonLink to="/" variant="primary" size="lg" className="w-full">
          Open DocKy
        </ButtonLink>
      ) : i.status !== 'pending' ? (
        <p className="flex gap-2 text-steel">
          <Icon name="alert" className="text-bad" />
          This invitation is {i.status}. Ask your admin for a new one.
        </p>
      ) : !session ? (
        <div className="space-y-3">
          <ButtonLink
            to={`/signup?invite=${token}&email=${encodeURIComponent(i.email)}`}
            variant="primary"
            size="lg"
            className="w-full"
          >
            Create account and join
          </ButtonLink>
          <ButtonLink
            to={`/login?email=${encodeURIComponent(i.email)}&next=${encodeURIComponent(`/invite/${token}`)}`}
            size="lg"
            className="w-full"
          >
            I already have an account
          </ButtonLink>
        </div>
      ) : wrongUser ? (
        <div className="space-y-3">
          <p className="text-steel">
            You're logged in as <b className="text-ink">{profile.email}</b>. Log out, then open this link
            again with {i.email}.
          </p>
          <Button onClick={signOut} size="lg" className="w-full" icon="logout">
            Log out
          </Button>
        </div>
      ) : (
        <Button onClick={accept} loading={busy} variant="primary" size="lg" className="w-full">
          Accept and join {i.company_name}
        </Button>
      )}
      <p className="mt-6 text-sm text-steel">
        <Link to="/login" className="hover:underline">
          Back to log in
        </Link>
      </p>
    </AuthShell>
  );
}
