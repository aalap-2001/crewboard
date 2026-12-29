import { forwardRef, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { Check, ChevronDown, Loader2, type LucideIcon } from "lucide-react";

// ---------- Button ----------
type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60",
  secondary:
    "bg-white text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700 dark:hover:bg-slate-800",
  ghost: "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/60",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-600/60",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
  loading?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon: Icon, className, children, disabled, type = "button", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold transition-colors disabled:cursor-not-allowed",
        size === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-sm",
        variants[variant],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
      {children}
    </button>
  );
});

// ---------- Form fields ----------
const fieldBase =
  "block w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus-visible:ring-offset-0 disabled:bg-slate-100 disabled:text-slate-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700 dark:disabled:bg-slate-800";

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
}

/** The red * after a field's label: shown on every field that must be filled in, and nowhere else. */
export function RequiredMark() {
  return <span aria-hidden className="ml-0.5 text-red-600">*</span>;
}

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldProps>(
  function TextField({ label, hint, error, className, id, ...rest }, ref) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const describedBy = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined;
    return (
      <div className={className}>
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
          {label}{rest.required && <RequiredMark />}
        </label>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={clsx(fieldBase, error && "ring-red-500 focus:ring-red-500")}
          {...rest}
        />
        {error ? (
          <p id={`${inputId}-err`} className="mt-1.5 text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : hint ? (
          <p id={`${inputId}-hint`} className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{hint}</p>
        ) : null}
      </div>
    );
  }
);

// ---------- Dropdown (solid, same everywhere) ----------
interface SolidOption { value: string; text: string; disabled: boolean; group?: string }

/**
 * The menu behind every dropdown in the app. The browser's own menu can't be styled (on a Mac it is see-through grey),
 * so this draws a solid one. The <option>s you pass are rendered into a hidden native <select>, which stays the source of
 * truth: the visible button shows its choice, and picking an item sets that select and fires its normal onChange.
 * So `value`, `onChange`, <option>, <optgroup> and components that return options all work as before.
 */
/**
 * Where a floating menu should be drawn so the window positions it, not a card around it.
 * A frosted-glass card (backdrop blur) makes "fixed" mean "relative to the card", which pushed menus out of sight.
 * Inside a modal window the menu goes into that window, since a modal sits above the rest of the page.
 */
export function floatingHost(from: Element | null): Element {
  let modal: Element | null = null;
  try {
    modal = from?.closest("dialog:modal") ?? null;
  } catch {
    modal = from?.closest("dialog[open]") ?? null; // an older browser that doesn't know :modal
  }
  return modal ?? document.body;
}

function SolidSelect({ children, id, className, buttonClassName, "aria-label": ariaLabel, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { buttonClassName: string }) {
  const sel = useRef<HTMLSelectElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [opts, setOpts] = useState<SolidOption[]>([]);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);
  const disabled = !!rest.disabled;

  // After every render, show whatever the hidden select currently has chosen.
  useLayoutEffect(() => {
    const t = sel.current?.selectedOptions[0]?.text ?? "";
    setLabel((p) => (p === t ? p : t));
  });

  const read = (): SolidOption[] => {
    const out: SolidOption[] = [];
    for (const n of Array.from(sel.current?.children ?? [])) {
      if (n instanceof HTMLOptGroupElement) {
        for (const o of Array.from(n.children) as HTMLOptionElement[]) out.push({ value: o.value, text: o.text, disabled: o.disabled || n.disabled, group: n.label });
      } else if (n instanceof HTMLOptionElement) out.push({ value: n.value, text: n.text, disabled: n.disabled });
    }
    return out;
  };

  const show = () => {
    if (disabled || !btn.current) return;
    const list = read();
    const cur = list.findIndex((o) => o.value === sel.current?.value);
    setOpts(list);
    setActive(cur >= 0 ? cur : Math.max(0, list.findIndex((o) => !o.disabled)));
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 200 && above > below;
    setBox({ left: r.left, width: Math.max(r.width, 160), maxH: Math.min(320, up ? above : below), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    setOpen(true);
  };

  const choose = (o: SolidOption | undefined) => {
    if (!o || o.disabled) return;
    setOpen(false);
    const s = sel.current;
    if (s && s.value !== o.value) {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, o.value);
      s.dispatchEvent(new Event("change", { bubbles: true }));
    }
    btn.current?.focus();
  };

  const step = (dir: 1 | -1, from = active) => {
    for (let i = from + dir; i >= 0 && i < opts.length; i += dir) if (!opts[i].disabled) return setActive(i);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const moved = (e: Event) => { if (!panel.current?.contains(e.target as Node)) setOpen(false); };
    // Esc closes only this menu, not the window or panel it sits in.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home") { e.preventDefault(); step(1, -1); }
    else if (e.key === "End") { e.preventDefault(); step(-1, opts.length); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(opts[active]); }
    else if (e.key === "Tab") setOpen(false);
  };

  let lastGroup: string | undefined;
  return (
    <div className={clsx("group relative min-w-0", className)}>
      <select ref={sel} {...rest} required={false} tabIndex={-1} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-0">
        {children}
      </select>
      <button
        ref={btn}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className={buttonClassName}
      >
        <span className="block min-w-0 flex-1 truncate">{label || "\u00a0"}</span>
      </button>
      {open && box && createPortal(
        <div
          ref={panel}
          id={listId}
          role="listbox"
          aria-activedescendant={`${listId}-${active}`}
          style={{ position: "fixed", left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.maxH }}
          className="z-[70] overflow-y-auto rounded-xl bg-white p-1 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
        >
          {opts.map((o, i) => {
            const header = o.group && o.group !== lastGroup ? o.group : null;
            lastGroup = o.group;
            const picked = o.value === sel.current?.value;
            return (
              <div key={`${o.value}-${i}`}>
                {header && <p className="px-3 pb-1 pt-2 text-xs font-semibold text-slate-500">{header}</p>}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={picked}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onClick={() => choose(o)}
                  className={clsx(
                    "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm",
                    o.disabled ? "cursor-not-allowed text-slate-400" : i === active ? "bg-slate-100 text-slate-900 dark:bg-slate-800" : "text-slate-800",
                    picked && "font-semibold text-brand-700"
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{o.text || "\u00a0"}</span>
                  {picked && <Check className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />}
                </div>
              </div>
            );
          })}
        </div>,
        floatingHost(btn.current)
      )}
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  hideLabel,
  icon: Icon,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & FieldProps & { hideLabel?: boolean; icon?: LucideIcon }) {
  const id = useId();
  return (
    <div className={clsx("group", className)}>
      <label htmlFor={id} className={clsx("mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300", hideLabel && "sr-only")}>
        {label}{rest.required && <RequiredMark />}
      </label>
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400 group-focus-within:text-brand-600" aria-hidden />}
        <SolidSelect
          id={id}
          buttonClassName={clsx(
            "flex h-10 w-full cursor-pointer items-center rounded-lg border-0 bg-white pr-10 text-left text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 transition",
            "hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:shadow-none",
            Icon ? "pl-9" : "pl-3.5"
          )}
          {...rest}
        >
          {children}
        </SolidSelect>
        <span className="pointer-events-none absolute inset-y-1.5 right-1.5 grid w-7 place-items-center rounded-md bg-slate-50 text-slate-500 ring-1 ring-inset ring-slate-200 transition group-hover:bg-slate-100 group-focus-within:bg-brand-50 group-focus-within:text-brand-600 group-focus-within:ring-brand-200">
          <ChevronDown className="h-4 w-4" aria-hidden />
        </span>
      </div>
      {hint && !error && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && <p className="mt-1.5 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

/**
 * A compact dropdown for toolbars, filters and detail panels. Same look everywhere: custom arrow
 * in a fixed spot at the right, a clear edge, and long text is cut with "…" instead of running under the arrow.
 * Size it with `className` (for example "w-40"); with no width it fills its container.
 */
export function InlineSelect({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={clsx("group relative min-w-0", className)}>
      <SolidSelect
        {...rest}
        buttonClassName="flex h-9 w-full cursor-pointer items-center rounded-lg border-0 bg-white pl-3 pr-9 text-left text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:shadow-none"
      >
        {children}
      </SolidSelect>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 group-focus-within:text-brand-600" aria-hidden />
    </div>
  );
}

// ---------- Switch ----------
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <p id={`${id}-l`} className="text-sm font-medium text-slate-900 dark:text-slate-100">{label}</p>
        {description && <p id={`${id}-d`} className="text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50",
          checked ? "bg-brand-600" : "bg-slate-300 dark:bg-slate-700"
        )}
      >
        <span
          aria-hidden
          className={clsx(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[1.375rem]" : "translate-x-0.5"
          )}
        />
      </button>
    </div>
  );
}

// ---------- Feedback ----------
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("h-5 w-5 animate-spin text-brand-600", className)} aria-label="Loading" />;
}

export function FullPageSpinner() {
  return (
    <div className="grid min-h-[60vh] place-items-center" role="status">
      <Spinner className="h-7 w-7" />
    </div>
  );
}

export function StateMessage({
  icon: Icon,
  title,
  body,
  action,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "error";
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center" role={tone === "error" ? "alert" : undefined}>
      <div
        className={clsx(
          "mb-4 grid h-12 w-12 place-items-center rounded-xl",
          tone === "error" ? "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400" : "bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300"
        )}
      >
        <Icon className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {body && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "error", children }: { tone?: "error" | "success" | "info"; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={clsx(
        "rounded-lg px-3.5 py-3 text-sm",
        tone === "error" && "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200",
        tone === "success" && "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
        tone === "info" && "bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200"
      )}
    >
      {children}
    </div>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "brand" | "success" | "muted"; children: ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold",
        tone === "neutral" && "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
        tone === "brand" && "bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200",
        tone === "success" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
        tone === "muted" && "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-500"
      )}
    >
      {children}
    </span>
  );
}
