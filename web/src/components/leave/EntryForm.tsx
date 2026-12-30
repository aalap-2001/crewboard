import { useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { deleteAnnouncement, findSame, saveAnnouncement, updateAnnouncement, wishFor } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import type { AnnouncementDoc, AnnouncementKind } from "@/lib/types";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, RequiredMark, SelectField, TextField } from "../ui";

/** Days in a month, counting 29 for February because someone may be born on a leap day. */
const daysIn = (m: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 31;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateCls =
  "h-10 rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400";

export const KIND_NAMES: Record<AnnouncementKind, string> = { holiday: "Holiday", optional: "Optional holiday", festival: "Festival", birthday: "Birthday" };

/** Admin only: the fields of one holiday, festival or birthday. With `entry` it changes that one; without, it adds a new one. */
export function EntryForm({ entry, all, onDone }: { entry?: AnnouncementDoc; all: AnnouncementDoc[]; onDone?: () => void }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const [kind, setKind] = useState<AnnouncementKind>(entry?.kind ?? "holiday");
  const [name, setName] = useState(entry?.name ?? "");
  const [date, setDate] = useState<string | null>(entry?.date || null);
  // Birthdays are a month and a day, repeating every year: no year to pick.
  const [bMonth, setBMonth] = useState(entry?.kind === "birthday" ? String(entry.month) : "");
  const [bDay, setBDay] = useState(entry?.kind === "birthday" ? String(entry.day) : "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changeKind = (next: AnnouncementKind) => {
    // Keep the day when switching between a dated entry and a birthday.
    if (next === "birthday" && kind !== "birthday") {
      setBMonth(date ? String(Number(date.slice(5, 7))) : "");
      setBDay(date ? String(Number(date.slice(8))) : "");
    } else if (next !== "birthday" && kind === "birthday") setDate(null);
    setKind(next);
  };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("Add a name.");
    if (kind === "birthday" ? !bMonth || !bDay : !date) return setError(kind === "birthday" ? "Choose the month and day of the birthday." : "Choose the date.");
    // 2000 is a leap year, so 29 Feb works; the year is never stored for a birthday.
    const when = kind === "birthday" ? `2000-${bMonth.padStart(2, "0")}-${bDay.padStart(2, "0")}` : date!;
    setBusy(true);
    try {
      if (entry) {
        // A greeting that was added automatically follows the new name; a note someone wrote is left alone.
        const auto = entry.kind !== "birthday" && kind !== "birthday" && note === entry.note && note === wishFor(entry.name);
        await updateAnnouncement(user.uid, entry, { kind, name, date: when, note: auto ? wishFor(name.trim()) : note }, all);
        toast("Changes saved.", "success");
      } else {
        const same = findSame({ kind, name, date: when, note }, all);
        if (same) throw new Error(`${same.name} is already in the calendar${same.kind === "birthday" ? "" : " on that date"}. Use Edit on it to change it.`);
        await saveAnnouncement(user.uid, { kind, name, date: when, note });
        toast(`${KIND_NAMES[kind]} added.`, "success");
        setName("");
        setNote("");
        setDate(null);
        setBMonth("");
        setBDay("");
      }
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Type" value={kind} onChange={(e) => changeKind(e.target.value as AnnouncementKind)}>
          <option value="festival">Festival</option>
          <option value="holiday">Holiday</option>
          <option value="optional">Optional holiday</option>
          <option value="birthday">Birthday</option>
        </SelectField>
        <TextField label={kind === "birthday" ? "Person" : `${KIND_NAMES[kind]} name`} required value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        {kind === "birthday" ? (
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Birthday (repeats every year)<RequiredMark /></span>
            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Month" hideLabel value={bMonth} onChange={(e) => { setBMonth(e.target.value); setBDay((d) => (Number(d) > daysIn(Number(e.target.value)) ? "" : d)); }}>
                <option value="">Month</option>
                {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
              </SelectField>
              <SelectField label="Day" hideLabel value={bDay} onChange={(e) => setBDay(e.target.value)}>
                <option value="">Day</option>
                {Array.from({ length: daysIn(Number(bMonth) || 1) }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
              </SelectField>
            </div>
          </div>
        ) : (
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Date<RequiredMark /></span>
            <DateButton label="Date" value={date} placeholder="Choose date" onChange={setDate} className={dateCls} />
          </div>
        )}
        <TextField label="Note" value={note} maxLength={200} placeholder={kind === "holiday" ? "Office closed" : kind === "optional" ? "Working day unless taken" : kind === "festival" ? "Region, if any" : ""} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        {entry && <Button variant="secondary" disabled={busy} onClick={onDone}>Cancel</Button>}
        <Button type="submit" loading={busy}>{entry ? "Save changes" : "Add"}</Button>
      </div>
    </form>
  );
}

/** The window that edits one entry, opened from the list or from the calendar. */
export function EditEntryModal({ entry, all, onClose }: { entry: AnnouncementDoc | null; all: AnnouncementDoc[]; onClose: () => void }) {
  return (
    <Modal open={!!entry} onClose={onClose} title={entry ? `Edit ${KIND_NAMES[entry.kind].toLowerCase()}` : "Edit"} description="Everyone sees the change straight away.">
      {entry && <EntryForm key={entry.id} entry={entry} all={all} onDone={onClose} />}
    </Modal>
  );
}

/** Asks first, then removes an entry for everyone. */
export function useRemoveEntry() {
  const toast = useToast();
  return async (a: AnnouncementDoc) => {
    if (!window.confirm(`Remove ${a.kind === "birthday" ? `${a.name}'s birthday` : `"${a.name}"`} from the calendar for everyone?`)) return;
    try {
      await deleteAnnouncement(a.id);
      toast("Removed.", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
}
