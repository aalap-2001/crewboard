import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchColumns, watchMemberTasks, watchProducts } from "./firestore";
import { errorMessage } from "./api";
import type { ColumnDoc, ProductDoc, TaskDoc } from "./types";

interface ProductsValue {
  /** Null while loading. Includes archived products. */
  products: ProductDoc[] | null;
  byId: Map<string, ProductDoc>;
  error: string | null;
}

const ProductsContext = createContext<ProductsValue | null>(null);

/** One live subscription to the products, shared by every signed-in screen. */
export function ProductsProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<ProductDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watchProducts(setProducts, (e) => setError(errorMessage(e))), []);
  const value = useMemo(() => ({ products, byId: new Map((products ?? []).map((p) => [p.id, p])), error }), [products, error]);
  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

export function useProducts() {
  const ctx = useContext(ProductsContext);
  if (!ctx) throw new Error("useProducts must be used inside <ProductsProvider>");
  return ctx;
}

/** Live columns (lists) of these boards, by column id. */
export function useColumns(boardIds: string[]) {
  const [cols, setCols] = useState<Map<string, ColumnDoc>>(new Map());
  const key = [...new Set(boardIds)].sort().join(",");
  useEffect(() => {
    const unsubs = key
      ? key.split(",").map((id) =>
          watchColumns(id, (list: ColumnDoc[]) => setCols((m) => { const n = new Map(m); list.forEach((c) => n.set(c.id, c)); return n; }), () => undefined)
        )
      : [];
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return cols;
}

/** Every item (not deleted) on the boards I'm on, live. */
export function useMemberTasks() {
  const { user } = useSignedIn();
  const [tasks, setTasks] = useState<TaskDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watchMemberTasks(user.uid, (t) => setTasks(t.filter((x) => !x.deleted)), (e) => setError(errorMessage(e))), [user.uid]);
  return { tasks, error };
}
