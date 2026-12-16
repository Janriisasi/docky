import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertCircle, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { ask, deleteChat, newChat, openChat, renameChat, retryLoad, useChat } from '@/lib/chatStore';
import { fmtRelative } from '@/lib/format';
import { Icon } from '@/components/Icon';
import { Button, Input, PageHeader, Spinner, Textarea, cx } from '@/components/ui';
const STARTERS = [
  'What is the total on the Visayan Office Supply invoice?',
  'Which invoices are due in December?',
  'What is the per diem for travel to Manila?',
  'How much rent do we pay for the office?',
];
const INPUT_HEIGHT = 48; // same as Button size="lg" (h-12)
const INPUT_MAX_HEIGHT = 160; // then the text scrolls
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
            className="mx-0.5 whitespace-nowrap rounded-sm border border-rule bg-desk px-1 font-mono text-[13px] font-semibold text-cabinet hover:border-cabinet"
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
const MENU_ITEM = 'flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-rule/40 disabled:opacity-40';
function ConfirmDelete({ title, onCancel, onConfirm }) {
  const ref = useRef(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="delete-chat-title"
      onCancel={(e) => {
        e.preventDefault(); // Esc
        if (!deleting) onCancel();
      }}
      onClick={(e) => e.target === ref.current && !deleting && onCancel()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-rule bg-card p-0 text-center text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="p-6 sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-bad/15 text-bad">
          <AlertCircle size={32} aria-hidden />
        </div>
        <h2 id="delete-chat-title" className="mt-5 text-xl font-extrabold">
          Delete chat?
        </h2>
        <p className="mt-2 break-words text-steel">
          Are you sure you want to delete “{title}”? This action cannot be undone.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button size="lg" className="!rounded-lg" disabled={deleting} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="lg"
            className="!rounded-lg !border-bad !bg-bad !text-card hover:!bg-bad/90"
            loading={deleting}
            onClick={() => {
              setDeleting(true);
              onConfirm();
            }}
          >
            <Trash2 size={18} aria-hidden /> Delete
          </Button>
        </div>
      </div>
    </dialog>
  );
}
function ChatRow({ chat, active, pending, onPick }) {
  const [menu, setMenu] = useState(null); // screen position while open
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState('');
  const cancelled = useRef(false);
  const dots = useRef(null);
  const panel = useRef(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDown = (e) => {
      if (!panel.current?.contains(e.target) && !dots.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      close();
      dots.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const toggleMenu = () => {
    if (menu) return setMenu(null);
    const r = dots.current.getBoundingClientRect();
    const openUp = window.innerHeight - r.bottom < 100;
    setMenu({
      left: Math.max(8, r.right - 144),
      ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  const startRename = () => {
    setMenu(null);
    setName(chat.title);
    cancelled.current = false;
    setEditing(true);
  };

  const askDelete = () => {
    setMenu(null);
    setConfirming(true);
  };

  const closeConfirm = () => {
    setConfirming(false);
    dots.current?.focus();
  };

  if (editing) {
    return (
      <li>
        <Input
          autoFocus
          value={name}
          maxLength={80}
          aria-label="Chat name"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            setEditing(false);
            if (!cancelled.current) renameChat(chat.id, name);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return;
            e.preventDefault();
            cancelled.current = e.key === 'Escape';
            e.currentTarget.blur();
          }}
        />
      </li>
    );
  }

  return (
    <li className={cx('flex items-center gap-1 rounded border pr-1', active ? 'border-rule bg-card' : 'border-transparent')}>
      <button
        type="button"
        aria-current={active ? 'true' : undefined}
        onClick={() => {
          openChat(chat.id);
          onPick();
        }}
        className="min-w-0 flex-1 px-2.5 py-2 text-left hover:text-cabinet"
      >
        <span className="block truncate text-[14px] font-semibold">{chat.title}</span>
        <span className="block text-[12px] text-steel">{pending ? 'Answering…' : fmtRelative(chat.updated_at)}</span>
      </button>
      <button
        ref={dots}
        type="button"
        onClick={toggleMenu}
        aria-expanded={!!menu}
        aria-label={`Options for chat: ${chat.title}`}
        className="shrink-0 rounded p-1.5 text-steel hover:bg-rule/40 hover:text-ink"
      >
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {menu &&
        createPortal(
          <div
            ref={panel}
            style={menu}
            className="fixed z-50 w-36 overflow-hidden rounded border border-rule bg-card py-1 text-ink shadow-lg"
          >
            <button type="button" autoFocus disabled={!chat.saved} onClick={startRename} className={MENU_ITEM}>
              <Pencil size={15} aria-hidden /> Rename
            </button>
            <button type="button" disabled={pending} onClick={askDelete} className={cx(MENU_ITEM, 'text-bad')}>
              <Trash2 size={15} aria-hidden /> Delete
            </button>
          </div>,
          document.body,
        )}
      {confirming && (
        <ConfirmDelete
          title={chat.title}
          onCancel={closeConfirm}
          onConfirm={async () => {
            await deleteChat(chat.id);
            closeConfirm();
          }}
        />
      )}
    </li>
  );
}
function History({ chats, activeId, pendingId, onPick }) {
  if (!chats.length) return <p className="text-[14px] text-steel">Your past chats will show up here.</p>;
  return (
    <ul className="max-h-[60dvh] space-y-1 overflow-y-auto">
      {chats.map((c) => (
        <ChatRow key={c.id} chat={c} active={c.id === activeId} pending={c.id === pendingId} onPick={onPick} />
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
  const input = useRef(null);

  // Grow the input only when the text needs more lines, and shrink it back after sending.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = `${INPUT_HEIGHT}px`;
    const needed = el.scrollHeight + 2; // + border
    el.style.height = `${Math.min(Math.max(needed, INPUT_HEIGHT), INPUT_MAX_HEIGHT)}px`;
    el.style.overflowY = needed > INPUT_MAX_HEIGHT ? 'auto' : 'hidden';
  }, [q]);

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
                        'w-full min-w-0 max-w-[95%] space-y-3 rounded-card p-4',
                        m.error ? 'border border-bad/30 bg-bad/5 text-bad' : 'card-edge',
                      )}
                    >
                      {m.error ? <p>{m.text}</p> : <Answer text={m.text} sources={m.sources ?? []} />}
                      {!!m.sources?.length && (
                        <div className="border-t border-rule pt-3">
                          <p className="mb-1.5 text-[13px] font-bold text-steel">Sources</p>
                          <ul className="flex flex-wrap gap-2">
                            {m.sources.map((s) => (
                              <li key={s.id} className="min-w-0 max-w-full">
                                <Link
                                  to={`/documents/${s.id}`}
                                  title={s.title ?? 'Untitled'}
                                  className="flex max-w-full items-center gap-2 rounded border border-rule bg-desk px-2.5 py-1 hover:border-cabinet"
                                >
                                  <span className="shrink-0 whitespace-nowrap font-mono text-[12px] font-semibold">
                                    {s.index_no}
                                  </span>
                                  <span className="min-w-0 truncate text-[14px]">{s.title ?? 'Untitled'}</span>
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
            <div ref={end} className="scroll-mb-40 lg:scroll-mb-20" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="sticky bottom-20 mt-6 flex items-end gap-2 border-t border-rule bg-desk/95 py-3 backdrop-blur after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-desk after:content-[''] lg:bottom-0 lg:after:hidden"
          >
            <Textarea
              ref={input}
              rows={1}
              value={q}
              maxLength={1000}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Your question"
              className="min-h-12 flex-1 resize-none !py-[11px] !leading-6"
              placeholder="Ask a question about your documents"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button type="submit" variant="primary" size="lg" className="shrink-0" disabled={!q.trim() || blocked} aria-label="Send question">
              <Icon name="send" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}