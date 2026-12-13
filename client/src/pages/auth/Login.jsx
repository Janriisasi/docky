import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { Button, Field, Input } from '@/components/ui';
import { AuthShell, FormError } from './AuthShell';
const EMAIL_MAX = 50;
const PASSWORD_MAX = 30;

const buildSchema = (emailMax) =>
  z.object({
    email: z
      .string()
      .trim()
      .email('Enter a valid email address')
      .max(emailMax, `Use ${emailMax} characters or fewer`),
    password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX, `Use ${PASSWORD_MAX} characters or fewer`),
  });
export default function Login() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  // An email pre-filled from an invitation link may be longer than the limit; don't lock that person out.
  const emailMax = Math.max(EMAIL_MAX, (params.get('email') ?? '').length);
  const schema = useMemo(() => buildSchema(emailMax), [emailMax]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: params.get('email') ?? '' },
  });
  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(
        /confirm/i.test(error.message)
          ? 'Verify your email first. Check your inbox for the link we sent.'
          : error.message === 'Invalid login credentials'
            ? 'That email and password don\u2019t match.'
            : error.message,
      );
      return;
    }
    navigate(next, { replace: true });
  });
  return (
    <AuthShell title="Log in to DocKy" subtitle="Use the email your company invited.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" maxLength={emailMax} {...register('email')} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            maxLength={PASSWORD_MAX}
            {...register('password')}
          />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
          Log in
        </Button>
      </form>
      <p className="mt-6 text-center text-[15px] text-steel">
        New here?{' '}
        <Link
          to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="font-bold text-cabinet hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}