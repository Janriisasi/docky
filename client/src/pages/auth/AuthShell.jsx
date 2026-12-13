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
/** Served from client/public. */
const AUTH_BG = '/auth-page-bg.png';

export function AuthShell({ title, subtitle, children }) {
  return (
    // Full-bleed background. The fallback colour matches the image so nothing flashes while it loads.
    <div
      className="min-h-dvh bg-[#111823] text-white"
      style={{
        backgroundImage: `url(${AUTH_BG})`,
        backgroundSize: 'cover',
        backgroundPosition: 'right bottom',
        backgroundRepeat: 'no-repeat',
      }}
    >
    {/* Same width and side padding as the landing page nav, so the logo stays put between pages. */}
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 sm:px-6 lg:px-8">
      <header className="flex h-16 shrink-0 items-center">
        <Link to="/welcome" aria-label="DocKy home">
          <Brand />
        </Link>
      </header>

      <div className="grid flex-1 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <aside className="hidden border-r border-white/10 py-6 pr-12 lg:flex lg:flex-col lg:justify-center">
          <div className="relative h-[360px] w-full max-w-[440px]" aria-hidden>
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
          <p className="mt-8 max-w-md text-[2rem] font-extrabold leading-[1.15] tracking-[-0.02em] text-white">
            Scan it once. Find it by any word on the page.
          </p>
          <p className="mt-6 max-w-md text-white/70">
            DocKy reads every invoice, receipt and contract your team captures, files it with an index number,
            and keeps every version and every action on record.
          </p>
        </aside>

        <main className="flex items-center justify-center py-6 lg:justify-end">
          <div className="card-edge w-full max-w-[25rem] p-5 sm:p-6">
            <h1 className="text-[1.5rem] font-extrabold tracking-[-0.015em]">{title}</h1>
            {subtitle && <p className="mt-1.5 text-steel">{subtitle}</p>}
            <div className="mt-5">{children}</div>
          </div>
        </main>
      </div>
    </div>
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