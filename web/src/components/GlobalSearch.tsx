import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Lightbulb, Package, Search } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { itemTypeOf, itemUrl, productUrl } from "@/lib/items";
import { useMemberTasks, useProducts } from "@/lib/products";
import { watchTickets } from "@/lib/tickets";
import { ITEM_TYPE_PLURALS, ticketKey, type ItemType, type TicketDoc } from "@/lib/types";
import { TypeBadge } from "@/components/ItemType";

interface Hit {
  id: string;
  href: string;
  group: string;
  key: string;
  title: string;
  sub: string;
  rank: number;
  kind: ItemType | "ticket" | "product";
}

const GROUP_ORDER = ["Epics", "Features", "Tasks", "Stories", "Bugs", "Tickets", "Products"];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 0 = best. null = no match. IDs match as typed ("EP-3", "ep3"), a bare number matches that number, names match anywhere. */
function rankOf(needle: string, digits: boolean, key: string, title: string): number | null {
  const k = norm(key);
  const n = norm(needle);
  if (key && n) {
    if (k === n) return 0;
    if (digits && key.endsWith(`-${n}`)) return 1;
    if (k.startsWith(n) && n.length >= 2) return 2;
  }
  const t = title.toLowerCase();
  const q = needle.trim().toLowerCase();
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 4;
  return null;
}

/** One search box for the whole app: type an ID (EP-3, CB-12) or any part of a name. */
export function GlobalSearch({ hotkey = false, className }: { hotkey?: boolean; className?: string }) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const open = focused && q.trim().length > 0;

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hotkey]);

  useEffect(() => {
    if (!focused) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setFocused(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [focused]);

  const go = (href: string) => {
    setFocused(false);
    setQ("");
    input.current?.blur();
    navigate(href);
  };

  return (
    <div ref={box} className={clsx("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label="Search by ID or name"
        aria-expanded={open}
        aria-controls="global-search-list"
        placeholder={hotkey ? "Search by ID or name  (Ctrl K)" : "Search by ID or name"}
        value={q}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onFocus={() => setFocused(true)}
        onKeyDown={(e) => { if (e.key === "Escape") { setFocused(false); input.current?.blur(); } }}
        className="block h-9 w-full rounded-lg border border-slate-200 bg-white/80 pl-9 pr-3 text-sm placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-200"
      />
      {open && <Results q={q} active={active} setActive={setActive} onGo={go} />}
    </div>
  );
}

/** Mounted only while searching, so the app doesn't keep listening to every item all the time. */
function Results({ q, active, setActive, onGo }: { q: string; active: number; setActive: (n: number) => void; onGo: (href: string) => void }) {
  const { tasks, error } = useMemberTasks();
  const { products } = useProducts();
  const [tickets, setTickets] = useState<TicketDoc[] | null>(null);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  useEffect(() => watchTickets(setTickets, (e) => setTicketsError(errorMessage(e))), []);

  const hits = useMemo<Hit[]>(() => {
    const needle = q.trim();
    const digits = /^\d+$/.test(needle);
    const out: Hit[] = [];
    for (const t of tasks ?? []) {
      const type = itemTypeOf(t);
      const r = rankOf(needle, digits, t.key ?? "", t.title);
      if (r !== null) out.push({ id: t.id, href: itemUrl(t.id), group: ITEM_TYPE_PLURALS[type], key: t.key ?? "", title: t.title, sub: t.key ? "" : "No ID yet", rank: r, kind: type });
    }
    for (const t of tickets ?? []) {
      const key = ticketKey(t.number);
      const r = rankOf(needle, digits, key, t.title);
      if (r !== null) out.push({ id: t.id, href: `/tickets/${t.id}`, group: "Tickets", key, title: t.title, sub: "", rank: r, kind: "ticket" });
    }
    for (const p of products ?? []) {
      const r = rankOf(needle, false, "", p.name);
      if (r !== null) out.push({ id: p.id, href: productUrl(p.id), group: "Products", key: "", title: p.name, sub: "Product", rank: r, kind: "product" });
    }
    out.sort((a, b) => a.rank - b.rank || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.title.localeCompare(b.title));
    // The best matches first, with at most 6 per kind so one kind can't crowd out the rest.
    const per = new Map<string, number>();
    return out.filter((h) => { const n = (per.get(h.group) ?? 0) + 1; per.set(h.group, n); return n <= 6; }).slice(0, 20);
  }, [q, tasks, tickets, products]);

  const loading = !tasks || !tickets;
  const failed = error ?? ticketsError;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(active + 1, hits.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
      else if (e.key === "Enter" && hits[active]) { e.preventDefault(); onGo(hits[active].href); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, hits, onGo, setActive]);

  return (
    <div id="global-search-list" role="listbox" className="absolute left-0 right-0 z-50 mt-2 max-h-[26rem] min-w-[20rem] overflow-y-auto rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200 sm:left-auto sm:w-[28rem]">
      {failed ? (
        <p className="px-3 py-3 text-sm text-red-700">Search couldn't load: {failed}</p>
      ) : hits.length === 0 ? (
        <p className="px-3 py-3 text-sm text-slate-600">{loading ? "Searching…" : `Nothing matches "${q.trim()}". Try an ID like EP-3 or part of a name.`}</p>
      ) : (
        <ul>
          {hits.map((h, i) => (
            <li key={`${h.kind}-${h.id}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => onGo(h.href)}
                className={clsx("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left", i === active ? "bg-brand-50" : "hover:bg-slate-50")}
              >
                {h.kind === "product" ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700"><Package className="h-3 w-3" aria-hidden /> Product</span>
                ) : h.kind === "ticket" ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"><Lightbulb className="h-3 w-3" aria-hidden /> Ticket</span>
                ) : (
                  <TypeBadge type={h.kind} small />
                )}
                {h.key && <span className="shrink-0 font-mono text-xs font-semibold text-slate-600">{h.key}</span>}
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{h.title}</span>
                {h.sub && h.kind !== "product" && <span className="shrink-0 text-xs text-slate-500">{h.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
