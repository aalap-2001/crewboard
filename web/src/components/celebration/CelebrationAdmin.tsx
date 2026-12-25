import { useEffect, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { matchThemes, nameKey } from "@/lib/celebrations/names";
import { saveCelebrationSettings, watchCelebrationSettings } from "@/lib/celebrations/settings";
import { THEMES, themeById } from "@/lib/celebrations/themes";
import { DEFAULT_SETTINGS, REGIONS, type CalendarChoice, type CelebrationSettings, type Occasion } from "@/lib/celebrations/types";
import { formatDate, todayISO } from "@/lib/dates";
import type { AnnouncementDoc } from "@/lib/types";
import { useUsers } from "@/lib/users";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, InlineSelect, Switch } from "../ui";
import { CelebrationBanner } from "./CelebrationBanner";

export const TIMEZONES: { id: string; label: string }[] = [
  { id: "Asia/Kolkata", label: "India (IST)" },
  { id: "America/New_York", label: "US Eastern" },
  { id: "America/Chicago", label: "US Central" },
  { id: "America/Denver", label: "US Mountain" },
  { id: "America/Los_Angeles", label: "US Pacific" },
  { id: "Europe/London", label: "United Kingdom" },
  { id: "Asia/Dubai", label: "Dubai" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "Australia/Sydney", label: "Sydney" },
];

const sampleFor = (themeIds: string[], title?: string): Occasion[] => {
  const t = themeById(themeIds[0]);
  return [{ key: "preview", kind: "general", themeIds, title: title ?? t?.title ?? `Happy ${t?.name ?? "festival"}!`, tagline: t?.tagline ?? "" }];
};

const GROUPS: { id: string; label: string }[] = [
  { id: "india", label: "Indian festivals" },
  { id: "us", label: "US holidays" },
  { id: "birthday", label: "Birthdays" },
  { id: "general", label: "General" },
];

/** Admin: switch celebrations on and off, choose calendars, regions and timing, preview every look, fix a festival's look, and set each person's calendar. */
export function CelebrationAdmin({ open, onClose, announcements }: { open: boolean; onClose: () => void; announcements: AnnouncementDoc[] }) {
  const { user, profile } = useSignedIn();
  const me = profile?.displayName || user.displayName || "friend";
  const { users } = useUsers();
  const toast = useToast();
  const [draft, setDraft] = useState<CelebrationSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ occasions: Occasion[]; n: number } | null>(null);
  const [pick, setPick] = useState("diwali");

  useEffect(() => {
    if (!open) {
      setDraft(null);
      setPreview(null);
      setError(null);
      return;
    }
    return watchCelebrationSettings(
      (s) => setDraft((d) => d ?? s),
      () => setDraft((d) => d ?? DEFAULT_SETTINGS)
    );
  }, [open]);

  const set = (patch: Partial<CelebrationSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const play = (occasions: Occasion[]) => setPreview((p) => ({ occasions, n: (p?.n ?? 0) + 1 }));

  const today = todayISO();
  const festivals = useMemo(
    () => announcements.filter((a) => (a.kind === "festival" || a.kind === "holiday") && a.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)).slice(0, 150),
    [announcements, today]
  );
  const people = useMemo(() => (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName)), [users]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const people: CelebrationSettings["people"] = {};
      for (const [uid, p] of Object.entries(draft.people)) {
        const keep = {
          ...(p.calendar && p.calendar !== "both" ? { calendar: p.calendar } : {}),
          ...(p.region && p.region !== "default" ? { region: p.region } : {}),
          ...(p.timezone ? { timezone: p.timezone } : {}),
        };
        if (Object.keys(keep).length) people[uid] = keep;
      }
      await saveCelebrationSettings(user.uid, { ...draft, people });
      toast("Celebration settings saved.", "success");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const allRegions = draft?.regions.includes("all") ?? true;
  const toggleRegion = (id: string, on: boolean) => {
    if (!draft) return;
    const base = allRegions ? REGIONS.map((r) => r.id) : draft.regions;
    const next = on ? [...new Set([...base, id])] : base.filter((r) => r !== id);
    set({ regions: next.length === REGIONS.length ? ["all"] : next.length ? next : ["all"] });
  };
  const setPerson = (uid: string, patch: { calendar?: CalendarChoice; region?: string; timezone?: string }) =>
    setDraft((d) => (d ? { ...d, people: { ...d.people, [uid]: { ...d.people[uid], ...patch } } } : d));

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Celebrations"
      description="The banner people see once when they sign in on a birthday, festival or holiday. Changes apply from the next sign-in."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={!draft} onClick={() => void save()}>Save settings</Button>
        </>
      }
    >
      {!draft ? (
        <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
      ) : (
        <div className="space-y-6">
          {error && <Alert>{error}</Alert>}

          {preview && (
            <div className="sticky top-0 z-10 -mx-1 rounded-xl bg-white p-1 shadow-md ring-1 ring-slate-200">
              <CelebrationBanner key={preview.n} inline occasions={preview.occasions} durationMs={draft.durationSec * 1000} onDone={() => setPreview(null)} />
            </div>
          )}

          <section className="divide-y divide-slate-200/70">
            <Switch checked={draft.enabled} onChange={(v) => set({ enabled: v })} label="Festival and holiday banners" description="Switch off to stop every festival and holiday banner." />
            <Switch checked={draft.birthdays} onChange={(v) => set({ birthdays: v })} label="Birthday banners" description="Shows on a person's own birthday, with their name." />
            <Switch checked={draft.calendars.india} onChange={(v) => set({ calendars: { ...draft.calendars, india: v } })} label="Indian festivals" description="Festivals from the festival list on the Updates page." />
            <Switch checked={draft.calendars.us} onChange={(v) => set({ calendars: { ...draft.calendars, us: v } })} label="US holidays" description="Good Friday, Halloween, Thanksgiving and Christmas, worked out by OneDesk each year." />
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">Indian regions</h3>
            <p className="mt-1 text-sm text-slate-600">Regional festivals show only for the regions ticked here. Festivals celebrated everywhere always show.</p>
            <div className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {REGIONS.map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={allRegions || draft.regions.includes(r.id)} onChange={(e) => toggleRegion(r.id, e.target.checked)} />
                  {r.label}
                </label>
              ))}
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              How long it stays
              <InlineSelect className="mt-1.5" value={String(draft.durationSec)} onChange={(e) => set({ durationSec: Number(e.target.value) })}>
                {[5, 8, 10, 12, 15, 20].map((s) => <option key={s} value={s}>{s} seconds{s === 10 ? " (default)" : ""}</option>)}
              </InlineSelect>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Company time zone
              <InlineSelect className="mt-1.5" value={draft.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                {TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </InlineSelect>
            </label>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">Preview a look</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <InlineSelect className="w-60" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Look to preview">
                {GROUPS.map((g) => (
                  <optgroup key={g.id} label={g.label}>
                    {THEMES.filter((t) => t.group === g.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </optgroup>
                ))}
              </InlineSelect>
              <Button size="sm" icon={Play} onClick={() => play(pick === "birthday" ? sampleFor(["birthday"], `Happy Birthday, ${me}!`) : sampleFor([pick]))}>Play</Button>
              <Button size="sm" variant="secondary" onClick={() => play([...sampleFor(["birthday"], `Happy Birthday, ${me}!`), ...sampleFor(["diwali"])])}>Birthday and Diwali together</Button>
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">Festivals coming up</h3>
            <p className="mt-1 text-sm text-slate-600">The look each festival will use. If a name is not recognised, choose its look here.</p>
            {festivals.length ? (
              <ul className="mt-2 max-h-72 divide-y divide-slate-200/70 overflow-y-auto rounded-xl ring-1 ring-slate-200">
                {festivals.map((a) => {
                  const key = nameKey(a.name);
                  const chosen = draft.lookOverrides[key];
                  const auto = matchThemes(a.name);
                  const shown = chosen ? themeById(chosen) : auto[0]?.theme;
                  const unknown = !shown;
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="w-20 shrink-0 text-xs font-semibold text-slate-600">{formatDate(a.date).replace(/, \d{4}$/, "")}</span>
                      <span className="min-w-0 flex-1 basis-40 truncate text-sm text-slate-800" title={a.name}>
                        {a.name}
                        <span className={unknown ? "ml-2 text-xs font-medium text-amber-700" : "ml-2 text-xs text-slate-500"}>
                          {unknown ? (a.kind === "festival" ? "general festive look" : "no banner") : chosen ? "your choice" : auto[0].confidence < 0.6 ? "closest match, please check" : shown.name}
                        </span>
                      </span>
                      <InlineSelect
                        className="w-44"
                        aria-label={`Look for ${a.name}`}
                        value={chosen ?? ""}
                        onChange={(e) => {
                          const next = { ...draft.lookOverrides };
                          if (e.target.value) next[key] = e.target.value;
                          else delete next[key];
                          set({ lookOverrides: next });
                        }}
                      >
                        <option value="">Automatic</option>
                        {THEMES.filter((t) => t.group !== "birthday").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </InlineSelect>
                      <Button size="sm" variant="ghost" icon={Play} aria-label={`Preview ${a.name}`} onClick={() => play(sampleFor([(shown ?? themeById("festive")!).id], shown?.title ?? `Happy ${a.name}!`))} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No upcoming festivals yet. Add them from Updates, Add +, one by one or from an Excel sheet.</p>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">Each celebration</h3>
            <p className="mt-1 text-sm text-slate-600">Untick a look to switch that celebration off.</p>
            <div className="mt-2 max-h-72 space-y-3 overflow-y-auto rounded-xl p-3 ring-1 ring-slate-200">
              {GROUPS.map((g) => (
                <div key={g.id}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{g.label}</p>
                  <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
                    {THEMES.filter((t) => t.group === g.id).map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-0.5">
                        <label className="flex min-w-0 items-center gap-2 text-sm text-slate-800">
                          <input
                            type="checkbox"
                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600"
                            checked={!draft.disabledThemes.includes(t.id)}
                            onChange={(e) => set({ disabledThemes: e.target.checked ? draft.disabledThemes.filter((x) => x !== t.id) : [...draft.disabledThemes, t.id] })}
                          />
                          <span className="truncate">{t.name}</span>
                        </label>
                        <button type="button" onClick={() => play(sampleFor([t.id], t.id === "birthday" ? `Happy Birthday, ${me}!` : undefined))} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-brand-700" aria-label={`Preview ${t.name}`}>
                          <Play className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">People</h3>
            <p className="mt-1 text-sm text-slate-600">Which calendar, region and time zone each person follows. Left alone, everyone follows the company settings above.</p>
            <ul className="mt-2 max-h-72 divide-y divide-slate-200/70 overflow-y-auto rounded-xl ring-1 ring-slate-200">
              {people.map((p) => {
                const cur = draft.people[p.uid] ?? {};
                return (
                  <li key={p.uid} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_11rem_9rem]">
                    <span className="truncate text-sm font-medium text-slate-800">{p.displayName}</span>
                    <InlineSelect aria-label={`Calendar for ${p.displayName}`} value={cur.calendar ?? "both"} onChange={(e) => setPerson(p.uid, { calendar: e.target.value as CalendarChoice })}>
                      <option value="both">India and US</option>
                      <option value="india">India only</option>
                      <option value="us">US only</option>
                    </InlineSelect>
                    <InlineSelect aria-label={`Region for ${p.displayName}`} value={cur.region ?? "default"} onChange={(e) => setPerson(p.uid, { region: e.target.value })}>
                      <option value="default">Company regions</option>
                      {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </InlineSelect>
                    <InlineSelect aria-label={`Time zone for ${p.displayName}`} value={cur.timezone ?? ""} onChange={(e) => setPerson(p.uid, { timezone: e.target.value })}>
                      <option value="">Company time zone</option>
                      {TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </InlineSelect>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
}
