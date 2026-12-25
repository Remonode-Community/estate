"use client";

import { useEffect } from "react";

/**
 * Re-implements the behaviours the original GoHighLevel/Nuxt runtime
 * provided, without any of its tracking or network calls:
 *
 *  1. Entrance animations  — elements ship with `style="opacity:0"` and a
 *     `data-animation-class`; the runtime added that class when the element
 *     scrolled into view. Without this they would stay invisible.
 *  2. Intro overlay        — full-screen welcome dialog (zhIntroRoot).
 *  3. WhatsApp float       — moved to <body> so nothing clips it.
 *  4. Mobile nav           — hamburger toggles the fullscreen menu.
 */
export default function PageEffects() {
  useEffect(() => {
    const root = document;
    let observer: IntersectionObserver | null = null;
    /** Teardown callbacks registered while setting things up. */
    const cleanupTasks: Array<() => void> = [];

    /* ---------- 1. entrance animations ---------- */
    const animated = Array.from(
      root.querySelectorAll<HTMLElement>("[data-animation-class]"),
    ).filter((el) => (el.dataset.animationClass || "").trim().length > 0);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /** Elements still waiting to be revealed; reveal() is idempotent. */
    const pending = new Set<HTMLElement>(animated);

    const reveal = (el: HTMLElement) => {
      if (!pending.delete(el)) return;
      const classes = (el.dataset.animationClass || "").trim().split(/\s+/);
      classes.forEach((c) => el.classList.add(c));
      // Safety net: an element whose animation never fires would otherwise
      // be stuck at opacity 0 forever.
      window.setTimeout(() => {
        if (getComputedStyle(el).opacity === "0") el.style.opacity = "1";
      }, 2500);
    };

    /**
     * Deterministic sweep. The IntersectionObserver misses elements that sit
     * inside sections with `overflow-x: clip` (GoHighLevel emits those), so
     * anything that has reached the fold — or been scrolled past — is
     * revealed here instead. Runs on scroll/resize and on a timer while
     * anything is still pending, so no element can stay invisible.
     */
    let queued = false;
    const sweep = () => {
      queued = false;
      if (pending.size === 0) return;
      const limit = window.innerHeight * 0.92;
      for (const el of Array.from(pending)) {
        const r = el.getBoundingClientRect();
        // Not laid out yet (inside a display:none subtree) — try again later.
        if (r.width === 0 && r.height === 0) continue;
        if (r.top < limit) reveal(el);
      }
    };
    const queueSweep = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(sweep);
    };

    if (reduceMotion) {
      animated.forEach((el) => {
        el.style.opacity = "1";
      });
      pending.clear();
    } else {
      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              // Reveal when it scrolls into view, and also when it has been
              // scrolled straight past — a fast flick can carry an element
              // from below the fold to above it between two samples.
              if (!entry.isIntersecting && entry.boundingClientRect.bottom >= 0) return;
              reveal(entry.target as HTMLElement);
              observer?.unobserve(entry.target);
            });
          },
          { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
        );
        animated.forEach((el) => observer!.observe(el));
      }

      window.addEventListener("scroll", queueSweep, { passive: true });
      window.addEventListener("resize", queueSweep);
      // Anything already in the first viewport reveals immediately so the
      // page never flashes an empty hero; the interval then catches up with
      // anything that only gains layout later.
      window.setTimeout(sweep, 60);
      const sweeper = window.setInterval(() => {
        if (pending.size === 0) {
          window.clearInterval(sweeper);
          return;
        }
        sweep();
      }, 700);
      cleanupTasks.push(() => window.clearInterval(sweeper));
      cleanupTasks.push(() => window.removeEventListener("scroll", queueSweep));
      cleanupTasks.push(() => window.removeEventListener("resize", queueSweep));
    }

    /* ---------- 2. intro overlay ---------- */
    const intro = document.getElementById("zhIntroRoot");
    const closeIntro = () => {
      if (!intro || intro.dataset.zhDone === "1") return;
      intro.dataset.zhDone = "1";
      intro.classList.add("is-leaving");
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      try {
        window.scrollTo(0, 0);
      } catch {
        /* noop */
      }
      window.setTimeout(() => {
        intro.style.display = "none";
      }, 600);
    };

    if (intro && intro.dataset.zhInit !== "1") {
      intro.dataset.zhInit = "1";
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
      try {
        window.scrollTo(0, 0);
      } catch {
        /* noop */
      }
      intro.querySelectorAll<HTMLElement>("[data-zh-enter]").forEach((el) => {
        el.addEventListener("click", (ev) => {
          ev.preventDefault();
          closeIntro();
        });
      });
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape" || ev.key === "Enter") {
          closeIntro();
          document.removeEventListener("keydown", onKey);
        }
      };
      document.addEventListener("keydown", onKey);
      const first = intro.querySelector<HTMLElement>("[data-zh-enter]");
      try {
        first?.focus({ preventScroll: true });
      } catch {
        /* noop */
      }
    }

    /* ---------- 3. WhatsApp float ---------- */
    const float = document.getElementById("zwfRoot");
    if (float && float.parentNode !== document.body) {
      document.body.appendChild(float);
    }

    /* ---------- 4. mobile nav ---------- */
    const burger = document.querySelector<HTMLElement>(".nav-menu-mobile");
    const navDesktop = document.querySelector<HTMLElement>("#nav-menu-v2-3574d6b0 .nav-menu-desktop");
    const setNav = (open: boolean) => {
      if (!navDesktop) return;
      navDesktop.classList.toggle("hide-popup", !open);
      document.body.style.overflow = open ? "hidden" : "";
    };
    const onBurger = () => setNav(navDesktop?.classList.contains("hide-popup") ?? false);
    const onClose = () => setNav(false);
    burger?.addEventListener("click", onBurger);
    document
      .querySelector<HTMLElement>("#nav-menu-v2-3574d6b0 .nav-menu-desktop .x-icon")
      ?.addEventListener("click", onClose);
    navDesktop?.querySelectorAll<HTMLAnchorElement>("a[href^='#']").forEach((a) =>
      a.addEventListener("click", onClose),
    );

    return () => {
      cleanupTasks.forEach((task) => task());
      observer?.disconnect();
      if (intro && intro.dataset.zhDone !== "1") {
        document.documentElement.style.overflow = "";
        document.body.style.overflow = "";
      }
      burger?.removeEventListener("click", onBurger);
      document
        .querySelector<HTMLElement>("#nav-menu-v2-3574d6b0 .nav-menu-desktop .x-icon")
        ?.removeEventListener("click", onClose);
      navDesktop?.querySelectorAll<HTMLAnchorElement>("a[href^='#']").forEach((a) =>
        a.removeEventListener("click", onClose),
      );
    };
  }, []);

  return null;
}
