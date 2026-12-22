import { useCallback } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { updateTask, type TaskPatch } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { useBoard } from "@/components/board/BoardContext";

/** Saves a task patch; surfaces failures as a toast. Resolves true on success. */
export function useTaskUpdate(taskId: string) {
  const { user } = useSignedIn();
  const toast = useToast();
  const { tasksById, board } = useBoard();
  return useCallback(
    async (patch: TaskPatch, opts?: { parentTitle?: string }) => {
      try {
        await updateTask(user.uid, taskId, patch, tasksById.get(taskId), board.name, opts?.parentTitle);
        return true;
      } catch (err) {
        toast(errorMessage(err), "error");
        return false;
      }
    },
    [user.uid, taskId, toast, tasksById, board.name]
  );
}
