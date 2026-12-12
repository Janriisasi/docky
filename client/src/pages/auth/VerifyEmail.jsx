import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { APP_URL, supabase } from '@/lib/supabase';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { AuthShell } from './AuthShell';
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const email = params.get('email') ?? '';
  const [sending, setSending] = useState(false);
  const resend = async () => {
    if (!email) return;
    setSending(true);
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${APP_URL}/` },
    });
    setSending(false);
    if (error) toast.error(error.message);
    else toast.success('Verification email sent again');
  };
  return (
    <AuthShell title="Check your email">
      <div className="card-edge border-t-[3px] border-t-margin p-5">
        <Icon name="mail" size={26} className="text-cabinet" />
        <p className="mt-3 text-[17px]">
          We sent a verification link to {email ? <b className="break-all">{email}</b> : 'your email address'}
          .
        </p>
        <p className="mt-2 text-steel">
          Open it on this device to finish setting up your account. It can take a minute to arrive; check spam
          if you don't see it.
        </p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        {email && (
          <Button onClick={resend} loading={sending} icon="refresh">
            Send the link again
          </Button>
        )}
        <Link
          to="/login"
          className="inline-flex h-10 items-center px-2 font-bold text-cabinet hover:underline"
        >
          Back to log in
        </Link>
      </div>
    </AuthShell>
  );
}
