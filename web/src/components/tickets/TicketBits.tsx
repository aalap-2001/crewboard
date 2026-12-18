import { useState, type KeyboardEvent } from "react";
import clsx from "clsx";
import { Bug, ClipboardList, Lightbulb, X } from "lucide-react";
import { cleanTag } from "@/lib/tickets";
import { TICKET_STATUS_LABELS, TICKET_TYPE_LABELS, type TicketStatus, type TicketType } from "@/lib/types";

const STATUS_CLASSES: Record<TicketStatus, string> = {
  open: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-blue-50 text-blue-700 ring-blue-200",
  in_review: "bg-amber-50 text-amber-800 ring-amber-200",
  fixed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  closed: "bg-slate-200 text-slate-600 ring-slate-300",
  wont_fix: "bg-white text-slate-500 ring-slate-300",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className={clsx("inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", STATUS_CLASSES[status])}>
      {TICKET_STATUS_LABELS[status]}
    </span>
  );
}

const TYPE_STYLE: Record<TicketType, { icon: typeof Bug; cls: string }> = {
  bug: { icon: Bug, cls: "text-red-600" },
  improvement: { icon: Lightbulb, cls: "text-sky-600" },
  task: { icon: ClipboardList, cls: "text-slate-500" },
};

export function TypeIcon({ type, withLabel }: { type: TicketType; withLabel?: boolean }) {
  const { icon: Icon, cls } = TYPE_STYLE[type];
  return (
    <span className={clsx("inline-flex items-center gap-1 text-xs font-semibold", cls)} title={TICKET_TYPE_LABELS[type]}>
      <Icon className="h-4 w-4" aria-hidden />
      {withLabel ? TICKET_TYPE_LABELS[type] : <span className="sr-only">{TICKET_TYPE_LABELS[type]}</span>}
    </span>
  );
}

/** Tags look different from labels on purpose: outlined, with a #. */
export function TagPill({ tag, onClick, onRemove }: { tag: string; onClick?: () => void; onRemove?: () => void }) {
  const body = <span className="font-mono">#{tag}</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-300">
      {onClick ? (
        <button type="button" onClick={onClick} className="hover:text-brand-700" title={`Show tickets tagged #${tag}`}>
          {body}
        </button>
      ) : (
        body
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove tag ${tag}`} className="-mr-0.5 rounded-full text-slate-400 hover:text-red-600">
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

/** Type a tag and press Enter (or comma). Suggests tags already used on other tickets. */
export function TagInput({ value, onChange, suggestions = [] }: { value: string[]; onChange: (tags: string[]) => void; suggestions?: string[] }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const t = cleanTag(raw);
    if (t && !value.includes(t) && value.length < 10) onChange([...value, t]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  const listId = "tag-suggestions";
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg bg-white px-2 py-1.5 shadow-sm ring-1 ring-inset ring-slate-300 focus-within:ring-2 focus-within:ring-brand-500">
      {value.map((t) => (
        <TagPill key={t} tag={t} onRemove={() => onChange(value.filter((x) => x !== t))} />
      ))}
      <input
        value={draft}
        list={listId}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => draft.trim() && add(draft)}
        placeholder={value.length ? "" : "Add a tag, e.g. login, then Enter"}
        aria-label="Add a tag"
        className="min-w-[8rem] flex-1 border-0 bg-transparent p-0.5 text-sm outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => <option key={s} value={s} />)}
      </datalist>
    </div>
  );
}
