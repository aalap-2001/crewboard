import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";

const WIDTH = 288;
const GAP = 6;

/**
 * Shows details in a solid card when its content is hovered (or focused, when `focusable`). The pointer can move onto the
 * card, so links inside it work. The card is drawn at the top level of the page, so no scrolling box can cut it off.
 */
export function HoverCard({ card, label, focusable, className, children }: { card: ReactNode; label: string; focusable?: boolean; className?: string; children: ReactNode }) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const later = useCallback((to: boolean, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(to), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Below the event when it fits, otherwise above it, and always inside the window.
  useLayoutEffect(() => {
    if (!open || !anchor.current || !panel.current) return setPos(null);
    const a = anchor.current.getBoundingClientRect();
    const h = panel.current.offsetHeight;
    const below = a.bottom + GAP;
    const top = below + h <= window.innerHeight - 8 ? below : Math.max(8, a.top - GAP - h);
    setPos({ left: Math.max(8, Math.min(a.left, window.innerWidth - WIDTH - 8)), top });
  }, [open, card]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onScroll = (e: Event) => !panel.current?.contains(e.target as Node) && close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <span
      ref={anchor}
      className={clsx("cursor-default", className)}
      {...(focusable ? { tabIndex: 0, "aria-label": label, "aria-describedby": open ? id : undefined } : {})}
      onMouseEnter={() => later(true, 150)}
      onMouseLeave={() => later(false, 180)}
      onFocus={() => later(true, 0)}
      onBlur={(e) => !panel.current?.contains(e.relatedTarget as Node) && later(false, 0)}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="tooltip"
            style={{ width: WIDTH, left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
            className="fixed z-[70] max-h-[70vh] cursor-auto overflow-y-auto rounded-xl bg-white p-3.5 text-left text-sm font-normal leading-normal text-slate-700 shadow-xl ring-1 ring-slate-200"
            // Clicks here must not also press the calendar day underneath.
            onClick={(e) => {
              e.stopPropagation();
              // A button in the card (Edit, Remove) opens something else, so the card gets out of the way.
              if ((e.target as Element).closest("button")) {
                window.clearTimeout(timer.current);
                setOpen(false);
              }
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {card}
          </div>,
          document.body
        )}
    </span>
  );
}
