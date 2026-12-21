import clsx from "clsx";

const WORDMARK = "font-['Inter',ui-sans-serif,system-ui,sans-serif] tracking-[-0.04em] text-[#252131]";

/**
 * The OneDesk wordmark: "One" medium in charcoal, "Desk" semi-bold in red.
 * Live text so it stays sharp at any size.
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
