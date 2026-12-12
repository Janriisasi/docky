import { Fragment, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Tag } from '@/components/ui';
import { MockCard } from './mocks';
import { useInView } from './scroll';
const DOCS = [
  {
    no: 'DOC-2026-00001',
    type: 'Invoice',
    title: 'Visayan Office Supply invoice INV-2026-0412',
    tags: ['office supplies', 'toner'],
    text: 'A4 bond paper, ream x40 PHP 9,400.00. Toner cartridge TN-2380 x6 PHP 8,700.00. Archive boxes x25 PHP 2,450.00. Terms: 30 days by bank transfer.',
  },
  {
    no: 'DOC-2026-00003',
    type: 'Purchase order',
    title: 'Purchase order PO-0088 Panay Tech laptops',
    tags: ['laptops', 'it equipment'],
    text: 'Laptop, 14in i5 16GB x4 PHP 196,000.00. USB-C dock x4 PHP 22,400.00. Deliver by 2026-12-05. Requested by Paolo Reyes.',
  },
  {
    no: 'DOC-2026-00004',
    type: 'Memo',
    title: 'Memo: updated travel and per diem policy',
    tags: ['policy', 'travel'],
    text: 'Effective 1 November the per diem for travel within Panay is PHP 1,200 per day and PHP 2,000 per day for travel to Manila or Cebu. Receipts must be scanned within 5 working days.',
  },
  {
    no: 'DOC-2026-00008',
    type: 'Contract',
    title: 'Office lease contract, Atrium Building',
    tags: ['lease', 'office'],
    text: 'Term: two years from 1 February 2026. Monthly rent: PHP 95,000.00, payable on or before the 5th of each month. Security deposit: PHP 190,000.00.',
  },
  {
    no: 'DOC-2026-00007',
    type: 'Invoice',
    title: 'CloudHost PH invoice CH-2026-11-3321',
    tags: ['hosting', 'it services'],
    text: 'Business hosting plan, monthly PHP 4,990.00. Extra storage 200GB PHP 1,200.00. Auto-debit will run on the due date.',
  },
  {
    no: 'DOC-2026-00009',
    type: 'Invoice',
    title: 'Guimaras Mango Growers invoice GMG-2026-1207',
    tags: ['mango', 'client gifts'],
    text: 'Dried mango gift boxes (client giveaways) x60 PHP 17,100.00. Mango jam jars, 250g x48. Delivery to Iloilo City PHP 750.00.',
  },
];
const SUGGEST = ['toner', 'per diem', 'DOC-2026-00008', 'Guimaras', 'rent'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function Marked({ text, tokens }) {
  if (!tokens.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${tokens.map(esc).join('|')})`, 'gi'));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <mark key={i} className="hit">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
function snippet(text, tokens) {
  const lower = text.toLowerCase();
  const at = tokens
    .map((t) => lower.indexOf(t))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  if (at == null) return text.slice(0, 90);
  const from = Math.max(0, at - 34);
  return (from > 0 ? '… ' : '') + text.slice(from, from + 100) + (from + 100 < text.length ? ' …' : '');
}
export function SearchDemo() {
  const [q, setQ] = useState('');
  const [touched, setTouched] = useState(false);
  const touchedRef = useRef(false);
  const [box, inView] = useInView(0.3);
  // Until you touch it, the box types a few example searches by itself.
  useEffect(() => {
    if (!inView || touchedRef.current) return;
    let dead = false;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      let i = 0;
      while (!dead && !touchedRef.current) {
        const word = SUGGEST[i++ % SUGGEST.length];
        for (let n = 1; n <= word.length && !dead && !touchedRef.current; n++) {
          setQ(word.slice(0, n));
          await wait(85);
        }
        await wait(2200);
        for (let n = word.length; n >= 0 && !dead && !touchedRef.current; n--) {
          setQ(word.slice(0, n));
          await wait(35);
        }
        await wait(350);
      }
    })();
    return () => {
      dead = true;
    };
  }, [inView]);
  const take = (v) => {
    touchedRef.current = true;
    setTouched(true);
    setQ(v);
  };
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const results = DOCS.map((d) => {
    const hay = `${d.no} ${d.title} ${d.tags.join(' ')} ${d.text}`.toLowerCase();
    const hit = tokens.every((t) => hay.includes(t));
    const rank = tokens.some((t) => d.title.toLowerCase().includes(t) || d.no.toLowerCase().includes(t))
      ? 2
      : tokens.some((t) => d.tags.join(' ').includes(t))
        ? 1
        : 0;
    return { d, hit, rank };
  })
    .filter((r) => !tokens.length || r.hit)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 4);
  return (
    <section id="search" className="relative overflow-hidden py-28 sm:py-36">
      {/* oversized word drifting behind the demo */}
      <div className="pointer-events-none absolute inset-x-0 top-10 select-none" aria-hidden>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex justify-center overflow-x-clip">
            <div
              data-drift="-0.35"
              className="drift w-max shrink-0 whitespace-nowrap text-[clamp(7rem,22vw,20rem)] font-extrabold leading-none tracking-[-0.06em] text-rule/45"
            >
              toner mango per diem lease rent invoice toner mango
            </div>
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3rem]">
            Every word you scanned is searchable.
          </h2>
          <p className="mt-4 text-[1.1rem] text-steel">
            Search the text inside the page, the title, the tags, the vendor or the index number. Titles rank
            first, then tags, then the body. You only ever see documents you're allowed to open.
          </p>
        </div>

        <div ref={box} className="mt-10">
          <div className="relative">
            <Icon
              name="search"
              size={22}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-steel"
            />
            <input
              value={q}
              onChange={(e) => take(e.target.value)}
              onFocus={() => take(q)}
              type="search"
              aria-label="Try a search"
              placeholder="Try “toner”, “per diem” or “DOC-2026-00008”"
              className={`h-14 w-full rounded border-2 border-ink bg-card pl-12 pr-4 text-[1.15rem] placeholder:text-steel/60 focus:outline-none focus:ring-4 focus:ring-cabinet/20 ${!touched && q ? 'caret' : ''}`}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGEST.map((s) => (
              <button
                key={s}
                onClick={() => take(s)}
                className="rounded-full border border-rule bg-card px-3.5 py-1.5 text-[15px] hover:border-cabinet hover:text-cabinet"
              >
                {s}
              </button>
            ))}
          </div>

          <p className="mt-6 text-sm text-steel" aria-live="polite">
            {tokens.length
              ? `${results.length} ${results.length === 1 ? 'document' : 'documents'} found`
              : 'Showing recent documents'}
          </p>
          <div className="mt-2 grid min-h-[22rem] gap-4 sm:grid-cols-2 lg:min-h-[19rem]">
            {results.map(({ d }) => (
              <MockCard key={d.no} type={d.type} no={d.no} className="row-in">
                <p className="truncate font-bold">
                  <Marked text={d.title} tokens={tokens} />
                </p>
                <p className="line-clamp-2 text-steel">
                  <Marked text={snippet(d.text, tokens)} tokens={tokens} />
                </p>
                <div className="flex gap-1 py-[3px]">
                  {d.tags.map((t) => (
                    <Tag key={t}>
                      <Marked text={t} tokens={tokens} />
                    </Tag>
                  ))}
                </div>
              </MockCard>
            ))}
            {tokens.length > 0 && results.length === 0 && (
              <p className="col-span-full pt-6 text-lg text-steel">
                No documents match “{q}”. Try one word from the page.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}