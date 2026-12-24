import { useEffect, useRef, useState } from "react";
import { ExternalLink, PhoneOff } from "lucide-react";
import { callUrl } from "@/lib/huddle";

/** The few parts of Jitsi's embed API that the call panel uses. */
interface JitsiApi {
  addListener(event: string, handler: (...args: unknown[]) => void): void;
  getNumberOfParticipants(): number;
  dispose(): void;
}
declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi;
  }
}

const API_SRC = "https://meet.jit.si/external_api.js";
let apiLoad: Promise<void> | null = null;
function loadApi() {
  if (window.JitsiMeetExternalAPI) return Promise.resolve();
  apiLoad ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = API_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { apiLoad = null; reject(new Error("The call service didn't load.")); };
    document.head.appendChild(s);
  });
  return apiLoad;
}

/**
 * A call room, shown over the page. The room itself runs on Jitsi, a free video and voice service.
 * When the last person leaves, `onLeave(true)` is called so the conversation's Join cards switch off.
 */
export function CallPanel({ room, title, name, onLeave }: { room: string; title: string; name: string; onLeave: (lastOut: boolean) => void }) {
  const url = callUrl(room, name);
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<JitsiApi | null>(null);
  const others = useRef(0);
  const joined = useRef(false);
  const done = useRef(false);
  const [plain, setPlain] = useState(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    // Only call it over if we were in the room and nobody else was there when we left.
    onLeave(joined.current && others.current <= 0);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    loadApi()
      .then(() => {
        if (cancelled || !host.current || !window.JitsiMeetExternalAPI) return;
        const a = new window.JitsiMeetExternalAPI("meet.jit.si", {
          roomName: room,
          parentNode: host.current,
          width: "100%",
          height: "100%",
          userInfo: { displayName: name },
        });
        api.current = a;
        const count = () => { try { others.current = Math.max(0, a.getNumberOfParticipants() - 1); } catch { /* ignore */ } };
        a.addListener("videoConferenceJoined", () => { joined.current = true; count(); });
        a.addListener("participantJoined", count);
        a.addListener("participantLeft", count);
        a.addListener("readyToClose", () => finishRef.current());
        poll = setInterval(count, 3000);
      })
      .catch(() => { if (!cancelled) setPlain(true); });
    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
      try { api.current?.dispose(); } catch { /* ignore */ }
      api.current = null;
    };
  }, [room, name]);

  return (
    <div role="dialog" aria-label={`Call: ${title}`} className="fixed inset-x-3 bottom-3 top-20 z-40 flex flex-col overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-black/20 sm:left-auto sm:w-[min(52rem,calc(100%-1.5rem))]">
      <div className="flex items-center gap-3 px-4 py-2.5 text-white">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />Open in a new tab
        </a>
        <button type="button" onClick={finish} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
          <PhoneOff className="h-3.5 w-3.5" aria-hidden />Leave call
        </button>
      </div>
      {plain ? (
        <iframe title={`Call: ${title}`} src={url} allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write" className="min-h-0 w-full flex-1 border-0 bg-black" />
      ) : (
        <div ref={host} className="min-h-0 w-full flex-1 bg-black" />
      )}
    </div>
  );
}
