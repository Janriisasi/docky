import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '@/hooks/useNotifications';
import { fmtRelative } from '@/lib/format';
import { Icon } from './Icon';
import { cx, Spinner } from './ui';
const ICONS = {
  review_requested: 'stamp',
  review_approved: 'check',
  review_rejected: 'x',
  shared: 'share',
  comment: 'comment',
  user_joined: 'users',
  role_changed: 'users',
};
export function NotificationBell({ userId }) {
  const { items, unread, loading, markRead } = useNotifications(userId);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-10 items-center justify-center rounded text-ink hover:bg-rule/40"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <Icon name="bell" size={22} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-margin px-1 text-[11px] font-bold text-card">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-card border border-rule bg-card shadow-[0_12px_32px_-12px_rgb(var(--ink)/0.35)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[24rem]">
          <div className="flex items-center justify-between border-b border-rule px-4 py-3">
            <p className="font-bold">Notifications</p>
            {unread > 0 && (
              <button onClick={() => markRead()} className="text-sm font-medium text-cabinet hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {loading ? (
              <div className="flex justify-center p-6 text-steel">
                <Spinner />
              </div>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-steel">
                Nothing yet. Reviews, shares and comments show up here.
              </p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => {
                        markRead([n.id]);
                        setOpen(false);
                        navigate(
                          n.document_id
                            ? `/documents/${n.document_id}`
                            : n.type === 'user_joined'
                              ? '/admin/users'
                              : '/',
                        );
                      }}
                      className={cx(
                        'flex w-full gap-3 border-b border-rule/60 px-4 py-3 text-left hover:bg-desk',
                        !n.read_at && 'bg-cabinet/[0.05]',
                      )}
                    >
                      <Icon
                        name={ICONS[n.type] ?? 'bell'}
                        size={18}
                        className={cx('mt-0.5', n.read_at ? 'text-steel' : 'text-cabinet')}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={cx('block text-[15px] leading-snug', !n.read_at && 'font-bold')}>
                          {n.message}
                        </span>
                        <span className="text-[13px] text-steel">{fmtRelative(n.created_at)}</span>
                      </span>
                      {!n.read_at && (
                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-margin" aria-label="Unread" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
