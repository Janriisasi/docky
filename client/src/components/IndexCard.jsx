import { Link } from 'react-router-dom';
import { fmtDate } from '@/lib/format';
import { Highlight } from './Highlight';
import { Icon } from './Icon';
import { IndexNo, ProcessingBadge, StatusBadge, Tag, TypeLabel, cx } from './ui';
/**
 * The signature element: every document is a catalogue card. Heading above the
 * red line (type + index number), body written on the ruling (28px rhythm).
 */
export function IndexCard({ doc, className, style }) {
  const title = doc.title || doc.file_name || 'Untitled document';
  return (
    <Link
      to={`/documents/${doc.id}`}
      style={style}
      className={cx(
        'group block card-edge transition-[transform,box-shadow] duration-150',
        'hover:-translate-y-0.5 hover:shadow-[0_1px_0_rgb(var(--rule)),0_10px_24px_-14px_rgb(var(--ink)/0.45)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-3">
        <span className="flex min-w-0 items-center gap-1.5">
          {doc.mime_type === 'application/pdf' ? (
            <Icon name="pdf" size={15} className="text-steel" />
          ) : doc.mime_type ? (
            <Icon name="image" size={15} className="text-steel" />
          ) : null}
          <TypeLabel type={doc.doc_type} />
          {doc.source === 'email' && (
            <Icon name="mail" size={14} className="text-steel" title="Received by email" />
          )}
        </span>
        <IndexNo value={doc.index_no} />
      </div>
      <div className="h-[2px] bg-margin/80" aria-hidden />
      <div className="ruled px-4 pb-3 text-[15px] leading-[28px]" style={{ backgroundPosition: '0 0' }}>
        <h3 className="line-clamp-2 font-bold text-ink group-hover:underline group-hover:decoration-rule group-hover:underline-offset-4">
          {title}
        </h3>
        {doc.snippet ? (
          <p className="line-clamp-3 text-steel">
            <Highlight text={doc.snippet} />
          </p>
        ) : doc.summary ? (
          <p className="line-clamp-2 text-steel">{doc.summary}</p>
        ) : null}
        {doc.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 py-[3px]">
            {doc.tags.slice(0, 4).map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
            {doc.tags.length > 4 && <span className="text-[13px] text-steel">+{doc.tags.length - 4}</span>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1">
          <span className="text-[13px] text-steel">
            {doc.owner_name && <span className="mr-3">{doc.owner_name}</span>}
            {fmtDate(doc.created_at)}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {doc.has_possible_duplicate && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-warn/40 bg-warn/10 px-2 py-0.5 text-[12px] font-bold text-warn">
                Possible duplicate
              </span>
            )}
            {doc.processing_status !== 'done' ? (
              <ProcessingBadge status={doc.processing_status} />
            ) : doc.needs_review ? (
              <span className="inline-flex items-center gap-1 rounded-sm border border-warn/40 px-2 py-0.5 text-[13px] font-bold text-warn">
                Needs review
              </span>
            ) : (
              <StatusBadge status={doc.status} />
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
export function IndexCardSkeleton() {
  return (
    <div className="card-edge">
      <div className="flex justify-between px-4 pb-2 pt-3">
        <div className="h-4 w-16 animate-pulse rounded bg-rule/60" />
        <div className="h-4 w-28 animate-pulse rounded bg-rule/60" />
      </div>
      <div className="h-[2px] bg-margin/40" />
      <div className="ruled space-y-3 px-4 py-3">
        <div className="h-4 w-4/5 animate-pulse rounded bg-rule/60" />
        <div className="h-4 w-3/5 animate-pulse rounded bg-rule/50" />
        <div className="h-4 w-2/5 animate-pulse rounded bg-rule/40" />
      </div>
    </div>
  );
}
