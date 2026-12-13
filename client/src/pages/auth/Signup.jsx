import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { APP_URL, supabase } from '@/lib/supabase';
import { Button, Field, Input } from '@/components/ui';
import { AuthShell, FormError } from './AuthShell';

const NAME_MAX = 50;
const EMAIL_MAX = 50;
const PASSWORD_MAX = 30;
const MOBILE_DIGITS = 10;

/** Letters (any language, including accents) and single spaces only. */
const cleanName = (v) =>
  v
    .replace(/[^\p{L}\p{M} ]/gu, '')
    .replace(/^ +/, '')
    .replace(/ {2,}/g, ' ')
    .slice(0, NAME_MAX);

/** Digits only, without the +63 / 63 / 0 prefix, so pasted numbers like 0917… or +63917… still work. */
const cleanMobile = (v) => {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('63') && d.length > MOBILE_DIGITS) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return d.slice(0, MOBILE_DIGITS);
};

// An email that came from an invitation is read-only, so the length limit must not block it.
const buildSchema = (emailLocked) => {
  const email = z.string().trim().email('Enter a valid email address');
  return z.object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Enter your full name')
      .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer`)
      .regex(/^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+)*$/u, 'Use letters only'),
    email: emailLocked ? email : email.max(EMAIL_MAX, `Use ${EMAIL_MAX} characters or fewer`),
    mobile_number: z.string().regex(/^9\d{9}$/, 'Enter 10 digits starting with 9, like 917 123 4567'),
    password: z
      .string()
      .min(8, 'Use at least 8 characters')
      .max(PASSWORD_MAX, `Use ${PASSWORD_MAX} characters or fewer`)
      .regex(/[A-Za-z]/, 'Include a letter')
      .regex(/[0-9]/, 'Include a number')
      .regex(/[^A-Za-z0-9]/, 'Include a symbol, like ! or @'),
  });
};

export default function Signup() {
  const [params] = useSearchParams();
  const invite = params.get('invite');
  const emailLocked = !!params.get('email');
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const schema = useMemo(() => buildSchema(emailLocked), [emailLocked]);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { full_name: '', email: params.get('email') ?? '', mobile_number: '', password: '' },
  });

  // Filter what people type or paste as it happens, so disallowed characters never appear.
  const filtered = (name, clean) =>
    register(name, {
      onChange: (e) => setValue(name, clean(e.target.value), { shouldValidate: isSubmitted }),
    });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: {
        // The DB trigger reads invite_token to place the new user in the right company.
        data: {
          full_name: v.full_name,
          mobile_number: `+63${v.mobile_number}`,
          ...(invite ? { invite_token: invite } : {}),
        },
        emailRedirectTo: invite ? `${APP_URL}/invite/${invite}` : `${APP_URL}/`,
      },
    });
    if (error) return setError(error.message);
    // If email confirmation is disabled the user is signed in right away.
    if (data.session) return navigate(invite ? `/invite/${invite}` : '/', { replace: true });
    navigate(`/verify-email?email=${encodeURIComponent(v.email)}`, { replace: true });
  });

  return (
    <AuthShell
      title="Create your account"
      subtitle={
        invite
          ? 'Use the email address your invitation was sent to.'
          : 'You\u2019ll need an invitation from your company admin to see documents.'
      }
    >
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <FormError message={error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" htmlFor="full_name" error={errors.full_name?.message}>
            <Input
              id="full_name"
              autoComplete="name"
              maxLength={NAME_MAX}
              {...filtered('full_name', cleanName)}
            />
          </Field>
          <Field label="Mobile number" htmlFor="mobile" error={errors.mobile_number?.message}>
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-steel"
              >
                +63
              </span>
              <Input
                id="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={MOBILE_DIGITS}
                placeholder="917 123 4567"
                style={{ paddingLeft: '3rem' }}
                {...filtered('mobile_number', cleanMobile)}
              />
            </div>
          </Field>
        </div>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            readOnly={emailLocked}
            maxLength={emailLocked ? undefined : EMAIL_MAX}
            {...register('email')}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="8 to 30 characters with a letter, a number and a symbol."
          error={errors.password?.message}
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            maxLength={PASSWORD_MAX}
            {...register('password')}
          />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <p className="mt-4 text-center text-[15px] text-steel">
        Already have an account?{' '}
        <Link
          to={`/login${invite ? `?next=${encodeURIComponent(`/invite/${invite}`)}` : ''}`}
          className="font-bold text-cabinet hover:underline"
        >
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}