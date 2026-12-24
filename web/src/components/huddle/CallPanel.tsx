import { ExternalLink, PhoneOff } from "lucide-react";
import { callUrl } from "@/lib/huddle";

/**
 * A call room, shown over the page. The room itself runs on Jitsi, a free video and voice service;
 * "Open in a new tab" is there in case the browser or the service doesn't allow it inside the page.
 */
export function CallPanel({ room, title, name, onLeave }: { room: string; title: string; name: string; onLeave: () => void }) {
  const url = callUrl(room, name);
  return (
    <div role="dialog" aria-label={`Call: ${title}`} className="fixed inset-x-3 bottom-3 top-20 z-40 flex flex-col overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-black/20 sm:left-auto sm:w-[min(52rem,calc(100%-1.5rem))]">
      <div className="flex items-center gap-3 px-4 py-2.5 text-white">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />Open in a new tab
        </a>
        <button type="button" onClick={onLeave} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
          <PhoneOff className="h-3.5 w-3.5" aria-hidden />Leave call
        </button>
      </div>
      <iframe title={`Call: ${title}`} src={url} allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write" className="min-h-0 w-full flex-1 border-0 bg-black" />
    </div>
  );
}
