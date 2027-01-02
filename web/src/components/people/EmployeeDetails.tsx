import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Lock, Pencil } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { formatDate, todayISO } from "@/lib/dates";
import { DETAIL_KEYS, DETAIL_LABELS, DETAIL_LIMITS, noDetails, readPasted, saveEmployeeDetails, saveManyDetails, type EmployeeDetails } from "@/lib/employeeDetails";
import type { UserDoc } from "@/lib/types";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, TextField } from "../ui";

const AdminsOnly = () => (
  <p className="flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" aria-hidden />Only admins can see these details.</p>
);

const show = (k: keyof EmployeeDetails, v: string) => (k === "dob" && v ? formatDate(v) : v);

/** Admins: one person's personal details, to read or to change. */
export function EmployeeDetailsModal({ person, details, onClose }: { person: UserDoc | null; details: EmployeeDetails | undefined; onClose: () => void }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EmployeeDetails>(noDetails);
  const [busy, setBusy] = useState(false);
  const empty = !details || DETAIL_KEYS.every((k) => !details[k]);

  useEffect(() => {
    if (!person) return;
    setDraft(details ?? noDetails());
    setEditing(empty);
  }, [person]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!person) return;
    setBusy(true);
    try {
      await saveEmployeeDetails(user.uid, person.uid, draft);
      toast("Details saved", "success");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof EmployeeDetails, type = "text") => (
    <TextField label={DETAIL_LABELS[k]} type={type} value={draft[k]} maxLength={DETAIL_LIMITS[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
  );

  return (
    <Modal open={!!person} onClose={busy ? () => undefined : onClose} title={person?.displayName ?? ""} description={[person?.designation, person?.email].filter(Boolean).join(" · ")}>
      {editing ? (
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {field("mobile", "tel")}
            {field("personalEmail", "email")}
          </div>
          {field("currentAddress")}
          {field("permanentAddress")}
          <div className="grid gap-4 sm:grid-cols-3">
            {field("familyName")}
            {field("familyRelation")}
            {field("familyMobile", "tel")}
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">{DETAIL_LABELS.dob}</span>
            <DateButton
              label={DETAIL_LABELS.dob}
              value={draft.dob || null}
              max={todayISO()}
              placeholder="Choose date"
              onChange={(v) => setDraft({ ...draft, dob: v ?? "" })}
              className="h-10 rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <AdminsOnly />
            <div className="flex gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => (empty ? onClose() : setEditing(false))}>Cancel</Button>
              <Button type="submit" loading={busy}>Save</Button>
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {DETAIL_KEYS.map((k) => (
              <div key={k} className={k.endsWith("Address") ? "sm:col-span-2" : undefined}>
                <dt className="text-xs font-medium text-slate-500">{DETAIL_LABELS[k]}</dt>
                <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{details?.[k] ? show(k, details[k]) : <span className="font-normal text-slate-400">Not added</span>}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <AdminsOnly />
            <div className="flex gap-2">
              <Button variant="secondary" icon={Pencil} onClick={() => { setDraft(details ?? noDetails()); setEditing(true); }}>Edit</Button>
              <Button onClick={onClose}>Close</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Admins: paste rows copied from a sheet, look them over, and save everyone's details at once. */
export function PasteDetailsModal({ open, onClose, users, saved }: { open: boolean; onClose: () => void; users: UserDoc[]; saved: Map<string, EmployeeDetails> }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(""); }, [open]);

  const { rows, error } = useMemo(() => (text.trim() ? readPasted(text, users, saved) : { rows: [], error: null }), [text, users, saved]);
  const ready = rows.filter((r) => r.person && r.changed.length);

  const save = async () => {
    setBusy(true);
    try {
      await saveManyDetails(user.uid, ready.map((r) => ({ uid: r.person!.uid, details: r.details })));
      toast(`Details saved for ${ready.length} ${ready.length === 1 ? "person" : "people"}`, "success");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      size="lg"
      title="Add details from a sheet"
      description="In Google Sheets or Excel, select the whole table with its heading row, copy it, and paste it here. People are matched by their work email. Empty cells change nothing."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={!ready.length} onClick={() => void save()}>{ready.length ? `Save ${ready.length} ${ready.length === 1 ? "person" : "people"}` : "Save"}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="paste-details" className="mb-1.5 block text-sm font-medium text-slate-700">Rows from the sheet</label>
          <textarea
            id="paste-details"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste here"
            className="block w-full resize-y whitespace-pre rounded-lg border-0 bg-white px-3 py-2 text-xs shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
          />
        </div>
        {error && <Alert>{error}</Alert>}
        {rows.length > 0 && (
          <ul className="divide-y divide-slate-200/70 rounded-xl ring-1 ring-slate-200">
            {rows.map((r, i) => (
              <li key={i} className="px-4 py-2.5 text-sm">
                <p className="font-semibold text-slate-900">{r.person?.displayName ?? r.name}<span className="font-normal text-slate-500"> · {r.email || "no work email"}</span></p>
                <p className={r.person ? "text-slate-600" : "text-red-700"}>
                  {!r.person ? "Not in OneDesk, so this row is left out." : r.changed.length ? r.changed.map((k) => `${DETAIL_LABELS[k]}: ${show(k, r.details[k])}`).join(" · ") : "Nothing new."}
                </p>
                {r.warnings.map((w) => <p key={w} className="text-amber-700">{w}, so the date of birth is left out.</p>)}
              </li>
            ))}
          </ul>
        )}
        <AdminsOnly />
      </div>
    </Modal>
  );
}
