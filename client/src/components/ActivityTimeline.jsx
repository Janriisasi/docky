import { Link } from 'react-router-dom';
import { describeAction, fmtDate, fmtTime, personName } from '@/lib/format';
import { Icon } from './Icon';
import { cx } from './ui';
const ICON = {
  'document.created': 'plus',
  'document.metadata_updated': 'edit',
  'document.version_uploaded': 'upload',
  'document.version_restored': 'restore',
  'document.viewed': 'eye',
  'document.downloaded': 'download',
  'document.shared': 'share',
  'document.unshared': 'share',
  'document.submitted': 'stamp',
  'document.approved': 'check',
  'document.rejected': 'x',
  'document.deleted': 'trash',
  'document.restored_from_trash': 'restore',
  'comment.added': 'comment',
  'ai.extracted': 'files',
  'ai.rejected': 'alert',
  'user.invited': 'mail',
  'user.invite_revoked': 'mail',
  'user.joined': 'users',
  'user.role_changed': 'users',
};
const EMPHASIS = {
  'document.version_restored': 'text-margin',
  'document.approved': 'text-ok',
  'document.rejected': 'text-bad',
  'document.deleted': 'text-bad',
  'ai.extracted': 'text-cabinet',
  'ai.rejected': 'text-bad',
};
/** A ledger: day headings, then one ruled line per event. Times are real timestamps. */
export function ActivityTimeline({ rows, showDocument = false, compact = false }) {
  const groups = [];
  for (const r of rows) {
    const day = fmtDate(r.created_at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(r);
    else groups.push({ day, items: [r] });
  }
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="mb-1 text-sm font-bold text-steel">{g.day}</h3>
          <ol className="border-l-2 border-rule">
            {g.items.map((r) => {
              const restored = r.action === 'document.version_restored';
              return (
                <li
                  key={r.id}
                  className={cx(
                    'relative flex gap-3 border-b border-rule/60 py-2.5 pl-4',
                    restored && 'bg-margin/[0.06]',
                  )}
                >
                  <span
                    className={cx(
                      'absolute -left-[9px] top-3 flex h-4 w-4 items-center justify-center rounded-full border-2 border-desk bg-card',
                      EMPHASIS[r.action] ?? 'text-steel',
                    )}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  </span>
                  <Icon
                    name={ICON[r.action] ?? 'clock'}
                    size={17}
                    className={cx('mt-0.5', EMPHASIS[r.action] ?? 'text-steel')}
                  />
                  <div className="min-w-0 flex-1 text-[15px] leading-snug">
                    <span className="font-bold">
                      {r.actor_id ? personName(r.actor, 'A former user') : 'DocKy'}
                    </span>{' '}
                    <span className="break-words">{describeAction(r.action, r.details)}</span>
                    {showDocument && r.document && r.document_id && (
                      <Link
                        to={`/documents/${r.document_id}`}
                        className="ml-1 font-mono text-[13px] font-semibold text-cabinet hover:underline"
                      >
                        {r.document.index_no}
                      </Link>
                    )}
                    {!compact && r.action === 'document.metadata_updated' && (
                      <ChangeList details={r.details} />
                    )}
                  </div>
                  <time dateTime={r.created_at} className="shrink-0 pt-0.5 font-mono text-[12px] text-steel">
                    {fmtTime(r.created_at)}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
function ChangeList({ details }) {
  const after = details.after ?? {};
  const before = details.before ?? {};
  const show = (v) =>
    v == null
      ? 'empty'
      : Array.isArray(v)
        ? v.join(', ') || 'none'
        : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v);
  return (
    <dl className="mt-1 space-y-0.5 text-[13px] text-steel">
      {Object.keys(after).map((k) => (
        <div key={k} className="break-words">
          <dt className="inline font-bold">{k.replace('_', ' ')}: </dt>
          <dd className="inline">
            <s>{show(before[k])}</s> <span className="text-ink">{show(after[k])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
