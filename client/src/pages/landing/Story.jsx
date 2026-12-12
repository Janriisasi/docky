import { Icon } from '@/components/Icon';
import { Tag } from '@/components/ui';
import { Brackets, FIELDS, MockCard, Paper } from './mocks';
import { ramp } from './scroll';
const STEPS = [
  {
    n: 'Scan',
    body: 'Point your phone at the page. DocKy shrinks the photo and sends it to private storage.',
  },
  {
    n: 'Read',
    body: 'AI transcribes the text, decides what kind of document it is, and pulls out the vendor, dates and total. Blanks stay blank. It never guesses.',
  },
  { n: 'File', body: 'The document gets an index number and tags, and every word on it becomes searchable.' },
];
// When each extracted field lands on the card, as scroll progress.
const AT = [0.26, 0.34, 0.42, 0.5, 0.58];
export function Story() {
  return (
    <section id="how" data-scene="pin" data-steps="3" className="relative h-[380vh]">
      <div className="sticky top-0 flex h-svh items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-16 sm:px-6 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-14 lg:px-8">
          <div>
            <h2 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[2.75rem]">
              From paper to filed in about ten seconds.
            </h2>
            <ol className="mt-6 space-y-4 sm:mt-8 sm:space-y-6">
              {STEPS.map((s, i) => (
                <li key={s.n} data-n={i} className="story-step flex gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink text-[15px] font-extrabold">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-xl font-extrabold leading-tight">{s.n}</p>
                    <p className="mt-1 hidden text-steel sm:block">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Stage: paper on the left is scanned, the card on the right fills in. */}
          <div className="relative mx-auto h-[330px] w-full max-w-[640px] sm:h-[470px]" aria-hidden>
            <div
              className="absolute left-0 top-3 w-[50%]"
              style={{
                opacity: ramp(0, 0.08),
                transform: `translateY(calc((1 - ${ramp(0, 0.08)}) * 40px)) rotate(-3deg)`,
              }}
            >
              <div className="relative">
                <Paper />
                {/* the part of the page already read */}
                <div
                  className="absolute inset-0 bg-cabinet/15"
                  style={{ clipPath: `inset(0 0 calc((1 - ${ramp(0.1, 0.6)}) * 100%) 0)` }}
                />
                <div
                  className="absolute inset-x-0"
                  style={{ top: `calc(${ramp(0.1, 0.6)} * 100%)`, opacity: `calc(1 - ${ramp(0.62, 0.68)})` }}
                >
                  <div className="h-[3px] bg-margin shadow-[0_0_18px_4px_rgb(var(--margin)/0.55)]" />
                </div>
                <Brackets style={{ opacity: `calc(1 - ${ramp(0.6, 0.7)})` }} />
              </div>
            </div>

            <div
              className="absolute right-0 top-[12%] w-[62%]"
              style={{
                opacity: ramp(0.12, 0.22),
                transform: `translateY(calc((1 - ${ramp(0.12, 0.22)}) * 30px)) rotate(2deg)`,
              }}
            >
              <MockCard
                type="Invoice"
                className="shadow-[0_24px_44px_-22px_rgba(10,25,40,0.5)]"
                no={
                  <span
                    className="relative inline-block"
                    style={{
                      opacity: ramp(0.76, 0.8),
                      transform: `scale(calc(1.5 - ${ramp(0.76, 0.84)} * 0.5))`,
                    }}
                  >
                    DOC-2026-00412
                  </span>
                }
              >
                <p className="truncate font-bold">Visayan Office Supply invoice INV-2026-0412</p>
                <dl className="grid grid-cols-[6.2rem_1fr] text-[14px]">
                  {FIELDS.map(([k, v], i) => (
                    <div
                      key={k}
                      className="col-span-2 grid grid-cols-subgrid"
                      style={{
                        opacity: ramp(AT[i], AT[i] + 0.06),
                        transform: `translateX(calc((1 - ${ramp(AT[i], AT[i] + 0.06)}) * -14px))`,
                      }}
                    >
                      <dt className="text-steel">{k}</dt>
                      <dd className="truncate font-bold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex gap-1 py-[3px]" style={{ opacity: ramp(0.64, 0.72) }}>
                  <Tag>invoice</Tag>
                  <Tag>toner</Tag>
                  <Tag>office supplies</Tag>
                </div>
              </MockCard>
              <div
                className="absolute -right-2 -top-6 flex items-center gap-1.5 rounded-sm border-2 border-margin bg-card px-2.5 py-1 text-[15px] font-extrabold text-margin sm:-right-5"
                style={{
                  opacity: ramp(0.84, 0.86),
                  transform: `rotate(-6deg) scale(calc(1.8 - ${ramp(0.84, 0.92)} * 0.8))`,
                }}
              >
                <Icon name="check" size={16} strokeWidth={3} /> Filed
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
