import { useEffect, useMemo, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchBoard, watchBoardTasks, watchColumns } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import type { BoardDoc, ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";
import type { BoardData } from "./BoardContext";
import { taskUrl } from "./TaskCard";

/** Everything the board and item screens need from one board, live. `board` is null if it can't be opened. */
export function useBoardData(boardId: string, itemHref?: (id: string) => string) {
  const { user, role } = useSignedIn();
  const { byId: usersById } = useUsers();
  const [board, setBoard] = useState<BoardDoc | null | undefined>(undefined);
  const [columns, setColumns] = useState<ColumnDoc[] | null>(null);
  const [tasks, setTasks] = useState<TaskDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBoard(undefined);
    setColumns(null);
    setTasks(null);
    setError(null);
    if (!boardId) return;
    const onErr = (e: { code?: string; message: string }) =>
      e.code === "permission-denied" ? setBoard(null) : setError(errorMessage(e));
    const unsubs = [
      watchBoard(boardId, setBoard, onErr),
      watchColumns(boardId, setColumns, onErr),
      watchBoardTasks(boardId, user.uid, setTasks, onErr),
    ];
    return () => unsubs.forEach((u) => u());
  }, [boardId, user.uid]);

  const data = useMemo<BoardData | null>(() => {
    if (!board || !columns || !tasks) return null;
    const members = board.memberIds
      .map((id) => usersById.get(id))
      .filter((u): u is UserDoc => !!u)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    // Deleted tasks are only shown to admins (struck through, so they can reopen them).
    const visible = role === "admin" ? tasks : tasks.filter((t) => !t.deleted);
    return {
      board,
      columns,
      tasks: visible,
      tasksById: new Map(visible.map((t) => [t.id, t])),
      columnsById: new Map(columns.map((c) => [c.id, c])),
      members,
      usersById,
      canManage: role === "admin",
      itemHref: itemHref ?? ((id) => taskUrl(board.id, id)),
    };
  }, [board, columns, tasks, usersById, role, itemHref]);

  return { board, data, error, setError };
}
