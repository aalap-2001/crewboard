import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import clsx from "clsx";
import { MessagesSquare } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { endCall, openDm } from "@/lib/huddle";
import { useUsers } from "@/lib/users";
import { Modal } from "@/components/Modal";
import { Button, Spinner, StateMessage } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { BrowseChannelsModal, NewChannelModal } from "@/components/huddle/ChannelModals";
import { CalendarPane } from "@/components/huddle/CalendarPane";
import { CallPanel } from "@/components/huddle/CallPanel";
import { HuddleSidebar } from "@/components/huddle/HuddleSidebar";
import { useHuddle } from "@/components/huddle/HuddleProvider";
import { MessagePane } from "@/components/huddle/MessagePane";
import { PeoplePicker } from "@/components/huddle/PeoplePicker";

/** The conversation open last, so clicking "Huddle" again returns to it instead of jumping to the newest. */
let lastSection: string | null = null;

/** Channels, direct messages, calls and a calendar for the whole team. */
export function HuddlePage() {
  const { user } = useSignedIn();
  const { users, byId } = useUsers();
  const { channels, unreadIds, error } = useHuddle();
  const { section } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [newChannel, setNewChannel] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [newDm, setNewDm] = useState(false);
  const [call, setCall] = useState<{ room: string; title: string; channelId?: string } | null>(null);

  useEffect(() => { document.title = "Huddle · OneDesk"; }, []);

  // On a wide screen, open the most recent conversation straight away.
  useEffect(() => {
    if (section) lastSection = section;
  }, [section]);
  useEffect(() => {
    if (section || !channels?.length) return;
    if (window.matchMedia("(min-width: 768px)").matches) {
      const back = lastSection && (lastSection === "calendar" || channels.some((c) => c.id === lastSection)) ? lastSection : channels[0].id;
      navigate(`/huddle/${back}`, { replace: true });
    }
  }, [section, channels, navigate]);

  const go = (s: string) => navigate(`/huddle/${s}`);
  const back = () => navigate("/huddle");
  const channel = useMemo(() => channels?.find((c) => c.id === section) ?? null, [channels, section]);
  const myName = byId.get(user.uid)?.displayName ?? "Someone";
  const people = useMemo(() => (users ?? []).filter((u) => u.active && u.uid !== user.uid), [users, user.uid]);

  if (error) return <StateMessage icon={MessagesSquare} tone="error" title="Huddle couldn't load" body={error} />;
  if (!channels || !users) return <div className="grid place-items-center py-24"><Spinner /></div>;

  return (
    <>
      <div className="flex h-[calc(100dvh-13rem)] min-h-[28rem] overflow-hidden rounded-2xl surface sm:h-[calc(100dvh-8.5rem)]">
        <HuddleSidebar
          me={user.uid}
          channels={channels}
          unreadIds={unreadIds}
          selected={section ?? null}
          byId={byId}
          onSelect={go}
          onNewChannel={() => setNewChannel(true)}
          onBrowse={() => setBrowse(true)}
          onNewDm={() => setNewDm(true)}
          className={clsx("w-full border-slate-200/70 md:w-64 md:shrink-0 md:border-r", section && "max-md:hidden")}
        />
        <div className={clsx("flex min-w-0 flex-1 flex-col", !section && "max-md:hidden")}>
          {section === "calendar" ? (
            <CalendarPane onBack={back} onJoinCall={(room, title) => setCall({ room, title })} />
          ) : channel ? (
            <MessagePane key={channel.id} channel={channel} onBack={back} onLeft={back} onJoinCall={(room, title) => setCall({ room, title, channelId: channel.id })} />
          ) : section ? (
            <div className="grid flex-1 place-items-center p-6">
              <StateMessage icon={MessagesSquare} title="You're not in this conversation" body="It may be private, or you left it. Browse channels to join a public one." action={<Button onClick={() => setBrowse(true)}>Browse channels</Button>} />
            </div>
          ) : (
            <div className="grid flex-1 place-items-center p-6">
              <StateMessage
                icon={MessagesSquare}
                title="Welcome to Huddle"
                body="Talk with your team in channels or direct messages, start a call, and plan meetings on the calendar."
                action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setNewChannel(true)}>Create a channel</Button><Button variant="secondary" onClick={() => setBrowse(true)}>Browse channels</Button></div>}
              />
            </div>
          )}
        </div>
      </div>

      <NewChannelModal open={newChannel} onClose={() => setNewChannel(false)} onCreated={go} />
      <BrowseChannelsModal open={browse} onClose={() => setBrowse(false)} mine={channels} onOpen={go} />
      <Modal open={newDm} onClose={() => setNewDm(false)} title="New direct message" description="Pick someone to chat with privately.">
        <PeoplePicker
          single
          people={people}
          selected={[]}
          onToggle={(id) => {
            setNewDm(false);
            openDm(user.uid, id, channels).then(go).catch((e) => toast(errorMessage(e), "error"));
          }}
        />
      </Modal>
      {call && (
        <CallPanel
          room={call.room}
          title={call.title}
          name={myName}
          onLeave={(lastOut) => {
            const ended = call;
            setCall(null);
            // The last person out switches off the conversation's Join cards.
            const live = channels.find((c) => c.id === ended.channelId);
            if (lastOut && ended.channelId && live?.callRoom === ended.room) void endCall(ended.channelId).catch(() => undefined);
          }}
        />
      )}
    </>
  );
}
