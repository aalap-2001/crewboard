import type { ReactNode } from "react";
import { Logo, LogoMark } from "@/components/Logo";

/**
 * Signed-out screens. The left panel carries the OneDesk mark on the logo's charcoal;
 * it's decorative and hidden from assistive tech.
 */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-[#252131] lg:flex lg:flex-col lg:justify-center lg:px-16"
      >
        <div className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#F0EDF8]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -right-24 h-[30rem] w-[30rem] rounded-full bg-[#C9443F]/20 blur-3xl" />
        <div className="relative">
          <LogoMark className="h-28 w-28" />
          <p className="mt-8 font-display text-5xl font-semibold tracking-tight text-white">
            One<span className="text-[#E5645F]">Desk</span>
          </p>
          <p className="mt-6 max-w-sm text-xl leading-snug text-[#F0EDF8]/80">
            One place for your people, your work and your customers.
          </p>
        </div>
      </aside>

      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          {/* On wide screens the panel on the left already carries the tagline. */}
          <Logo size="lg" tagline taglineClassName="lg:hidden" />
          <h1 className="mt-10 text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
