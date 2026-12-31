import { useState } from "react";
import clsx from "clsx";
import { CalendarDays, RefreshCw } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { CATEGORIES } from "@/lib/gcal/desired";
import { useGcal } from "@/lib/gcal/GcalProvider";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, Spinner, Switch, TextField } from "../ui";

const CLIENT_SUFFIX = ".apps.googleusercontent.com";

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);

/** Google's own Calendar icon, served by Google. */
const ICON = "https://www.gstatic.com/images/branding/product/2x/calendar_2020q4_48dp.png";

/** The Google Calendar icon that opens its window. A line under it is green while connected and red when not. */
export function GoogleCalendarButton({ className }: { className?: string }) {
  const g = useGcal();
  const [open, setOpen] = useState(false);
  const [noIcon, setNoIcon] = useState(false);
  const label = `Google Calendar (${!g.loaded ? "checking" : !g.connected ? "not connected" : g.ready ? "connected" : g.renewing ? "connecting" : "click to connect again"})`;
  // When only the person can renew the connection, one click does it without opening this window. If that fails, it opens to say why.
  const press = () => {
    if (g.connected && !g.ready && !g.renewing) void g.connect().then((ok) => !ok && setOpen(true));
    else setOpen(true);
  };
  return (
    <>
      <Button size="sm" variant="secondary" className={clsx("w-9 flex-col !gap-0.5 !px-0", className)} aria-label={label} title={label} onClick={press}>
        {noIcon ? <CalendarDays className="h-4 w-4" aria-hidden /> : <img src={ICON} alt="" className="h-[18px] w-[18px]" referrerPolicy="no-referrer" onError={() => setNoIcon(true)} />}
        <span className={clsx("h-[3px] w-[18px] rounded-full", !g.loaded || g.renewing ? "bg-slate-200" : g.ready ? "bg-emerald-500" : "bg-red-500")} aria-hidden />
      </Button>
      <GoogleCalendarModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SetupSteps({ onSave }: { onSave: (id: string) => Promise<void> }) {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const origins = [window.location.origin, "https://aalap-2001.github.io", "https://crewboard-42ded.web.app"].filter((o, i, a) => a.indexOf(o) === i);
  const save = async () => {
    setError(null);
    const v = id.trim();
    if (!v.endsWith(CLIENT_SUFFIX) || v.length < 30) return setError(`A client ID ends with ${CLIENT_SUFFIX}. Copy the whole value.`);
    setBusy(true);
    try {
      await onSave(v);
      toast("Google Calendar is set up. Everyone can connect now.", "success");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">One-time setup by an admin, about 10 minutes in Google Cloud. After that, each person connects their own calendar with one click.</p>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
        <li>Open Google Cloud Console, choose your company project (or create one), then <b>APIs and services</b> and <b>Library</b>. Search for <b>Google Calendar API</b> and press <b>Enable</b>.</li>
        <li>Go to <b>Google Auth platform</b> (or OAuth consent screen). Choose <b>Internal</b> so only your company accounts can use it, give it the name OneDesk and save.</li>
        <li>Under <b>Data access</b> add the scope <b>…/auth/calendar.events</b>.</li>
        <li>Under <b>Clients</b> create a client of type <b>Web application</b>. Add these under <b>Authorized JavaScript origins</b> (no slash at the end): {origins.map((o) => <code key={o} className="mx-1 rounded bg-slate-100 px-1 text-xs">{o}</code>)}</li>
        <li>Copy the <b>Client ID</b> (the long value ending in {CLIENT_SUFFIX}) and paste it below. It is not a secret, and you never need the client secret.</li>
      </ol>
      {error && <Alert>{error}</Alert>}
      <TextField label="Client ID" required value={id} placeholder={`1234567890-abc${CLIENT_SUFFIX}`} onChange={(e) => setId(e.target.value)} />
      <div className="flex justify-end"><Button loading={busy} onClick={() => void save()}>Save</Button></div>
    </div>
  );
}

export function GoogleCalendarModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { role } = useSignedIn();
  const g = useGcal();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const isAdmin = role === "admin";

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Google Calendar" description="Your OneDesk meetings, leave, holidays and due dates on Google, and your Google meetings here." footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      {!g.loaded ? (
        <div className="grid place-items-center py-8"><Spinner /></div>
      ) : !g.clientId || changing ? (
        isAdmin ? (
          <SetupSteps onSave={async (id) => { await g.saveClientId(id); setChanging(false); }} />
        ) : (
          <Alert tone="info">Google Calendar isn't switched on yet. An admin sets it up once (about 10 minutes), and then you can connect your own calendar here.</Alert>
        )
      ) : (
        <div className="space-y-4">
          {g.error && <Alert>{g.error}</Alert>}

          <section className="divide-y divide-slate-200/70">
            {CATEGORIES.map((c) => (
              <Switch key={c.id} checked={g.enabled[c.id]} onChange={(v) => g.setCategory(c.id, v)} label={c.label} description={c.hint} />
            ))}
            <Switch checked={g.showMeetings} onChange={g.setShowMeetings} label="Show my Google meetings in OneDesk" description="Meetings from your own Google Calendar appear on your Home and Huddle calendars. Only you see them." />
          </section>

          {!g.connected ? (
            <>
              <p className="text-sm text-slate-600">OneDesk adds these to your own calendar, and shows your Google meetings to you in OneDesk. They are read in your browser only: never saved, and never shown to anyone else, admins included. Switching an item off removes it. Google's window asks once, and you can disconnect any time.</p>
              <Button loading={busy} onClick={() => void act(g.connect)}>Connect Google Calendar</Button>
            </>
          ) : (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-slate-700">
                {g.syncing ? <><Spinner /> Syncing…</> : g.ready ? <><span className="h-2 w-2 rounded-full bg-emerald-500" /> Connected{g.lastSync ? `, last synced at ${when(g.lastSync)}` : ""}</> : g.renewing ? <><Spinner /> Connecting to Google…</> : <><span className="h-2 w-2 rounded-full bg-red-500" /> Google needs you to connect again to carry on syncing.</>}
              </p>
              <div className="flex flex-wrap gap-2">
                {g.ready ? (
                  <Button size="sm" variant="secondary" icon={RefreshCw} loading={g.syncing} onClick={() => void g.syncNow()}>Sync now</Button>
                ) : (
                  <Button size="sm" loading={busy || g.renewing} onClick={() => void act(g.connect)}>Connect again</Button>
                )}
                <Button size="sm" variant="secondary" loading={busy} onClick={() => void act(async () => { await g.disconnect(false); toast("Disconnected. Events already on your calendar were kept.", "success"); })}>Disconnect</Button>
                <Button size="sm" variant="danger" loading={busy} onClick={() => { if (window.confirm("Remove every event OneDesk added to your Google Calendar and disconnect?")) void act(async () => { await g.disconnect(true); toast("Disconnected and OneDesk's events removed from Google Calendar.", "success"); }); }}>Disconnect and remove events</Button>
              </div>
              <p className="text-xs text-slate-500">{g.lasting ? "Stays connected in this browser until you disconnect. " : ""}Syncing runs while OneDesk is open. Events you delete in Google come back at the next sync unless you switch that item off.</p>
            </div>
          )}

          {isAdmin && <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setChanging(true)}>Change the Google client ID</button>}
        </div>
      )}
    </Modal>
  );
}
