import { useEffect, useMemo, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchBoard, watchBoardTasks, watchColumns, watchMemberTasks } from "@/lib/firestore";
import { WORKSPACE_ID, itemTypeOf } from "@/lib/items";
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
  // On a real board: the tickets (epics, features, stories, bugs) its tasks can be mapped to. They never show on the board.
  const [tickets, setTickets] = useState<TaskDoc[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBoard(undefined);
    setColumns(null);
    setTasks(null);
    setTickets([]);
    setError(null);
    if (!boardId) return;
    const onErr = (e: { code?: string; message: string }) =>
      e.code === "permission-denied" ? setBoard(null) : setError(errorMessage(e));
    const unsubs = [
      watchBoard(boardId, setBoard, onErr),
      watchColumns(boardId, setColumns, onErr),
      // The shared workspace sees every item I can open (its children can sit on any board).
      boardId === WORKSPACE_ID ? watchMemberTasks(user.uid, setTasks, onErr) : watchBoardTasks(boardId, user.uid, setTasks, onErr),
      // Failing to load these only means "Mapped to" has nothing to offer, so it isn't shown as a board error.
      ...(boardId === WORKSPACE_ID ? [] : [watchBoardTasks(WORKSPACE_ID, user.uid, setTickets, () => undefined)]),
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
    const ticketList = tickets.filter((t) => !t.deleted && itemTypeOf(t) !== "task");
    return {
      board,
      columns,
      tasks: visible,
      // Epics, features, stories and bugs are not shown on a board, only its plain tasks.
      boardTasks: board.id === WORKSPACE_ID ? visible : visible.filter((t) => itemTypeOf(t) === "task"),
      // Tickets are looked up by id (to show what a task is mapped to), but are not part of the board's own tasks.
      tasksById: new Map([...ticketList, ...visible].map((t) => [t.id, t])),
      tickets: ticketList,
      columnsById: new Map(columns.map((c) => [c.id, c])),
      members,
      usersById,
      canManage: role === "admin",
      itemHref: itemHref ?? ((id) => taskUrl(board.id, id)),
    };
  }, [board, columns, tasks, tickets, usersById, role, itemHref]);

  return { board, data, error, setError };
}
