import type { Metadata } from "next";
import { getShopPrivacy } from "@/lib/shop-api";
import { waLink } from "@/lib/content";
import { parseNotice } from "@/lib/notice";
import { safe } from "@/lib/safe";
import { Band, Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { EmptyState } from "@/components/ui/banner";
import { PrivacyNotice } from "@/components/privacy-notice";

export const metadata: Metadata = {
  title: "Privacy notice | Bakar & Roast",
  description: "What personal information Bakar & Roast collects when you order, and what we do with it.",
};

const HELP = "Hi Bakar & Roast, I have a question about my personal information.";

const dateIn = (locale: string, iso: string) =>
  new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

/**
 * The privacy notice (PDPA): the wording the owner saved in the admin (Settings, Privacy notice),
 * in English and, when they wrote one, Bahasa Malaysia, with who the business is underneath.
 * Linked from the footer once a notice is saved.
 */
export default async function PrivacyPage() {
  const notice = await safe(getShopPrivacy(), null);
  const text = notice?.text ?? null;
  const business = notice?.business ?? null;

  if (!text) {
    return (
      <Band className="!pt-[clamp(120px,15vw,200px)]">
        <Container>
          <div className="grid max-w-[640px] gap-6">
            <Eyebrow>Your information</Eyebrow>
            <EmptyState
              title={notice ? "Our privacy notice is on its way" : "We could not load this page just now"}
              action={
                <Button href={waLink(HELP)} variant="cream">
                  Message us on WhatsApp
                </Button>
              }
            >
              {notice
                ? "Message us if you have a question about your personal information."
                : "Please try again in a moment, or message us."}
            </EmptyState>
          </div>
        </Container>
      </Band>
    );
  }

  const { en, ms } = parseNotice(text);
  const updated = notice?.updatedAt ? { en: dateIn("en-MY", notice.updatedAt), ms: dateIn("ms-MY", notice.updatedAt) } : null;

  return (
    <Band className="!pt-[clamp(120px,15vw,200px)]">
      <Container className="grid gap-12">
        <PrivacyNotice en={en} ms={ms} updated={updated} />

        {/* Who to ask: the registered business and the one way to reach it. */}
        <aside className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5 rounded-card-md bg-ink-soft p-6 sm:p-8">
          <div className="grid gap-1.5">
            <span className="type-eyebrow text-cream-faint">Questions about your information?</span>
            {business ? (
              <p className="m-0 grid gap-0.5 text-cream-muted">
                {business.name && <b className="text-lg font-semibold text-cream">{business.name}</b>}
                {business.regNo && <span>Business Registration No. {business.regNo}</span>}
                {business.address && <span>{business.address.split(/\s*\n\s*/).join(", ")}</span>}
              </p>
            ) : (
              <p className="m-0 text-cream-muted">Message us and we will help.</p>
            )}
          </div>
          <Button href={waLink(HELP)} variant="ember">
            Message us on WhatsApp
          </Button>
        </aside>
      </Container>
    </Band>
  );
}
