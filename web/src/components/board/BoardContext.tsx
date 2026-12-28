import { createContext, useContext } from "react";
import type { BoardDoc, ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";

export interface BoardData {
  board: BoardDoc;
  columns: ColumnDoc[];
  tasks: TaskDoc[];
  /** What the board and list views show: plain tasks (the shared workspace shows everything). */
  boardTasks: TaskDoc[];
  /** Includes the tickets (epics, features, stories, bugs) tasks can be mapped to, which are not on the board itself. */
  tasksById: Map<string, TaskDoc>;
  /** The tickets in the shared workspace (empty on the workspace's own screens, where `tasks` has them all). */
  tickets: TaskDoc[];
  columnsById: Map<string, ColumnDoc>;
  /** Board members in name order (may include deactivated people). */
  members: UserDoc[];
  usersById: Map<string, UserDoc>;
  /** Admin: can edit board details, members and columns. */
  canManage: boolean;
  /** Where links to other items go: the board's side panel, or the full item page. */
  itemHref: (id: string) => string;
}

export const BoardContext = createContext<BoardData | null>(null);

export function useBoard(): BoardData {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error("useBoard must be used inside a board page");
  return ctx;
}
