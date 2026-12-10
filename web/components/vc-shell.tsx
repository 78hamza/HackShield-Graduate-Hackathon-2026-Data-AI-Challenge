import type { ReactNode } from "react";
import Link from "next/link";
import { Sunburst } from "@/components/sunburst";

const bracket = "pointer-events-none absolute z-20 size-2.5 border-vc-bracket";

export function VcShell({ actions, children }: { actions: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col overflow-x-clip bg-vc-bg/0">
      <div className="mx-auto flex w-[98%] flex-1 flex-col border-x border-vc-line max-[860px]:w-full">
        <div className="h-[7px] shrink-0" aria-hidden="true" />

        <section data-vc-nav className="relative h-[55px] shrink-0 before:absolute before:left-1/2 before:top-0 before:h-px before:w-screen before:-translate-x-1/2 before:bg-vc-line before:content-[''] after:absolute after:bottom-0 after:left-1/2 after:h-px after:w-screen after:-translate-x-1/2 after:bg-vc-line after:content-['']">
          <header className="relative z-10 bg-vc-bg/0 flex h-full items-center justify-between gap-4 px-10">
            <Link
              href="/"
              aria-label="VeriClaim home"
              className="inline-flex items-center gap-[7px] text-vc-accent"
            >
              <Sunburst />
              <span className="text-lg font-vc-mono uppercase font-bold leading-none tracking-[-0.04em] text-vc-ink">
                VeriClaim
              </span>
            </Link>

            <div className="relative">{actions}</div>
          </header>

          <span aria-hidden="true" className={`${bracket} -left-px -top-px border-l-[1.5px] border-t-[1.5px]`} />
          <span aria-hidden="true" className={`${bracket} -right-px -top-px border-r-[1.5px] border-t-[1.5px]`} />
          {/* <span aria-hidden="true" className={`${bracket} -bottom-px -left-px border-b-[1.5px] border-l-[1.5px]`} />
          <span aria-hidden="true" className={`${bracket} -bottom-px -right-px border-b-[1.5px] border-r-[1.5px]`} /> */}
        </section>


        {children}
      </div>
    </main>
  );
}
