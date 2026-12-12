// send-invite: admin creates an invitation and DocKy emails the link via Brevo.
import { serve, json, HttpError, requireString } from '../_shared/http.js';
import { getContext, getProfile } from '../_shared/supabase.js';
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY');
const SENDER = Deno.env.get('BREVO_SENDER_EMAIL');
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
serve(async (req, body) => {
  const email = requireString(body.email, 'email', 254).toLowerCase();
  const role = body.role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  if (role !== 'employee' && role !== 'reviewer')
    throw new HttpError(400, 'Role must be employee or reviewer');
  const ctx = await getContext(req);
  const me = await getProfile(ctx);
  if (me.role !== 'admin') throw new HttpError(403, 'Only admins can invite people');
  // Already a member?
  const { data: existing } = await ctx.userClient
    .from('profiles')
    .select('id')
    .eq('company_id', me.company_id)
    .ilike('email', email)
    .maybeSingle();
  if (existing) throw new HttpError(409, `${email} is already in your company`);
  // Insert as the admin, so the RLS insert policy is what authorises it.
  const { data: invite, error } = await ctx.userClient
    .from('invitations')
    .insert({ company_id: me.company_id, email, role, invited_by: me.id })
    .select('id, token, expires_at')
    .single();
  if (error) {
    if (error.code === '23505') throw new HttpError(409, `${email} already has a pending invitation`);
    throw new HttpError(400, error.message);
  }
  const { data: company } = await ctx.userClient
    .from('companies')
    .select('name')
    .eq('id', me.company_id)
    .single();
  const inviteUrl = `${APP_URL}/invite/${invite.token}`;
  // Email is best-effort: the admin still gets a copyable link if Brevo isn't configured.
  let emailSent = false;
  let warning;
  if (BREVO_API_KEY && SENDER) {
    const companyName = escapeHtml(company?.name ?? 'your team');
    const inviter = escapeHtml(me.full_name || me.email);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: SENDER, name: 'DocKy' },
        to: [{ email }],
        subject: `${company?.name ?? 'Your team'} invited you to DocKy`,
        htmlContent: `
<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1B2A3A">
  <div style="border:1px solid #C9D8E4;border-top:4px solid #D63B3F;padding:28px">
    <p style="font-size:18px;margin:0 0 12px"><b>${inviter}</b> invited you to join <b>${companyName}</b> on DocKy as ${role === 'reviewer' ? 'a reviewer' : 'an employee'}.</p>
    <p style="margin:0 0 24px;color:#526170">DocKy is where your team files, searches and approves documents.</p>
    <a href="${inviteUrl}" style="display:inline-block;background:#1F5A4F;color:#fff;padding:12px 20px;border-radius:4px;text-decoration:none;font-weight:bold">Accept invitation</a>
    <p style="margin:24px 0 0;font-size:13px;color:#526170">This link expires in 7 days. If you weren't expecting it, you can ignore this email.</p>
  </div>
</div>`,
      }),
    });
    emailSent = res.ok;
    if (!res.ok)
      warning = `Invitation created, but the email failed to send (${res.status}). Share the link manually.`;
  } else {
    warning = 'Invitation created. Email sending is not configured, so share the link manually.';
  }
  return json({ ok: true, invitation_id: invite.id, invite_url: inviteUrl, email_sent: emailSent, warning });
});
