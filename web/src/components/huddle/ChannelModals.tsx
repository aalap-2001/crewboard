import { useEffect, useMemo, useState } from "react";
import { Hash, Lock } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { addChannelMembers, createChannel, deleteChannel, editChannel, joinChannel, leaveChannel, slugChannelName, watchPublicChannels, type ChannelDoc } from "@/lib/huddle";
import { useUsers } from "@/lib/users";
import { Modal } from "@/components/Modal";
import { Alert, Button, Spinner, TextField } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { PeoplePicker } from "./PeoplePicker";

/** Create a public channel (anyone can join) or a private one (invite only). */
export function NewChannelModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [priv, setPriv] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setName(""); setTopic(""); setPriv(false); setMembers([]); setError(null); }
  }, [open]);

  const people = useMemo(() => (users ?? []).filter((u) => u.active && u.uid !== user.uid), [users, user.uid]);
  const slug = slugChannelName(name);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slug) return setError("Give the channel a name.");
    setBusy(true);
    setError(null);
    try {
      const id = await createChannel(user.uid, { name, topic, private: priv, memberIds: members });
      onCreated(id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New channel" description="Channels keep a topic or team's conversation in one place.">
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. product-team" autoFocus hint={slug ? `It will appear as #${slug}` : undefined} />
        <TextField label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder="What is this channel for?" />
        <label className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" />
          <span>
            <span className="block font-medium text-slate-900">Make it private</span>
            <span className="text-slate-600">Only people you invite can see it or find it. Admins can't read private channels.</span>
          </span>
        </label>
        {priv && (
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Invite people</p>
            <PeoplePicker people={people} selected={members} onToggle={(id) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))} />
          </div>
        )}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!slug}>Create channel</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Every public channel; join the ones you want. */
export function BrowseChannelsModal({ open, onClose, mine, onOpen }: { open: boolean; onClose: () => void; mine: ChannelDoc[]; onOpen: (id: string) => void }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const [all, setAll] = useState<ChannelDoc[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => (open ? watchPublicChannels(setAll, () => setAll([])) : undefined), [open]);
  const joined = useMemo(() => new Set(mine.map((c) => c.id)), [mine]);
  const list = useMemo(() => [...(all ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [all]);

  async function join(c: ChannelDoc) {
    setBusyId(c.id);
    try {
      await joinChannel(user.uid, c.id);
      onOpen(c.id);
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Browse channels" description="Public channels anyone on the team can join.">
      {!all ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : list.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">No public channels yet. Create the first one.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <Hash className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">{c.name}</span>
                <span className="block truncate text-xs text-slate-500">{c.topic || `${c.memberIds.length} ${c.memberIds.length === 1 ? "member" : "members"}`}</span>
              </span>
              {joined.has(c.id) ? (
                <Button size="sm" variant="secondary" onClick={() => { onOpen(c.id); onClose(); }}>Open</Button>
              ) : (
                <Button size="sm" loading={busyId === c.id} onClick={() => void join(c)}>Join</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** Topic, members, adding people, leaving and deleting. */
export function ChannelDetailsModal({ open, onClose, channel, onLeft }: { open: boolean; onClose: () => void; channel: ChannelDoc; onLeft: () => void }) {
  const { user, role } = useSignedIn();
  const { users, byId } = useUsers();
  const toast = useToast();
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic);
  const [adding, setAdding] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const canManage = channel.createdBy === user.uid || (role === "admin" && !channel.private);

  useEffect(() => {
    if (open) { setName(channel.name); setTopic(channel.topic); setAdding([]); }
  }, [open, channel.name, channel.topic]);

  const outsiders = useMemo(() => (users ?? []).filter((u) => u.active && !channel.memberIds.includes(u.uid)), [users, channel.memberIds]);
  const run = async (fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(true);
    try { await fn(); done?.(); } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={`${channel.private ? "Private channel" : "Channel"} #${channel.name}`} size="lg">
      <div className="space-y-5">
        {canManage && (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => { e.preventDefault(); void run(() => editChannel(channel.id, { name, topic }), () => toast("Saved.", "success")); }}
          >
            <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <TextField label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} />
            <div className="sm:col-span-2"><Button type="submit" size="sm" loading={busy} disabled={!slugChannelName(name)}>Save details</Button></div>
          </form>
        )}
        {!canManage && channel.topic && <p className="text-sm text-slate-600">{channel.topic}</p>}

        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-800">{channel.memberIds.length} {channel.memberIds.length === 1 ? "member" : "members"}</p>
          <p className="text-sm text-slate-600">{channel.memberIds.map((id) => byId.get(id)?.displayName ?? "Former teammate").join(", ")}</p>
        </div>

        {canManage && channel.private && outsiders.length > 0 && (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-800">Add people</p>
            <PeoplePicker people={outsiders} selected={adding} onToggle={(id) => setAdding((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))} />
            <Button size="sm" className="mt-2" disabled={!adding.length} loading={busy} onClick={() => void run(() => addChannelMembers(channel.id, adding), () => { setAdding([]); toast("People added.", "success"); })}>
              Add {adding.length || ""} {adding.length === 1 ? "person" : "people"}
            </Button>
          </div>
        )}
        {!channel.private && <p className="flex items-center gap-2 text-xs text-slate-500"><Hash className="h-3.5 w-3.5" aria-hidden />Anyone on the team can find and join this channel.</p>}
        {channel.private && <p className="flex items-center gap-2 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" aria-hidden />Only members can see this channel.</p>}

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" loading={busy} onClick={() => void run(() => leaveChannel(user.uid, channel.id), () => { onClose(); onLeft(); })}>Leave channel</Button>
          {canManage && (
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                if (window.confirm(`Delete #${channel.name}? Its messages become unreachable for everyone.`)) void run(() => deleteChannel(channel.id), () => { onClose(); onLeft(); });
              }}
            >
              Delete channel
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
