import { Icon } from '@/components/Icon';
import { useInView, useTyped } from './scroll';
const Q = 'How much rent do we pay for the office, and when is it due?';
const A =
  'PHP 95,000 a month, payable on or before the 5th of each month. The lease runs from 1 February 2026 to 31 January 2028 and requires a PHP 190,000 security deposit.';
export function AssistantDemo() {
  const [box, inView] = useInView(0.45, true);
  const q = useTyped(Q, inView, 26);
  const a = useTyped(A, q.done, 14, 900);
  return (
    <section id="ask" className="l-dark relative overflow-hidden border-t border-rule pb-28 pt-4 sm:pb-36">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-20 sm:px-6 lg:grid-cols-[minmax(0,24rem)_1fr] lg:gap-16 lg:px-8">
        <div>
          <h2 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3rem]">
            Ask a question. Get the page it came from.
          </h2>
          <p className="mt-4 text-[1.1rem] text-steel">
            Ask about one document, or across everything you can open. Answers cite the index number of each
            source, and say so plainly when the answer isn’t in your files.
          </p>
        </div>

        <div
          ref={box}
          className="min-h-[22rem] rounded-card border border-rule bg-card p-5 sm:p-7"
          aria-live="polite"
        >
          <div className="flex justify-end">
            <p
              className={`max-w-[88%] rounded-card bg-cabinet px-4 py-2.5 text-[#0c2420] ${q.shown && !q.done ? 'caret' : ''}`}
            >
              {q.shown || '\u00A0'}
            </p>
          </div>
          {q.done && (
            <div className="mt-5 max-w-[95%] space-y-3 rounded-card border border-rule bg-desk/60 p-4">
              <p className={a.shown && !a.done ? 'caret' : ''}>
                {a.shown || (
                  <span className="inline-flex items-center gap-2 text-steel">
                    <Icon name="search" size={16} className="animate-pulse" /> Searching your documents…
                  </span>
                )}
              </p>
              {a.done && (
                <div className="row-in border-t border-rule pt-3">
                  <p className="mb-1.5 text-[13px] font-bold text-steel">Sources</p>
                  <span className="inline-flex items-center gap-2 rounded border border-rule bg-card px-2.5 py-1">
                    <span className="font-mono text-[12px] font-semibold">DOC-2026-00008</span>
                    <span className="text-[14px]">Office lease contract</span>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
