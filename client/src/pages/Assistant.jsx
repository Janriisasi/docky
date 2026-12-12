import { Fragment, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { callFunction } from '@/lib/api';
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
export default function Assistant() {
  const [msgs, setMsgs] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const ask = async (question) => {
    const text = question.trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { role: 'user', text }]);
    setQ('');
    setBusy(true);
    try {
      const r = await callFunction('ask-documents', { question: text });
      setMsgs((m) => [...m, { role: 'ai', text: r.answer, sources: r.sources }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: 'ai', text: e.message, error: true }]);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50);
    }
  };
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-3xl flex-col">
      <PageHeader
        title="Ask DocKy"
        description="Ask across every document you can open. Each answer names the documents it came from."
      />

      <div className="flex-1 space-y-5">
        {msgs.length === 0 && (
          <div className="ruled card-edge border-t-[3px] border-t-margin p-5">
            <p className="font-bold">Try asking</p>
            <ul className="mt-2 space-y-1.5">
              {STARTERS.map((s) => (
                <li key={s}>
                  <button
                    onClick={() => ask(s)}
                    className="flex items-start gap-2 text-left text-[16px] hover:text-cabinet"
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
          {busy && (
            <li className="flex items-center gap-2 text-steel">
              <Spinner size={16} /> Searching your documents…
            </li>
          )}
        </ul>
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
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
              ask(q);
            }
          }}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!q.trim() || busy}
          aria-label="Send question"
        >
          <Icon name="send" />
        </Button>
      </form>
    </div>
  );
}
