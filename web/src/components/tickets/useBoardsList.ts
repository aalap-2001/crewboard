import { useEffect, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchAllBoards, watchMyBoards } from "@/lib/firestore";
import type { BoardDoc } from "@/lib/types";

/** Boards the signed-in person can see (admins: all of them). */
export function useBoardsList() {
  const { user, role } = useSignedIn();
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  useEffect(
    () => (role === "admin" ? watchAllBoards(setBoards, () => undefined) : watchMyBoards(user.uid, setBoards, () => undefined)),
    [user.uid, role]
  );
  return boards;
}
