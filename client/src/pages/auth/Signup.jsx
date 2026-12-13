import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { APP_URL, supabase } from '@/lib/supabase';
import { Button, Field, Input } from '@/components/ui';
import { AuthShell, FormError } from './AuthShell';
const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name').max(120),
  email: z.string().trim().email('Enter a valid email address'),
  mobile_number: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{7,16}$/, 'Enter a mobile number like +63 917 123 4567'),
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .regex(/[A-Za-z]/, 'Include a letter')
    .regex(/[0-9]/, 'Include a number'),
});
export default function Signup() {
  const [params] = useSearchParams();
  const invite = params.get('invite');
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: params.get('email') ?? '' },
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
          mobile_number: v.mobile_number.replace(/[\s-]/g, ''),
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
            <Input id="full_name" autoComplete="name" {...register('full_name')} />
          </Field>
          <Field label="Mobile number" htmlFor="mobile" error={errors.mobile_number?.message}>
            <Input
              id="mobile"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+63 917 123 4567"
              {...register('mobile_number')}
            />
          </Field>
        </div>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            readOnly={!!params.get('email')}
            {...register('email')}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="At least 8 characters with a letter and a number."
          error={errors.password?.message}
        >
          <Input id="password" type="password" autoComplete="new-password" {...register('password')} />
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