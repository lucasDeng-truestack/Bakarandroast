import type { Metadata } from "next";
import { bookCta, cateringIntro, homeHero } from "@/lib/content";
import { Button } from "@/components/ui/button";
import { Marquee } from "@/components/ui/marquee";
import { Hero } from "@/components/sections/hero";
import { IntroLead } from "@/components/sections/intro-lead";
import { PineTrees, SleighFlyover, Snowfall } from "@/components/festive";
import { festiveYear, isFestive } from "@/lib/season";

// The Christmas look follows the calendar, so the page is rebuilt at least hourly.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Bakar & Roast | Real Smoke, Bold Flavours",
  description:
    "Wood-fire kitchen in Petaling Jaya. Real smoke, bold flavours. Order online from Bakar & Roast.",
};

/**
 * The front door. A pared-back centred hero over the ember ground, then a short "Who are we"
 * block that the header's "Who are we" link scrolls to (#who). Ordering lives on /menu (Order Now).
 */
export default function HomePage() {
  const festive = isFestive();
  const copy = festive ? { ...homeHero, eyebrow: `Christmas ${festiveYear()} · ${homeHero.eyebrow}` } : homeHero;
  return (
    <>
      <div className="relative">
        <Hero copy={copy} centered action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button href={bookCta.href}>{bookCta.label}</Button>
              <Button href="/find-order" variant="ghost">
                Find my order
              </Button>
            </div>
          } />
        {festive && (
          <>
            <PineTrees />
            <SleighFlyover />
            <Snowfall className="z-10" />
          </>
        )}
      </div>

      <Marquee className="mt-[72px]" />

      <IntroLead id="who" eyebrow={cateringIntro.eyebrow} lead={cateringIntro.lead} />
    </>
  );
}
