"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "zolux-theme";

/**
 * Dark/light switch. The *icon* is driven purely by CSS off
 * `html[data-theme]` — the inline script in `layout.tsx` sets that before
 * first paint — so there is no flash of the wrong glyph and no hydration
 * mismatch; React only owns the click handler and the accessible label.
 */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const read = () =>
      document.documentElement.dataset.theme === "light" ? "light" : "dark";
    setTheme(read());

    // Follow the OS until the visitor picks a side themselves.
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onSystemChange = () => {
      if (window.localStorage.getItem(STORAGE_KEY)) return;
      const next = media.matches ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      setTheme(next);
    };
    media.addEventListener("change", onSystemChange);
    return () => media.removeEventListener("change", onSystemChange);
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage blocked — the choice simply won't persist */
    }
    setTheme(next);
  };

  const label =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      {/* Sun — shown in dark mode: click for light. */}
      <svg
        className="theme-toggle__sun"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.4v2.2M12 19.4v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.4 12h2.2M19.4 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
      </svg>
      {/* Moon — shown in light mode: click for dark. */}
      <svg
        className="theme-toggle__moon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.8 13.1A8.9 8.9 0 1 1 10.9 3.2a7 7 0 0 0 9.9 9.9z" />
      </svg>
    </button>
  );
}
