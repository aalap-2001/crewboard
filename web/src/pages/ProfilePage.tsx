import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { ImagePlus, Trash2 } from "lucide-react";
import { auth } from "@/lib/firebase";
import { appUrl } from "@/auth/AuthProvider";
import { useSignedIn } from "@/auth/AuthProvider";
import { updateMyProfile } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { ROLE_LABELS, type NotificationPrefs } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Badge, Button, TextField } from "@/components/ui";
import { useToast } from "@/components/Toast";


/** Turns a chosen photo into a small square JPEG (about 10 KB) stored with the profile. */
async function photoToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file isn't an image we can read. Try a JPG or PNG."));
      i.src = url;
    });
    const size = 160;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn't process the photo.");
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfilePage() {
  const { profile, role, user } = useSignedIn();
  const toast = useToast();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl ?? "");
  const [prefs, setPrefs] = useState<NotificationPrefs>(profile.notificationPrefs);
  const [saving, setSaving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  // Re-sync if the profile changes elsewhere (another tab, an admin).
  useEffect(() => {
    setDisplayName(profile.displayName);
    setAvatarUrl(profile.avatarUrl ?? "");
    setPrefs(profile.notificationPrefs);
  }, [profile]);

  const nameError = displayName.trim().length === 0 ? "Enter your name." : displayName.trim().length > 80 ? "Keep it under 80 characters." : null;
  const photoInput = useRef<HTMLInputElement>(null);
  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Choose an image file (JPG or PNG).", "error");
    if (file.size > 15 * 1024 * 1024) return toast("That photo is too large. Choose one under 15 MB.", "error");
    try {
      setAvatarUrl(await photoToDataUrl(file));
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  const dirty = useMemo(
    () =>
      displayName.trim() !== profile.displayName ||
      (avatarUrl.trim() || null) !== profile.avatarUrl ||
      (Object.keys(prefs) as (keyof NotificationPrefs)[]).some((k) => prefs[k] !== profile.notificationPrefs[k]),
    [displayName, avatarUrl, prefs, profile]
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (nameError) return;
    setSaving(true);
    try {
      await updateMyProfile(user.uid, { displayName: displayName.trim(), avatarUrl: avatarUrl.trim() || null, notificationPrefs: prefs });
      toast("Profile saved");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function sendReset() {
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, profile.email, { url: appUrl("/login") });
      toast(`Password reset link sent to ${profile.email}`);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSendingReset(false);
    }
  }

  const section = "rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6 dark:bg-slate-900 dark:ring-slate-800";

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-2xl space-y-6" noValidate>
      <div className="flex items-center gap-4">
        <Avatar name={displayName || profile.displayName} url={avatarUrl.trim() || null} seed={profile.uid} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{profile.displayName}</h1>
          {profile.designation && <p className="mt-0.5 text-sm font-medium text-slate-700">{profile.designation}</p>}
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className="truncate">{profile.email}</span>
            <Badge tone="brand">{ROLE_LABELS[role]}</Badge>
          </p>
        </div>
      </div>

      <section className={section} aria-labelledby="profile-h">
        <h2 id="profile-h" className="text-base font-semibold">Profile</h2>
        <div className="mt-4 grid gap-4">
          <TextField label="Display name" required value={displayName} maxLength={80} onChange={(e) => setDisplayName(e.target.value)} error={nameError} autoComplete="name" />
          <div>
            <p className="mb-1.5 block text-sm font-medium text-slate-700">Photo</p>
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={displayName || profile.displayName} url={avatarUrl.trim() || null} seed={profile.uid} size="md" />
              <input ref={photoInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              <Button size="sm" variant="secondary" icon={ImagePlus} onClick={() => photoInput.current?.click()}>
                {avatarUrl ? "Change photo" : "Upload photo"}
              </Button>
              {avatarUrl && (
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setAvatarUrl("")}>
                  Remove
                </Button>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-500">Without a photo, your initials are shown.</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
          <Button type="submit" loading={saving} disabled={!dirty || !!nameError}>
            Save changes
          </Button>
        </div>
      </section>

      <section className={section} aria-labelledby="pw-h">
        <h2 id="pw-h" className="text-base font-semibold">Password</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">We'll email you a link to choose a new password.</p>
        <Button variant="secondary" className="mt-4" loading={sendingReset} onClick={sendReset}>Email me a reset link</Button>
      </section>

    </form>
  );
}
