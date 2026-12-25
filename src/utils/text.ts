/**
 * Text helpers for list rows.
 */

/**
 * Shorten a summary to at most `max` characters, cutting at a word boundary
 * and marking the cut with an ellipsis. Text that already fits is returned
 * unchanged. Used instead of clamping by line count, so a row shows whole
 * words on every platform and a headline is never cut at all.
 */
export function truncateAtWord(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) {
    return clean;
  }

  const slice = clean.slice(0, max + 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut =
    lastSpace > max * 0.6 ? slice.slice(0, lastSpace) : slice.slice(0, max);

  // Drop punctuation left hanging before the ellipsis, and any ellipsis the
  // source already ended on.
  return `${cut.replace(/[\s.,;:!?…-]+$/u, '')}…`;
}

/** Words a minute an adult reads news prose at, roughly */
export const READING_WORDS_PER_MINUTE = 230;

/**
 * Minutes to read a text, from its word count; null when there are too few
 * words to say (an excerpt is not an article, and a time for it would
 * mislead). Scripts written without spaces are counted by character.
 */
export function readingMinutes(
  text: string | null | undefined,
  minWords: number = 120,
): number | null {
  if (!text) {
    return null;
  }
  const spaced = text.trim().split(/\s+/).filter(Boolean).length;
  const unspaced = (
    text.match(/[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g) ?? []
  ).length;
  // About two characters of Han, kana or Thai carry one word
  const words = spaced + Math.round(unspaced / 2);
  if (words < minWords) {
    return null;
  }
  return Math.max(1, Math.round(words / READING_WORDS_PER_MINUTE));
}
