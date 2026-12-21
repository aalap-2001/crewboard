import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";

/**
 * Click-to-open popover. Esc and outside clicks close it; Esc is handled in the
 * capture phase and marked defaultPrevented so outer layers (the task panel) ignore it.
 */
export function Popover({
  label,
  buttonContent,
  buttonClassName,
  children,
  align = "left",
  width = "w-72",
  disabled,
}: {
  label: string;
  buttonContent: ReactNode;
  buttonClassName?: string;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  width?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);

  // Nudge the panel sideways so it never gets cut off by the window or a scrolling parent.
  useLayoutEffect(() => {
    if (!open) return setShift(0);
    const el = panel.current;
    if (!el) return;
    el.style.transform = "";
    const r = el.getBoundingClientRect();
    let left = 8;
    let right = window.innerWidth - 8;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o !== "visible") {
        const pr = p.getBoundingClientRect();
        left = Math.max(left, pr.left + 8);
        right = Math.min(right, pr.right - 8);
      }
    }
    let dx = 0;
    if (r.right > right) dx = right - r.right;
    if (r.left + dx < left) dx = left - r.left;
    setShift(dx);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrap}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={buttonClassName}
      >
        {buttonContent}
      </button>
      {open && (
        <div
          ref={panel}
          style={shift ? { transform: `translateX(${shift}px)` } : undefined}
          className={clsx(
            "absolute z-50 mt-1.5 rounded-xl bg-white/75 p-1.5 shadow-xl ring-1 ring-white/70 backdrop-blur-2xl backdrop-saturate-150 dark:bg-slate-900 dark:ring-slate-700",
            align === "right" ? "right-0" : "left-0",
            width
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export const menuItemCls =
  "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800";
