/**
 * Muted keywords, saved searches, the first-run step and the briefing time
 * in the preferences slice; hiding articles by keyword; reading time; the
 * text filter of the saved lists; data saver and "hide read" in settings.
 */
import preferencesReducer, {
  DEFAULT_BRIEFING_TIME,
  MAX_MUTED_KEYWORDS,
  MAX_SAVED_SEARCHES,
  briefingSeen,
  finishOnboarding,
  isClockTime,
  muteKeyword,
  preferencesInitialState,
  preferencesRestored,
  removeSavedSearch,
  saveSearch,
  selectBriefingSeenDay,
  selectBriefingTime,
  selectMutedKeywords,
  selectOnboarded,
  selectSavedSearches,
  setBriefingTime,
  setNotificationsEnabled,
  unmuteKeyword,
  type PreferencesState,
} from '../src/store/slices/preferencesSlice';
import settingsReducer, {
  selectDataSaver,
  selectHideRead,
  setDataSaver,
  setHideRead,
  settingsRestored,
  type SettingsState,
} from '../src/store/slices/settingsSlice';
import { filterHidden, hasMutedKeyword } from '../src/utils/personalization';
import { READING_WORDS_PER_MINUTE, readingMinutes } from '../src/utils/text';
import { filterByText } from '../src/utils/searchFilters';

/** Preferences as a build before these fields existed stored them */
const OLD_PREFERENCES: PreferencesState = {
  followedTopics: ['Climate'],
  mutedSources: ['Daily Noise'],
};

/** Settings as the first release stored them */
const OLD_SETTINGS: SettingsState = {
  darkMode: 'dark',
  lastCategory: 'technology',
  lastScrollIndex: 4,
};

const reduce = (
  actions: Parameters<typeof preferencesReducer>[1][],
  from: PreferencesState = preferencesInitialState,
) => actions.reduce(preferencesReducer, from);

describe('preferences: muted keywords', () => {
  it('starts with none', () => {
    expect(selectMutedKeywords({ preferences: preferencesInitialState })).toEqual(
      [],
    );
  });

  it('adds a keyword, newest first', () => {
    const state = reduce([muteKeyword('celebrity'), muteKeyword('royal family')]);
    expect(state.mutedKeywords).toEqual(['royal family', 'celebrity']);
  });

  it('tidies what was typed: trimmed, single-spaced, without quotes', () => {
    const state = reduce([muteKeyword('  "Royal   family" ')]);
    expect(state.mutedKeywords).toEqual(['Royal family']);
  });

  it('does not add the same keyword twice, whatever the case', () => {
    const state = reduce([
      muteKeyword('Celebrity'),
      muteKeyword('royal'),
      muteKeyword('celebrity'),
      muteKeyword(' CELEBRITY '),
    ]);
    expect(state.mutedKeywords).toEqual(['royal', 'Celebrity']);
  });

  it('ignores a keyword that is empty or a single character', () => {
    const state = reduce([
      muteKeyword(''),
      muteKeyword('   '),
      muteKeyword('x'),
      muteKeyword('""'),
    ]);
    expect(state.mutedKeywords).toEqual([]);
  });

  it('keeps no more than the limit, letting the oldest go', () => {
    const state = reduce(
      Array.from({ length: MAX_MUTED_KEYWORDS + 3 }, (_, i) =>
        muteKeyword(`keyword ${i}`),
      ),
    );
    expect(state.mutedKeywords).toHaveLength(MAX_MUTED_KEYWORDS);
    expect(state.mutedKeywords?.[0]).toBe(`keyword ${MAX_MUTED_KEYWORDS + 2}`);
    expect(state.mutedKeywords).not.toContain('keyword 0');
  });

  it('removes a keyword whatever the case it is given in', () => {
    const state = reduce([
      muteKeyword('Royal family'),
      muteKeyword('celebrity'),
      unmuteKeyword('  royal   FAMILY '),
    ]);
    expect(state.mutedKeywords).toEqual(['celebrity']);
  });

  it('does nothing when asked to remove a keyword that is not muted', () => {
    const state = reduce([muteKeyword('celebrity'), unmuteKeyword('royal')]);
    expect(state.mutedKeywords).toEqual(['celebrity']);
  });

  it('works on preferences stored before the field existed', () => {
    const added = reduce([muteKeyword('celebrity')], OLD_PREFERENCES);
    expect(added.mutedKeywords).toEqual(['celebrity']);
    expect(added.followedTopics).toEqual(['Climate']);
    expect(added.mutedSources).toEqual(['Daily Noise']);
    expect(reduce([unmuteKeyword('celebrity')], OLD_PREFERENCES).mutedKeywords).toEqual(
      [],
    );
  });
});

describe('preferences: saved searches', () => {
  it('keeps a search, newest first', () => {
    const state = reduce([saveSearch('budget 2026'), saveSearch('election')]);
    expect(state.savedSearches).toEqual(['election', 'budget 2026']);
  });

  it('trims and single-spaces the query', () => {
    expect(reduce([saveSearch('  budget    2026 ')]).savedSearches).toEqual([
      'budget 2026',
    ]);
  });

  it('ignores a query shorter than two characters', () => {
    expect(
      reduce([saveSearch(''), saveSearch('   '), saveSearch(' a ')])
        .savedSearches,
    ).toEqual([]);
    expect(reduce([saveSearch('ai')]).savedSearches).toEqual(['ai']);
  });

  it('moves a search saved again to the front instead of repeating it', () => {
    const state = reduce([
      saveSearch('budget'),
      saveSearch('election'),
      saveSearch('climate'),
      saveSearch('BUDGET'),
    ]);
    expect(state.savedSearches).toEqual(['BUDGET', 'climate', 'election']);
  });

  it('keeps no more than the limit, letting the oldest go', () => {
    const state = reduce(
      Array.from({ length: MAX_SAVED_SEARCHES + 4 }, (_, i) =>
        saveSearch(`search ${i}`),
      ),
    );
    expect(state.savedSearches).toHaveLength(MAX_SAVED_SEARCHES);
    expect(state.savedSearches?.[0]).toBe(`search ${MAX_SAVED_SEARCHES + 3}`);
    expect(state.savedSearches).not.toContain('search 0');
  });

  it('removes a search whatever the case it is given in', () => {
    const state = reduce([
      saveSearch('Budget 2026'),
      saveSearch('election'),
      removeSavedSearch('  budget 2026 '),
    ]);
    expect(state.savedSearches).toEqual(['election']);
  });

  it('does nothing when asked to remove a search that is not saved', () => {
    const state = reduce([saveSearch('election'), removeSavedSearch('budget')]);
    expect(state.savedSearches).toEqual(['election']);
  });

  it('works on preferences stored before the field existed', () => {
    expect(reduce([saveSearch('budget')], OLD_PREFERENCES).savedSearches).toEqual(
      ['budget'],
    );
    expect(
      reduce([removeSavedSearch('budget')], OLD_PREFERENCES).savedSearches,
    ).toEqual([]);
  });
});

describe('preferences: the first-run step', () => {
  it('is not done on a fresh install', () => {
    expect(selectOnboarded({ preferences: preferencesInitialState })).toBe(false);
  });

  it('is done once finished, and stays done', () => {
    const once = reduce([finishOnboarding()]);
    expect(selectOnboarded({ preferences: once })).toBe(true);
    const twice = reduce([finishOnboarding()], once);
    expect(selectOnboarded({ preferences: twice })).toBe(true);
  });

  it('changes nothing else', () => {
    const before = reduce([muteKeyword('celebrity'), saveSearch('budget')]);
    expect(reduce([finishOnboarding()], before)).toEqual({
      ...before,
      onboarded: true,
    });
  });
});

describe('preferences: the briefing', () => {
  it('is due at seven by default and has not been read', () => {
    const state = { preferences: preferencesInitialState };
    expect(DEFAULT_BRIEFING_TIME).toBe('07:00');
    expect(selectBriefingTime(state)).toBe('07:00');
    expect(selectBriefingSeenDay(state)).toBeNull();
  });

  it('takes a new time', () => {
    for (const time of ['00:00', '06:30', '18:00', '23:59']) {
      const state = reduce([setBriefingTime(time)]);
      expect(selectBriefingTime({ preferences: state })).toBe(time);
    }
  });

  it('ignores a value that is not a 24-hour time', () => {
    const before = reduce([setBriefingTime('18:00')]);
    for (const value of [
      '',
      '7:00',
      '24:00',
      '12:60',
      '6pm',
      'noon',
      '18:00:00',
      ' 18:30',
      700 as unknown as string,
      null as unknown as string,
    ]) {
      expect(reduce([setBriefingTime(value)], before).briefingTime).toBe(
        '18:00',
      );
    }
  });

  it('remembers the day the briefing was read', () => {
    const state = reduce([briefingSeen('2026-03-10')]);
    expect(selectBriefingSeenDay({ preferences: state })).toBe('2026-03-10');
    const next = reduce([briefingSeen('2026-03-11')], state);
    expect(selectBriefingSeenDay({ preferences: next })).toBe('2026-03-11');
  });

  it('works on preferences stored before the fields existed', () => {
    const state = reduce(
      [setBriefingTime('21:00'), briefingSeen('2026-03-10')],
      OLD_PREFERENCES,
    );
    expect(state).toEqual({
      ...OLD_PREFERENCES,
      briefingTime: '21:00',
      briefingSeenDay: '2026-03-10',
    });
  });
});

describe('preferences: restoring from a backup', () => {
  const backup = {
    followedTopics: ['Space', 'AI'],
    mutedSources: ['Other Paper'],
    mutedKeywords: ['royal'],
    savedSearches: ['election'],
    briefingTime: '21:00',
  };

  it('replaces the lists and the briefing time', () => {
    const before = reduce([
      muteKeyword('celebrity'),
      saveSearch('budget'),
      setBriefingTime('06:00'),
    ]);
    const state = reduce([preferencesRestored(backup)], before);
    expect(state.followedTopics).toEqual(['Space', 'AI']);
    expect(state.mutedSources).toEqual(['Other Paper']);
    expect(state.mutedKeywords).toEqual(['royal']);
    expect(state.savedSearches).toEqual(['election']);
    expect(state.briefingTime).toBe('21:00');
  });

  it('counts as having finished the first-run step', () => {
    const state = reduce([preferencesRestored(backup)]);
    expect(selectOnboarded({ preferences: state })).toBe(true);
  });

  it('keeps the present briefing time when the backup’s is not a time', () => {
    const before = reduce([setBriefingTime('06:00')]);
    for (const briefingTime of ['25:00', '', undefined]) {
      const state = reduce(
        [preferencesRestored({ ...backup, briefingTime })],
        before,
      );
      expect(state.briefingTime).toBe('06:00');
    }
  });

  it('leaves notifications and the day the briefing was read as they were', () => {
    const before = reduce([
      setNotificationsEnabled(true),
      briefingSeen('2026-03-10'),
    ]);
    const state = reduce([preferencesRestored(backup)], before);
    expect(state.notificationsEnabled).toBe(true);
    expect(state.briefingSeenDay).toBe('2026-03-10');
    expect(state.pushTopics).toEqual(before.pushTopics);
    expect(state.lastNotifiedAt).toBe(before.lastNotifiedAt);
  });
});

describe('preferences: selectors on a store saved before the fields existed', () => {
  const states = [
    {},
    { preferences: undefined },
    { preferences: {} },
    { preferences: OLD_PREFERENCES },
  ];

  it('fall back to nothing muted, nothing saved, not onboarded, seven o’clock, never read', () => {
    for (const state of states) {
      expect(selectMutedKeywords(state)).toEqual([]);
      expect(selectSavedSearches(state)).toEqual([]);
      expect(selectOnboarded(state)).toBe(false);
      expect(selectBriefingTime(state)).toBe(DEFAULT_BRIEFING_TIME);
      expect(selectBriefingSeenDay(state)).toBeNull();
    }
  });

  it('give the same empty list every time, so nothing re-renders', () => {
    expect(selectMutedKeywords({})).toBe(
      selectMutedKeywords({ preferences: OLD_PREFERENCES }),
    );
    expect(selectSavedSearches({})).toBe(
      selectSavedSearches({ preferences: OLD_PREFERENCES }),
    );
  });

  it('fall back to seven o’clock when the stored time is not a time', () => {
    for (const briefingTime of ['99:99', '', 'soon']) {
      expect(
        selectBriefingTime({ preferences: { ...OLD_PREFERENCES, briefingTime } }),
      ).toBe(DEFAULT_BRIEFING_TIME);
    }
  });

  it('count only a stored true as onboarded', () => {
    expect(selectOnboarded({ preferences: { onboarded: true } })).toBe(true);
    expect(selectOnboarded({ preferences: { onboarded: false } })).toBe(false);
    expect(
      selectOnboarded({
        preferences: { onboarded: 'yes' as unknown as boolean },
      }),
    ).toBe(false);
  });
});

describe('isClockTime', () => {
  it('accepts HH:MM on a 24-hour clock', () => {
    for (const value of ['00:00', '07:00', '09:59', '12:30', '19:05', '23:59']) {
      expect(isClockTime(value)).toBe(true);
    }
  });

  it('refuses everything else', () => {
    for (const value of [
      '',
      '7:00',
      '24:00',
      '23:60',
      '12:5',
      '12:345',
      '1230',
      '12-30',
      '12:30:00',
      ' 12:30',
      '12:30\n',
      'ab:cd',
      730,
      null,
      undefined,
      {},
      ['07:00'],
    ]) {
      expect(isClockTime(value)).toBe(false);
    }
  });
});

describe('hasMutedKeyword', () => {
  it('finds the keyword as a whole word', () => {
    expect(hasMutedKeyword('War in the east enters its third year', ['war'])).toBe(
      true,
    );
    expect(hasMutedKeyword('Talks to end the war resume', ['war'])).toBe(true);
    expect(hasMutedKeyword('Nobody wanted this war', ['war'])).toBe(true);
  });

  it('does not find it inside a longer word', () => {
    for (const title of [
      'Award season opens in Hollywood',
      'New software update released',
      'Warsaw hosts the summit',
      'A warning from the bank',
      'Trade wars and tariffs',
      'Homeward bound',
    ]) {
      expect(hasMutedKeyword(title, ['war'])).toBe(false);
    }
  });

  it('ignores case on both sides', () => {
    expect(hasMutedKeyword('WAR DECLARED', ['war'])).toBe(true);
    expect(hasMutedKeyword('war declared', ['WAR'])).toBe(true);
    expect(hasMutedKeyword('The Royal Family arrives', ['rOYAL fAMILY'])).toBe(
      true,
    );
  });

  it('finds the word next to punctuation', () => {
    for (const title of [
      '"War!" says the headline',
      'Is this war?',
      'The cost of war, counted',
      '(War) and peace',
      'War: what it costs',
      'War’s long shadow',
      "War's long shadow",
      'Peace—war—peace',
      '…war…',
      'war',
    ]) {
      expect(hasMutedKeyword(title, ['war'])).toBe(true);
    }
  });

  it('matches a phrase only when its words are next to each other in order', () => {
    const muted = ['royal family'];
    expect(hasMutedKeyword('The royal family arrives in Oslo', muted)).toBe(true);
    expect(hasMutedKeyword('Royal Family: the year ahead', muted)).toBe(true);
    expect(hasMutedKeyword('A royal visit for one family', muted)).toBe(false);
    expect(hasMutedKeyword('Family of the royal guard', muted)).toBe(false);
    expect(hasMutedKeyword('The royal families of Europe', muted)).toBe(false);
    expect(hasMutedKeyword('A royal welcome', muted)).toBe(false);
  });

  it('takes a phrase however its spaces were typed', () => {
    expect(
      hasMutedKeyword('The royal   family\narrives', ['  royal    family ']),
    ).toBe(true);
  });

  it('matches a keyword written with punctuation', () => {
    expect(hasMutedKeyword('COVID-19 cases rise again', ['covid-19'])).toBe(true);
    expect(hasMutedKeyword('Covid 19 cases rise again', ['covid-19'])).toBe(true);
    expect(hasMutedKeyword('Covid cases rise again', ['covid-19'])).toBe(false);
    expect(hasMutedKeyword('The U.S. economy grows', ['u.s.'])).toBe(true);
  });

  it('checks every keyword', () => {
    const muted = ['celebrity', 'royal family', 'war'];
    expect(hasMutedKeyword('Celebrity chef opens a bistro', muted)).toBe(true);
    expect(hasMutedKeyword('After the war', muted)).toBe(true);
    expect(hasMutedKeyword('Parliament passes the budget', muted)).toBe(false);
  });

  it('works for scripts other than Latin that put spaces between words', () => {
    expect(hasMutedKeyword('Война продолжается третий год', ['война'])).toBe(
      true,
    );
    expect(hasMutedKeyword('Между двумя войнами', ['война'])).toBe(false);
    expect(hasMutedKeyword('انتهت حرب طويلة', ['حرب'])).toBe(true);
    expect(hasMutedKeyword('Ο πόλεμος τελείωσε', ['Πόλεμος'])).toBe(true);
    expect(hasMutedKeyword('युद्ध समाप्त हुआ', ['युद्ध'])).toBe(true);
    expect(hasMutedKeyword('La guerre est finie', ['guerre'])).toBe(true);
    expect(hasMutedKeyword('Élection présidentielle', ['élection'])).toBe(true);
  });

  it('finds a word of an unspaced script when punctuation or spaces set it apart', () => {
    expect(hasMutedKeyword('地震、東京で発生', ['地震'])).toBe(true);
    expect(hasMutedKeyword('速報 地震 東京', ['地震'])).toBe(true);
  });

  it('finds nothing with no keywords, no text, or keywords of no words', () => {
    expect(hasMutedKeyword('War in the east', [])).toBe(false);
    expect(hasMutedKeyword('', ['war'])).toBe(false);
    expect(hasMutedKeyword('War in the east', ['', '   ', '!!', '""'])).toBe(
      false,
    );
    expect(hasMutedKeyword('   ', ['', ' '])).toBe(false);
  });
});

describe('filterHidden', () => {
  const item = (
    id: string,
    title: string,
    source = 'Reuters',
    description?: string,
  ) => ({ id, title, source, description });

  const articles = [
    item('a', 'War in the east enters its third year'),
    item('b', 'Award season opens in Hollywood'),
    item('c', 'New software update released', 'Daily Noise'),
    item('d', 'Markets close higher', 'BBC', 'Investors shrug off the war.'),
    item('e', 'The royal family arrives in Oslo', 'BBC'),
    item('f', 'Parliament passes the budget', 'BBC'),
  ];

  it('returns the same array when nothing is muted', () => {
    expect(filterHidden(articles, [], [])).toBe(articles);
  });

  it('returns the same array when the muted publishers name no one', () => {
    expect(filterHidden(articles, ['', '  '], [])).toBe(articles);
  });

  it('hides articles with a muted keyword in the headline or the description', () => {
    expect(filterHidden(articles, [], ['war']).map(a => a.id)).toEqual([
      'b',
      'c',
      'e',
      'f',
    ]);
  });

  it('leaves words that only contain the keyword', () => {
    const kept = filterHidden(articles, [], ['war']).map(a => a.id);
    expect(kept).toContain('b');
    expect(kept).toContain('c');
  });

  it('hides by phrase', () => {
    expect(filterHidden(articles, [], ['Royal Family']).map(a => a.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'f',
    ]);
  });

  it('hides articles from muted publishers', () => {
    expect(filterHidden(articles, ['daily noise'], []).map(a => a.id)).toEqual([
      'a',
      'b',
      'd',
      'e',
      'f',
    ]);
  });

  it('applies both kinds of mute together', () => {
    expect(
      filterHidden(articles, ['Daily Noise'], ['war', 'royal family']).map(
        a => a.id,
      ),
    ).toEqual(['b', 'f']);
  });

  it('keeps the order and the objects of what is left', () => {
    const kept = filterHidden(articles, [], ['budget']);
    expect(kept).toEqual(articles.slice(0, 5));
    expect(kept[0]).toBe(articles[0]);
  });

  it('keeps every article when no keyword matches', () => {
    expect(filterHidden(articles, [], ['cricket'])).toEqual(articles);
  });

  it('copes with an article that has no description', () => {
    const bare = [{ source: 'BBC', title: 'War ends' }];
    expect(filterHidden(bare, [], ['war'])).toEqual([]);
    expect(filterHidden(bare, [], ['undefined'])).toEqual(bare);
  });

  it('does not change the array it is given', () => {
    const copy = [...articles];
    filterHidden(articles, ['BBC'], ['war']);
    expect(articles).toEqual(copy);
  });

  it('gives an empty list for an empty list', () => {
    const none: typeof articles = [];
    expect(filterHidden(none, ['BBC'], ['war'])).toEqual([]);
    expect(filterHidden(none, [], [])).toBe(none);
  });
});

describe('readingMinutes', () => {
  const words = (count: number) =>
    Array.from({ length: count }, (_, i) => `word${i}`).join(' ');

  it('says nothing for no text', () => {
    expect(readingMinutes(null)).toBeNull();
    expect(readingMinutes(undefined)).toBeNull();
    expect(readingMinutes('')).toBeNull();
    expect(readingMinutes('   \n ')).toBeNull();
  });

  it('says nothing for an excerpt under the minimum', () => {
    expect(readingMinutes('Just a short teaser.')).toBeNull();
    expect(readingMinutes(words(119))).toBeNull();
  });

  it('gives a time from the minimum up', () => {
    expect(readingMinutes(words(120))).toBe(1);
  });

  it('never says less than one minute', () => {
    expect(readingMinutes(words(5), 1)).toBe(1);
    expect(readingMinutes('word', 1)).toBe(1);
  });

  it('rounds to the nearest minute at the usual reading speed', () => {
    expect(READING_WORDS_PER_MINUTE).toBe(230);
    expect(readingMinutes(words(230))).toBe(1);
    expect(readingMinutes(words(344))).toBe(1);
    expect(readingMinutes(words(345))).toBe(2);
    expect(readingMinutes(words(460))).toBe(2);
    expect(readingMinutes(words(574))).toBe(2);
    expect(readingMinutes(words(575))).toBe(3);
    expect(readingMinutes(words(2300))).toBe(10);
  });

  it('takes the minimum it is given', () => {
    expect(readingMinutes('one two three', 3)).toBe(1);
    expect(readingMinutes('one two three', 4)).toBeNull();
    expect(readingMinutes(words(300), 500)).toBeNull();
  });

  it('counts words, not the space between them', () => {
    const spaced = `  ${words(345).split(' ').join(' \n\t  ')}  `;
    expect(readingMinutes(spaced)).toBe(2);
  });

  it('counts Chinese and Japanese by character, two to a word', () => {
    expect(readingMinutes('日'.repeat(200))).toBeNull();
    expect(readingMinutes('日'.repeat(240))).toBe(1);
    expect(readingMinutes('日'.repeat(920))).toBe(2);
    expect(readingMinutes('日'.repeat(4600))).toBe(10);
    expect(readingMinutes('かな'.repeat(2300))).toBe(10);
  });

  it('counts Thai by character too', () => {
    expect(readingMinutes('ก'.repeat(4600))).toBe(10);
  });

  it('adds up a text in two scripts', () => {
    const mixed = `${words(230)} ${'日'.repeat(460)}`;
    expect(readingMinutes(mixed)).toBe(2);
  });
});

describe('filterByText', () => {
  const item = (
    id: string,
    title: string,
    source: string,
    description?: string,
  ) => ({ id, title, source, description });

  const articles = [
    item('a', 'Parliament passes the annual budget', 'Reuters', 'A narrow vote.'),
    item('b', 'Storm floods coastal towns', 'BBC News', 'Thousands evacuated.'),
    item('c', 'Budget airlines add routes', 'The Guardian'),
    item('d', 'Champions lift the trophy', 'Reuters', 'A late goal decided it.'),
  ];
  const notes = { d: 'Send to Sam before the budget meeting', b: 'Reuters had it first' };

  const ids = (text: string, withNotes: Record<string, string> = {}) =>
    filterByText(articles, text, withNotes).map(a => a.id);

  it('returns the list itself for an empty filter', () => {
    expect(filterByText(articles, '')).toBe(articles);
    expect(filterByText(articles, '   \n')).toBe(articles);
    expect(filterByText(articles, '', notes)).toBe(articles);
  });

  it('finds a word in the headline, whatever the case', () => {
    expect(ids('budget')).toEqual(['a', 'c']);
    expect(ids('BUDGET')).toEqual(['a', 'c']);
    expect(ids('  Budget  ')).toEqual(['a', 'c']);
  });

  it('finds a word in the publisher', () => {
    expect(ids('reuters')).toEqual(['a', 'd']);
    expect(ids('guardian')).toEqual(['c']);
  });

  it('finds a word in the description', () => {
    expect(ids('evacuated')).toEqual(['b']);
    expect(ids('goal')).toEqual(['d']);
  });

  it('finds a word in the reader’s note', () => {
    expect(ids('sam')).toEqual([]);
    expect(ids('sam', notes)).toEqual(['d']);
    expect(ids('budget', notes)).toEqual(['a', 'c', 'd']);
    expect(ids('reuters', notes)).toEqual(['a', 'b', 'd']);
  });

  it('requires every word typed', () => {
    expect(ids('budget airlines')).toEqual(['c']);
    expect(ids('budget parliament annual')).toEqual(['a']);
    expect(ids('budget storm')).toEqual([]);
  });

  it('takes the words in any order and from different fields', () => {
    expect(ids('airlines budget')).toEqual(['c']);
    expect(ids('reuters budget')).toEqual(['a']);
    expect(ids('vote reuters parliament')).toEqual(['a']);
    expect(ids('trophy sam reuters', notes)).toEqual(['d']);
  });

  it('matches the start of a word as it is typed', () => {
    expect(ids('budg')).toEqual(['a', 'c']);
    expect(ids('bud air')).toEqual(['c']);
  });

  it('gives nothing when no article matches', () => {
    expect(ids('cricket')).toEqual([]);
  });

  it('keeps the order and the objects of the list', () => {
    const found = filterByText(articles, 'reuters');
    expect(found[0]).toBe(articles[0]);
    expect(found[1]).toBe(articles[3]);
  });

  it('copes with articles that have no description or note', () => {
    expect(ids('undefined')).toEqual([]);
    expect(ids('undefined', notes)).toEqual([]);
  });
});

describe('settings: data saver and hide read', () => {
  it('are both off by default', () => {
    const state = { settings: settingsReducer(undefined, { type: '@@init' }) };
    expect(selectDataSaver(state)).toBe(false);
    expect(selectHideRead(state)).toBe(false);
  });

  it('turn on and off, each on its own', () => {
    let state = settingsReducer(undefined, setDataSaver(true));
    expect(selectDataSaver({ settings: state })).toBe(true);
    expect(selectHideRead({ settings: state })).toBe(false);

    state = settingsReducer(state, setHideRead(true));
    expect(selectDataSaver({ settings: state })).toBe(true);
    expect(selectHideRead({ settings: state })).toBe(true);

    state = settingsReducer(state, setDataSaver(false));
    expect(selectDataSaver({ settings: state })).toBe(false);
    expect(selectHideRead({ settings: state })).toBe(true);

    state = settingsReducer(state, setHideRead(false));
    expect(selectHideRead({ settings: state })).toBe(false);
  });

  it('change no other setting', () => {
    const before = settingsReducer(undefined, { type: '@@init' });
    const after = settingsReducer(
      settingsReducer(before, setDataSaver(true)),
      setHideRead(true),
    );
    expect(after).toEqual({ ...before, dataSaver: true, hideRead: true });
  });

  it('read as off from settings stored before they existed', () => {
    expect(selectDataSaver({ settings: OLD_SETTINGS })).toBe(false);
    expect(selectHideRead({ settings: OLD_SETTINGS })).toBe(false);
  });

  it('read as off for a stored value that is not true', () => {
    for (const value of [null, 'true', 1, {}]) {
      const settings = {
        ...OLD_SETTINGS,
        dataSaver: value,
        hideRead: value,
      } as unknown as SettingsState;
      expect(selectDataSaver({ settings })).toBe(false);
      expect(selectHideRead({ settings })).toBe(false);
    }
  });

  it('can be turned on in settings stored before they existed', () => {
    const state = settingsReducer(
      settingsReducer(OLD_SETTINGS, setDataSaver(true)),
      setHideRead(true),
    );
    expect(state).toEqual({ ...OLD_SETTINGS, dataSaver: true, hideRead: true });
  });
});

describe('settings: restoring from a backup', () => {
  const initial = settingsReducer(undefined, { type: '@@init' });

  it('takes the appearance and the edition of the backup', () => {
    const state = settingsReducer(
      initial,
      settingsRestored({
        darkMode: 'dark',
        textSize: 'larger',
        country: 'jp',
        language: 'ja',
      }),
    );
    expect(state).toEqual({
      ...initial,
      darkMode: 'dark',
      textSize: 'larger',
      country: 'jp',
      language: 'ja',
    });
  });

  it('ignores a country the app does not offer', () => {
    const state = settingsReducer(
      initial,
      settingsRestored({ country: 'zz', language: 'fr' }),
    );
    expect(state.country).toBe('us');
    expect(state.language).toBe('fr');
  });

  it('ignores a language the app does not offer', () => {
    const state = settingsReducer(
      initial,
      settingsRestored({ country: 'de', language: 'klingon' }),
    );
    expect(state.country).toBe('de');
    expect(state.language).toBe('en');
  });

  it('ignores country and language values of the wrong type or case', () => {
    for (const value of ['', 'US', 'usa', 7, null, {}]) {
      const state = settingsReducer(
        initial,
        settingsRestored({
          country: value as unknown as string,
          language: value as unknown as string,
        }),
      );
      expect(state.country).toBe('us');
      expect(state.language).toBe('en');
    }
  });

  it('ignores a text size the app does not offer', () => {
    const state = settingsReducer(
      initial,
      settingsRestored({ textSize: 'enormous' as unknown as 'large' }),
    );
    expect(state.textSize).toBe('default');
  });

  it('leaves alone what the backup does not hold', () => {
    let before = settingsReducer(initial, setDataSaver(true));
    before = settingsReducer(
      before,
      settingsRestored({ darkMode: 'light', textSize: 'small' }),
    );
    const state = settingsReducer(before, settingsRestored({ country: 'fr' }));
    expect(state).toEqual({ ...before, country: 'fr' });
    expect(settingsReducer(before, settingsRestored({}))).toEqual(before);
  });

  it('never touches the last position, data saver or hide read', () => {
    const before: SettingsState = {
      ...initial,
      lastCategory: 'science',
      lastScrollIndex: 12,
      dataSaver: true,
      hideRead: true,
      aiSummaries: false,
      offlineReading: false,
    };
    const state = settingsReducer(
      before,
      settingsRestored({ darkMode: 'dark', country: 'de', language: 'de' }),
    );
    expect(state.lastCategory).toBe('science');
    expect(state.lastScrollIndex).toBe(12);
    expect(state.dataSaver).toBe(true);
    expect(state.hideRead).toBe(true);
    expect(state.aiSummaries).toBe(false);
    expect(state.offlineReading).toBe(false);
  });

  it('works on settings stored before the newer fields existed', () => {
    const state = settingsReducer(
      OLD_SETTINGS,
      settingsRestored({ textSize: 'large', country: 'gb', language: 'en' }),
    );
    expect(state).toEqual({
      ...OLD_SETTINGS,
      textSize: 'large',
      country: 'gb',
      language: 'en',
    });
  });
});
