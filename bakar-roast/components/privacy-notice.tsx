"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { NoticeVersion } from "@/lib/notice";

type Lang = "en" | "ms";

const COPY: Record<Lang, { title: string; updated: string; contents: string; lang: string }> = {
  en: { title: "Privacy notice", updated: "Last updated", contents: "On this page", lang: "English" },
  ms: { title: "Notis privasi", updated: "Dikemas kini pada", contents: "Di halaman ini", lang: "Bahasa Malaysia" },
};

const two = (n: number) => String(n).padStart(2, "0");

/**
 * The privacy notice, laid out for reading: the title and a language switch (only when the owner
 * wrote a Bahasa Malaysia version), a list of the sections that stays in view on a wide screen,
 * then the numbered sections. A section of several lines reads as a list, one of a single line
 * as a paragraph. Both versions are in the page, so search engines and "find in page" see both.
 */
export function PrivacyNotice({
  en,
  ms,
  updated,
}: {
  en: NoticeVersion;
  ms: NoticeVersion | null;
  /** The date of the last change, already formatted for each language. */
  updated: Record<Lang, string> | null;
}) {
  const [lang, setLang] = useState<Lang>("en");
  const versions: [Lang, NoticeVersion][] = ms ? [["en", en], ["ms", ms]] : [["en", en]];
  const copy = COPY[lang];

  return (
    <div className="grid gap-10">
      <header className="grid gap-4">
        <div className="grid gap-3">
          <span className="type-eyebrow flex items-center gap-2.5 text-cream-faint">
            <span aria-hidden className="h-2 w-2 rounded-full bg-ember" />
            Bakar &amp; Roast
          </span>
          <h1 className="display-lg m-0 text-cream" lang={lang}>
            {copy.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {updated && (
            <p className="m-0 text-[15px] text-cream-muted" lang={lang}>
              {copy.updated} {updated[lang]}
            </p>
          )}
          {ms && (
            <div role="group" aria-label="Language" className="inline-flex rounded-full border border-cream-faint p-1">
              {(["en", "ms"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  lang={l}
                  aria-pressed={lang === l}
                  onClick={() => setLang(l)}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full px-5 text-[15px] font-semibold transition-colors",
                    lang === l ? "bg-cream text-ink" : "text-cream-muted hover:text-cream",
                  )}
                >
                  {COPY[l].lang}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {versions.map(([l, v]) => (
        <div
          key={l}
          lang={l}
          hidden={l !== lang}
          className={cn("items-start gap-x-14 gap-y-8 border-t border-cream-faint/50 pt-8 lg:grid-cols-[240px_minmax(0,1fr)]", l === lang && "grid")}
        >
          {/* The sections at a glance: beside the text on a wide screen, above it on a tablet. Left
              out on a phone, where nine links would push the notice a whole screen down. */}
          <nav aria-label={COPY[l].contents} className="grid gap-3 max-sm:hidden lg:sticky lg:top-28">
            <span className="type-eyebrow text-cream-faint">{COPY[l].contents}</span>
            <ol className="m-0 grid list-none gap-0.5 p-0 max-lg:grid-cols-2 max-lg:gap-x-4">
              {v.sections.map((s, i) =>
                s.heading ? (
                  <li key={i}>
                    <a
                      href={`#${l}-${i + 1}`}
                      className="group flex min-h-11 items-center gap-3 text-[15px] text-cream-muted no-underline hover:text-cream lg:min-h-9"
                    >
                      <span className="w-6 flex-none text-[13px] font-semibold tabular-nums text-ember">{two(i + 1)}</span>
                      <span className="group-hover:underline group-hover:underline-offset-4">{s.heading}</span>
                    </a>
                  </li>
                ) : null,
              )}
            </ol>
          </nav>

          <div className="grid max-w-[680px]">
            {v.intro.length > 0 && (
              <p className="m-0 mb-6 rounded-card-sm bg-ink-soft px-4 py-3 text-[15px] text-cream-muted">{v.intro.join(" ")}</p>
            )}
            {v.sections.map((s, i) => (
              <section
                key={i}
                id={`${l}-${i + 1}`}
                className="grid scroll-mt-28 gap-3 border-b border-cream-faint/40 py-7 first:pt-0 last:border-b-0 last:pb-0"
              >
                {s.heading && (
                  <h2 className="m-0 flex items-baseline gap-3 text-[22px] font-semibold leading-tight text-cream">
                    <span aria-hidden className="w-7 flex-none text-[14px] font-semibold tabular-nums text-ember">
                      {two(i + 1)}
                    </span>
                    {s.heading}
                  </h2>
                )}
                {s.lines.length > 1 ? (
                  <ul className={cn("m-0 grid list-none gap-2.5 p-0", s.heading && "pl-10")}>
                    {s.lines.map((line, j) => (
                      <li key={j} className="flex gap-3 text-cream-muted [overflow-wrap:anywhere]">
                        <span aria-hidden className="mt-[0.62em] h-1.5 w-1.5 flex-none rounded-full bg-ember" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={cn("m-0 text-cream-muted [overflow-wrap:anywhere]", s.heading && "pl-10")}>{s.lines[0]}</p>
                )}
              </section>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
