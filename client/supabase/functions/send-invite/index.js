// send-invite: admin creates an invitation and DocKy emails the link (provider set in _shared/mail.js).
import { serve, json, HttpError, requireString } from '../_shared/http.js';
import { getContext, getProfile } from '../_shared/supabase.js';
import { mailConfigured, sendMail } from '../_shared/mail.js';

const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
const LOGO_URL = 'https://eaizyudztvpyhltfvffs.supabase.co/storage/v1/object/public/docky-logo/favicon.jpeg';

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// companyName and inviter must already be HTML-escaped.
const inviteEmail = ({ companyName, inviter, roleLabel, inviteUrl, email }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
</head>
<body style="margin:0;padding:0;background-color:#121a23;">
<div style="display:none;max-height:0;overflow:hidden;">${inviter} invited you to join ${companyName} on DocKy.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#121a23" style="background-color:#121a23;">
<tr><td align="center" style="padding:40px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:'Atkinson Hyperlegible','Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <tr><td style="padding:0 0 24px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td><img src="${LOGO_URL}" width="40" height="40" alt="" style="display:block;border:0;border-radius:8px;"></td>
        <td style="padding-left:12px;font-size:24px;font-weight:700;color:#e4ecf2;">DocKy</td>
      </tr></table>
    </td></tr>
    <tr><td bgcolor="#1a232e" style="background-color:#1a232e;border:1px solid #2c3a49;border-radius:8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:16px 32px;font-size:13px;color:#8e9dab;border-bottom:2px solid #e0686a;">Invitation</td></tr>
        <tr><td style="padding:28px 32px 32px;">
          <h1 style="margin:0 0 14px;font-size:26px;line-height:1.3;color:#e4ecf2;">Join ${companyName} on DocKy</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#a9b6c2;"><b style="color:#e4ecf2;">${inviter}</b> invited you to join as ${roleLabel}.</p>
          <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#a9b6c2;">DocKy is where your team files, searches and approves documents.</p>
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td bgcolor="#6ab9a8" style="background-color:#6ab9a8;border-radius:6px;">
              <a href="${inviteUrl}" style="display:inline-block;padding:15px 30px;font-size:16px;font-weight:700;color:#121a23;text-decoration:none;">Accept invitation</a>
            </td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:20px 32px 24px;border-top:1px solid #2c3a49;">
          <p style="margin:0 0 6px;font-size:13px;color:#8e9dab;">Button not working? Copy this link into your browser:</p>
          <p style="margin:0;font-size:12px;line-height:1.6;word-break:break-all;"><a href="${inviteUrl}" style="color:#6ab9a8;">${inviteUrl}</a></p>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 4px 0;font-size:12px;line-height:1.6;color:#8e9dab;">
      Sent to ${email}. This link expires in 7 days. If you weren't expecting it, you can ignore this email.
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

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
  // Email is best-effort: the admin always gets a copyable link, even if mail is down or unset.
  let emailSent = false;
  let warning;
  if (mailConfigured()) {
    const result = await sendMail({
      to: email,
      subject: `${company?.name ?? 'Your team'} invited you to DocKy`,
      html: inviteEmail({
        companyName: escapeHtml(company?.name ?? 'your team'),
        inviter: escapeHtml(me.full_name || me.email),
        roleLabel: role === 'reviewer' ? 'a reviewer' : 'an employee',
        inviteUrl,
        email: escapeHtml(email),
      }),
    });
    emailSent = result.ok;
    if (!result.ok)
      warning = `Invitation created, but the email failed: ${result.error}. Share the link manually.`;
  } else {
    warning = 'Invitation created. Email sending is not configured, so share the link manually.';
  }
  return json({ ok: true, invitation_id: invite.id, invite_url: inviteUrl, email_sent: emailSent, warning });
});