import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useInView } from './scroll';
const FACTS = [
  {
    icon: 'lock',
    title: 'Yours until you share it',
    body: 'Your coworkers can’t open your documents unless you share them. You choose whether they can only view or also make changes.',
  },
  {
    icon: 'users',
    title: 'Only invited people get in',
    body: 'Your company decides who joins. Without an invitation, there’s no way to create an account.',
  },
  {
    icon: 'ledger',
    title: 'A history you can trust',
    body: 'DocKy notes who viewed, changed or shared a document, and when. Nobody can rewrite that history, not even an admin.',
  },
];
function Ring({ seconds }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 120 120" className="block h-full w-full -rotate-90" aria-hidden>
      <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--rule))" strokeWidth="6" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke="rgb(var(--margin))"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - seconds / 60)}
        style={{ transition: 'stroke-dashoffset 1s linear' }}
      />
    </svg>
  );
}
export function Security() {
  const [box, inView] = useInView(0.3);
  const [s, setS] = useState(60);
  useEffect(() => {
    if (!inView) return;
    const iv = setInterval(() => setS((v) => (v <= 0 ? 60 : v - 1)), 1000);
    return () => clearInterval(iv);
  }, [inView]);
  return (
    <section id="security" className="l-dark relative overflow-hidden py-28 sm:py-36">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className="max-w-3xl text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3.25rem]">
          Your files, seen only by the right people.
        </h2>

        <div ref={box} className="mt-14 grid items-center gap-14 lg:grid-cols-[1fr_auto]">
          <ul className="space-y-9">
            {FACTS.map((f) => (
              <li key={f.title} className="flex gap-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-rule text-cabinet">
                  <Icon name={f.icon} size={24} />
                </span>
                <div>
                  <h3 className="text-xl font-extrabold">{f.title}</h3>
                  <p className="mt-1 max-w-xl text-steel">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mx-auto text-center">
            <div className="relative mx-auto h-64 w-64">
              <Ring seconds={s} />
              {/* sized to the ring's own box, so the text is centred on the circle */}
              <div className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
                <span className="font-mono text-[3.25rem] font-semibold leading-none tabular-nums">
                  {s === 60 ? '1:00' : `0:${String(s).padStart(2, '0')}`}
                </span>
                <span className="mt-2 text-[15px] leading-tight text-steel">
                  {s === 0 ? 'link closed' : 'until the link closes'}
                </span>
              </div>
            </div>
            <p className="mx-auto mt-5 w-64 text-steel">
              File links only work for one minute, so an old link can’t be used again later.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}