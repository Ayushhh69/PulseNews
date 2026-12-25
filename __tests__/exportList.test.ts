/**
 * A list of saved articles as Markdown or plain text, and the file name it
 * is saved under.
 */
import {
  exportFileName,
  listToMarkdown,
  listToPlainText,
  type ExportArticle,
} from '../src/utils/exportList';

const article = (
  id: string,
  overrides: Partial<ExportArticle> = {},
): ExportArticle => ({
  id,
  title: `Title ${id}`,
  url: `https://example.test/${id}`,
  source: `Source ${id}`,
  publishedAt: '2026-01-02T10:30:00Z',
  ...overrides,
});

/** The bullet lines of a Markdown export */
const bullets = (markdown: string) =>
  markdown.split('\n').filter(line => line.startsWith('- '));

/** The parts of a Markdown link bullet: text, destination, what follows */
function parseBullet(line: string) {
  const match = /^- \[((?:\\.|[^\\\]])*)\]\(([^()\s]+)\)(.*)$/.exec(line);
  if (!match) {
    throw new Error(`Not a link bullet: ${line}`);
  }
  return { text: match[1], destination: match[2], rest: match[3] };
}

/** Markdown text with its backslash escapes resolved */
const unescape = (text: string) => text.replace(/\\(.)/g, '$1');

describe('listToMarkdown', () => {
  it('writes a heading, then one bullet per article with link, publisher and date', () => {
    const markdown = listToMarkdown('Long reads', [
      article('1'),
      article('2', { publishedAt: '2025-12-31T23:59:59Z' }),
    ]);
    expect(markdown).toBe(
      [
        '# Long reads',
        '',
        '- [Title 1](https://example.test/1) (Source 1, 2026-01-02)',
        '- [Title 2](https://example.test/2) (Source 2, 2025-12-31)',
        '',
      ].join('\n'),
    );
  });

  it('keeps the articles in the order given', () => {
    const markdown = listToMarkdown('L', [
      article('b'),
      article('a'),
      article('c'),
    ]);
    expect(bullets(markdown).map(line => parseBullet(line).text)).toEqual([
      'Title b',
      'Title a',
      'Title c',
    ]);
  });

  it('says so when the list is empty', () => {
    expect(listToMarkdown('Empty', [])).toBe(
      '# Empty\n\n_This list is empty._\n\n',
    );
  });

  it('puts the note under its article as a blockquote', () => {
    const markdown = listToMarkdown('L', [article('1'), article('2')], {
      '1': 'Worth a second read',
    });
    expect(markdown.split('\n')).toEqual([
      '# L',
      '',
      '- [Title 1](https://example.test/1) (Source 1, 2026-01-02)',
      '  > Worth a second read',
      '- [Title 2](https://example.test/2) (Source 2, 2026-01-02)',
      '',
    ]);
  });

  it('quotes every line of a note of several lines', () => {
    const markdown = listToMarkdown('L', [article('1')], {
      '1': 'First line\nSecond line\r\nThird line',
    });
    expect(markdown.split('\n').slice(3, 6)).toEqual([
      '  > First line',
      '  > Second line',
      '  > Third line',
    ]);
    expect(markdown).not.toContain('\r');
  });

  it('keeps a blank line inside a note within the quote', () => {
    const lines = listToMarkdown('L', [article('1'), article('2')], {
      '1': 'Before\n\nAfter',
    }).split('\n');
    const start = lines.indexOf('  > Before');
    expect(lines[start + 1].trimEnd()).toBe('  >');
    expect(lines[start + 2]).toBe('  > After');
    expect(lines[start + 3].startsWith('- [Title 2]')).toBe(true);
  });

  it('leaves out an empty note, and notes on articles not in the list', () => {
    const markdown = listToMarkdown('L', [article('1')], {
      '1': '  \n ',
      other: 'Not in this list',
    });
    expect(markdown).not.toContain('>');
    expect(markdown).not.toContain('Not in this list');
  });

  it('trims the space around a note', () => {
    const markdown = listToMarkdown('L', [article('1')], {
      '1': '\n\n  Trimmed  \n',
    });
    expect(markdown.split('\n').filter(l => l.includes('>'))).toEqual([
      '  > Trimmed',
    ]);
  });

  it('escapes Markdown characters in a headline', () => {
    const title = 'A [draft] with *stars*, _under_scores_, `code`, <b>tags</b> and a back\\slash';
    const [line] = bullets(listToMarkdown('L', [article('1', { title })]));
    const { text, destination } = parseBullet(line);
    expect(destination).toBe('https://example.test/1');
    expect(text).toContain('\\[draft\\]');
    expect(text).toContain('\\*stars\\*');
    expect(text).toContain('\\_under\\_scores\\_');
    expect(text).toContain('\\`code\\`');
    expect(text).toContain('\\<b\\>tags\\</b\\>');
    expect(text).toContain('back\\\\slash');
    expect(unescape(text)).toBe(title);
  });

  it('leaves no unescaped Markdown character in the link text', () => {
    const title = ']](evil) *x* [y](z) <script> `q` _w_ \\';
    const [line] = bullets(listToMarkdown('L', [article('1', { title })]));
    const { text } = parseBullet(line);
    expect(text.replace(/\\./g, '')).not.toMatch(/[\\`*_[\]<>]/);
    expect(unescape(text)).toBe(title);
  });

  it('escapes Markdown characters in the list name, the publisher and the note', () => {
    const markdown = listToMarkdown(
      'My *best* [list]',
      [article('1', { source: 'The_Daily *Star*' })],
      { '1': 'See <this> and `that`' },
    );
    const lines = markdown.split('\n');
    expect(lines[0]).toBe('# My \\*best\\* \\[list\\]');
    expect(lines[2]).toContain('(The\\_Daily \\*Star\\*, 2026-01-02)');
    expect(lines[3]).toBe('  > See \\<this\\> and \\`that\\`');
  });

  it('writes a headline and a name of several lines on one line', () => {
    const markdown = listToMarkdown('  Two\nline   name ', [
      article('1', { title: ' Broken\r\nacross \t lines ' }),
    ]);
    const lines = markdown.split('\n');
    expect(lines[0]).toBe('# Two line name');
    expect(parseBullet(lines[2]).text).toBe('Broken across lines');
    expect(bullets(markdown)).toHaveLength(1);
  });

  it('keeps the link whole when the URL holds a closing bracket', () => {
    const [line] = bullets(
      listToMarkdown('L', [article('1', { url: 'https://example.test/a)b' })]),
    );
    const { destination, rest } = parseBullet(line);
    expect(destination).toBe('https://example.test/a%29b');
    expect(decodeURIComponent(destination)).toBe('https://example.test/a)b');
    expect(rest).toBe(' (Source 1, 2026-01-02)');
  });

  it('keeps the link whole when the URL holds spaces', () => {
    const [line] = bullets(
      listToMarkdown('L', [
        article('1', { url: 'https://example.test/some path/to page?q=a b' }),
      ]),
    );
    const { destination } = parseBullet(line);
    expect(destination).toBe(
      'https://example.test/some%20path/to%20page?q=a%20b',
    );
  });

  it('does not encode a URL twice when its spaces are already encoded', () => {
    const url = 'https://example.test/some%20path?q=caf%C3%A9';
    const [line] = bullets(listToMarkdown('L', [article('1', { url })]));
    expect(parseBullet(line).destination).toBe(url);
  });

  it('leaves an ordinary URL with a query and a fragment as it is', () => {
    const url = 'https://example.test/news/story-1?utm=a&b=2#section';
    const [line] = bullets(listToMarkdown('L', [article('1', { url })]));
    expect(parseBullet(line).destination).toBe(url);
  });

  it('writes a URL with letters outside ASCII in its encoded form', () => {
    const [line] = bullets(
      listToMarkdown('L', [article('1', { url: 'https://example.test/café' })]),
    );
    expect(parseBullet(line).destination).toBe(
      'https://example.test/caf%C3%A9',
    );
  });

  it('still exports a URL with a stray percent sign', () => {
    const [line] = bullets(
      listToMarkdown('L', [article('1', { url: 'https://example.test/100%' })]),
    );
    expect(parseBullet(line).destination).toBe('https://example.test/100%25');
  });

  it('leaves the date out when it cannot be read', () => {
    const [bad, empty] = bullets(
      listToMarkdown('L', [
        article('1', { publishedAt: 'yesterday' }),
        article('2', { publishedAt: '' }),
      ]),
    );
    expect(parseBullet(bad).rest).toBe(' (Source 1)');
    expect(parseBullet(empty).rest).toBe(' (Source 2)');
  });

  it('leaves the publisher out when there is none', () => {
    const [line] = bullets(listToMarkdown('L', [article('1', { source: '' })]));
    expect(parseBullet(line).rest).toBe(' (2026-01-02)');
  });

  it('writes no brackets at all with neither publisher nor date', () => {
    const [line] = bullets(
      listToMarkdown('L', [article('1', { source: '', publishedAt: 'x' })]),
    );
    expect(line).toBe('- [Title 1](https://example.test/1)');
  });

  it('gives the date as the UTC day', () => {
    const [line] = bullets(
      listToMarkdown('L', [
        article('1', { publishedAt: '2026-01-02T23:30:00-05:00' }),
      ]),
    );
    expect(parseBullet(line).rest).toBe(' (Source 1, 2026-01-03)');
  });

  it('ends with a line break', () => {
    expect(listToMarkdown('L', [article('1')]).endsWith(')\n')).toBe(true);
  });

  it('holds nothing but the headline, publisher, date, link and note', () => {
    const full = {
      ...article('1'),
      description: 'SECRET DESCRIPTION',
      content: 'SECRET CONTENT',
      author: 'SECRET AUTHOR',
    };
    const markdown = listToMarkdown('L', [full], { '1': 'my note' });
    expect(markdown).not.toContain('SECRET');
    expect(listToPlainText('L', [full])).not.toContain('SECRET');
  });
});

describe('listToPlainText', () => {
  it('numbers the articles, each with publisher and date, then the link', () => {
    const text = listToPlainText('Long reads', [
      article('1'),
      article('2', { publishedAt: '2025-12-31T23:59:59Z' }),
    ]);
    expect(text).toBe(
      [
        'Long reads',
        '',
        '1. Title 1',
        '   Source 1, 2026-01-02',
        '   https://example.test/1',
        '',
        '2. Title 2',
        '   Source 2, 2025-12-31',
        '   https://example.test/2',
        '',
      ].join('\n'),
    );
  });

  it('adds the note on a line of its own', () => {
    const text = listToPlainText('L', [article('1'), article('2')], {
      '2': 'Send to Sam',
    });
    expect(text.split('\n')).toEqual([
      'L',
      '',
      '1. Title 1',
      '   Source 1, 2026-01-02',
      '   https://example.test/1',
      '',
      '2. Title 2',
      '   Source 2, 2026-01-02',
      '   https://example.test/2',
      '   Note: Send to Sam',
      '',
    ]);
  });

  it('writes a note of several lines on one line', () => {
    const text = listToPlainText('L', [article('1')], {
      '1': ' First line\n\nSecond   line ',
    });
    expect(text).toContain('\n   Note: First line Second line\n');
  });

  it('leaves out an empty note', () => {
    expect(listToPlainText('L', [article('1')], { '1': '   ' })).not.toContain(
      'Note:',
    );
  });

  it('numbers past nine', () => {
    const many = Array.from({ length: 12 }, (_, i) => article(String(i + 1)));
    const lines = listToPlainText('L', many).split('\n');
    expect(lines).toContain('1. Title 1');
    expect(lines).toContain('10. Title 10');
    expect(lines).toContain('12. Title 12');
  });

  it('leaves the date out when it cannot be read, and the whole line with no publisher either', () => {
    const text = listToPlainText('L', [
      article('1', { publishedAt: 'not a date' }),
      article('2', { publishedAt: 'not a date', source: '' }),
    ]);
    expect(text.split('\n')).toEqual([
      'L',
      '',
      '1. Title 1',
      '   Source 1',
      '   https://example.test/1',
      '',
      '2. Title 2',
      '   https://example.test/2',
      '',
    ]);
  });

  it('leaves Markdown characters and the link as they are', () => {
    const text = listToPlainText('My *list*', [
      article('1', {
        title: 'A [draft] with *stars*',
        url: 'https://example.test/a_(b)?q=1%2C2',
      }),
    ]);
    expect(text).toContain('My *list*');
    expect(text).toContain('1. A [draft] with *stars*');
    expect(text).toContain('   https://example.test/a_(b)?q=1%2C2');
    expect(text).not.toContain('\\');
  });

  it('writes a name and a headline of several lines on one line each', () => {
    const lines = listToPlainText(' Two\nline  name ', [
      article('1', { title: 'Broken\nacross   lines' }),
    ]).split('\n');
    expect(lines[0]).toBe('Two line name');
    expect(lines[2]).toBe('1. Broken across lines');
  });

  it('gives just the name for an empty list', () => {
    expect(listToPlainText('Empty', [])).toBe('Empty\n');
  });
});

describe('exportFileName', () => {
  it('makes a lower-case name with dashes for spaces', () => {
    expect(exportFileName('Long Reads', 'md')).toBe('long-reads.md');
    expect(exportFileName('  Weekend   reading  list ', 'txt')).toBe(
      'weekend-reading-list.txt',
    );
  });

  it('turns accented letters into plain ones', () => {
    expect(exportFileName('Café déjà vu', 'md')).toBe('cafe-deja-vu.md');
    expect(exportFileName('Über Ångström señor', 'md')).toBe(
      'uber-angstrom-senor.md',
    );
  });

  it('drops symbols and punctuation', () => {
    expect(exportFileName('Tech & AI: 2026!', 'txt')).toBe('tech-ai-2026.txt');
    expect(exportFileName('a/b\\c:d*e?f"g<h>i|j', 'md')).toBe('abcdefghij.md');
    expect(exportFileName('../../etc/passwd', 'md')).toBe('etcpasswd.md');
  });

  it('turns underscores into dashes and keeps dashes and digits', () => {
    expect(exportFileName('my_reading_list', 'md')).toBe('my-reading-list.md');
    expect(exportFileName('covid-19 updates', 'md')).toBe(
      'covid-19-updates.md',
    );
  });

  it('falls back to "list" when nothing usable is left', () => {
    expect(exportFileName('', 'md')).toBe('list.md');
    expect(exportFileName('   ', 'md')).toBe('list.md');
    expect(exportFileName('!!! ???', 'txt')).toBe('list.txt');
    expect(exportFileName('新闻', 'md')).toBe('list.md');
  });

  it('keeps the name short', () => {
    const name = exportFileName('a'.repeat(200), 'md');
    expect(name).toBe(`${'a'.repeat(40)}.md`);
    const worded = exportFileName(
      'the quick brown fox jumps over the lazy dog again and again',
      'txt',
    );
    expect(worded.endsWith('.txt')).toBe(true);
    expect(worded.length).toBeLessThanOrEqual(40 + '.txt'.length);
    expect(worded.startsWith('the-quick-brown-fox')).toBe(true);
  });

  it('uses the extension given', () => {
    expect(exportFileName('List', 'json')).toBe('list.json');
  });
});
