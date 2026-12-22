import { canHaveParent, canHaveProduct, itemTypeOf, parentCandidates, parentRequired } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";

/** The "Goes under" choice is one value: an item's id, or "p:" + a product's id, or "" for nothing. */
export const productValue = (id: string) => `p:${id}`;
export const parseWhere = (v: string) => (v.startsWith("p:") ? { parentId: null, productId: v.slice(2) } : { parentId: v || null, productId: null });
export const whereOf = (t: Pick<TaskDoc, "parentId" | "productId">) => t.parentId ?? (t.productId ? productValue(t.productId) : "");

/** Options for "Goes under": products (for epics and bugs) and items this type may sit under. */
export function WhereOptions({ type, tasks, selfId, current }: { type: ItemType; tasks: TaskDoc[]; selfId?: string; current?: string | null }) {
  const { products } = useProducts();
  // Archived products can't be chosen, but one that's already set still shows.
  const shown = canHaveProduct(type) ? (products ?? []).filter((p) => !p.archived || p.id === current) : [];
  const items = canHaveParent(type) ? parentCandidates(type, tasks, selfId) : [];
  return (
    <>
      {/* A feature, task or story must stay under something, so "Nothing" can't be picked for those. */}
      <option value="" disabled={parentRequired(type)}>{parentRequired(type) ? "Choose one" : "Nothing"}</option>
      {shown.length > 0 && <optgroup label="Products">{shown.map((p) => <option key={p.id} value={productValue(p.id)}>{p.name}{p.archived ? " (archived)" : ""}</option>)}</optgroup>}
      {items.length > 0 && <optgroup label="Items on this board">{items.map((t) => <option key={t.id} value={t.id}>{ITEM_TYPE_LABELS[itemTypeOf(t)]}: {t.title}</option>)}</optgroup>}
    </>
  );
}
