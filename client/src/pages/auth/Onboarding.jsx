import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { Icon } from '@/components/Icon';
import { Button, Field, Input, PageLoader, Textarea, cx } from '@/components/ui';
import { AuthShell, FormError } from './AuthShell';

// Remembers the choice made before signing up, so it survives email verification.
const INTENT_KEY = 'docky.onboarding_intent';

const schema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters').max(80, 'Keep it under 80 characters'),
});

/** Pulls the token out of a pasted invitation link (or accepts the bare token). */
const tokenFrom = (text) => {
  const t = text.trim();
  const m = t.match(/\/invite\/([A-Za-z0-9]+)/);
  if (m) return m[1];
  return /^[A-Za-z0-9]{32,}$/.test(t) ? t : null;
};

function Choice({ icon, title, body, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(
        'flex w-full items-start gap-4 rounded-card border-2 p-4 text-left transition-colors',
        active ? 'border-cabinet bg-cabinet/10' : 'border-rule bg-card hover:border-steel/60',
      )}
    >
      <span
        className={cx(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
          active ? 'bg-cabinet text-card' : 'bg-desk text-cabinet',
        )}
      >
        <Icon name={icon} size={22} />
      </span>
      <span>
        <span className="block text-[17px] font-extrabold leading-tight">{title}</span>
        <span className="mt-0.5 block text-[15px] text-steel">{body}</span>
      </span>
    </button>
  );
}

export default function Onboarding() {
  const { session, profile, refreshProfile, signOut, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [mode, setMode] = useState(null); // null | 'create' | 'join'
  const [startQuery, setStartQuery] = useState('');

  const pending = useQuery({
    queryKey: ['my-join-request', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_join_request');
      if (error) throw rpcError(error);
      return data?.[0] ?? null;
    },
  });

  // Coming from the front door: open the step they asked for.
  useEffect(() => {
    if (!session) return;
    try {
      const intent = localStorage.getItem(INTENT_KEY);
      if (intent === 'create' || intent === 'join') setMode(intent);
      localStorage.removeItem(INTENT_KEY);
    } catch {
      /* storage blocked: they just pick again */
    }
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // While a request is waiting, check every few seconds whether an admin has approved it.
  useEffect(() => {
    if (!pending.data) return;
    const iv = setInterval(() => {
      refreshProfile();
      pending.refetch();
    }, 6000);
    return () => clearInterval(iv);
  }, [pending.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || pending.isLoading) return <PageLoader label="Setting things up" />;
  if (!session) return <GuestStart />;
  if (profile?.company_id) return <Navigate to="/" replace />;

  const done = async (message) => {
    await refreshProfile();
    qc.invalidateQueries();
    toast.success(message);
    navigate('/', { replace: true });
  };

  // A request is already waiting: that is the only thing to show.
  if (pending.data) {
    return (
      <AuthShell title="Waiting for approval" subtitle="An admin of the company has to let you in.">
        <div className="card-edge border-t-[3px] border-t-margin p-5">
          <Icon name="clock" size={26} className="text-cabinet" />
          <p className="mt-3 text-[17px]">
            You asked to join <b>{pending.data.company_name}</b>.
          </p>
          <p className="mt-2 text-steel">
            We'll let you in as soon as an admin approves. You can leave this page open, or come back later
            and log in.
          </p>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button
            icon="x"
            onClick={async () => {
              await supabase.rpc('cancel_join_request');
              qc.invalidateQueries({ queryKey: ['my-join-request'] });
            }}
          >
            Cancel request
          </Button>
          <Button variant="ghost" icon="logout" onClick={signOut}>
            Log out
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={profile?.full_name ? `Welcome, ${profile.full_name.split(' ')[0]}` : 'Set up your workspace'}
      subtitle="DocKy keeps documents inside a company. Start your own, or join one that already uses DocKy."
    >
      <div className="space-y-3">
        <Choice
          icon="plus"
          active={mode === 'create'}
          onClick={() => setMode('create')}
          title="Create a new company"
          body="You become its admin and can invite your team."
        />
        <Choice
          icon="users"
          active={mode === 'join'}
          onClick={() => setMode('join')}
          title="Join an existing company"
          body="Find it by name and ask its admin to let you in."
        />
      </div>

      {mode === 'create' && (
        <CreateCompany
          onExists={(name) => {
            setStartQuery(name);
            setMode('join');
          }}
          onCreated={() => done('Your company is ready. You are its admin.')}
        />
      )}
      {mode === 'join' && (
        <JoinCompany key={startQuery} initialQuery={startQuery} onSent={() => pending.refetch()} />
      )}

      <InviteLink />

      <p className="mt-8 flex flex-wrap items-center gap-x-3 text-sm text-steel">
        Signed in as <b className="break-all text-ink">{profile?.email}</b>
        <button onClick={signOut} className="font-bold text-cabinet hover:underline">
          Log out
        </button>
      </p>
    </AuthShell>
  );
}

function CreateCompany({ onCreated, onExists }) {
  const [error, setError] = useState(null);
  const [existing, setExisting] = useState(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const submit = handleSubmit(async ({ name }) => {
    setError(null);
    setExisting(null);
    const { error } = await supabase.rpc('create_company', { p_name: name });
    if (error) {
      const msg = rpcError(error).message;
      if (msg.startsWith('COMPANY_EXISTS')) return setExisting(name);
      return setError(msg);
    }
    await onCreated();
  });

  return (
    <form onSubmit={submit} className="mt-6 space-y-4 border-t border-rule pt-6" noValidate>
      <FormError message={error} />
      <Field
        label="Company name"
        htmlFor="company_name"
        error={errors.name?.message}
        hint="You can't change this later, so check the spelling."
      >
        <Input
          id="company_name"
          autoFocus
          autoComplete="organization"
          placeholder="Acme Trading Co."
          {...register('name')}
        />
      </Field>
      {existing && (
        <div role="alert" className="rounded border border-warn/40 bg-warn/10 p-3 text-[15px]">
          <p>
            <b>{existing}</b> is already on DocKy. If it's your company, ask to join it instead.
          </p>
          <Button type="button" size="sm" className="mt-2" icon="users" onClick={() => onExists(existing)}>
            Find it and ask to join
          </Button>
        </div>
      )}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
        Create company
      </Button>
    </form>
  );
}

function JoinCompany({ initialQuery, onSent }) {
  const [q, setQ] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [picked, setPicked] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const results = useQuery({
    queryKey: ['company-search', debounced],
    enabled: debounced.length >= 3,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_companies', { p_query: debounced });
      if (error) throw rpcError(error);
      return data ?? [];
    },
  });

  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('request_to_join', {
      p_company_id: picked.id,
      p_message: message || null,
    });
    setBusy(false);
    if (error) return setError(rpcError(error).message);
    toast.success(`Request sent to ${picked.name}`);
    onSent();
  };

  return (
    <div className="mt-6 space-y-4 border-t border-rule pt-6">
      <FormError message={error} />
      <Field label="Company name" htmlFor="company_search" hint="Type at least 3 letters.">
        <div className="relative">
          <Icon
            name="search"
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-steel"
          />
          <Input
            id="company_search"
            autoFocus
            className="pl-10"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPicked(null);
            }}
            placeholder="Search for your company"
          />
        </div>
      </Field>

      {debounced.length >= 3 &&
        (results.isLoading ? (
          <p className="text-steel">Searching…</p>
        ) : results.data?.length ? (
          <ul
            className="divide-y divide-rule/60 rounded border border-rule bg-card"
            role="listbox"
            aria-label="Matching companies"
          >
            {results.data.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={picked?.id === c.id}
                  onClick={() => setPicked(c)}
                  className={cx(
                    'flex w-full items-center justify-between gap-3 px-3 py-3 text-left hover:bg-desk',
                    picked?.id === c.id && 'bg-cabinet/10 font-bold',
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  {picked?.id === c.id && <Icon name="check" size={18} className="text-cabinet" />}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-steel">
            No company with that name yet. Check the spelling, or go back and create it.
          </p>
        ))}

      {picked && (
        <>
          <Field
            label="Message to the admin (optional)"
            htmlFor="join_msg"
            hint="Say who you are so they can recognise you."
          >
            <Textarea
              id="join_msg"
              rows={2}
              maxLength={300}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          <Button variant="primary" size="lg" className="w-full" icon="send" loading={busy} onClick={send}>
            Ask to join {picked.name}
          </Button>
        </>
      )}
    </div>
  );
}

/** Paste an invitation link (or bare token) and open it. */
function InviteForm({ autoFocus }) {
  const [text, setText] = useState('');
  const navigate = useNavigate();
  const token = tokenFrom(text);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (token) navigate(`/invite/${token}`);
      }}
      className="mt-3 flex gap-2"
    >
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus={autoFocus}
        placeholder="Paste the link from your email"
        aria-label="Invitation link"
      />
      <Button type="submit" variant="primary" disabled={!token}>
        Open
      </Button>
    </form>
  );
}

function InviteLink() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-6 border-t border-rule pt-4">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 text-[15px] font-bold text-cabinet hover:underline"
        aria-expanded={open}
      >
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={17} /> I have an invitation link
      </button>
      {open && <InviteForm />}
    </div>
  );
}

/**
 * The front door for people who are not signed in (the landing page's "I have an invitation"
 * button comes here). Creating or joining a company needs an account, so those two choices go
 * to signup, and onboarding picks the choice back up afterwards. An invitation link goes
 * straight to its own page, which handles signup by itself.
 */
export function GuestStart() {
  const navigate = useNavigate();
  const [showInvite, setShowInvite] = useState(false);
  const go = (intent) => {
    try {
      localStorage.setItem(INTENT_KEY, intent);
    } catch {
      /* storage blocked: they just pick again after signing up */
    }
    navigate('/signup');
  };
  return (
    <AuthShell
      title="Get started with DocKy"
      subtitle="DocKy keeps documents inside a company. Which sounds like you?"
    >
      <div className="space-y-3">
        <Choice
          icon="mail"
          active={showInvite}
          onClick={() => setShowInvite((v) => !v)}
          title="I have an invitation"
          body="Open the link from the email your company admin sent you."
        />
        {showInvite && <InviteForm autoFocus />}
        <Choice
          icon="plus"
          onClick={() => go('create')}
          title="I'm starting a company"
          body="Create an account, then name your company. You become its admin."
        />
        <Choice
          icon="users"
          onClick={() => go('join')}
          title="My company already uses DocKy"
          body="Create an account, then find it by name and ask its admin to let you in."
        />
      </div>
      <p className="mt-8 text-center text-[15px] text-steel">
        Already have an account?{' '}
        <Link to="/login?next=%2Fonboarding" className="font-bold text-cabinet hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}