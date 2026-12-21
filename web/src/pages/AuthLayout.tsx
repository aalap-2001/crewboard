import type { ReactNode } from "react";

/**
 * Signed-out screens. The left panel carries only the Kairos logo; it's decorative and
 * hidden from assistive tech on small screens.
 */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden items-center justify-center bg-white px-16 lg:flex">
        <img
          src={`${import.meta.env.BASE_URL}kairos-logo.png`}
          alt="Kairos"
          className="w-full max-w-xs select-none"
          draggable={false}
        />
      </aside>

      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
