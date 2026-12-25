/**
 * Turning an article into what is read aloud: the headline, who published
 * it, then the text, cut into short chunks at sentence ends.
 *
 * Short chunks matter for three reasons: some browsers stop speaking an
 * utterance after about fifteen seconds, Android refuses very long ones,
 * and pausing resumes at the start of the current chunk, so a chunk is the
 * most a listener hears twice.
 */
import type { Article } from '../../types/article';

export const MAX_CHUNK_CHARS = 220;

/** Break one over-long sentence at commas, then at spaces */
function splitLong(sentence: string, max: number): string[] {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = Math.max(
      window.lastIndexOf(', '),
      window.lastIndexOf('; '),
      window.lastIndexOf(': '),
      window.lastIndexOf('、'),
      window.lastIndexOf('，'),
    );
    if (cut < max * 0.4) {
      cut = window.lastIndexOf(' ');
    }
    if (cut < max * 0.4) {
      // No break to be found (e.g. Chinese or Japanese text): cut at max
      cut = max - 1;
    }
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) {
    parts.push(rest);
  }
  return parts;
}

/**
 * Cut text into chunks of at most `max` characters, each ending at a
 * sentence end where the text allows. Sentences are kept whole and packed
 * together up to the limit; nothing is dropped or reordered.
 */
export function splitIntoChunks(
  text: string,
  max: number = MAX_CHUNK_CHARS,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }
  // A sentence ends at . ! ? … (or their CJK forms), closing quotes included
  const sentences =
    clean.match(/[^.!?…。！？]+(?:[.!?…。！？]+["'”’»)\]]*|$)\s*/g) ?? [clean];

  const chunks: string[] = [];
  let current = '';
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) {
      continue;
    }
    if (sentence.length > max) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(...splitLong(sentence, max));
      continue;
    }
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= max) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

/** The text the news service supplied, without its "[+123 chars]" marker */
function suppliedText(article: Pick<Article, 'description' | 'content'>) {
  const tidy = (value: string) =>
    value
      .replace(/\s*(…|\.\.\.)?\s*\[\+?\d+ chars\]\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  const description = tidy(article.description || '');
  const content = tidy(article.content || '');
  if (!content) {
    return description;
  }
  if (!description) {
    return content;
  }
  // The content usually starts by repeating the description
  return content.startsWith(description.slice(0, 40))
    ? content.length >= description.length
      ? content
      : description
    : `${description} ${content}`;
}

const endSentence = (text: string) =>
  /[.!?…。！？]["'”’»)\]]*$/.test(text) ? text : `${text}.`;

/**
 * Everything read aloud for one article, as chunks: the headline, "From
 * <publisher>", then the full text when the app has it (a saved article's
 * offline copy), else the description and truncated content.
 */
export function buildSpokenChunks(
  article: Pick<Article, 'title' | 'source' | 'description' | 'content'>,
  fullText?: string | null,
): string[] {
  const title = article.title.replace(/\s+/g, ' ').trim();
  const head: string[] = [];
  if (title) {
    head.push(...splitIntoChunks(endSentence(title)));
  }
  if (article.source?.trim()) {
    head.push(`From ${article.source.trim()}.`);
  }
  const body = (fullText && fullText.trim()) || suppliedText(article);
  return [...head, ...splitIntoChunks(body)];
}
