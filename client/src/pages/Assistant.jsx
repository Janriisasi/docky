import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask, deleteChat, newChat, openChat, retryLoad, useChat } from '@/lib/chatStore';
import { fmtRelative } from '@/lib/format';
import { Icon } from '@/components/Icon';
import { Button, PageHeader, Spinner, Textarea, cx } from '@/components/ui';
const STARTERS = [
  'What is the total on the Visayan Office Supply invoice?',
  'Which invoices are due in December?',
  'What is the per diem for travel to Manila?',
  'How much rent do we pay for the office?',
];
/** Turns “[DOC-2026-00042]” in an answer into links. Everything else stays plain text. */
function Answer({ text, sources }) {
  const byNo = new Map(sources.map((s) => [s.index_no, s]));
  const parts = text.split(/(\[DOC-\d{4}-\d{5}\])/g);
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((p, i) => {
        const m = p.match(/^\[(DOC-\d{4}-\d{5})\]$/);
        const src = m && byNo.get(m[1]);
        return src ? (
          <Link
            key={i}
            to={`/documents/${src.id}`}
            className="mx-0.5 rounded-sm border border-rule bg-desk px-1 font-mono text-[13px] font-semibold text-cabinet hover:border-cabinet"
          >
            {src.index_no}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        );
      })}
    </p>
  );
}
function History({ chats, activeId, pendingId, onPick }) {
  if (!chats.length) return <p className="text-[14px] text-steel">Your past chats will show up here.</p>;
  return (
    <ul className="max-h-[60dvh] space-y-1 overflow-y-auto">
      {chats.map((c) => (
        <li
          key={c.id}
          className={cx('flex items-center gap-1 rounded border', c.id === activeId ? 'border-rule bg-card' : 'border-transparent')}
        >
          <button
            type="button"
            aria-current={c.id === activeId ? 'true' : undefined}
            onClick={() => {
              openChat(c.id);
              onPick();
            }}
            className="min-w-0 flex-1 px-2.5 py-2 text-left hover:text-cabinet"
          >
            <span className="block truncate text-[14px] font-semibold">{c.title}</span>
            <span className="block text-[12px] text-steel">
              {c.id === pendingId ? 'Answering…' : fmtRelative(c.updated_at)}
            </span>
          </button>
          <button
            type="button"
            disabled={c.id === pendingId}
            aria-label={`Delete chat: ${c.title}`}
            onClick={() => window.confirm('Delete this chat? This can’t be undone.') && deleteChat(c.id)}
            className="px-2 py-2 text-[12px] text-steel hover:text-bad disabled:opacity-40"
          >
            Delete
          </button>
        </li>
      ))}
    </ul>
  );
}
export default function Assistant() {
  const { chats, threads, activeId, pendingId, openingId, loading, notice } = useChat();
  const msgs = threads[activeId] ?? [];
  const opening = loading || (!!activeId && openingId === activeId);
  const blocked = !!pendingId || loading || (!!activeId && !threads[activeId]);
  const [q, setQ] = useState('');
  const [showList, setShowList] = useState(false);
  const end = useRef(null);

  useEffect(() => {
    retryLoad();
  }, []);

  useEffect(() => {
    if (msgs.length) end.current?.scrollIntoView({ block: 'end' });
  }, [activeId, msgs.length]);

  const send = () => {
    if (!q.trim() || blocked) return;
    ask(q);
    setQ('');
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-5xl flex-col">
      <PageHeader
        title="Ask DocKy"
        description="Ask across every document you can open. Each answer names the documents it came from."
      />

      <div className="flex flex-1 flex-col gap-6 lg:flex-row">
        <aside className="lg:w-60 lg:shrink-0">
          <div className="flex gap-2 lg:block">
            <button
              type="button"
              onClick={() => {
                newChat();
                setShowList(false);
              }}
              className="flex-1 rounded-card border border-cabinet px-3 py-2 font-semibold text-cabinet hover:bg-card lg:mb-3 lg:w-full"
            >
              New chat
            </button>
            <button
              type="button"
              aria-expanded={showList}
              onClick={() => setShowList((v) => !v)}
              className="flex-1 rounded-card border border-rule px-3 py-2 font-semibold lg:hidden"
            >
              Past chats ({chats.length})
            </button>
          </div>
          <div className={cx('mt-3 lg:mt-0 lg:block', !showList && 'hidden')}>
            <History chats={chats} activeId={activeId} pendingId={pendingId} onPick={() => setShowList(false)} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 space-y-5">
            {opening && (
              <p className="flex items-center gap-2 text-steel">
                <Spinner size={16} /> Loading chat…
              </p>
            )}

            {!loading && !activeId && (
              <div className="ruled card-edge border-t-[3px] border-t-margin p-5">
                <p className="font-bold">Try asking</p>
                <ul className="mt-2 space-y-1.5">
                  {STARTERS.map((s) => (
                    <li key={s}>
                      <button
                        onClick={() => ask(s)}
                        disabled={blocked}
                        className="flex items-start gap-2 text-left text-[16px] hover:text-cabinet disabled:opacity-50"
                      >
                        <Icon name="chevronRight" size={18} className="mt-1 text-margin" /> {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <ul className="space-y-5" aria-live="polite">
              {msgs.map((m, i) => (
                <li key={i} className={cx('flex', m.role === 'user' && 'justify-end')}>
                  {m.role === 'user' ? (
                    <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-card bg-cabinet px-4 py-2.5 text-card">
                      {m.text}
                    </p>
                  ) : (
                    <div
                      className={cx(
                        'w-full max-w-[95%] space-y-3 rounded-card p-4',
                        m.error ? 'border border-bad/30 bg-bad/5 text-bad' : 'card-edge',
                      )}
                    >
                      {m.error ? <p>{m.text}</p> : <Answer text={m.text} sources={m.sources ?? []} />}
                      {!!m.sources?.length && (
                        <div className="border-t border-rule pt-3">
                          <p className="mb-1.5 text-[13px] font-bold text-steel">Sources</p>
                          <ul className="flex flex-wrap gap-2">
                            {m.sources.map((s) => (
                              <li key={s.id}>
                                <Link
                                  to={`/documents/${s.id}`}
                                  className="inline-flex max-w-full items-center gap-2 rounded border border-rule bg-desk px-2.5 py-1 hover:border-cabinet"
                                >
                                  <span className="font-mono text-[12px] font-semibold">{s.index_no}</span>
                                  <span className="truncate text-[14px]">{s.title ?? 'Untitled'}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
              {!!activeId && pendingId === activeId && (
                <li className="flex items-center gap-2 text-steel">
                  <Spinner size={16} /> Searching your documents…
                </li>
              )}
            </ul>
            {notice && (
              <p role="alert" className="text-[14px] text-bad">
                {notice}
              </p>
            )}
            <div ref={end} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="sticky bottom-20 mt-6 flex items-end gap-2 border-t border-rule bg-desk/95 py-3 backdrop-blur lg:bottom-0"
          >
            <Textarea
              rows={2}
              value={q}
              maxLength={1000}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Your question"
              className="flex-1"
              placeholder="Ask a question about your documents"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button type="submit" variant="primary" size="lg" disabled={!q.trim() || blocked} aria-label="Send question">
              <Icon name="send" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}