import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { Check, ChevronDown, Search } from "lucide-react";
import { searchItems } from "@/lib/itemSearch";
import { itemTypeOf } from "@/lib/items";
import type { TaskDoc } from "@/lib/types";
import { RequiredMark, floatingHost } from "./ui";
import { TypeBadge } from "./ItemType";

interface Row { value: string; item?: TaskDoc; label: string; group?: string }

/**
 * A dropdown for choosing a task or ticket that you can search: type an ID (TK-84, tk84 or just 84) or part of the name.
 * The look matches the other dropdowns. `value` is the chosen item's id ("" for none). Pick the empty row to clear it.
 */
export function ItemPicker({
  items,
  value,
  onChange,
  placeholder,
  emptyLabel,
  emptyDisabled,
  id,
  size = "sm",
  groupOf,
  showType,
  suffixOf,
  disabled,
  "aria-label": ariaLabel,
}: {
  items: TaskDoc[];
  value: string;
  onChange: (id: string) => void;
  /** Shown on the button when nothing is chosen. */
  placeholder: string;
  /** A row at the top that clears the choice, for example "Not mapped". Leave out when a choice is always needed. */
  emptyLabel?: string;
  emptyDisabled?: boolean;
  id?: string;
  size?: "sm" | "md";
  groupOf?: (t: TaskDoc) => string | undefined;
  showType?: boolean;
  /** Small grey text after a name, for example the board it is on. */
  suffixOf?: (t: TaskDoc) => string | undefined;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);

  const selected = items.find((t) => t.id === value);

  const rows = useMemo<Row[]>(() => {
    const found = searchItems(items, q);
    const out: Row[] = [];
    if (emptyLabel && !q.trim()) out.push({ value: "", label: emptyLabel });
    // With no search, keep the groups together; with a search, best match first.
    let list = found;
    if (groupOf && !q.trim()) {
      const order = new Map<string, number>();
      for (const t of found) { const g = groupOf(t) ?? ""; if (!order.has(g)) order.set(g, order.size); }
      list = [...found].sort((a, b) => order.get(groupOf(a) ?? "")! - order.get(groupOf(b) ?? "")!);
    }
    for (const t of list) out.push({ value: t.id, item: t, label: t.title, group: q.trim() ? undefined : groupOf?.(t) });
    return out;
  }, [items, q, emptyLabel, groupOf]);

  useEffect(() => { setActive(0); }, [q, open]);

  const show = () => {
    if (disabled || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 260 && above > below;
    setBox({ left: r.left, width: Math.max(r.width, 280), maxH: Math.min(380, up ? above : below), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    setQ("");
    setOpen(true);
  };

  useEffect(() => { if (open) field.current?.focus(); }, [open]);

  const choose = (r: Row | undefined) => {
    if (!r) return;
    if (r.value === "" && emptyDisabled) return;
    setOpen(false);
    if (r.value !== value) onChange(r.value);
    btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const moved = (e: Event) => { if (!panel.current?.contains(e.target as Node)) setOpen(false); };
    // Esc closes only this list, not the window or panel it sits in.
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

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(rows.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(rows[active]); }
    else if (e.key === "Tab") setOpen(false);
  };

  let lastGroup: string | undefined;
  const label: ReactNode = selected ? (
    <>
      {selected.key && <span className="mr-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">{selected.key}</span>}
      <span className="min-w-0 flex-1 truncate">{selected.title}</span>
    </>
  ) : (
    <span className="min-w-0 flex-1 truncate text-slate-500">{(!value && emptyLabel) || placeholder}</span>
  );

  return (
    <div className="group relative min-w-0">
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
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); show(); } }}
        className={clsx(
          "flex w-full cursor-pointer items-center rounded-lg border-0 bg-white pl-3 pr-9 text-left text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:shadow-none",
          size === "md" ? "h-10 pl-3.5" : "h-9"
        )}
      >
        {label}
      </button>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 group-focus-within:text-brand-600" aria-hidden />
      {open && box && createPortal(
        <div
          ref={panel}
          style={{ position: "fixed", left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.maxH }}
          className="z-[70] flex flex-col overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
        >
          <div className="relative shrink-0 border-b border-slate-100 p-1.5">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              ref={field}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onSearchKey}
              role="searchbox"
              aria-controls={listId}
              aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
              placeholder="Search by ID or name"
              className="h-9 w-full rounded-lg border-0 bg-slate-50 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1">
            {rows.length === 0 || (rows.length === 1 && rows[0].value === "" && q.trim()) ? (
              <p className="px-3 py-3 text-sm text-slate-500">{q.trim() ? `Nothing matches "${q.trim()}".` : "Nothing to choose from."}</p>
            ) : (
              rows.map((r, i) => {
                const header = r.group && r.group !== lastGroup ? r.group : null;
                lastGroup = r.group;
                const picked = r.value === value;
                const off = r.value === "" && emptyDisabled;
                return (
                  <div key={`${r.value}-${i}`}>
                    {header && <p className="px-3 pb-1 pt-2 text-xs font-semibold text-slate-500">{header}</p>}
                    <div
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={picked}
                      aria-disabled={off || undefined}
                      data-active={i === active}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(r)}
                      className={clsx(
                        "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
                        off ? "cursor-not-allowed text-slate-400" : "cursor-pointer",
                        !off && (i === active ? "bg-slate-100 text-slate-900 dark:bg-slate-800" : "text-slate-800"),
                        picked && "font-semibold text-brand-700"
                      )}
                    >
                      {r.item ? (
                        <>
                          {r.item.key && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">{r.item.key}</span>}
                          <span className="min-w-0 flex-1 break-words">{r.label}{suffixOf?.(r.item) && <span className="ml-1.5 text-xs font-normal text-slate-500">{suffixOf(r.item)}</span>}</span>
                          {showType && <TypeBadge type={itemTypeOf(r.item)} small />}
                        </>
                      ) : (
                        <span className="min-w-0 flex-1">{r.label}</span>
                      )}
                      {picked && <Check className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>,
        floatingHost(btn.current)
      )}
    </div>
  );
}

/** An ItemPicker with a label and an optional hint, for forms. */
export function PickerField({
  label,
  required,
  hint,
  className,
  ...picker
}: { label: string; required?: boolean; hint?: string; className?: string } & Omit<Parameters<typeof ItemPicker>[0], "size" | "id">) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}{required && <RequiredMark />}
      </label>
      <ItemPicker {...picker} id={id} size="md" />
      {hint && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}
