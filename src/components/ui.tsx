"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};

export function Button({ variant = "secondary", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-[background-color,box-shadow,transform,color] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3.5 text-sm",
        variant === "primary" && "bg-ink text-canvas shadow-card hover:bg-ink/85",
        variant === "secondary" && "border border-line bg-panel text-ink shadow-card hover:border-line-strong hover:bg-sunken",
        variant === "ghost" && "text-ink-2 hover:bg-black/[0.05] hover:text-ink",
        variant === "danger" && "text-accent-ink hover:bg-accent-soft",
        className,
      )}
    />
  );
}

/**
 * `size` sets the square: 36px, 32px ("sm") or 24px ("xs"). Use it and not a `size-*` class,
 * which can lose to the default size in the stylesheet.
 */
export function IconButton({
  label,
  size = "md",
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: "md" | "sm" | "xs"; ref?: React.Ref<HTMLButtonElement> }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...p}
      className={cx(
        "relative inline-flex shrink-0 items-center justify-center rounded-lg text-ink-2 transition-[background-color,color,transform] duration-150 hover:bg-black/[0.05] hover:text-ink active:scale-[0.94] disabled:opacity-40 disabled:pointer-events-none",
        size === "md" ? "size-9" : size === "sm" ? "size-8" : "size-6",
        // larger hit area than the visual
        "before:absolute before:-inset-1 before:content-['']",
        className,
      )}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
  disabled = false,
  hint,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
  /** The setting can't apply right now. The stored value stays visible, dimmed. */
  disabled?: boolean;
  /** A short line under the control, e.g. why it is disabled. */
  hint?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const current = options.findIndex((o) => o.value === value);
  const onKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const last = options.length - 1;
    const i = Math.max(0, current);
    const to =
      e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % options.length
      : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i + last) % options.length
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = options[to];
    if (next.value !== value) onChange(next.value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus());
  };
  return (
    <div>
      <div
        ref={ref}
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled || undefined}
        aria-describedby={hint ? hintId : undefined}
        onKeyDown={onKey}
        className={cx("flex w-full rounded-lg bg-sunken p-0.5 ring-1 ring-line ring-inset", disabled && "opacity-50")}
      >
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              data-value={o.value}
              disabled={disabled}
              // one stop in the tab order: the chosen option, or the first one if the value matches none
              tabIndex={on || (current < 0 && i === 0) ? 0 : -1}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={cx(
                "min-w-0 flex-1 rounded-md px-2 font-medium transition-[background-color,color,box-shadow] duration-150 disabled:cursor-not-allowed",
                size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]",
                on ? "bg-panel text-ink shadow-card ring-1 ring-line" : cx("text-muted", !disabled && "hover:text-ink"),
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {hint && <p id={hintId} className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Switch({
  checked, onChange, label, hint, disabled = false,
}: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; /** Can't apply right now; say why in `hint`. */ disabled?: boolean }) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <label htmlFor={id} className={cx("min-w-0", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
        <span className={cx("block text-[13px]", disabled ? "text-muted" : "text-ink")}>{label}</span>
        {hint && <span id={hintId} className="block text-xs text-muted">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? hintId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45",
          checked ? "bg-ink" : "bg-line-strong",
          "before:absolute before:-inset-2 before:content-['']",
        )}
      >
        <span
          className={cx(
            "absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.33,1,0.68,1)]",
            checked && "translate-x-4",
          )}
        />
      </button>
    </div>
  );
}

const THUMB =
  "[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgb(0_0_0/0.15),0_1px_3px_rgb(0_0_0/0.2)] " +
  "[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_0_0_1px_rgb(0_0_0/0.15),0_1px_3px_rgb(0_0_0/0.2)] [&::-moz-range-track]:bg-transparent";

export function Slider({
  value, min, max, step, onChange, label, format, disabled = false, hint,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
  /** Can't apply right now; say why in `hint`. */
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  const hintId = useId();
  const shown = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const pct = max > min ? ((shown - min) / (max - min)) * 100 : 0;
  const text = format ? format(shown) : String(shown);
  return (
    <div className="py-1">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={cx("text-[13px]", disabled ? "text-muted" : "text-ink")}>{label}</label>
        <span className={cx("tabular shrink-0 font-mono text-xs text-muted", disabled && "opacity-60")}>{text}</span>
      </div>
      {/* The input is 20px tall so it is easy to grab; the 4px track is drawn behind it. */}
      <div className={cx("relative h-5", disabled && "opacity-45")}>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full"
          style={{ background: `linear-gradient(to right, var(--color-ink) ${pct}%, var(--color-line-strong) ${pct}%)` }}
        />
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          disabled={disabled}
          aria-valuetext={text}
          aria-describedby={hint ? hintId : undefined}
          onChange={(e) => onChange(+e.target.value)}
          className={cx("absolute inset-0 m-0 h-5 w-full appearance-none rounded-full bg-transparent", disabled ? "cursor-not-allowed" : "cursor-pointer", THUMB)}
        />
      </div>
      {hint && <p id={hintId} className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{title}</h3>
        {action}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-panel px-1 font-mono text-[11px] text-ink-2 shadow-[0_1px_0_var(--color-line)]">
      {children}
    </kbd>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cx("size-4 animate-spin", className)} aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export type MenuItem = { label: string; /** Shown on the right, e.g. a shortcut. */ hint?: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean };

/** A small menu that opens under its button. Arrow keys move through it, Escape closes it. */
export function Menu({ label, items, children, className }: { label: string; items: MenuItem[]; /** The button's icon. */ children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    // Keys pressed in an open menu belong to the menu, not to the app's shortcuts.
    e.stopPropagation();
    if (e.key === "Tab") return setOpen(false);
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "ArrowDown" ? (i + 1) % all.length
      : e.key === "ArrowUp" ? (i + all.length - 1) % all.length
      : e.key === "Home" ? 0
      : e.key === "End" ? all.length - 1
      : -1;
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    } else if (to >= 0 && all.length) {
      e.preventDefault();
      all[to].focus();
    }
  };

  return (
    <div
      ref={root}
      className={cx("relative", className)}
      onKeyDown={onKey}
      onBlur={(e) => {
        if (open && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <IconButton ref={trigger} label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)} size="sm" className={open ? "bg-black/[0.05] text-ink" : undefined}>
        {children}
      </IconButton>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className="absolute top-full right-0 z-50 mt-1.5 min-w-[13rem] animate-rise rounded-xl bg-panel p-1 shadow-pop ring-1 ring-line">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
                it.onSelect();
              }}
              className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-black/[0.05] focus-visible:bg-black/[0.05] disabled:pointer-events-none disabled:opacity-40"
            >
              {it.icon && <span className="flex size-4 shrink-0 items-center justify-center text-ink-2" aria-hidden>{it.icon}</span>}
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.hint && <span className="shrink-0 font-mono text-[11px] text-muted">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
