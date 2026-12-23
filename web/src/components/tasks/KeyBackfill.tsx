import { useState } from "react";
import { Hash } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { assignMissingKeys } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { useMemberTasks } from "@/lib/products";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui";

/** Admins only: one click numbers every older epic, feature, task, story and bug that has no ID yet. */
export function KeyBackfill() {
  const { user } = useSignedIn();
  const { tasks } = useMemberTasks();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const missing = (tasks ?? []).filter((t) => !t.key).length;
  if (missing === 0) return null;

  const run = async () => {
    setBusy(true);
    try {
      const n = await assignMissingKeys(user.uid, (done, total) => setProgress(`${done} of ${total}`));
      toast(n === 1 ? "1 older item got an ID" : `${n} older items got IDs`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <p className="flex items-start gap-2 text-sm text-slate-700">
        <Hash className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <span>
          <span className="font-semibold text-slate-900">{missing} older {missing === 1 ? "item has" : "items have"} no ID.</span>{" "}
          This numbers them, oldest first (EP-1, EP-2, FT-1 …). New ones get theirs automatically.
        </span>
      </p>
      <Button size="sm" onClick={run} disabled={busy}>{busy ? `Numbering… ${progress}` : "Give IDs to older items"}</Button>
    </div>
  );
}
