import { AlignLeft, CalendarDays, Clock, MapPin, Pencil, Trash2, UserRound, Users, Video } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";
import { meetingTime, type Meeting } from "@/lib/gcal/meetings";
import { useUsers } from "@/lib/users";

const REPLY = { accepted: "Yes", declined: "No", tentative: "Maybe" } as Record<string, string>;
const SHOWN = 6;

/** How long it lasts, in words: "45 min", "1 h 30 min". */
function lasts(m: Meeting) {
  const min = Math.round((m.end.getTime() - m.start.getTime()) / 60_000);
  if (m.allDay || min <= 0) return "";
  const h = Math.floor(min / 60);
  return [h ? `${h} h` : "", min % 60 ? `${min % 60} min` : ""].filter(Boolean).join(" ");
}

/** Edit and Remove, at the foot of a calendar card. Only shown to someone who may use them. */
export function CardActions({ onEdit, onRemove }: { onEdit: () => void; onRemove: () => void }) {
  const cls = "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold";
  return (
    <div className="-mx-1 flex gap-1 border-t border-slate-100 pt-2">
      <button type="button" onClick={onEdit} className={`${cls} text-brand-700 hover:bg-brand-50`}><Pencil className="h-3.5 w-3.5" aria-hidden />Edit</button>
      <button type="button" onClick={onRemove} className={`${cls} text-red-600 hover:bg-red-50`}><Trash2 className="h-3.5 w-3.5" aria-hidden />Remove</button>
    </div>
  );
}

/** Everything about one meeting, for the card that opens over a calendar. `onEdit` and `onRemove` are for the person who made it. */
export function MeetingDetails({ meeting: m, onEdit, onRemove }: { meeting: Meeting; onEdit?: () => void; onRemove?: () => void }) {
  const { byId } = useUsers();
  const nameOf = (id: string) => byId.get(id)?.displayName ?? "Someone";
  const organizer = m.event ? nameOf(m.event.createdBy) : m.organizer;
  const guests = m.event ? m.event.attendeeIds.map((id) => ({ name: nameOf(id), reply: "" })) : m.guests;
  const length = lasts(m);
  const icon = "mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400";
  return (
    <div className="space-y-2.5">
      <p className="break-words text-sm font-semibold text-slate-900">{m.title}</p>
      <ul className="space-y-1.5 text-xs text-slate-600">
        <li className="flex gap-2"><CalendarDays className={icon} aria-hidden />{m.start.toLocaleDateString("en-US", { weekday: "long" })}, {formatDate(m.day)}</li>
        <li className="flex gap-2"><Clock className={icon} aria-hidden />{meetingTime(m)}{length && ` (${length})`}</li>
        {m.location && <li className="flex gap-2"><MapPin className={icon} aria-hidden /><span className="min-w-0 break-words">{m.location}</span></li>}
        {organizer && <li className="flex gap-2"><UserRound className={icon} aria-hidden /><span className="min-w-0 break-words">Organised by {organizer}</span></li>}
        {guests.length > 0 && (
          <li className="flex gap-2">
            <Users className={icon} aria-hidden />
            <div className="min-w-0 flex-1">
              <p>{guests.length} {guests.length === 1 ? "person" : "people"}</p>
              <ul className="mt-0.5">
                {guests.slice(0, SHOWN).map((g, i) => (
                  <li key={i} className="flex justify-between gap-2"><span className="truncate font-medium text-slate-800">{g.name}</span>{REPLY[g.reply] && <span className="shrink-0 text-slate-500">{REPLY[g.reply]}</span>}</li>
                ))}
                {guests.length > SHOWN && <li className="text-slate-500">+{guests.length - SHOWN} more</li>}
              </ul>
            </div>
          </li>
        )}
        {m.description && <li className="flex gap-2"><AlignLeft className={icon} aria-hidden /><p className="line-clamp-6 min-w-0 whitespace-pre-line break-words">{m.description}</p></li>}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs">
        {m.source === "huddle" ? (
          <Link to="/huddle/calendar" className="font-medium text-slate-500 hover:underline">Huddle calendar</Link>
        ) : m.openUrl ? (
          <a href={m.openUrl} target="_blank" rel="noreferrer" className="font-medium text-slate-500 hover:underline">{m.organizer === "You" ? "Edit in Google Calendar" : "Open in Google Calendar"}</a>
        ) : <span className="text-slate-500">Google Calendar</span>}
        {m.joinUrl ? (
          <a href={m.joinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"><Video className="h-3.5 w-3.5" aria-hidden />Join</a>
        ) : m.event?.callRoom ? <span className="inline-flex items-center gap-1 text-slate-500"><Video className="h-3.5 w-3.5" aria-hidden />Has a call</span> : null}
      </div>
      {onEdit && onRemove && <CardActions onEdit={onEdit} onRemove={onRemove} />}
    </div>
  );
}

/** The meetings that didn't fit in a day's cell. */
export function MeetingList({ meetings }: { meetings: Meeting[] }) {
  return (
    <ul className="space-y-2">
      {meetings.map((m) => (
        <li key={m.id}>
          <p className="break-words text-sm font-semibold text-slate-900">{m.title}</p>
          <p className="flex justify-between gap-2 text-xs text-slate-600">
            {meetingTime(m)}
            {m.joinUrl && <a href={m.joinUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">Join</a>}
          </p>
        </li>
      ))}
    </ul>
  );
}
