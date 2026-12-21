import clsx from "clsx";

/**
 * OneDesk app icon, drawn from web/public/onedesk-icon.svg (the source logo).
 * Inline so it stays crisp at every size.
 */
export function LogoMark({ className, shadow }: { className?: string; shadow?: boolean }) {
  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={clsx("shrink-0", shadow && "drop-shadow-[0_6px_10px_rgba(37,33,49,0.18)]", className)}
    >
      <rect x="4" y="4" width="120" height="120" rx="30" fill="#F0EDF8" />
      <path d="M39 31h50a8 8 0 0 1 8 8v50a8 8 0 0 1-8 8H39a8 8 0 0 1-8-8V39a8 8 0 0 1 8-8Z" fill="#252131" />
      <path d="M48 45h32a4 4 0 0 1 4 4v7H44v-7a4 4 0 0 1 4-4Zm-4 20h40v19a4 4 0 0 1-4 4H48a4 4 0 0 1-4-4V65Z" fill="#FFFDFB" />
      <path d="M44 58h40v7H44z" fill="#C9443F" />
      <circle cx="64" cy="76" r="5" fill="#C9443F" />
    </svg>
  );
}

const WORDMARK = "font-['Inter',ui-sans-serif,system-ui,sans-serif] tracking-[-0.04em] text-[#252131]";

/**
 * Icon + wordmark, matching the source logo: "One" medium in charcoal, "Desk" semi-bold in red.
 * The wordmark is live text so it stays sharp at any size.
 */
export function Logo({
  size = "md",
  tagline = false,
  taglineClassName,
}: {
  size?: "md" | "lg";
  tagline?: boolean;
  taglineClassName?: string;
}) {
  const lg = size === "lg";
  return (
    <span className={clsx("inline-flex items-center", lg ? "gap-3.5" : "gap-2")}>
      <LogoMark className={lg ? "h-16 w-16" : "h-9 w-9"} shadow={lg} />
      <span className="flex flex-col">
        <span className={clsx(WORDMARK, "font-medium leading-none", lg ? "text-[2.125rem]" : "text-[1.3125rem]")}>
          One<span className="font-semibold text-[#C9443F]">Desk</span>
        </span>
        {tagline && (
          <span
            className={clsx(
              "mt-1.5 pl-[0.1em] font-['Inter',ui-sans-serif,system-ui,sans-serif] font-medium tracking-[0.01em] text-slate-500",
              lg ? "text-[0.8125rem]" : "text-xs",
              taglineClassName
            )}
          >
            People, work and customers in one place.
          </span>
        )}
      </span>
    </span>
  );
}
