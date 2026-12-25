/**
 * Pulls the readable text of an article out of a publisher's HTML page.
 * The result is plain text only: paragraphs separated by blank lines, with
 * no markup, scripts, styles, links or images.
 *
 * Two sources, in order:
 * 1. the page's own structured data (JSON-LD `articleBody`), which many
 *    news sites publish and which is exactly the article text;
 * 2. the paragraphs of the page's <article> (else <main>, else <body>),
 *    with navigation, forms, captions and link lists removed.
 */

export const MAX_TEXT_CHARS = 60000;
/** Less than this is a teaser, a paywall or a script-rendered page */
export const MIN_TEXT_CHARS = 400;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  deg: '°',
  middot: '·',
  bull: '•',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  aacute: 'á',
  uuml: 'ü',
  ouml: 'ö',
  auml: 'ä',
  szlig: 'ß',
  ntilde: 'ñ',
  ccedil: 'ç',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
};

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) {
        return ' ';
      }
      try {
        return String.fromCodePoint(code);
      } catch {
        return ' ';
      }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

/** Markup to plain text: tags out, entities decoded, whitespace collapsed */
function toText(html) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function metaContent(html, attribute, name) {
  const tag = new RegExp(
    `<meta[^>]+${attribute}\\s*=\\s*["']${name}["'][^>]*>`,
    'i',
  ).exec(html);
  if (!tag) {
    return '';
  }
  const content = /content\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag[0]);
  return content ? toText(content[2] ?? content[3] ?? '') : '';
}

// ─── Structured data ────────────────────────────────────────────

const ARTICLE_TYPES = /(Article|Posting|Report)$/;

function findArticleNode(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) {
    return null;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findArticleNode(item, depth + 1);
      if (found) {
        return found;
      }
    }
    return null;
  }
  const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
  if (
    types.some(type => typeof type === 'string' && ARTICLE_TYPES.test(type)) &&
    typeof node.articleBody === 'string'
  ) {
    return node;
  }
  return findArticleNode(node['@graph'], depth + 1);
}

function fromStructuredData(html) {
  const blocks = html.matchAll(
    /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const block of blocks) {
    let data;
    try {
      data = JSON.parse(block[1].trim());
    } catch {
      continue;
    }
    const article = findArticleNode(data);
    if (!article) {
      continue;
    }
    const paragraphs = decodeEntities(article.articleBody)
      // Some sites put markup in articleBody
      .replace(/<\/(p|div|h\d|li)>|<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .split(/\n+/)
      .map(line => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const text = paragraphs.join('\n\n');
    if (text.length >= MIN_TEXT_CHARS) {
      return {
        text,
        title: typeof article.headline === 'string' ? toText(article.headline) : '',
      };
    }
  }
  return null;
}

// ─── Page markup ────────────────────────────────────────────────

/** Elements whose whole content is never article text */
const DROPPED =
  'script|style|noscript|template|svg|canvas|iframe|object|nav|header|footer|aside|form|figure|figcaption|button|select|video|audio|dialog|menu';

function stripNonContent(html) {
  let out = html.replace(/<!--[\s\S]*?-->/g, ' ');
  const block = new RegExp(`<(${DROPPED})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
  // Twice: the first pass can leave the outer half of a nested pair
  out = out.replace(block, ' ').replace(block, ' ');
  return out;
}

/** The largest <tag>...</tag> region of the page, or '' */
function largestRegion(html, tag) {
  const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi');
  let best = '';
  for (const match of html.matchAll(pattern)) {
    if (match[1].length > best.length) {
      best = match[1];
    }
  }
  return best;
}

const BOILERPLATE =
  /^(advertisement|sponsored|subscribe|sign up|sign in|log in|read more|related( articles| stories)?:?|share( this)?|follow us|copyright|©|all rights reserved|cookies?|we use cookies|newsletter|recommended|most read|comments?)\b/i;

function paragraphsOf(html) {
  const result = [];
  const seen = new Set();
  const pattern = /<(p|h2|h3|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  for (const match of html.matchAll(pattern)) {
    const tag = match[1].toLowerCase();
    const inner = match[2];
    const text = toText(inner);
    if (!text || seen.has(text)) {
      continue;
    }
    // A paragraph that is mostly link text is a menu or a list of teasers
    const linkText = [...inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a\s*>/gi)]
      .map(link => toText(link[1]).length)
      .reduce((sum, length) => sum + length, 0);
    if (linkText / text.length > 0.6) {
      continue;
    }
    if (BOILERPLATE.test(text)) {
      continue;
    }
    const minimum = tag === 'p' || tag === 'blockquote' ? 40 : 15;
    if (text.length < minimum) {
      continue;
    }
    // List items only count when they read as sentences
    if (tag === 'li' && text.length < 80) {
      continue;
    }
    seen.add(text);
    result.push(text);
  }
  return result;
}

function fromMarkup(html) {
  const content = stripNonContent(html);
  const regions = [
    largestRegion(content, 'article'),
    largestRegion(content, 'main'),
    largestRegion(content, 'body') || content,
  ];
  let best = '';
  for (const region of regions) {
    if (!region) {
      continue;
    }
    const text = paragraphsOf(region).join('\n\n');
    if (text.length >= MIN_TEXT_CHARS) {
      return text;
    }
    if (text.length > best.length) {
      best = text;
    }
  }
  return best;
}

/**
 * @param {string} html
 * @returns {{ title: string, siteName: string, text: string, complete: boolean }}
 *   `text` is '' when nothing readable was found; `complete` is false when
 *   the text is shorter than an article (a teaser or a paywalled page).
 */
export function extractArticle(html) {
  const structured = fromStructuredData(html);
  let text = structured ? structured.text : fromMarkup(html);
  let cut = false;
  if (text.length > MAX_TEXT_CHARS) {
    const slice = text.slice(0, MAX_TEXT_CHARS);
    const lastBreak = slice.lastIndexOf('\n\n');
    text = lastBreak > MAX_TEXT_CHARS * 0.5 ? slice.slice(0, lastBreak) : slice;
    cut = true;
  }

  const pageTitle = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const title =
    (structured && structured.title) ||
    metaContent(html, 'property', 'og:title') ||
    (pageTitle ? toText(pageTitle[1]) : '');

  return {
    title: title.slice(0, 300),
    siteName: metaContent(html, 'property', 'og:site_name').slice(0, 100),
    text,
    complete: text.length >= MIN_TEXT_CHARS && !cut,
  };
}
