const TYPES = ['Invoice', 'Receipt', 'Purchase order', 'Contract', 'Memo', 'Report', 'Letter', 'ID document'];
/** Catalogue dividers: two rows of index tabs sliding in opposite directions as you scroll. */
function Row({ speed, offset }) {
  const tabs = [...TYPES.slice(offset), ...TYPES.slice(0, offset)];
  return (
    <div className="flex justify-center overflow-x-clip">
      <div data-drift={speed} className="drift flex w-max shrink-0 gap-3">
        {[...tabs, ...tabs, ...tabs].map((t, i) => (
          <div key={i} className="flex flex-col">
            <span className="ml-5 w-fit rounded-t-[4px] border border-b-0 border-rule bg-card px-5 pb-1.5 pt-2 text-[1.35rem] font-extrabold tracking-[-0.01em] sm:text-[1.75rem]">
              {t}
            </span>
            <span className="block h-7 w-[min(78vw,26rem)] border border-rule bg-card [background-image:repeating-linear-gradient(to_bottom,transparent_0,transparent_13px,rgb(var(--rule)/0.55)_13px,rgb(var(--rule)/0.55)_14px)]" />
          </div>
        ))}
      </div>
    </div>
  );
}
export function Marquee() {
  return (
    <section className="overflow-hidden py-24 sm:py-28" aria-label="Document types DocKy recognises">
      <div className="mx-auto mb-10 max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className="max-w-3xl text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3rem]">
          It already knows what it’s looking at.
        </h2>
        <p className="mt-3 max-w-xl text-steel">
          AI sorts each document into a type and fills the fields that type has. You can correct anything it
          gets wrong.
        </p>
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8" aria-hidden>
        <div className="space-y-4">
          <Row speed={-0.45} offset={0} />
          <Row speed={0.45} offset={4} />
        </div>
      </div>
    </section>
  );
}