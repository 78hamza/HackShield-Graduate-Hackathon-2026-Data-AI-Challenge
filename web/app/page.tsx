import Link from "next/link";
import DotField from "@/components/dot-field";
import { VcShell } from "@/components/vc-shell";
import { btnHeroLink, btnPrimaryNavLink, btnSecondarySm } from "@/components/vc-ui";
import { HeroMotion } from "@/components/hero-motion";

export default function Home() {
  return (
    <>
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden="true">
        <img src="/hero-pic.webp" alt="" className="size-full object-cover object-center scale-120" />
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(28,28,30,0.4)_0%,rgba(28,28,30,0.8)_30%,rgba(28,28,30,0)_70%)]" />
      </div>

      <VcShell
        actions={
          <div className="flex items-center gap-2">
            <Link href="/claims/new" className={btnPrimaryNavLink}>
              New claim
            </Link>
          </div>
        }
      >
        <HeroMotion />
        <div className="relative flex flex-1 flex-col">
          {/* <DotField /> */}

          <section
            className="relative z-10 mt-auto flex shrink-0 items-end justify-between gap-10 px-6 pb-10 pt-6 max-[860px]:flex-col max-[860px]:items-start max-[860px]:gap-8 max-[860px]:pb-8"
            aria-labelledby="vc-display"
          >
            <div className="flex min-w-0 flex-col items-start gap-4">
              <p
                data-hero-reveal
                className="relative inline-flex h-[27px] min-w-[190px] items-center justify-center gap-2 after:absolute after:bottom-[-1px] after:left-[30%] after:h-px after:w-8 after:-translate-x-1/2 after:content-['']"
              >
                <span className="size-[9px] shrink-0 bg-vc-accent" aria-hidden="true" />
                <span className="font-vc-mono text-xs leading-4 uppercase text-white">Synthetic data only</span>
              </p>

              <h1
                id="vc-display"
                data-hero-reveal
                className="max-w-[1000px] text-start text-[clamp(36px,9vw,95px)] font-medium leading-[0.98] tracking-[-0.045em] text-white"
              >
                Crash report
                <br />
                to clear decision.
              </h1>
            </div>

            <div className="flex w-full max-w-[24rem] shrink-0 flex-col items-end gap-5 max-[860px]:max-w-none max-[860px]:items-start">
              <Link href="/claims/new" data-hero-reveal className={btnHeroLink}>
                Submit your claim
              </Link>
              <p
                data-hero-reveal
                className="w-full text-end font-vc-mono text-xs leading-[21px] tracking-[-0.005em] text-white max-[860px]:text-start"
              >
                Submit a claim for a fast, evidence-backed review.
              </p>
            </div>
          </section>
        </div>
      </VcShell>
    </>
  );
}
