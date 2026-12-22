import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { createProduct, updateProduct } from "@/lib/firestore";
import { productUrl } from "@/lib/items";
import { LABEL_COLORS, type LabelColor, type ProductDoc } from "@/lib/types";
import { LABEL_CLASSES } from "@/components/chips";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { Alert, Button, TextField } from "@/components/ui";

/** Create a product, or edit one (admins only). */
export function ProductModal({ open, onClose, product }: { open: boolean; onClose: () => void; product?: ProductDoc }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<LabelColor>("indigo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(product?.name ?? ""); setDescription(product?.description ?? ""); setColor(product?.color ?? "indigo"); setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const input = { name: name.trim(), description: description.trim(), color };
    try {
      if (product) {
        await updateProduct(product.id, input);
        toast("Product updated");
        onClose();
      } else {
        const id = await createProduct(user.uid, input);
        toast(`Product “${input.name}” created`);
        onClose();
        navigate(productUrl(id));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={product ? "Edit product" : "New product"} description={product ? undefined : "Add epics, features, tasks, stories and bugs to it next. Everyone in OneDesk can see its name and description."}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <TextField label="Product name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
        <div>
          <label htmlFor="p-desc" className="mb-1.5 block text-sm font-medium text-slate-700">Description (optional)</label>
          <textarea id="p-desc" rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200" />
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Colour</p>
          <div role="radiogroup" aria-label="Product colour" className="grid w-max grid-cols-8 gap-2">
            {LABEL_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} className={clsx("h-6 w-6 rounded-full ring-offset-2", LABEL_CLASSES[c].dot, color === c && "ring-2 ring-slate-900")} />
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!name.trim()}>{product ? "Save" : "Create product"}</Button>
        </div>
      </form>
    </Modal>
  );
}
