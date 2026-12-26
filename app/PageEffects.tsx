"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { email, socials } from "../lib/site";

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
 *  5. Enquiry form         — collects name/phone/location/service and
 *     hands them to the business WhatsApp with the message prefilled.
 *  6. WhatsApp modal       — every WhatsApp CTA except the sticky corner
 *     shortcut opens a friendly lead-form modal (same fields and message),
 *     so visitors always go through the same flow.
 */

type EnquiryValues = {
  name: string;
  phone: string;
  location: string;
  want: string;
};

type EnquiryField = keyof EnquiryValues;

const EMPTY_ENQUIRY: EnquiryValues = {
  name: "",
  phone: "",
  location: "",
  want: "",
};

const WANT_OPTIONS = [
  "Rent apartment",
  "Buy property",
  "Buy Land",
  "Sell Land",
  "Sell Property",
  "Manage Property",
  "Home Building",
] as const;

/**
 * Service cards already tell us what the visitor is interested in, so the
 * modal can preselect the matching dropdown option.
 */
const SERVICE_WANTS: Record<string, string> = {
  "Rent apartment": "Rent apartment",
  "Land investment": "Buy Land",
  "Land Buying": "Buy Land",
  "Properties for sale": "Buy property",
  "Developing Estate Land": "Buy Land",
};

function buildEnquiryMessage(values: EnquiryValues): string {
  return [
    "New enquiry from the Isaac Real Estate website",
    `Full Name: ${values.name.trim()}`,
    `Phone number: ${values.phone.trim()}`,
    `Location: ${values.location.trim()}`,
    `What I want: ${values.want.trim()}`,
  ].join("\n");
}

function whatsAppUrl(values: EnquiryValues): string {
  return `${socials.whatsapp}?text=${encodeURIComponent(buildEnquiryMessage(values))}`;
}

/** Opens a new tab and severs the opener so the destination can't touch this window. */
function openWhatsApp(url: string): void {
  const win = window.open(url, "_blank");
  if (win) {
    try {
      win.opener = null;
    } catch {
      /* cross-origin window — nothing to sever */
    }
  }
}

function validateEnquiry(values: EnquiryValues): Partial<Record<EnquiryField, string>> {
  const errors: Partial<Record<EnquiryField, string>> = {};
  if (!values.name.trim()) errors.name = "Please tell us your full name.";
  const phone = values.phone.trim();
  if (!phone) errors.phone = "Enter a phone number we can reach you on.";
  else if (!/^[0-9+()\-\s]{7,}$/.test(phone)) errors.phone = "Enter a valid phone number.";
  if (!values.location.trim()) errors.location = "Where are you looking for property?";
  if (!values.want.trim()) errors.want = "Choose what you need help with.";
  return errors;
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.05-.52-.099-.148-.669-1.611-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export default function PageEffects() {
  const [modalOpen, setModalOpen] = useState(false);
  const [values, setValues] = useState<EnquiryValues>(EMPTY_ENQUIRY);
  const [errors, setErrors] = useState<Partial<Record<EnquiryField, string>>>({});
  const [sentUrl, setSentUrl] = useState<string | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setSentUrl(null);
    setErrors({});
    const trigger = triggerRef.current;
    triggerRef.current = null;
    window.setTimeout(() => {
      // Don't send focus back into the welcome overlay once it is dismissed.
      const inClosedIntro =
        trigger?.closest("#zhIntroRoot")?.getAttribute("data-zh-done") === "1";
      if (trigger?.isConnected && trigger.offsetParent !== null && !inClosedIntro) {
        trigger.focus({ preventScroll: true });
      }
    }, 0);
  }, []);

  const openModal = useCallback((trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setSentUrl(null);
    setErrors({});
    // A service card's heading maps onto a dropdown option.
    const column = trigger.closest<HTMLElement>('[id^="column-"]');
    const service = column?.querySelector("h3")?.textContent?.trim() ?? "";
    const inferred = SERVICE_WANTS[service];
    if (inferred) {
      setValues((prev) => ({ ...prev, want: inferred }));
    }
    setModalOpen(true);
  }, []);

  const updateField =
    (field: EnquiryField) =>
    (ev: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = ev.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
    };

  const handleModalSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const nextErrors = validateEnquiry(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstError = (Object.keys(nextErrors) as EnquiryField[])[0];
      cardRef.current
        ?.querySelector<HTMLElement>(`[name="${firstError}"]`)
        ?.focus();
      return;
    }
    const url = whatsAppUrl(values);
    setSentUrl(url);
    // Opened straight from the submit gesture, so popup blockers stay happy.
    openWhatsApp(url);
    setValues(EMPTY_ENQUIRY);
    setErrors({});
  };

  /* ---------- modal mount: scroll lock, focus, Escape + Tab trap ---------- */
  useEffect(() => {
    if (!modalOpen) return;
    const root = document.documentElement;
    const prevRootOverflow = root.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      const card = cardRef.current;
      if (!card) return;
      const target =
        card.querySelector<HTMLElement>("[data-modal-autofocus]") ??
        card.querySelector<HTMLElement>("button, [href], input, select");
      target?.focus({ preventScroll: true });
    }, 40);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        closeModal();
        return;
      }
      if (ev.key !== "Tab") return;
      const card = cardRef.current;
      if (!card) return;
      const focusables = Array.from(
        card.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (ev.shiftKey) {
        if (active === first || !card.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !card.contains(active)) {
        ev.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      root.style.overflow = prevRootOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [modalOpen, closeModal]);

  /* After submitting, move focus to the "Open WhatsApp" action. */
  useEffect(() => {
    if (!modalOpen || !sentUrl) return;
    const timer = window.setTimeout(() => {
      cardRef.current
        ?.querySelector<HTMLElement>("[data-modal-autofocus]")
        ?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [modalOpen, sentUrl]);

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

    /* ---------- 5. enquiry form → WhatsApp ---------- */
    const enquiry = document.getElementById("isaac-enquiry") as HTMLFormElement | null;
    const onEnquiry = (ev: Event) => {
      ev.preventDefault();
      if (!enquiry) return;
      // Native validation (required fields, select must be chosen).
      if (!enquiry.reportValidity()) return;
      const data = new FormData(enquiry);
      const val = (key: EnquiryField) => String(data.get(key) ?? "").trim();
      // Opened straight from the click, so popup blockers stay happy.
      openWhatsApp(
        whatsAppUrl({
          name: val("name"),
          phone: val("phone"),
          location: val("location"),
          want: val("want"),
        }),
      );
    };
    enquiry?.addEventListener("submit", onEnquiry);

    /* ---------- 6. WhatsApp buttons → enquiry modal ---------- */
    const onDocumentClick = (ev: MouseEvent) => {
      if (
        ev.defaultPrevented ||
        ev.button !== 0 ||
        ev.metaKey ||
        ev.ctrlKey ||
        ev.shiftKey ||
        ev.altKey
      ) {
        return;
      }
      const target = ev.target instanceof Element ? ev.target : null;
      const link = target?.closest<HTMLAnchorElement>('a[href*="wa.me"]');
      if (!link) return;
      // The sticky corner shortcut stays a direct chat link. Links that are
      // already inside the modal (the "Open WhatsApp" fallback) stay direct too.
      if (link.closest("#zwfRoot") || link.closest(".wa-modal")) return;
      ev.preventDefault();
      // The intro's WhatsApp link should dismiss the welcome screen first.
      if (intro?.contains(link)) closeIntro();
      openModal(link);
    };
    document.addEventListener("click", onDocumentClick);
    cleanupTasks.push(() => document.removeEventListener("click", onDocumentClick));

    return () => {
      cleanupTasks.forEach((task) => task());
      observer?.disconnect();
      if (intro && intro.dataset.zhDone !== "1") {
        document.documentElement.style.overflow = "";
        document.body.style.overflow = "";
      }
      enquiry?.removeEventListener("submit", onEnquiry);
      burger?.removeEventListener("click", onBurger);
      document
        .querySelector<HTMLElement>("#nav-menu-v2-3574d6b0 .nav-menu-desktop .x-icon")
        ?.removeEventListener("click", onClose);
      navDesktop?.querySelectorAll<HTMLAnchorElement>("a[href^='#']").forEach((a) =>
        a.removeEventListener("click", onClose),
      );
    };
  }, [openModal]);

  const modal =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="wa-modal"
            role="presentation"
            onMouseDown={(ev) => {
              if (ev.target === ev.currentTarget) closeModal();
            }}
          >
            <div
              ref={cardRef}
              className="wa-modal__card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="wa-modal-title"
            >
              <button
                type="button"
                className="wa-modal__close"
                aria-label="Close WhatsApp enquiry form"
                onClick={closeModal}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>

              <div className="wa-modal__head">
                <span className="wa-modal__badge" aria-hidden="true">
                  <WhatsAppIcon />
                </span>
                <p className="wa-modal__eyebrow">WhatsApp Enquiry</p>
                <h2 id="wa-modal-title" className="wa-modal__title">
                  Tell us what you need
                </h2>
                <p className="wa-modal__sub">
                  Share a few details and we&apos;ll pick up the conversation on WhatsApp with
                  availability, pricing and clear next steps.
                </p>
              </div>

              {sentUrl ? (
                <div className="wa-modal__success" role="status" aria-live="polite">
                  <span className="wa-modal__success-mark" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="26"
                      height="26"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                  <h3 className="wa-modal__success-title">Your chat is ready</h3>
                  <p className="wa-modal__success-text">
                    We&apos;ve opened WhatsApp with your details filled in. Press{" "}
                    <strong>send</strong> there and we&apos;ll take it from here.
                  </p>
                  <a
                    className="enq-submit wa-modal__submit wa-modal__open"
                    href={sentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-modal-autofocus
                  >
                    <WhatsAppIcon />
                    Open WhatsApp
                  </a>
                  <button type="button" className="wa-modal__done" onClick={closeModal}>
                    Back to site
                  </button>
                </div>
              ) : (
                <form className="wa-modal__form" onSubmit={handleModalSubmit} noValidate>
                  <div className="enq-grid">
                    <div className="enq-field">
                      <label className="enq-label" htmlFor="wa-enq-name">
                        Full Name
                      </label>
                      <input
                        className="enq-input"
                        id="wa-enq-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        placeholder="Your full name"
                        value={values.name}
                        onChange={updateField("name")}
                        aria-invalid={errors.name ? true : undefined}
                        aria-describedby={errors.name ? "wa-enq-name-error" : undefined}
                        data-modal-autofocus
                        required
                      />
                      {errors.name && (
                        <p className="wa-field-error" id="wa-enq-name-error">
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div className="enq-field">
                      <label className="enq-label" htmlFor="wa-enq-phone">
                        Phone Number
                      </label>
                      <input
                        className="enq-input"
                        id="wa-enq-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="e.g. 0803 123 4567"
                        value={values.phone}
                        onChange={updateField("phone")}
                        aria-invalid={errors.phone ? true : undefined}
                        aria-describedby={errors.phone ? "wa-enq-phone-error" : undefined}
                        required
                      />
                      {errors.phone && (
                        <p className="wa-field-error" id="wa-enq-phone-error">
                          {errors.phone}
                        </p>
                      )}
                    </div>

                    <div className="enq-field enq-wide">
                      <label className="enq-label" htmlFor="wa-enq-location">
                        Location
                      </label>
                      <input
                        className="enq-input"
                        id="wa-enq-location"
                        name="location"
                        type="text"
                        autoComplete="address-level2"
                        placeholder="City or area"
                        value={values.location}
                        onChange={updateField("location")}
                        aria-invalid={errors.location ? true : undefined}
                        aria-describedby={errors.location ? "wa-enq-location-error" : undefined}
                        required
                      />
                      {errors.location && (
                        <p className="wa-field-error" id="wa-enq-location-error">
                          {errors.location}
                        </p>
                      )}
                    </div>

                    <div className="enq-field enq-wide">
                      <label className="enq-label" htmlFor="wa-enq-want">
                        What do you want?
                      </label>
                      <select
                        className="enq-select"
                        id="wa-enq-want"
                        name="want"
                        value={values.want}
                        onChange={updateField("want")}
                        aria-invalid={errors.want ? true : undefined}
                        aria-describedby={errors.want ? "wa-enq-want-error" : undefined}
                        required
                      >
                        <option value="" disabled>
                          Select an option
                        </option>
                        {WANT_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {errors.want && (
                        <p className="wa-field-error" id="wa-enq-want-error">
                          {errors.want}
                        </p>
                      )}
                    </div>
                  </div>

                  <button className="enq-submit wa-modal__submit" type="submit">
                    <WhatsAppIcon />
                    Send on WhatsApp
                  </button>
                  <p className="enq-alt">
                    Prefer email?{" "}
                    <a className="mail-link" href={`mailto:${email}`}>
                      {email}
                    </a>
                  </p>
                  <p className="wa-modal__privacy">
                    We only use these details to reply to your enquiry.
                  </p>
                </form>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return <>{modal}</>;
}
