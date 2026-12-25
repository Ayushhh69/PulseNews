/**
 * A list of saved articles as text the reader can take elsewhere: Markdown
 * for notes apps, plain text for a message. Only what the app holds goes
 * in: the headline, the publisher, the date, the link and the reader's own
 * note. Never the article text.
 */
export interface ExportArticle {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
}

function dayOf(iso: string): string {
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? '' : time.toISOString().slice(0, 10);
}

/** Markdown reads [ ] and friends as syntax; a headline is plain text */
function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, '\\$1');
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function listToMarkdown(
  name: string,
  articles: readonly ExportArticle[],
  notes: Readonly<Record<string, string>> = {},
): string {
  const lines: string[] = [`# ${escapeMarkdown(oneLine(name))}`, ''];
  if (articles.length === 0) {
    lines.push('_This list is empty._', '');
  }
  for (const article of articles) {
    const meta = [article.source, dayOf(article.publishedAt)]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `- [${escapeMarkdown(oneLine(article.title))}](${linkTarget(
        article.url,
      )})${meta ? ` (${escapeMarkdown(meta)})` : ''}`,
    );
    const note = (notes[article.id] ?? '').trim();
    if (note) {
      for (const noteLine of note.split(/\r?\n/)) {
        lines.push(`  > ${escapeMarkdown(noteLine)}`);
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * A URL as a Markdown link destination: left as it is, except for the few
 * characters that would end or break the destination (spaces, brackets,
 * angle brackets). Existing percent-escapes are not touched.
 */
function linkTarget(url: string): string {
  return url
    .trim()
    .replace(/%(?![0-9A-Fa-f]{2})/g, '%25')
    .replace(/\s/g, '%20')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/[\u0080-\uFFFF]+/g, run => {
      try {
        return encodeURI(run);
      } catch {
        return run;
      }
    });
}

export function listToPlainText(
  name: string,
  articles: readonly ExportArticle[],
  notes: Readonly<Record<string, string>> = {},
): string {
  const lines: string[] = [oneLine(name), ''];
  articles.forEach((article, index) => {
    lines.push(`${index + 1}. ${oneLine(article.title)}`);
    const meta = [article.source, dayOf(article.publishedAt)]
      .filter(Boolean)
      .join(', ');
    if (meta) {
      lines.push(`   ${meta}`);
    }
    lines.push(`   ${article.url}`);
    const note = (notes[article.id] ?? '').trim();
    if (note) {
      lines.push(`   Note: ${oneLine(note)}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}

/** A file name made from a list name: lower case, dashes, no surprises */
export function exportFileName(name: string, extension: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return `${base || 'list'}.${extension}`;
}
