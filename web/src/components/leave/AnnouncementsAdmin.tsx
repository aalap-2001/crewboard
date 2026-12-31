import { useMemo, useRef, useState } from "react";
import { Pencil, Trash2, Upload } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import {
  checkUpload,
  importAnnouncements,
  planAnnouncementsImport,
  type AnnouncementPlan,
} from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import type { AnnouncementDoc } from "@/lib/types";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button } from "../ui";
import { EditEntryModal, EntryForm, MONTHS, useRemoveEntry } from "./EntryForm";

/** Admin only: add, change or remove birthdays and holidays, or upload a sheet. */
export function AnnouncementsAdmin({ open, onClose, announcements }: { open: boolean; onClose: () => void; announcements: AnnouncementDoc[] }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<AnnouncementDoc | null>(null);
  const remove = useRemoveEntry();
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

  // Checked against the calendar as it is now, so an entry added meanwhile is left out too.
  const check = useMemo(() => (plan ? checkUpload(plan.entries, announcements) : null), [plan, announcements]);

  const confirmImport = async () => {
    if (!check?.fresh.length) return;
    setBusy(true);
    try {
      await importAnnouncements(user.uid, check.fresh);
      toast(`${check.fresh.length} ${check.fresh.length === 1 ? "entry" : "entries"} saved.`, "success");
      setPlan(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const row = (a: AnnouncementDoc) => (
    <li key={a.id} className="flex items-center gap-1 py-2">
      <span className="mr-2 w-20 shrink-0 text-sm font-semibold text-slate-700">
        {a.kind !== "birthday" ? formatDate(a.date).replace(/, \d{4}$/, "") : `${MONTHS[a.month - 1]} ${a.day}`}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
        {a.name}
        {a.note && <span className="text-slate-500"> · {a.note}</span>}
      </span>
      <button onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`} title="Edit" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
        <Pencil className="h-4 w-4" />
      </button>
      <button title="Remove" onClick={() => void remove(a)} aria-label={`Remove ${a.name}`} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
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
      description="Everyone sees these on Home and on the Boards page. Only admins can change them. A celebration banner shows for festivals and holidays on the day and the day before, and for birthdays on the day."
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}
    >
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}

        <section className="rounded-xl bg-slate-50/80 p-4 ring-1 ring-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Add one</h3>
          <div className="mt-3"><EntryForm all={announcements} /></div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Or upload the holiday calendar</h3>
          <p className="mt-1 text-sm text-slate-600">
            Upload the company holiday calendar (Excel or PDF) as it is printed: a title with the year, a “Holidays” block and an “Optional” block, each with Sl. No, Date, Day and Holiday. Or use the columns Type (Birthday, Holiday, Optional holiday or Festival), Name, Date, End date and Note. A greeting is added when the note is empty. Spellings such as Sankranthi, Dusshera or Deepawali are recognised. Anything already in the calendar is left out, so uploading again never adds it twice or changes it.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" icon={Upload} loading={busy && !plan} onClick={() => fileRef.current?.click()}>Upload Excel or PDF</Button>
            <input ref={fileRef} type="file" accept=".xlsx,.pdf,application/pdf" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
          {plan && check && (
            <div className="mt-3 rounded-xl bg-white/80 p-4 ring-1 ring-slate-200">
              <p className="text-sm font-semibold text-slate-900">
                {check.fresh.length} new {check.fresh.length === 1 ? "entry" : "entries"} ready{check.already.length ? `, ${check.already.length} already added` : ""}{plan.skipped ? `, ${plan.skipped} skipped` : ""}
              </p>
              {check.already.length > 0 && (
                <div className="mt-2 text-sm text-slate-600">
                  <p className="font-medium text-slate-700">Already in the calendar, so left out:</p>
                  <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5">
                    {check.already.map((x, i) => <li key={i}>{x.name}{x.note && <span className="text-amber-800"> ({x.note.replace(/\d{4}-\d{2}-\d{2}/, formatDate)})</span>}</li>)}
                  </ul>
                </div>
              )}
              {plan.warnings.length > 0 && (
                <ul className="mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-amber-800">
                  {plan.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
              {plan.looks.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-sm text-slate-700">
                  {plan.looks.filter((l) => check.fresh.some((e) => e.name === l.name.slice(0, 80))).map((l) => (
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
                <Button size="sm" loading={busy} disabled={!check.fresh.length} onClick={() => void confirmImport()}>Save these</Button>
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
          <p className="mt-0.5 text-xs text-slate-500">Working days unless someone takes one. Each person can request one of these a year, in Request, Apply for leave or WFH.</p>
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
      <EditEntryModal entry={editing} all={announcements} onClose={() => setEditing(null)} />
    </Modal>
  );
}
