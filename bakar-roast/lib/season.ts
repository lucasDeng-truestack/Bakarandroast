/**
 * The Christmas look (snow, festive copy, pine accents) shows only inside this window, judged on
 * the Malaysia calendar date, so it switches itself off after the season with no code change.
 * Widen or move the window here.
 */
const FESTIVE_FROM = { month: 12, day: 1 };
const FESTIVE_UNTIL = { month: 1, day: 6 };

/** Month (1-12) and day of `now` in Malaysia time (UTC+8, no daylight saving). */
function klMonthDay(now: Date): { month: number; day: number } {
  const kl = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return { month: kl.getUTCMonth() + 1, day: kl.getUTCDate() };
}

export function isFestive(now: Date = new Date()): boolean {
  const { month, day } = klMonthDay(now);
  const md = month * 100 + day;
  const from = FESTIVE_FROM.month * 100 + FESTIVE_FROM.day;
  const until = FESTIVE_UNTIL.month * 100 + FESTIVE_UNTIL.day;
  // The window wraps the new year: on or after 1 Dec, or on or before 6 Jan.
  return md >= from || md <= until;
}

/** The year of the Christmas being celebrated (6 Jan 2027 still belongs to Christmas 2026). */
export function festiveYear(now: Date = new Date()): number {
  const kl = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return kl.getUTCMonth() === 0 ? kl.getUTCFullYear() - 1 : kl.getUTCFullYear();
}
