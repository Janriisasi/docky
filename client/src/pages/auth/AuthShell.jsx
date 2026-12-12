import { Link } from 'react-router-dom';
import { Brand } from '@/components/Brand';
import { IndexNo } from '@/components/ui';
/** Sample cards for the side panel — the product, shown rather than described. */
const SAMPLE = [
  {
    type: 'Invoice',
    no: 'DOC-2026-00412',
    title: 'Visayan Office Supply, INV-2026-0412',
    line: 'Toner cartridge TN-2380 x6',
    rot: '-4deg',
    x: '0',
    y: '0',
  },
  {
    type: 'Purchase order',
    no: 'DOC-2026-00088',
    title: 'Panay Tech laptops, PO-0088',
    line: 'Deliver by 5 Dec 2026',
    rot: '2.5deg',
    x: '28px',
    y: '96px',
  },
  {
    type: 'Receipt',
    no: 'DOC-2026-00118',
    title: 'Molo Hardware, OR 118204',
    line: 'Total PHP 2,315.50',
    rot: '-1deg',
    x: '8px',
    y: '192px',
  },
];
export function AuthShell({ title, subtitle, children }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-rule px-12 py-10 lg:flex lg:flex-col">
        <Link to="/welcome" aria-label="DocKy home">
          <Brand size="lg" />
        </Link>
        <div className="relative mt-auto h-[360px] w-[440px]" aria-hidden>
          {SAMPLE.map((c, i) => (
            <div
              key={c.no}
              className="absolute w-[380px] animate-file card-edge"
              style={{ transform: `rotate(${c.rot})`, left: c.x, top: c.y, animationDelay: `${i * 90}ms` }}
            >
              <div className="flex items-center justify-between px-4 pb-1.5 pt-3">
                <span className="text-[13px] font-bold text-steel">{c.type}</span>
                <IndexNo value={c.no} />
              </div>
              <div className="h-[2px] bg-margin/80" />
              <div
                className="ruled px-4 pb-3 text-[15px] leading-[28px]"
                style={{ backgroundPosition: '0 0' }}
              >
                <p className="font-bold">{c.title}</p>
                <p className="text-steel">{c.line}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mb-6 mt-14 max-w-md text-[2rem] font-extrabold leading-[1.15] tracking-[-0.02em]">
          Scan it once. Find it by any word on the page.
        </p>
        <p className="max-w-md text-steel">
          DocKy reads every invoice, receipt and contract your team captures, files it with an index number,
          and keeps every version and every action on record.
        </p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Link to="/welcome" className="lg:hidden" aria-label="DocKy home">
          <Brand />
        </Link>
        <div className="mx-auto my-auto w-full max-w-[25rem] py-10">
          <h1 className="text-[1.75rem] font-extrabold tracking-[-0.015em]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-steel">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}
export function FormError({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded border border-bad/30 bg-bad/5 px-3 py-2 text-[15px] text-bad">
      {message}
    </p>
  );
}
