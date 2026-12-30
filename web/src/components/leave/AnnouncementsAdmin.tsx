import { useMemo, useRef, useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import {
  deleteAnnouncement,
  downloadAnnouncementsPdf,
  downloadAnnouncementsXlsx,
  importAnnouncements,
  planAnnouncementsImport,
  saveAnnouncement,
  type AnnouncementPlan,
} from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import type { AnnouncementDoc, AnnouncementKind } from "@/lib/types";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, RequiredMark, SelectField, TextField } from "../ui";

/** Days in a month, counting 29 for February because someone may be born on a leap day. */
const daysIn = (m: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 31;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateCls =
  "h-10 rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400";

/** Admin only: add birthdays and holidays one at a time, or upload a sheet. */
export function AnnouncementsAdmin({ open, onClose, announcements }: { open: boolean; onClose: () => void; announcements: AnnouncementDoc[] }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<AnnouncementKind>("holiday");
  const [name, setName] = useState("");
  const [date, setDate] = useState<string | null>(null);
  // Birthdays are a month and a day, repeating every year: no year to pick.
  const [bMonth, setBMonth] = useState("");
  const [bDay, setBDay] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<AnnouncementPlan | null>(null);

  const holidays = useMemo(() => announcements.filter((a) => a.kind === "holiday").sort((a, b) => a.date.localeCompare(b.date)), [announcements]);
  const optionals = useMemo(() => announcements.filter((a) => a.kind === "optional").sort((a, b) => a.date.localeCompare(b.date)), [announcements]);
  const festivals = useMemo(() => announcements.filter((a) => a.kind === "festival").sort((a, b) => a.date.localeCompare(b.date)), [announcements]);
  const birthdays = useMemo(
    () => announcements.filter((a) => a.kind === "birthday").sort((a, b) => a.month - b.month || a.day - b.day || a.name.localeCompare(b.name)),
    [announcements]
  );

  const add = async () => {
    setError(null);
    if (!name.trim()) return setError("Add a name.");
    if (kind === "birthday" ? !bMonth || !bDay : !date) return setError(kind === "birthday" ? "Choose the month and day of the birthday." : "Choose the date.");
    // 2000 is a leap year, so 29 Feb works; the year is never stored for a birthday.
    const when = kind === "birthday" ? `2000-${bMonth.padStart(2, "0")}-${bDay.padStart(2, "0")}` : date!;
    setBusy(true);
    try {
      await saveAnnouncement(user.uid, { kind, name, date: when, note });
      toast(kind === "holiday" ? "Holiday added." : kind === "optional" ? "Optional holiday added." : kind === "festival" ? "Festival added." : "Birthday added.", "success");
      setName("");
      setNote("");
      setDate(null);
      setBMonth("");
      setBDay("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: AnnouncementDoc) => {
    try {
      await deleteAnnouncement(a.id);
      toast("Removed.", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      setPlan(await planAnnouncementsImport(file));
    } catch (e) {
      setError(`That file couldn't be read. ${errorMessage(e)}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confirmImport = async () => {
    if (!plan?.entries.length) return;
    setBusy(true);
    try {
      await importAnnouncements(user.uid, plan.entries);
      toast(`${plan.entries.length} ${plan.entries.length === 1 ? "entry" : "entries"} saved.`, "success");
      setPlan(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const row = (a: AnnouncementDoc) => (
    <li key={a.id} className="flex items-center gap-3 py-2">
      <span className="w-20 shrink-0 text-sm font-semibold text-slate-700">
        {a.kind !== "birthday" ? formatDate(a.date).replace(/, \d{4}$/, "") : `${MONTHS[a.month - 1]} ${a.day}`}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
        {a.name}
        {a.note && <span className="text-slate-500"> · {a.note}</span>}
      </span>
      <button onClick={() => void remove(a)} aria-label={`Remove ${a.name}`} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Birthdays, holidays and festivals"
      description="Everyone sees these on Home and on the Boards page. Only admins can change them. Festivals and birthdays also show a celebration banner on the day."
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}
    >
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}

        <section className="rounded-xl bg-slate-50/80 p-4 ring-1 ring-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Add one</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <SelectField label="Type" value={kind} onChange={(e) => { setKind(e.target.value as AnnouncementKind); setDate(null); setBMonth(""); setBDay(""); }}>
              <option value="festival">Festival</option>
              <option value="holiday">Holiday</option>
              <option value="optional">Optional holiday</option>
              <option value="birthday">Birthday</option>
            </SelectField>
            <TextField label={kind === "birthday" ? "Person" : kind === "festival" ? "Festival name" : kind === "optional" ? "Optional holiday name" : "Holiday name"} required value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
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
          <div className="mt-3 flex justify-end">
            <Button loading={busy && !plan} onClick={() => void add()}>Add</Button>
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Or use an Excel sheet</h3>
          <p className="mt-1 text-sm text-slate-600">
            Upload the company holiday calendar (Excel or PDF) as it is printed: a title with the year, a “Holidays” block and an “Optional” block, each with Sl. No, Date, Day and Holiday. Or use the columns Type (Birthday, Holiday, Optional holiday or Festival), Name, Date, End date and Note. A greeting is added when the note is empty. Spellings such as Sankranthi, Dusshera or Deepawali are recognised. Uploading again updates entries with the same name and date instead of adding them twice.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" icon={Download} onClick={() => void downloadAnnouncementsXlsx(announcements).catch((e) => toast(errorMessage(e), "error"))}>
              Download sheet
            </Button>
            <Button variant="secondary" icon={Download} onClick={() => void downloadAnnouncementsPdf(announcements).catch((e) => toast(errorMessage(e), "error"))}>
              Download PDF
            </Button>
            <Button variant="secondary" icon={Upload} loading={busy && !plan} onClick={() => fileRef.current?.click()}>Upload Excel or PDF</Button>
            <input ref={fileRef} type="file" accept=".xlsx,.pdf,application/pdf" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
          {plan && (
            <div className="mt-3 rounded-xl bg-white/80 p-4 ring-1 ring-slate-200">
              <p className="text-sm font-semibold text-slate-900">
                {plan.entries.length} {plan.entries.length === 1 ? "entry" : "entries"} ready{plan.skipped ? `, ${plan.skipped} skipped` : ""}
              </p>
              {plan.warnings.length > 0 && (
                <ul className="mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-amber-800">
                  {plan.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
              {plan.looks.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-sm text-slate-700">
                  {plan.looks.map((l) => (
                    <li key={l.name} className="flex justify-between gap-3">
                      <span className="truncate">{l.name}</span>
                      <span className={l.look && l.sure ? "shrink-0 text-emerald-700" : "shrink-0 text-amber-700"}>
                        {l.look ? (l.sure ? l.look : `${l.look}? check`) : "general festive look"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex gap-2">
                <Button size="sm" loading={busy} disabled={!plan.entries.length} onClick={() => void confirmImport()}>Save these</Button>
                <Button size="sm" variant="ghost" onClick={() => setPlan(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Holidays ({holidays.length})</h3>
          {holidays.length ? <ul className="mt-1 divide-y divide-slate-200/70">{holidays.map(row)}</ul> : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
        </section>
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Optional holidays ({optionals.length})</h3>
          <p className="mt-0.5 text-xs text-slate-500">Working days unless someone takes one. Each person can request one of these a year, in Leaves, New request.</p>
          {optionals.length ? <ul className="mt-1 divide-y divide-slate-200/70">{optionals.map(row)}</ul> : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
        </section>
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Festivals ({festivals.length})</h3>
          {festivals.length ? <ul className="mt-1 divide-y divide-slate-200/70">{festivals.map(row)}</ul> : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
        </section>
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Birthdays ({birthdays.length})</h3>
          {birthdays.length ? <ul className="mt-1 divide-y divide-slate-200/70">{birthdays.map(row)}</ul> : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
        </section>
      </div>
    </Modal>
  );
}
