"use client";

import { useLayoutEffect } from "react";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";

gsap.registerPlugin(CustomEase);

/**
 * cubic-bezier(0.86, 0, 0.07, 1): a short hold, then a fast whip into place
 * with a long settle. CustomEase takes the same control points as SVG path.
 */
const revealEase = CustomEase.create("vcReveal", "M0,0 C0.86,0 0.07,1 1,1");

/**
 * Landing-page-only entrance motion. Rendered by the welcome hero, so the
 * claim wizard (which shares VcShell) is never animated.
 */
export function HeroMotion() {
  useLayoutEffect(() => {
    const root = document.documentElement;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.removeAttribute("data-vc-motion");
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-vc-nav]",
        { yPercent: -100, autoAlpha: 0 },
        {
          yPercent: 0,
          autoAlpha: 1,
          duration: 1,
          ease: "power3.out",
          clearProps: "transform,opacity,visibility",
        }
      );

    gsap.fromTo(
      "[data-hero-reveal]",
      { y: 72, autoAlpha: 0, filter: "blur(24px)" },
      {
        y: 0,
        autoAlpha: 1,
        filter: "blur(0px)",
        duration: 1.2,
        ease: revealEase,
        stagger: 0,
        delay: 0,
        immediateRender: true,
        clearProps: "transform,opacity,visibility,filter",
      });
    });
    

    // Start values are inline now, so the pre-paint CSS gate can be released.
    root.removeAttribute("data-vc-motion");

    return () => ctx.revert();
  }, []);

  return null;
}
