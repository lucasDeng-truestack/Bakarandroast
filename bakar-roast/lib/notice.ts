/**
 * The owner's privacy notice (plain text from the admin) as sections, split by language.
 *
 * Blocks are separated by blank lines. A block of more than one line whose first line is short
 * and has no closing punctuation reads as a heading with the rest under it. The Bahasa Malaysia
 * version, when there is one, starts at the section headed "Notis Privasi" (or any heading that
 * names Bahasa Malaysia); that section's own lines become the version's opening note.
 */
export type NoticeSection = { heading: string | null; lines: string[] };
export type NoticeVersion = { intro: string[]; sections: NoticeSection[] };

function sections(text: string): NoticeSection[] {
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

const startsMalay = (s: NoticeSection) => !!s.heading && /^notis privasi|bahasa (malaysia|melayu)/i.test(s.heading);

export function parseNotice(text: string): { en: NoticeVersion; ms: NoticeVersion | null } {
  const all = sections(text);
  const at = all.findIndex(startsMalay);
  if (at < 0) return { en: { intro: [], sections: all }, ms: null };
  const ms = all.slice(at + 1);
  return {
    en: { intro: [], sections: all.slice(0, at) },
    ms: ms.length > 0 ? { intro: all[at].lines, sections: ms } : null,
  };
}
