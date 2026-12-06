import type { Metadata } from "next";
import { getShopPrivacy } from "@/lib/shop-api";
import { waLink } from "@/lib/content";
import { safe } from "@/lib/safe";
import { Band, Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { EmptyState } from "@/components/ui/banner";

export const metadata: Metadata = {
  title: "Privacy notice | Bakar & Roast",
  description: "What personal information Bakar & Roast collects when you order, and what we do with it.",
};

/**
 * The owner's notice as sections: blocks split by blank lines; a block of more than one line
 * whose first line is short and has no full stop reads as a heading. The admin preview does the same.
 */
function noticeSections(text: string): { heading: string | null; lines: string[] }[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map((lines) =>
      lines.length > 1 && lines[0].length <= 60 && !/[.:;,]$/.test(lines[0])
        ? { heading: lines[0], lines: lines.slice(1) }
        : { heading: null, lines },
    );
}

/**
 * The privacy notice (PDPA): the wording the owner saved in the admin (Settings, Privacy notice),
 * with who the business is underneath. Linked from the footer once a notice is saved.
 */
export default async function PrivacyPage() {
  const notice = await safe(getShopPrivacy(), null);
  const text = notice?.text ?? null;
  const business = notice?.business ?? null;
  const updated = notice?.updatedAt
    ? new Intl.DateTimeFormat("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric" }).format(
        new Date(notice.updatedAt),
      )
    : null;

  return (
    <Band className="!pt-[clamp(120px,15vw,200px)]">
      <Container>
        {/* A reading column: long lines of small text are hard to follow on a wide screen. */}
        <div className="grid max-w-[760px] gap-8">
        <div className="grid gap-3">
          <Eyebrow>Your information</Eyebrow>
          <h1 className="display-lg m-0 text-cream">Privacy notice</h1>
          {text && updated && <p className="m-0 text-[15px] text-cream-muted">Last updated {updated}</p>}
        </div>

        {text ? (
          <>
            <div className="grid gap-7">
              {noticeSections(text).map((sec, i) => (
                <section key={i} className="grid gap-2">
                  {sec.heading && <h2 className="m-0 text-xl font-semibold text-cream">{sec.heading}</h2>}
                  {sec.lines.map((line, j) => (
                    <p key={j} className="m-0 text-cream-muted [overflow-wrap:anywhere]">
                      {line}
                    </p>
                  ))}
                </section>
              ))}
            </div>

            <div className="grid gap-4 rounded-card-md border border-cream-faint p-5 sm:p-6">
              {business && (
                <p className="m-0 grid gap-0.5 text-cream-muted">
                  {business.name && <b className="font-semibold text-cream">{business.name}</b>}
                  {business.regNo && <span>Business Registration No. {business.regNo}</span>}
                  {business.address && <span>{business.address.split(/\s*\n\s*/).join(", ")}</span>}
                </p>
              )}
              <div>
                <Button href={waLink("Hi Bakar & Roast, I have a question about my personal information.")} variant="cream" size="sm">
                  Message us on WhatsApp
                </Button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState
            title={notice ? "Our privacy notice is on its way" : "We could not load this page just now"}
            action={
              <Button href={waLink("Hi Bakar & Roast, I have a question about my personal information.")} variant="cream">
                Message us on WhatsApp
              </Button>
            }
          >
            {notice
              ? "Message us if you have a question about your personal information."
              : "Please try again in a moment, or message us."}
          </EmptyState>
        )}
        </div>
      </Container>
    </Band>
  );
}
