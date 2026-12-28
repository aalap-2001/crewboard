import { useEffect, useMemo, useState } from "react";
import { Video } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { addDaysISO } from "@/lib/dates";
import { newRoom, saveEvent, type EventDoc } from "@/lib/huddle";
import { useUsers } from "@/lib/users";
import { DateButton } from "@/components/DateButton";
import { Modal } from "@/components/Modal";
import { Alert, Button, RequiredMark, TextField } from "@/components/ui";
import { PeoplePicker } from "./PeoplePicker";

const pad = (n: number) => String(n).padStart(2, "0");
const timeValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dateValue = (d: Date) => d.toLocaleDateString("en-CA");
const at = (iso: string, hhmm: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
};

/** Create or edit a calendar event, invite people, and optionally add a call to it. */
export function EventModal({ open, onClose, day, event }: { open: boolean; onClose: () => void; day: string; event?: EventDoc | null }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day);
  const [allDay, setAllDay] = useState(false);
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("10:30");
  const [description, setDescription] = useState("");
  const [attendees, setAttendees] = useState<string[]>([]);
  const [withCall, setWithCall] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (event) {
      const s = event.start.toDate();
      const e = event.end.toDate();
      setTitle(event.title);
      setDate(dateValue(s));
      setAllDay(event.allDay);
      setFrom(timeValue(s));
      setTo(timeValue(e));
      setDescription(event.description);
      setAttendees(event.attendeeIds.filter((id) => id !== user.uid));
      setWithCall(!!event.callRoom);
    } else {
      setTitle("");
      setDate(day);
      setAllDay(false);
      setFrom("10:00");
      setTo("10:30");
      setDescription("");
      setAttendees([]);
      setWithCall(true);
    }
  }, [open, event, day, user.uid]);

  const people = useMemo(() => (users ?? []).filter((u) => u.active && u.uid !== user.uid), [users, user.uid]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Give the event a title.");
    const start = allDay ? at(date, "00:00") : at(date, from);
    const end = allDay ? at(addDaysISO(date, 0), "23:59") : at(date, to);
    if (end < start) return setError("The event can't end before it starts.");
    setBusy(true);
    setError(null);
    try {
      await saveEvent(
        user.uid,
        { title, description, start, end, allDay, attendeeIds: attendees, callRoom: withCall ? event?.callRoom ?? newRoom() : null },
        event ?? undefined
      );
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const field = "block h-10 w-full rounded-lg border-0 bg-white px-3 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500 disabled:bg-slate-100 disabled:text-slate-400";

  return (
    <Modal open={open} onClose={onClose} title={event ? "Edit event" : "New event"} description="Everyone you invite sees it on their calendar." size="lg">
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus placeholder="e.g. Sprint planning" />
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Date<RequiredMark /></p>
            <DateButton
              value={date}
              onChange={(iso) => iso && setDate(iso)}
              label="Event date"
              className="h-10 w-full rounded-lg bg-white px-3 text-sm font-medium text-slate-800 ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
              wrapperClassName="w-full"
            />
          </div>
          <div>
            <label htmlFor="ev-from" className="mb-1.5 block text-sm font-medium text-slate-700">From{!allDay && <RequiredMark />}</label>
            <input id="ev-from" type="time" className={field} value={from} disabled={allDay} onChange={(e) => setFrom(e.target.value)} required={!allDay} />
          </div>
          <div>
            <label htmlFor="ev-to" className="mb-1.5 block text-sm font-medium text-slate-700">To{!allDay && <RequiredMark />}</label>
            <input id="ev-to" type="time" className={field} value={to} disabled={allDay} onChange={(e) => setTo(e.target.value)} required={!allDay} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
          All day
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Invite people <span className="font-normal text-slate-500">({attendees.length} invited)</span></p>
          <PeoplePicker people={people} selected={attendees} onToggle={(id) => setAttendees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))} />
        </div>
        <label className="flex items-start gap-3 rounded-lg bg-emerald-50 p-3 text-sm ring-1 ring-emerald-200">
          <input type="checkbox" checked={withCall} onChange={(e) => setWithCall(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600" />
          <span>
            <span className="flex items-center gap-1.5 font-medium text-slate-900"><Video className="h-4 w-4 text-emerald-700" aria-hidden />Add a call</span>
            <span className="text-slate-600">Everyone invited gets a Join button on the event.</span>
          </span>
        </label>
        <div>
          <label htmlFor="ev-desc" className="mb-1.5 block text-sm font-medium text-slate-700">Notes</label>
          <textarea id="ev-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} className="block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500" />
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{event ? "Save event" : "Create event"}</Button>
        </div>
      </form>
    </Modal>
  );
}
