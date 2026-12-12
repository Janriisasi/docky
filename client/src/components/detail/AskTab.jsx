import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { callFunction } from '@/lib/api';
import { Icon } from '../Icon';
import { Button, Spinner, Textarea, cx } from '../ui';
const SUGGESTIONS = [
  'What is the total amount?',
  'Who is the vendor?',
  'When is it due?',
  'Summarise this in two lines',
];
export function AskTab({ doc }) {
  const [msgs, setMsgs] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const ready = !!doc.ocr_text;
  const ask = async (question) => {
    const text = question.trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { role: 'user', text }]);
    setQ('');
    setBusy(true);
    try {
      const { answer } = await callFunction('ask-document', { document_id: doc.id, question: text });
      setMsgs((m) => [...m, { role: 'ai', text: answer }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: 'ai', text: e.message, error: true }]);
      toast.error('The AI could not answer');
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    }
  };
  if (!ready) {
    return (
      <p className="rounded border border-rule bg-card p-4 text-steel">
        This document has no readable text yet. Once AI has read it, you can ask questions about it here.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-[15px] text-steel">
        Answers come only from this document. If it isn't written there, DocKy will say so.
      </p>
      {msgs.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => ask(s)}
              className="rounded-full border border-rule bg-card px-3 py-1.5 text-[15px] hover:border-cabinet hover:text-cabinet"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <ul className="space-y-3" aria-live="polite">
        {msgs.map((m, i) => (
          <li key={i} className={cx('flex', m.role === 'user' && 'justify-end')}>
            <div
              className={cx(
                'max-w-[90%] whitespace-pre-wrap break-words rounded-card px-3.5 py-2.5',
                m.role === 'user'
                  ? 'bg-cabinet text-card'
                  : m.error
                    ? 'border border-bad/30 bg-bad/5 text-bad'
                    : 'card-edge',
              )}
            >
              {m.text}
            </div>
          </li>
        ))}
        {busy && (
          <li className="flex items-center gap-2 text-steel">
            <Spinner size={16} /> Reading the document…
          </li>
        )}
      </ul>
      <div ref={end} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
        className="flex items-end gap-2"
      >
        <Textarea
          rows={2}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={1000}
          aria-label="Your question"
          placeholder="Ask about this document"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              ask(q);
            }
          }}
          className="flex-1"
        />
        <Button type="submit" variant="primary" disabled={!q.trim() || busy} aria-label="Send question">
          <Icon name="send" />
        </Button>
      </form>
    </div>
  );
}
