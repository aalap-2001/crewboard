import { Link } from "react-router-dom";
import { ArrowLeft, ChevronRight, Package } from "lucide-react";
import { ITEM_TYPE_LABELS, type ItemType } from "@/lib/types";
import { ITEM_TYPE_STYLES } from "@/components/ItemType";

export interface Crumb { to?: string; label: string; type?: ItemType | "product" }

/** A back button to the level above, then the whole path; every level is a link. */
export function CrumbBar({ back, crumbs }: { back: { to: string; label: string }; crumbs: Crumb[] }) {
  return (
    <div className="mb-5 space-y-3">
      <Link to={back.to} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">Back to {back.label}</span>
      </Link>
      <nav aria-label="Where this sits">
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
          {crumbs.map((c, i) => {
            const Icon = c.type === "product" ? Package : c.type ? ITEM_TYPE_STYLES[c.type].icon : null;
            const kind = c.type === "product" ? "Product" : c.type ? ITEM_TYPE_LABELS[c.type] : "";
            const body = (
              <>
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                {kind && <span className="sr-only">{kind}: </span>}
                <span className="max-w-[14rem] truncate">{c.label}</span>
              </>
            );
            return (
              <li key={i} className="inline-flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />}
                {c.to ? (
                  <Link to={c.to} title={kind ? `${kind}: ${c.label}` : undefined} className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-medium text-slate-600 hover:bg-white/70 hover:text-brand-700">{body}</Link>
                ) : (
                  <span aria-current="page" className="inline-flex min-w-0 items-center gap-1.5 px-1.5 py-1 font-semibold text-slate-900">{body}</span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
