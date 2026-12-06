"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useInView } from "motion/react";
import { brand, footerColumns } from "@/lib/content";
import { expo, duration } from "@/lib/motion";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { Container } from "@/components/ui/band";
import { Logo } from "@/components/ui/logo";
import { Instagram } from "lucide-react";
import type { ShopContact } from "@/lib/shop-api";

/** WhatsApp's glyph (lucide has none). Fills with the text colour. */
function WhatsAppIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={20} height={20} fill="currentColor" className="flex-none">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.43 9.43 0 0 1-4.8-1.31l-.35-.21-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.67 2.77a9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.44-9.44 9.44m8.04-17.48A11.3 11.3 0 0 0 12.04.69C5.78.69.68 5.79.68 12.06c0 2 .52 3.96 1.52 5.68L.6 23.6l6-1.57a11.35 11.35 0 0 0 5.43 1.38h.01c6.26 0 11.36-5.1 11.36-11.37 0-3.03-1.18-5.89-3.32-8.03" />
    </svg>
  );
}

/**
 * Slide-out (motion.md "Footer"): while the footer scrolls in, its content is held still against
 * the screen, so the page seems to scroll up off a footer sitting behind it. Done in CSS
 * (`.footer-reveal` in globals.css): the content is fixed to the bottom of the screen and the
 * footer box clips it, so the browser pins it and it cannot lag the scroll. A scroll-linked
 * transform here trembled, because it always ran a frame behind the smooth scroll. The footer
 * keeps the content's height; it only pins when the content fits the screen, and never under
 * reduced motion.
 */
function SlideOut({ rootRef, children }: { rootRef: RefObject<HTMLElement>; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    const box = inner.current;
    if (!el || !box) return;
    const sync = () => {
      const h = box.offsetHeight;
      el.style.height = `${h}px`;
      el.dataset.pinned = String(h <= window.innerHeight);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(box);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [rootRef]);

  return (
    <footer ref={rootRef} className="footer-reveal bg-ink-soft text-cream">
      <div ref={inner} className="footer-reveal-inner pt-10 sm:pt-16">
        {children}
      </div>
    </footer>
  );
}

/**
 * Site footer: ink-soft ground, link columns, WhatsApp and tagline, then the logo, centred
 * (it rises into place when it enters view), then one legal line: the registered business name
 * and number on the left, where it is on the right.
 * Not rendered on /admin or in the booking flow (/catering/book).
 */
export function Footer({
  whatsappDisplay,
  business,
  privacy,
}: {
  whatsappDisplay: string;
  /** The registered business (SSM), set in the admin. As text, never an image. */
  business: ShopContact["business"];
  /** Whether the owner has saved a privacy notice: then the legal line links to /privacy. */
  privacy: boolean;
}) {
  // Non-breaking, so the number never splits across lines in a narrow column.
  const number = whatsappDisplay.replace(/-/g, "\u2011").replace(/ /g, "\u00a0");
  const pathname = usePathname() ?? "/";
  const reduce = usePrefersReducedMotion();
  const footerRef = useRef<HTMLElement>(null);
  // The logo is pinned to the bottom of the screen, so "in view" is judged on the footer box:
  // once it has come up far enough to uncover it.
  const uncovered = useInView(footerRef, { once: true, margin: "0px 0px -80px 0px" });
  // Malaysia's year, so it never differs between the server and the browser.
  const year = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kuala_Lumpur", year: "numeric" }).format(new Date());
  const hide = pathname.startsWith("/admin") || pathname.startsWith("/catering/book");

  if (hide) return null;

  return (
    <SlideOut rootRef={footerRef}>
      <Container>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-12 gap-y-8 pb-10 md:grid-cols-4 md:gap-x-6">
          {footerColumns.map((col) => (
            <div key={col.title}>
              <h2 className="type-eyebrow mb-3 mt-0 text-cream-faint">{col.title}</h2>
              <ul className="m-0 grid list-none gap-1 p-0">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.social || link.whatsapp ? (
                      // Icon, then the channel and its name: "WhatsApp / +60 …", "Instagram / Bakar & Roast".
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={link.whatsapp ? `WhatsApp ${whatsappDisplay}` : `${link.label} on Instagram`}
                        className="group inline-flex min-h-11 items-center gap-3 py-1 text-cream no-underline"
                      >
                        <span className="grid h-10 w-10 flex-none place-items-center rounded-full text-cream shadow-[inset_0_0_0_1px_theme(colors.cream.faint)] transition-colors group-hover:text-ember group-hover:shadow-[inset_0_0_0_1px_theme(colors.ember.DEFAULT)]">
                          {link.whatsapp ? <WhatsAppIcon /> : <Instagram aria-hidden size={20} strokeWidth={1.75} />}
                        </span>
                        <span className="grid leading-tight">
                          <span className="text-[13px] text-cream-faint">{link.whatsapp ? "WhatsApp" : "Instagram"}</span>
                          <span className="font-semibold group-hover:text-ember">{link.whatsapp ? number : link.label}</span>
                        </span>
                      </a>
                    ) : link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center gap-2.5 text-cream no-underline hover:text-ember"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className="inline-flex min-h-11 items-center text-cream no-underline hover:text-ember">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="col-span-2 md:col-span-1">
            <h2 className="type-eyebrow mb-3 mt-0 text-cream-faint">{brand.tagline}</h2>
            <p className="m-0 text-cream-muted">
              Founded by John Zachariah and Grace Sheila.
            </p>
          </div>
        </div>

        {/* The logo rises into place once the footer has come up far enough to uncover it. */}
        <div className="flex justify-center overflow-hidden pb-[clamp(24px,4vw,56px)]">
          <motion.div
            className="rm-static"
            initial={{ y: "30%", opacity: 0 }}
            animate={uncovered ? { y: 0, opacity: 1 } : { y: "30%", opacity: 0 }}
            transition={reduce ? { duration: 0 } : { duration: duration.default, ease: expo.out }}
          >
            <Logo className="h-[clamp(180px,30vw,380px)]" />
          </motion.div>
        </div>

        {/* The legal line: who the business is, as registered (SSM). Text, never an image. */}
        <div className="flex flex-col items-center gap-x-6 gap-y-1.5 border-t border-cream-faint/40 py-5 text-center text-[13px] leading-relaxed text-cream-muted md:flex-row md:justify-between md:text-left">
          {/* Phone: the name and the number each get a line. Wider: one line, a dot between. */}
          <p className="m-0 flex flex-col items-center gap-x-2 md:flex-row">
            <span>
              © {year} {business?.name ?? brand.name}
            </span>
            {business?.regNo && (
              <>
                <span aria-hidden className="text-cream-faint max-md:hidden">
                  ·
                </span>
                <span className="whitespace-nowrap">Reg. No. {business.regNo}</span>
              </>
            )}
          </p>
          <p className="m-0 flex flex-col items-center gap-x-2 md:flex-row md:text-right">
            <span>{business?.address ? business.address.split(/\s*\n\s*/).join(", ") : brand.location}</span>
            {privacy && (
              <>
                <span aria-hidden className="text-cream-faint max-md:hidden">
                  ·
                </span>
                <Link href="/privacy" className="inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-cream underline underline-offset-4 hover:text-ember md:min-h-0">
                  Privacy notice
                </Link>
              </>
            )}
          </p>
        </div>
      </Container>
    </SlideOut>
  );
}
