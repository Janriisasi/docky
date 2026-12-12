/** Wordmark: the name sits on an index card's red heading line. */
export function Brand({ size = 'md' }) {
  const lg = size === 'lg';
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="DocKy">
      <svg width={lg ? 34 : 26} height={lg ? 34 : 26} viewBox="0 0 32 32" aria-hidden>
        <rect
          x="4"
          y="9"
          width="24"
          height="17"
          rx="2"
          className="fill-card stroke-ink"
          strokeWidth="1.8"
          transform="rotate(-6 16 17)"
        />
        <rect x="3" y="7" width="25" height="18" rx="2" className="fill-card stroke-ink" strokeWidth="1.8" />
        <path d="M3 12h25" className="stroke-margin" strokeWidth="2" />
        <path d="M7 17h15M7 21h9" className="stroke-rule" strokeWidth="1.6" />
      </svg>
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
