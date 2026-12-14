import { cx } from '@/components/ui';
/** A catalogue card, same construction as the real app's IndexCard. */
export function MockCard({ type, no, children, className, style, noClass }) {
  return (
    <div className={cx('card-edge', className)} style={style}>
      <div className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-3">
        <span className="text-[13px] font-bold text-steel">{type}</span>
        <span className={cx('font-mono text-[13px] font-semibold tracking-tight', noClass)}>{no}</span>
      </div>
      <div className="h-[2px] bg-margin/80" />
      <div className="ruled px-4 pb-3 text-[15px] leading-[28px]" style={{ backgroundPosition: '0 0' }}>
        {children}
      </div>
    </div>
  );
}
/** The paper invoice being photographed. Always white: paper doesn't go dark. */
export function Paper({ className, style }) {
  const rows = [
    ['Cloud setup and migration', '7,500.00'],
    ['SAP consulting, 8 hrs', '5,200.00'],
    ['Web app maintenance', '3,950.00'],
    ['IT support, monthly', '1,800.00'],
  ];
  return (
    <div
      className={cx(
        'select-none bg-white p-[7%] text-[#1B2A3A] shadow-[0_18px_40px_-18px_rgba(10,25,40,0.55),0_2px_0_rgba(10,25,40,0.08)]',
        className,
      )}
      style={{ aspectRatio: '0.72', fontSize: 'clamp(8px, 1.05vw, 12px)', lineHeight: 1.45, ...style }}
      aria-hidden
    >
      <p className="text-[1.5em] font-extrabold leading-tight">Geco Asia Pte. Ltd.</p>
      <p className="text-[0.85em] leading-snug text-[#5b6b7a]">
        Rotunda, 2F U8-11&amp;15, The Grid, San Rafael, Mandurriao, Iloilo City, 5000 Iloilo
      </p>
      <p className="mt-[5%] font-bold tracking-wide">SERVICE INVOICE</p>
      <div className="mt-[2%] grid grid-cols-2 gap-x-3 text-[#334455]">
        <span>Invoice No.</span>
        <span className="text-right font-mono">INV-2026-0412</span>
        <span>Date</span>
        <span className="text-right font-mono">2026-11-03</span>
        <span>Due date</span>
        <span className="text-right font-mono">2026-12-03</span>
        <span>Bill to</span>
        <span className="text-right">GECO Demo Corp</span>
      </div>
      <div className="my-[4%] h-px bg-[#1B2A3A]/70" />
      {rows.map(([a, b]) => (
        <div key={a} className="flex justify-between gap-2 py-[1.2%]">
          <span>{a}</span>
          <span className="font-mono">PHP {b}</span>
        </div>
      ))}
      <div className="my-[4%] h-px bg-[#1B2A3A]/70" />
      <div className="flex justify-between text-[1.2em] font-extrabold">
        <span>TOTAL DUE</span>
        <span className="font-mono">PHP 18,450.00</span>
      </div>
      <p className="mt-[6%] text-[#5b6b7a]">Terms: 30 days. Thank you for your business!</p>
    </div>
  );
}
export const FIELDS = [
  ['Vendor', 'Geco Asia Pte. Ltd.'],
  ['Document no.', 'INV-2026-0412'],
  ['Date', '3 Nov 2026'],
  ['Due', '3 Dec 2026'],
  ['Total', 'PHP 18,450.00'],
];
/** Viewfinder corner brackets. */
export function Brackets({ style, className }) {
  const c = 'absolute h-5 w-5 border-cabinet';
  return (
    <div className={cx('pointer-events-none absolute -inset-3', className)} style={style} aria-hidden>
      <span className={cx(c, 'left-0 top-0 border-l-[3px] border-t-[3px]')} />
      <span className={cx(c, 'right-0 top-0 border-r-[3px] border-t-[3px]')} />
      <span className={cx(c, 'bottom-0 left-0 border-b-[3px] border-l-[3px]')} />
      <span className={cx(c, 'bottom-0 right-0 border-b-[3px] border-r-[3px]')} />
    </div>
  );
}