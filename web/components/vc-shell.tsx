"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sunburst } from "@/components/sunburst";

const bracket = "pointer-events-none absolute z-20 size-2.5 border-vc-bracket";

export function VcShell({ actions, children }: { actions: ReactNode; children: ReactNode }) {

  const [tone, setTone] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>("[data-nav-tone]");
    const LINE = 28; // px from the top of the screen, through the logo

    const update = () => {
      let next: "light" | "dark" = "light";
      sections.forEach((section) => {
        const { top, bottom } = section.getBoundingClientRect();
        if (top <= LINE && bottom > LINE) next = section.dataset.navTone as "light" | "dark";
      });
      setTone(next);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <main className="flex min-h-svh flex-col overflow-x-clip bg-vc-bg/0">
      <div className="mx-auto flex w-[98%] flex-1 flex-col border-x border-vc-line max-[860px]:w-full">
        <div className="h-[7px] shrink-0" aria-hidden="true" />

        <section
          data-vc-nav
          className="relative z-20 mx-auto mt-4 h-[50px] w-[60%] shrink-0 bg-white/20 backdrop-blur-md max-[860px]:w-[calc(100%-2rem)]"
        >
          <header className="flex h-full items-center justify-between gap-4 px-6 max-[520px]:gap-2 max-[520px]:px-2">
            <Link
              href="/"
              aria-label="VeriClaim home"
              className="inline-flex items-center gap-[7px] text-vc-accent"
            >
              <Sunburst />
                <span className="text-lg font-vc-mono mix-blend-difference text-neutral-50 font-bold uppercase leading-none tracking-[-0.04em]">
                  VeriClaim
                </span>
            </Link>

            <div className="relative">{actions}</div>
          </header>
        </section>


        {children}
      </div>
    </main>
  );
}
