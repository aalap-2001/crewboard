import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellOff, CheckCheck } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { markAllRead, setNotificationRead, watchNotifications, watchUnread } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import type { NotificationDoc } from "@/lib/types";
import { NotificationItem } from "@/components/NotificationBell";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { Alert, Button, Spinner, StateMessage } from "@/components/ui";

const PAGE = 50;

/** Every notification, newest first (the bell only shows the latest 30). */
export function NotificationsPage() {
  const { user } = useSignedIn();
  const toast = useToast();
  const navigate = useNavigate();
  const [max, setMax] = useState(PAGE);
  const [items, setItems] = useState<NotificationDoc[] | null>(null);
  const [unread, setUnread] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchNotifications(user.uid, max, setItems, (e) => setError(errorMessage(e))), [user.uid, max]);
  useEffect(() => watchUnread(user.uid, setUnread, () => undefined), [user.uid]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        subtitle="Assignments and @mentions, newest first."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={CheckCheck}
            disabled={!unread.length}
            onClick={() => void markAllRead(unread).catch((e) => toast(errorMessage(e), "error"))}
          >
            Mark all read
          </Button>
        }
      />
      {error ? (
        <Alert>Notifications couldn't load: {error}</Alert>
      ) : !items ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300">
          <StateMessage icon={BellOff} title="You're all caught up" body="You'll hear here when someone assigns or @mentions you." />
        </div>
      ) : (
        <>
          <ul className="space-y-0.5 rounded-2xl bg-white p-2 ring-1 ring-slate-200">
            {items.map((n) => (
              <NotificationItem
                key={n.id}
                n={n}
                onOpen={() => {
                  if (!n.read) void setNotificationRead(n.id, true);
                  navigate(n.ticketId ? `/tickets/${n.ticketId}` : `/boards/${n.boardId}/tasks/${n.taskId}`);
                }}
              />
            ))}
          </ul>
          {items.length >= max && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => setMax((m) => m + PAGE)}>Show older</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
