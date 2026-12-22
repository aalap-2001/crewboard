import { useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { importAttendance, matchPerson, readAttendanceWorkbook, type ImportedSheet } from "@/lib/attendanceImport";
import { errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useUsers } from "@/lib/users";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, InlineSelect, Switch } from "../ui";

/** Admin only: read a filled attendance workbook and save its days as attendance records. Nothing is saved until you press Import. */
export function AttendanceImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const people = useMemo(() => (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName)), [users]);
  const [sheets, setSheets] = useState<ImportedSheet[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // person uid per sheet, "" = skip
  const [copyDetails, setCopyDetails] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSheets(null);
    setPicked([]);
    setCopyDetails(true);
    setError(null);
  }, [open]);

  const onFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const read = await readAttendanceWorkbook(file);
      if (!read.length) throw new Error("No employee sheets were found. Use a sheet downloaded from Attendance.");
      setSheets(read);
      setPicked(read.map((s) => matchPerson(s, people)?.uid ?? ""));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const chosen = (sheets ?? []).map((s, i) => ({ sheet: s, person: people.find((p) => p.uid === picked[i]) })).filter((x) => x.person);
  const duplicate = picked.some((u, i) => u && picked.indexOf(u) !== i);
  const total = chosen.reduce((n, c) => n + c.sheet.days.length, 0);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await importAttendance(user.uid, chosen.map((c) => ({ sheet: c.sheet, person: c.person!, copyDetails })));
      toast(`Attendance added for ${chosen.length} ${chosen.length === 1 ? "person" : "people"} (${total} days)`, "success");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Import attendance"
      description="Upload a filled attendance sheet. Each day with a status is saved for that person, and the same day uploaded again is updated. Only admins can see these records."
      footer={
        sheets ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button loading={busy} disabled={!chosen.length || duplicate} onClick={() => void go()}>Import {total} days</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        )
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!sheets ? (
          <>
            <Button variant="secondary" icon={Upload} loading={busy} onClick={() => fileRef.current?.click()}>Choose Excel file</Button>
            <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </>
        ) : (
          <>
            {duplicate && <Alert tone="error">Two sheets are matched to the same person. Change one of them.</Alert>}
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-inset ring-slate-200">
              {sheets.map((s, i) => (
                <li key={s.tabName} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{s.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {s.days.length} days{s.days.length ? `, ${formatDate(s.days[0].date)} to ${formatDate(s.days[s.days.length - 1].date)}` : ""}
                      {s.skipped ? `, ${s.skipped} rows skipped` : ""}
                    </p>
                  </div>
                  <InlineSelect
                    aria-label={`Person for ${s.name}`}
                    value={picked[i] ?? ""}
                    onChange={(e) => setPicked((p) => p.map((v, k) => (k === i ? e.target.value : v)))}
                  >
                    <option value="">Skip this sheet</option>
                    {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
                  </InlineSelect>
                </li>
              ))}
            </ul>
            <label className="flex items-center justify-between gap-3 text-sm text-slate-700">
              <span>Also copy Department and Manager from the sheet onto each person</span>
              <Switch checked={copyDetails} onChange={setCopyDetails} label="Copy Department and Manager" />
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
