/**
 * The daily briefing: what goes into it, in what order, and when it is due.
 */
import {
  BRIEFING_MAX_TOPICS,
  BRIEFING_PER_TOPIC,
  BRIEFING_TIMES,
  BRIEFING_TOP_COUNT,
  assembleBriefing,
  clockMinutes,
  isBriefingDue,
  localDay,
  type Briefing,
  type BriefingArticle,
} from '../src/utils/briefing';

interface Item extends BriefingArticle {
  description?: string;
}

const item = (
  id: string,
  title: string,
  publishedAt = '2026-03-10T08:00:00Z',
  source = `Source ${id}`,
  description?: string,
): Item => ({ id, title, source, publishedAt, description });

/** Seven unrelated stories, in the order the services returned them */
const FEED: Item[] = [
  item('h1', 'Parliament passes the annual budget'),
  item('h2', 'Storm floods coastal towns overnight'),
  item('h3', 'Champions lift the football trophy'),
  item('h4', 'Scientists map a distant galaxy'),
  item('h5', 'Automaker recalls electric trucks'),
  item('h6', 'Museum reopens following long renovation'),
  item('h7', 'Airline cancels hundreds of flights'),
];

const section = (briefing: Briefing<Item>, key: string) =>
  briefing.sections.find(s => s.key === key);

/** The ids of a section's stories: one array of article ids per story */
const storyIds = (briefing: Briefing<Item>, key: string): string[][] =>
  (section(briefing, key)?.stories ?? []).map(story =>
    story.articles.map(a => a.id),
  );

const allArticleIds = (briefing: Briefing<Item>): string[] =>
  briefing.sections.flatMap(s =>
    s.stories.flatMap(story => story.articles.map(a => a.id)),
  );

describe('assembleBriefing: top headlines', () => {
  it('takes the first stories of the feed, in feed order', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: [],
    });
    expect(briefing.sections).toHaveLength(1);
    expect(briefing.sections[0].key).toBe('top');
    expect(briefing.sections[0].title).toBe('Top headlines');
    expect(storyIds(briefing, 'top')).toEqual([
      ['h1'],
      ['h2'],
      ['h3'],
      ['h4'],
      ['h5'],
    ]);
    expect(BRIEFING_TOP_COUNT).toBe(5);
    expect(briefing.storyCount).toBe(5);
  });

  it('keeps feed order even when a later story is newer', () => {
    const briefing = assembleBriefing({
      headlines: [
        item('old', 'Parliament passes the annual budget', '2026-03-09T08:00:00Z'),
        item('new', 'Storm floods coastal towns overnight', '2026-03-10T08:00:00Z'),
      ],
      topicArticles: [],
      topics: [],
    });
    expect(storyIds(briefing, 'top')).toEqual([['old'], ['new']]);
  });

  it('shows one story for the same headline from two publishers', () => {
    const briefing = assembleBriefing({
      headlines: [
        item('r', 'Central bank raises interest rates again', undefined, 'Reuters'),
        item('x', 'Storm floods coastal towns overnight'),
        item('b', 'Central bank raises interest rates again today', undefined, 'BBC'),
      ],
      topicArticles: [],
      topics: [],
    });
    const top = section(briefing, 'top');
    expect(top?.stories).toHaveLength(2);
    expect(top?.stories[0].primary.id).toBe('r');
    expect(top?.stories[0].articles.map(a => a.id)).toEqual(['r', 'b']);
    expect(top?.stories[0].sources).toEqual(['Reuters', 'BBC']);
    expect(top?.stories[1].primary.id).toBe('x');
    expect(briefing.storyCount).toBe(2);
  });

  it('counts stories, not articles, towards the number shown', () => {
    const briefing = assembleBriefing({
      headlines: [
        item('r', 'Central bank raises interest rates again', undefined, 'Reuters'),
        item('b', 'Central bank raises interest rates again today', undefined, 'BBC'),
        ...FEED,
      ],
      topicArticles: [],
      topics: [],
    });
    expect(storyIds(briefing, 'top')).toEqual([
      ['r', 'b'],
      ['h1'],
      ['h2'],
      ['h3'],
      ['h4'],
    ]);
    expect(briefing.storyCount).toBe(5);
  });

  it('takes as many as asked for', () => {
    const two = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: [],
      topCount: 2,
    });
    expect(storyIds(two, 'top')).toEqual([['h1'], ['h2']]);

    const all = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: [],
      topCount: 50,
    });
    expect(storyIds(all, 'top')).toHaveLength(FEED.length);
  });

  it('has no top section when no headlines are loaded', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: [item('t1', 'Climate summit opens in Geneva')],
      topics: ['climate'],
    });
    expect(briefing.sections.map(s => s.key)).toEqual(['topic:climate']);
  });

  it('shows an article that is in the feed twice once', () => {
    const briefing = assembleBriefing({
      headlines: [FEED[0], FEED[1], FEED[0]],
      topicArticles: [],
      topics: [],
    });
    expect(storyIds(briefing, 'top')).toEqual([['h1'], ['h2']]);
  });
});

describe('assembleBriefing: topic sections', () => {
  const CLIMATE: Item[] = [
    item('c1', 'Climate summit opens in Geneva', '2026-03-10T06:00:00Z'),
    item('c2', 'Farmers adapt crops to climate shifts', '2026-03-10T09:00:00Z'),
    item('c3', 'Insurers reprice climate risk for homes', '2026-03-10T07:00:00Z'),
    item('c4', 'Students strike over climate policy', '2026-03-10T10:00:00Z'),
  ];

  it('holds only the articles that match the topic', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: [
        CLIMATE[0],
        item('o1', 'Rocket launch postponed by weather'),
        CLIMATE[1],
      ],
      topics: ['climate'],
    });
    expect(storyIds(briefing, 'topic:climate').flat().sort()).toEqual([
      'c1',
      'c2',
    ]);
    expect(allArticleIds(briefing)).not.toContain('o1');
  });

  it('matches on the description as well as the headline', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: [
        item(
          'd1',
          'Ministers meet in Geneva',
          undefined,
          undefined,
          'The talks centre on climate finance.',
        ),
      ],
      topics: ['Climate'],
    });
    expect(storyIds(briefing, 'topic:climate')).toEqual([['d1']]);
  });

  it('lists the newest first', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: CLIMATE,
      topics: ['climate'],
      perTopic: 10,
    });
    expect(storyIds(briefing, 'topic:climate')).toEqual([
      ['c4'],
      ['c2'],
      ['c3'],
      ['c1'],
    ]);
  });

  it('puts an article with an unreadable date last', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: [
        item('bad', 'Climate report delayed by a week', 'not a date'),
        CLIMATE[0],
      ],
      topics: ['climate'],
    });
    expect(storyIds(briefing, 'topic:climate')).toEqual([['c1'], ['bad']]);
  });

  it('holds at most three stories a topic unless told otherwise', () => {
    const byDefault = assembleBriefing({
      headlines: [],
      topicArticles: CLIMATE,
      topics: ['climate'],
    });
    expect(BRIEFING_PER_TOPIC).toBe(3);
    expect(storyIds(byDefault, 'topic:climate')).toEqual([
      ['c4'],
      ['c2'],
      ['c3'],
    ]);
    expect(byDefault.storyCount).toBe(3);

    const one = assembleBriefing({
      headlines: [],
      topicArticles: CLIMATE,
      topics: ['climate'],
      perTopic: 1,
    });
    expect(storyIds(one, 'topic:climate')).toEqual([['c4']]);
  });

  it('titles the section with the topic as typed and keys it without case', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: CLIMATE,
      topics: ['Climate'],
    });
    expect(briefing.sections[0].title).toBe('Climate');
    expect(briefing.sections[0].key).toBe('topic:climate');
  });

  it('requires every word of a topic of several words', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: CLIMATE,
      topics: ['climate policy'],
    });
    expect(storyIds(briefing, 'topic:climate policy')).toEqual([['c4']]);
  });

  it('also draws on headlines that did not make the top section', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: ['airline', 'museum'],
    });
    expect(storyIds(briefing, 'topic:airline')).toEqual([['h7']]);
    expect(storyIds(briefing, 'topic:museum')).toEqual([['h6']]);
    expect(briefing.storyCount).toBe(7);
  });

  it('groups the same story from two publishers into one row', () => {
    const briefing = assembleBriefing({
      headlines: [],
      topicArticles: [
        item('r', 'Central bank raises interest rates again', '2026-03-10T09:00:00Z', 'Reuters'),
        item('b', 'Central bank raises interest rates again today', '2026-03-10T08:00:00Z', 'BBC'),
      ],
      topics: ['bank'],
    });
    const stories = section(briefing, 'topic:bank')?.stories ?? [];
    expect(stories).toHaveLength(1);
    expect(stories[0].articles.map(a => a.id)).toEqual(['r', 'b']);
    expect(stories[0].sources).toEqual(['Reuters', 'BBC']);
    expect(briefing.storyCount).toBe(1);
  });

  it('keeps the sections in the order the topics are followed', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: CLIMATE,
      topics: ['museum', 'climate', 'airline'],
    });
    expect(briefing.sections.map(s => s.key)).toEqual([
      'top',
      'topic:museum',
      'topic:climate',
      'topic:airline',
    ]);
  });
});

describe('assembleBriefing: a story appears once', () => {
  it('leaves a top headline out of the topic it also matches', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [item('t1', 'Budget airlines add new routes')],
      topics: ['budget'],
    });
    expect(storyIds(briefing, 'top')[0]).toEqual(['h1']);
    expect(storyIds(briefing, 'topic:budget')).toEqual([['t1']]);
  });

  it('gives an article matching two topics to the earlier one', () => {
    const both = item('both', 'Climate budget splits the coalition');
    const first = assembleBriefing({
      headlines: [],
      topicArticles: [both],
      topics: ['climate', 'budget'],
    });
    expect(storyIds(first, 'topic:climate')).toEqual([['both']]);
    expect(section(first, 'topic:budget')).toBeUndefined();
    expect(first.emptyTopics).toEqual(['budget']);

    const second = assembleBriefing({
      headlines: [],
      topicArticles: [both],
      topics: ['budget', 'climate'],
    });
    expect(storyIds(second, 'topic:budget')).toEqual([['both']]);
    expect(second.emptyTopics).toEqual(['climate']);
  });

  it('shows an article loaded both as a headline and for a topic once', () => {
    const briefing = assembleBriefing({
      headlines: [FEED[6]],
      topicArticles: [FEED[6]],
      topics: ['airline'],
      topCount: 0,
    });
    expect(allArticleIds(briefing)).toEqual(['h7']);
  });

  it('never repeats an article id anywhere in the briefing', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [
        ...FEED,
        item('t1', 'Budget airlines add new routes'),
        item('t2', 'Storm season budget runs dry'),
        item('t3', 'Football club budget under review'),
        item('t4', 'Electric trucks join the airline fleet'),
      ],
      topics: ['budget', 'storm', 'football', 'airline', 'electric'],
    });
    const ids = allArticleIds(briefing);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(BRIEFING_TOP_COUNT);
  });
});

describe('assembleBriefing: topics with nothing to show', () => {
  it('lists them and gives them no section', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: ['Chess', 'airline', 'opera'],
    });
    expect(briefing.emptyTopics).toEqual(['Chess', 'opera']);
    expect(briefing.sections.map(s => s.key)).toEqual(['top', 'topic:airline']);
    expect(briefing.sections.every(s => s.stories.length > 0)).toBe(true);
  });

  it('calls a topic empty when the top headlines took its only story', () => {
    const briefing = assembleBriefing({
      headlines: FEED,
      topicArticles: [],
      topics: ['budget'],
    });
    expect(briefing.emptyTopics).toEqual(['budget']);
    expect(briefing.sections.map(s => s.key)).toEqual(['top']);
  });

  it('includes no more than six topics', () => {
    const topics = [
      'alpha',
      'bravo',
      'charlie',
      'delta',
      'echo',
      'foxtrot',
      'golf',
      'hotel',
    ];
    const briefing = assembleBriefing({
      headlines: [],
      // Headlines that share nothing but the topic, as real ones would
      topicArticles: topics.map((topic, index) =>
        item(
          `t${index}`,
          `${topic} ${
            [
              'ministers resign overnight',
              'harvest breaks records',
              'tunnel opens early',
              'orchestra tours abroad',
              'glacier retreats faster',
              'library reopens downtown',
              'ferry strike widens',
              'museum returns bronzes',
            ][index]
          }`,
        ),
      ),
      topics,
    });
    expect(BRIEFING_MAX_TOPICS).toBe(6);
    expect(briefing.sections.map(s => s.title)).toEqual(topics.slice(0, 6));
    expect(briefing.storyCount).toBe(6);
  });

  it('gives no sections and a count of zero for nothing loaded', () => {
    expect(
      assembleBriefing({ headlines: [], topicArticles: [], topics: [] }),
    ).toEqual({ sections: [], storyCount: 0, emptyTopics: [] });

    const followed = assembleBriefing({
      headlines: [],
      topicArticles: [],
      topics: ['climate', 'chess'],
    });
    expect(followed.sections).toEqual([]);
    expect(followed.storyCount).toBe(0);
    expect(followed.emptyTopics).toEqual(['climate', 'chess']);
  });

  it('does not change the lists it is given', () => {
    const headlines = Object.freeze([...FEED]);
    const topicArticles = Object.freeze([
      item('t1', 'Climate summit opens in Geneva', '2026-03-01T00:00:00Z'),
      item('t2', 'Students strike over climate policy', '2026-03-09T00:00:00Z'),
    ]);
    const topics = Object.freeze(['climate']);
    expect(() =>
      assembleBriefing({ headlines, topicArticles, topics }),
    ).not.toThrow();
    expect(topicArticles.map(a => a.id)).toEqual(['t1', 't2']);
  });
});

describe('localDay', () => {
  it('gives the local calendar day with two-digit month and day', () => {
    expect(localDay(new Date(2026, 0, 5, 12, 0))).toBe('2026-01-05');
    expect(localDay(new Date(2026, 11, 31, 12, 0))).toBe('2026-12-31');
  });

  it('follows the local clock at both ends of the day', () => {
    expect(localDay(new Date(2026, 2, 9, 0, 0, 0))).toBe('2026-03-09');
    expect(localDay(new Date(2026, 2, 9, 23, 59, 59))).toBe('2026-03-09');
    expect(localDay(new Date(2026, 2, 10, 0, 0, 0))).toBe('2026-03-10');
  });
});

describe('clockMinutes', () => {
  it('reads a 24-hour time as minutes after midnight', () => {
    expect(clockMinutes('00:00')).toBe(0);
    expect(clockMinutes('07:00')).toBe(420);
    expect(clockMinutes('12:30')).toBe(750);
    expect(clockMinutes('19:05')).toBe(1145);
    expect(clockMinutes('23:59')).toBe(1439);
  });

  it('reads every time offered in settings', () => {
    for (const time of BRIEFING_TIMES) {
      expect(clockMinutes(time)).not.toBeNull();
    }
  });

  it('gives null for anything that is not a time', () => {
    for (const text of [
      '',
      '7:00',
      '24:00',
      '12:60',
      '12.30',
      '1230',
      '12:3',
      '12:300',
      ' 12:30',
      '12:30 ',
      '12:30pm',
      'noon',
      '-1:00',
      'ab:cd',
    ]) {
      expect(clockMinutes(text)).toBeNull();
    }
  });
});

describe('isBriefingDue', () => {
  const at = (hours: number, minutes: number) =>
    new Date(2026, 2, 10, hours, minutes, 30);

  it('is not due before the set time', () => {
    expect(isBriefingDue(at(6, 59), '07:00', null)).toBe(false);
    expect(isBriefingDue(at(0, 0), '07:00', null)).toBe(false);
  });

  it('is due from the set time on', () => {
    expect(isBriefingDue(at(7, 0), '07:00', null)).toBe(true);
    expect(isBriefingDue(at(7, 1), '07:00', null)).toBe(true);
    expect(isBriefingDue(at(23, 59), '07:00', null)).toBe(true);
  });

  it('is due all day for a midnight briefing', () => {
    expect(isBriefingDue(at(0, 0), '00:00', null)).toBe(true);
  });

  it('is not due again once today’s has been read', () => {
    expect(isBriefingDue(at(9, 0), '07:00', '2026-03-10')).toBe(false);
    expect(isBriefingDue(at(23, 59), '07:00', '2026-03-10')).toBe(false);
  });

  it('is due again the day after one was read', () => {
    expect(isBriefingDue(at(9, 0), '07:00', '2026-03-09')).toBe(true);
    expect(isBriefingDue(at(6, 0), '07:00', '2026-03-09')).toBe(false);
  });

  it('is never due for a time that cannot be read', () => {
    expect(isBriefingDue(at(12, 0), '', null)).toBe(false);
    expect(isBriefingDue(at(12, 0), '7am', null)).toBe(false);
    expect(isBriefingDue(at(23, 59), '25:00', null)).toBe(false);
  });
});
