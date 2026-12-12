/** Wordmark: the name sits on an index card's red heading line. */
export function Brand({ size = 'md' }) {
  const lg = size === 'lg';
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="DocKy">
      <img
        src="/favicon.jpeg"
        alt=""
        width={lg ? 34 : 26}
        height={lg ? 34 : 26}
        className="shrink-0 rounded-md object-cover"
      />
      <span
        className={
          lg
            ? 'text-[1.9rem] font-extrabold tracking-[-0.03em]'
            : 'text-[1.3rem] font-extrabold tracking-[-0.03em]'
        }
      >
        DocKy
      </span>
    </span>
  );
}
