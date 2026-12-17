import { forwardRef, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { STATUS_LABELS, initials, typeLabel } from "@/lib/format";
import { avatarSeed, avatarUrl } from "@/lib/avatar";
export const cx = (...c) => c.filter(Boolean).join(" ");
const variants = {
  primary: "bg-cabinet text-card hover:bg-cabinet/90 border border-cabinet",
  secondary: "bg-card text-ink border border-rule hover:border-steel/60",
  ghost: "text-ink hover:bg-rule/40 border border-transparent",
  danger: "bg-card text-bad border border-bad/40 hover:bg-bad/5",
};
const sizes = {
  sm: "h-8 px-3 text-sm gap-1.5",
  md: "h-10 px-4 gap-2",
  lg: "h-12 px-5 text-[17px] gap-2.5",
};
export const Button = forwardRef(function Button(
  {
    variant = "secondary",
    size = "md",
    icon,
    loading,
    className,
    children,
    disabled,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center rounded font-medium whitespace-nowrap transition-colors",
        "disabled:opacity-50 disabled:cursor-not-allowed select-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Spinner size={size === "sm" ? 14 : 16} />
      ) : (
        icon && <Icon name={icon} size={size === "sm" ? 16 : 18} />
      )}
      {children}
    </button>
  );
});
export function ButtonLink({
  to,
  variant = "secondary",
  size = "md",
  icon,
  children,
  className,
}) {
  return (
    <Link
      to={to}
      className={cx(
        "inline-flex items-center justify-center rounded font-medium whitespace-nowrap transition-colors",
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {icon && <Icon name={icon} size={size === "sm" ? 16 : 18} />}
      {children}
    </Link>
  );
}
/* ------------------------------------------------------------------ form fields */
const fieldBase =
  "w-full rounded border border-rule bg-card px-3 text-ink placeholder:text-steel/70 " +
  "focus:outline-none focus:border-cabinet focus:ring-2 focus:ring-cabinet/20 disabled:opacity-60";
export const Input = forwardRef(function Input({ className, ...p }, ref) {
  return (
    <input ref={ref} className={cx(fieldBase, "h-10", className)} {...p} />
  );
});
export const Textarea = forwardRef(function Textarea({ className, ...p }, ref) {
  return (
    <textarea
      ref={ref}
      className={cx(fieldBase, "py-2 leading-relaxed", className)}
      {...p}
    />
  );
});
export const Select = forwardRef(function Select(
  { className, children, ...p },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cx(fieldBase, "h-10 appearance-none pr-9", className)}
        {...p}
      >
        {children}
      </select>
      <Icon
        name="chevronDown"
        size={16}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-steel"
      />
    </div>
  );
});
export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-bold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-steel">{hint}</p>
      )}
    </div>
  );
}
/* ------------------------------------------------------------------ feedback */
export function Spinner({ size = 18, className }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={cx("animate-spin shrink-0", className)}
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function PageLoader({ label = "Loading" }) {
  return (
    <div
      className="flex min-h-[40vh] items-center justify-center gap-3 text-steel"
      role="status"
    >
      <Spinner /> <span>{label}…</span>
    </div>
  );
}
export function EmptyState({ icon = "files", title, body, action }) {
  return (
    <div className="ruled card-edge border-t-[3px] border-t-margin px-6 py-10 text-center">
      <Icon name={icon} size={28} className="mx-auto text-steel" />
      <p className="mt-3 text-lg font-bold">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-steel">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry }) {
  return (
    <div className="card-edge border-l-[3px] border-l-bad p-5" role="alert">
      <div className="flex items-start gap-3">
        <Icon name="alert" className="mt-0.5 text-bad" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">This didn't load</p>
          <p className="mt-0.5 break-words text-steel">
            {error?.message ?? "Unknown error"}
          </p>
          {onRetry && (
            <Button size="sm" icon="refresh" className="mt-3" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
export function Skeleton({ className }) {
  return <div className={cx("animate-pulse rounded bg-rule/50", className)} />;
}
/* ------------------------------------------------------------------ page chrome */
export function PageHeader({ title, description, actions, back }) {
  return (
    <header className="mb-6 sm:mb-8">
      {back && (
        <Link
          to={back.to}
          className="mb-3 inline-flex items-center gap-1 text-sm text-steel hover:text-ink"
        >
          <Icon name="arrowLeft" size={16} /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] sm:text-[2.125rem]">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 max-w-2xl text-steel">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
/* ------------------------------------------------------------------ badges */
const statusStyles = {
  draft: "text-steel border-rule",
  pending: "text-warn border-warn/40",
  approved: "text-ok border-ok/40",
  rejected: "text-bad border-bad/40",
};
export function StatusBadge({ status, className }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[13px] font-bold",
        statusStyles[status],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}
export function ProcessingBadge({ status }) {
  if (status === "done") return null;
  const map = {
    queued: ["Waiting for AI", "text-steel"],
    processing: ["AI is reading", "text-cabinet"],
    failed: ["AI reading failed", "text-bad"],
    rejected: ["Not accepted", "text-bad"],
  };
  const [label, color] = map[status] ?? ["Unknown", "text-steel"];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 text-[13px] font-bold",
        color,
      )}
    >
      {status === "processing" ? (
        <Spinner size={12} />
      ) : (
        <Icon
          name={status === "failed" || status === "rejected" ? "alert" : "clock"}
          size={14}
        />
      )}
      {label}
    </span>
  );
}
export function TypeLabel({ type }) {
  return (
    <span className="text-[13px] font-bold text-steel">{typeLabel(type)}</span>
  );
}
/** The record number. Monospace because it is a code people read out and type. */
export function IndexNo({ value, className }) {
  return (
    <span
      className={cx(
        "font-mono text-[13px] font-semibold tracking-tight text-ink",
        className,
      )}
    >
      {value}
    </span>
  );
}
export function Tag({ children }) {
  return (
    <span className="inline-block rounded-sm bg-rule/45 px-1.5 py-px text-[13px] text-ink">
      {children}
    </span>
  );
}
/**
 * A person's avatar. Pass `person` (a profile-like object: id, avatar_seed, full_name, email)
 * or an explicit `seed`. `name` is only used for the initials fallback.
 * The initials sit underneath, so the circle is never empty while the picture loads or if it can't.
 */
export function Avatar({ person, seed, name, size = 28, className }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const drawSeed = seed ?? avatarSeed(person);
  const label =
    name ?? (person ? person.full_name?.trim() || person.email : "");
  return (
    <span
      className={cx(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-rule bg-desk text-[11px] font-bold text-steel",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.34)),
      }}
      aria-hidden
    >
      {initials(label) || "?"}
      {drawSeed && !failed && (
        <img
          key={drawSeed}
          src={avatarUrl(drawSeed)}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cx(
            "absolute inset-0 h-full w-full bg-desk object-cover transition-opacity duration-200",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </span>
  );
}
/* ------------------------------------------------------------------ dialog */
export function Modal({ open, onClose, title, children, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-card border border-rule bg-card p-0 text-ink backdrop:bg-ink/40"
    >
      {open && (
        <div className="border-t-[3px] border-t-margin">
          <div className="flex items-center justify-between gap-4 px-5 pt-4">
            <h2 className="text-lg font-extrabold">{title}</h2>
            <button
              onClick={onClose}
              className="rounded p-1 text-steel hover:text-ink"
              aria-label="Close"
            >
              <Icon name="x" />
            </button>
          </div>
          <div className="px-5 py-4">{children}</div>
          {footer && (
            <div className="flex justify-end gap-2 border-t border-rule px-5 py-3">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
/* ------------------------------------------------------------------ tabs */
export function Tabs({ tabs, value, onChange }) {
  return (
    <div
      role="tablist"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-rule px-1 [scrollbar-width:none]"
    >
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={cx(
              "relative flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-[15px] transition-colors",
              active ? "font-bold text-ink" : "text-steel hover:text-ink",
            )}
          >
            {t.icon && <Icon name={t.icon} size={17} />}
            {t.label}
            {t.count != null && t.count > 0 && (
              <span className="text-[12px] text-steel">{t.count}</span>
            )}
            {active && (
              <span
                className="absolute inset-x-2 -bottom-px h-[3px] bg-margin"
                aria-hidden
              />
            )}
          </button>
        );
      })}
    </div>
  );
}