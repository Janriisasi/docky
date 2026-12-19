export const DOC_TYPES = [
  'invoice',
  'receipt',
  'purchase_order',
  'contract',
  'memo',
  'report',
  'letter',
  'id_document',
  'other',
];
const TYPE_LABELS = {
  invoice: 'Invoice',
  receipt: 'Receipt',
  purchase_order: 'Purchase order',
  contract: 'Contract',
  memo: 'Memo',
  report: 'Report',
  letter: 'Letter',
  id_document: 'ID document',
  other: 'Other',
};
export const typeLabel = (t) => (t ? (TYPE_LABELS[t] ?? t) : 'Unclassified');
export const STATUS_LABELS = {
  draft: 'Draft',
  pending: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Rejected',
};
export const personName = (p, fallback = 'Someone') => (p ? p.full_name?.trim() || p.email : fallback);
export const initials = (name) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');
const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const fmtDate = (s) => (s ? dateFmt.format(new Date(s)) : '');
export const fmtDateTime = (s) => (s ? dateTimeFmt.format(new Date(s)) : '');
export const fmtTime = (s) => (s ? timeFmt.format(new Date(s)) : '');
export function fmtRelative(s) {
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)} d ago`;
  return fmtDate(s);
}
export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function fmtMoney(amount, currency) {
  if (amount == null) return '';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'PHP' }).format(
      amount,
    );
  } catch {
    return `${currency ?? ''} ${amount.toLocaleString()}`.trim();
  }
}
export const TRASH_DAYS = 30;
const DAY_MS = 86400000;

export const daysLeftInTrash = (deletedAt) => {
  // deleted_at is stamped by the server, so a slow browser clock can make it look
  // like it's in the future. Clamp elapsed time at 0 so we never show more than 30.
  const elapsed = Math.max(0, Date.now() - new Date(deletedAt).getTime());
  return Math.max(0, TRASH_DAYS - Math.floor(elapsed / DAY_MS));
};
/** Human sentence for an audit action. Details are rendered as text, never HTML. */
export function describeAction(action, details = {}) {
  const d = details;
  switch (action) {
    case 'document.created':
      return `created the document (${d.source === 'scan' ? 'phone scan' : d.source === 'email' ? 'email' : 'upload'})`;
    case 'document.metadata_updated':
      return `edited ${
        Object.keys(d.after ?? {})
          .map((k) => k.replace('_', ' '))
          .join(', ') || 'details'
      }`;
    case 'document.version_uploaded':
      return `uploaded version ${d.version_no}${d.file_name ? ` (${d.file_name})` : ''}`;
    case 'document.version_restored':
      return `restored version ${d.restored_from_version_no} as version ${d.version_no}`;
    case 'document.viewed':
      return 'viewed the document';
    case 'document.downloaded':
      return `downloaded version ${d.version_no ?? ''}`.trim();
    case 'document.shared':
      return d.changed_from
        ? `changed ${d.user}'s access to ${d.permission}`
        : `shared with ${d.user ?? 'a coworker'} (${d.permission})`;
    case 'document.unshared':
      return `stopped sharing with ${d.user ?? 'a coworker'}`;
    case 'document.submitted':
      return `submitted for review to ${d.reviewer ?? 'a reviewer'}`;
    case 'document.approved':
      return 'approved the document';
    case 'document.rejected':
      return 'rejected the document';
    case 'document.deleted':
      return 'moved the document to Trash';
    case 'document.restored_from_trash':
      return 'restored the document from Trash';
    case 'document.duplicate_detected':
      return `flagged a possible duplicate (${
        (d.matches ?? [])
          .map((m) => m.index_no)
          .filter(Boolean)
          .join(', ') || 'same vendor and number'
      })`;
    case 'document.duplicate_dismissed':
      return `marked ${d.other_index_no || 'another document'} as not a duplicate`;
    case 'comment.added':
      return `commented: “${d.excerpt ?? ''}”`;
    case 'ai.extracted':
      return `ran AI reading on version ${d.version_no}${d.doc_type ? `, classified as ${typeLabel(d.doc_type).toLowerCase()}` : ''}`;
    case 'ai.rejected':
      return `rejected version ${d.version_no}${d.reason ? `: ${d.reason}` : ''}`;
    case 'user.invited':
      return `invited ${d.email} as ${d.role}`;
    case 'user.invite_revoked':
      return `revoked the invitation for ${d.email}`;
    case 'company.admin_transferred':
      return `handed the admin role to ${d.to} and became ${d.previous_admin_is_now === 'reviewer' ? 'a reviewer' : 'an employee'}`;
    case 'company.created':
      return `created the company “${d.name}”`;
    case 'user.join_requested':
      return `asked to join (${d.email})`;
    case 'user.joined':
      return `joined as ${d.role}`;
    case 'user.role_changed':
      return `changed ${d.email}'s role from ${d.from} to ${d.to}`;
    default:
      return action;
  }
}
export const AUDIT_ACTIONS = [
  'document.created',
  'document.metadata_updated',
  'document.version_uploaded',
  'document.version_restored',
  'document.viewed',
  'document.downloaded',
  'document.shared',
  'document.unshared',
  'document.submitted',
  'document.approved',
  'document.rejected',
  'document.deleted',
  'document.restored_from_trash',
  'document.duplicate_detected',
  'document.duplicate_dismissed',
  'comment.added',
  'ai.extracted',
  'ai.rejected',
  'company.created',
  'company.admin_transferred',
  'user.join_requested',
  'user.invited',
  'user.invite_revoked',
  'user.joined',
  'user.role_changed',
];
export const ACTION_LABELS = {
  'document.created': 'Document created',
  'document.metadata_updated': 'Details edited',
  'document.version_uploaded': 'Version uploaded',
  'document.version_restored': 'Version restored',
  'document.viewed': 'Document viewed',
  'document.downloaded': 'File downloaded',
  'document.shared': 'Shared',
  'document.unshared': 'Sharing removed',
  'document.submitted': 'Submitted for review',
  'document.approved': 'Approved',
  'document.rejected': 'Rejected',
  'document.deleted': 'Moved to Trash',
  'document.restored_from_trash': 'Restored from Trash',
  'document.duplicate_detected': 'Possible duplicate flagged',
  'document.duplicate_dismissed': 'Duplicate warning dismissed',
  'comment.added': 'Comment added',
  'ai.extracted': 'AI reading',
  'ai.rejected': 'Rejected by AI',
  'user.invited': 'User invited',
  'user.invite_revoked': 'Invitation revoked',
  'company.created': 'Company created',
  'company.admin_transferred': 'Admin role handed over',
  'user.join_requested': 'Join requested',
  'user.joined': 'User joined',
  'user.role_changed': 'Role changed',
};
