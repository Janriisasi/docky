// Provider-agnostic transactional email for Edge Functions. HTTPS APIs only (no SMTP sockets).
//
//   MAIL_PROVIDER = smtp | resend | brevo   (optional: auto-detected from whichever secrets are set)
//   MAIL_FROM      = sender address (for Gmail: your own Gmail address)
//   MAIL_FROM_NAME = DocKy                   (optional)
//
//   smtp   (Gmail etc.):  SMTP_USER, SMTP_PASSWORD, and optionally SMTP_HOST (default smtp.gmail.com),
//                         SMTP_PORT (default 465). Supabase Edge Functions block ports 25 and 587,
//                         so use 465 (implicit TLS).
//   resend:               RESEND_API_KEY
//   brevo:                BREVO_API_KEY
//
// Auth emails (verification, password reset) are NOT sent from here. Supabase sends those
// itself using the SMTP settings in the dashboard, so swapping providers there is separate.

const env = (k) => Deno.env.get(k) || '';

function provider() {
  const p = env('MAIL_PROVIDER').toLowerCase();
  if (p) return p;
  if (env('SMTP_USER') && env('SMTP_PASSWORD')) return 'smtp';
  if (env('RESEND_API_KEY')) return 'resend';
  if (env('BREVO_API_KEY')) return 'brevo';
  return '';
}

const smtpPort = () => Number(env('SMTP_PORT') || 465);

const fromEmail = () => env('MAIL_FROM') || env('SMTP_USER') || env('BREVO_SENDER_EMAIL');
const fromName = () => env('MAIL_FROM_NAME') || 'DocKy';

export function mailConfigured() {
  const p = provider();
  if (p === 'smtp') return !!env('SMTP_USER') && !!env('SMTP_PASSWORD');
  if (!fromEmail() && p !== 'resend') return false;
  if (p === 'resend') return !!env('RESEND_API_KEY') && !!fromEmail();
  if (p === 'brevo') return !!env('BREVO_API_KEY');
  return false;
}

/** Returns { ok, error? }. Never throws, so a mail outage can't fail the caller's main job. */
export async function sendMail({ to, subject, html }) {
  const p = provider();
  try {
    if (p === 'smtp') {
      const port = smtpPort();
      if (port === 25 || port === 587) {
        return {
          ok: false,
          error: `Supabase Edge Functions block outgoing port ${port}. Set SMTP_PORT=465.`,
        };
      }
      // Loaded on demand so the other providers don't pay for it on cold start.
      const { default: nodemailer } = await import('npm:nodemailer@6.9.16');
      const transport = nodemailer.createTransport({
        host: env('SMTP_HOST') || 'smtp.gmail.com',
        port,
        secure: port === 465, // implicit TLS
        auth: { user: env('SMTP_USER'), pass: env('SMTP_PASSWORD') },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000,
      });
      try {
        await transport.sendMail({ from: `${fromName()} <${fromEmail()}>`, to, subject, html });
        return { ok: true };
      } finally {
        transport.close();
      }
    }
    if (p === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: `${fromName()} <${fromEmail()}>`, to: [to], subject, html }),
      });
      if (res.ok) return { ok: true };
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body?.message || `Resend returned ${res.status}` };
    }
    if (p === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env('BREVO_API_KEY'),
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: fromEmail(), name: fromName() },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
      if (res.ok) return { ok: true };
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body?.message || `Brevo returned ${res.status}` };
    }
    return { ok: false, error: 'No email provider is configured' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Email request failed';
    if (/535|Invalid login|Username and Password not accepted/i.test(msg)) {
      return {
        ok: false,
        error: 'Gmail rejected the login. Use a 16-character app password (not your normal password).',
      };
    }
    return { ok: false, error: msg };
  }
}