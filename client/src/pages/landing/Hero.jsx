import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { Button, ButtonLink, Tag } from '@/components/ui';
import { FIELDS, MockCard, Paper } from './mocks';
import { vars } from './scroll';

// Distant cards that drift at different speeds as you scroll (desktop only).
const BG_CARDS = [
  { type: 'Memo', no: 'DOC-2026-00004', title: 'Updated per diem policy', pos: 'right-3 top-[14%] w-[230px] rotate-6', speed: 0.3 },
  { type: 'Contract', no: 'DOC-2026-00008', title: 'Office lease, Atrium Building', pos: 'right-6 bottom-[8%] w-[230px] rotate-3', speed: 0.14 },
];

export function Hero({ onNav, signedIn }) {
  const ref = useRef(null);

  // Pointer parallax: each layer reads --mx/--my and multiplies by its own depth.
  const onMove = (e) => {
    const el = ref.current;
    if (!el || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    el.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  };
  const onLeave = () => {
    ref.current?.style.setProperty('--mx', '0');
    ref.current?.style.setProperty('--my', '0');
  };

  return (
    <section
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      // One screen: the section is exactly as tall as the viewport on desktop, and
      // everything inside is sized from the viewport height so nothing falls below the fold.
      className="relative flex items-center overflow-hidden pb-10 pt-24 lg:min-h-svh lg:pb-8 lg:pt-20"
    >
      <div className="pointer-events-none absolute inset-0 hidden lg:block" aria-hidden>
        {/* same width and padding as the nav, so the background cards stay inside the margins */}
        <div className="mx-auto h-full max-w-6xl px-8">
          <div className="relative h-full">
            {BG_CARDS.map((c, i) => (
              <div key={c.no} className={`absolute ${c.pos}`}>
                <div data-parallax={c.speed} className="parallax">
                  <div className="tilt" style={vars({ '--d': 8 + i * 6 })}>
                    <MockCard type={c.type} no={c.no} className="floaty opacity-70" style={vars({ '--i': i })}>
                      <p className="truncate font-bold">{c.title}</p>
                      <p className="text-steel">&nbsp;</p>
                    </MockCard>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-8 lg:px-8">
        <div className="relative z-10">
          {/* The headline is written on the ruling, like a card. */}
          <h1
            className="ruled border-t-[3px] border-t-margin font-extrabold tracking-[-0.04em] text-[clamp(2rem,min(9vw,8.6vh),3.9rem)] lg:text-[clamp(2.25rem,min(4.4vw,8.6vh),3.9rem)]"
            style={{
              lineHeight: 1.12,
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0, transparent calc(1.12em - 2px), rgb(var(--rule)) calc(1.12em - 2px), rgb(var(--rule)) 1.12em)',
              backgroundPosition: '0 0',
            }}
          >
            <span className="block">Scan it once.</span>
            <span className="block">Find it by any word</span>
            <span className="block">on the page.</span>
          </h1>

          <p className="mt-[clamp(0.9rem,3vh,1.75rem)] max-w-[34rem] text-[clamp(1rem,2.1vh,1.15rem)] leading-relaxed text-steel">
            DocKy reads every invoice, receipt and contract your team captures, files it under an index number, and keeps
            every version and every action on record.
          </p>

          <div className="mt-[clamp(1rem,3.2vh,1.75rem)] flex flex-wrap gap-3">
            {signedIn ? (
              <ButtonLink to="/" variant="primary" size="lg" icon="home">
                Open DocKy
              </ButtonLink>
            ) : (
              <ButtonLink to="/login" variant="primary" size="lg" icon="lock">
                Log in
              </ButtonLink>
            )}
            <Button size="lg" icon="chevronDown" onClick={() => onNav('how')}>
              See how it works
            </Button>
          </div>

          <ul className="mt-[clamp(1rem,3.2vh,1.75rem)] flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-steel">
            <li className="flex items-center gap-2">
              <Icon name="camera" size={17} className="text-cabinet" /> Phone camera or upload
            </li>
            <li className="flex items-center gap-2">
              <Icon name="files" size={17} className="text-cabinet" /> PDF, JPG, PNG up to 10 MB
            </li>
            <li className="flex items-center gap-2">
              <Icon name="lock" size={17} className="text-cabinet" /> Invite-only workspaces
            </li>
          </ul>
          {!signedIn && (
            <p className="mt-3 text-[14px] text-steel">
              Have an invitation?{' '}
              <Link to="/signup" className="font-bold text-cabinet hover:underline">
                Create your account
              </Link>
            </p>
          )}
        </div>

        {/* Paper in, card out. Loops on its own. Height follows the viewport. */}
        <div className="relative mx-auto h-[clamp(300px,58vh,500px)] w-full max-w-[560px]" aria-hidden>
          <div data-parallax="0.1" className="parallax absolute left-0 top-[6%] w-[45%]">
            <div className="tilt" style={vars({ '--d': 14, '--r': '-4deg' })}>
              <div className="relative">
                <Paper style={{ fontSize: 'clamp(7px, min(0.85vw, 1.5vh), 11px)' }} />
                <div className="beam-loop absolute inset-x-0">
                  <div className="h-[3px] bg-margin shadow-[0_0_18px_4px_rgb(var(--margin)/0.55)]" />
                </div>
              </div>
            </div>
          </div>
          <div data-parallax="0.22" className="parallax absolute right-3 top-[20%] w-[64%]">
            <div className="tilt" style={vars({ '--d': 26, '--r': '2.5deg' })}>
              <MockCard type="Invoice" no="DOC-2026-00412" className="shadow-[0_24px_44px_-22px_rgba(10,25,40,0.5)]">
                <p className="truncate font-bold">Visayan Office Supply invoice INV-2026-0412</p>
                <dl className="grid grid-cols-[6.2rem_1fr] text-[14px]">
                  {FIELDS.map(([k, v], i) => (
                    <div key={k} className="field-loop col-span-2 grid grid-cols-subgrid" style={vars({ '--i': i })}>
                      <dt className="text-steel">{k}</dt>
                      <dd className="truncate font-bold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="field-loop flex gap-1 py-[3px]" style={vars({ '--i': 5.5 })}>
                  <Tag>invoice</Tag>
                  <Tag>toner</Tag>
                  <Tag>office supplies</Tag>
                </div>
              </MockCard>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}