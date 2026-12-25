/**
 * Collections: named lists of saved articles, and the reader's notes.
 */
import collectionsReducer, {
  MAX_LISTS,
  MAX_LIST_NAME,
  MAX_NOTE_LENGTH,
  addToList,
  articlesOfList,
  collectionsInitialState,
  collectionsRestored,
  createList,
  deleteList,
  normalizeListName,
  removeFromList,
  renameList,
  restoreList,
  selectList,
  selectLists,
  selectNote,
  selectNotes,
  setNote,
  type CollectionsState,
} from '../src/store/slices/collectionsSlice';

const AT = '2026-02-01T09:00:00.000Z';

/** A state with the named lists, created in the order given */
function withLists(...names: string[]): CollectionsState {
  return names.reduce(
    (state, name, index) =>
      collectionsReducer(state, createList(name, `list-${index + 1}`, AT)),
    collectionsInitialState,
  );
}

const names = (state: CollectionsState) => state.lists.map(l => l.name);

describe('normalizeListName', () => {
  it('trims, collapses spaces and keeps the name within its length', () => {
    expect(normalizeListName('  Long   reads \n later ')).toBe(
      'Long reads later',
    );
    expect(normalizeListName('x'.repeat(200))).toHaveLength(MAX_LIST_NAME);
    expect(normalizeListName('   ')).toBe('');
  });

  it('does not end on a space after cutting a long name', () => {
    const name = `${'x'.repeat(MAX_LIST_NAME - 1)} tail`;
    expect(normalizeListName(name)).toBe('x'.repeat(MAX_LIST_NAME - 1));
  });
});

describe('createList', () => {
  it('starts with no lists and no notes', () => {
    expect(collectionsReducer(undefined, { type: '@@init' })).toEqual({
      lists: [],
      notes: {},
    });
  });

  it('adds an empty list with the id and time given', () => {
    const state = collectionsReducer(
      undefined,
      createList('Weekend', 'list-a', AT),
    );
    expect(state.lists).toEqual([
      { id: 'list-a', name: 'Weekend', createdAt: AT, articleIds: [] },
    ]);
  });

  it('puts the newest list first', () => {
    expect(names(withLists('One', 'Two', 'Three'))).toEqual([
      'Three',
      'Two',
      'One',
    ]);
  });

  it('tidies the name: trimmed, single-spaced, at most the longest allowed', () => {
    const state = withLists('   Long    reads  ', 'y'.repeat(150));
    expect(names(state)).toEqual(['y'.repeat(MAX_LIST_NAME), 'Long reads']);
  });

  it('refuses an empty name', () => {
    expect(withLists('', '   ', '\n\t').lists).toEqual([]);
  });

  it('refuses a name that is already used, whatever the case or spacing', () => {
    const state = withLists('Long reads', 'long READS', '  Long   reads ');
    expect(state.lists).toHaveLength(1);
    expect(state.lists[0].name).toBe('Long reads');
    expect(state.lists[0].id).toBe('list-1');
  });

  it('stops at the most lists allowed', () => {
    const many = Array.from({ length: MAX_LISTS + 5 }, (_, i) => `List ${i}`);
    const state = withLists(...many);
    expect(state.lists).toHaveLength(MAX_LISTS);
    expect(state.lists[0].name).toBe(`List ${MAX_LISTS - 1}`);
    expect(names(state)).not.toContain(`List ${MAX_LISTS}`);
  });

  it('makes up an id and a creation time when none are given', () => {
    const before = Date.now();
    const action = createList('Weekend');
    expect(action.payload.name).toBe('Weekend');
    expect(typeof action.payload.id).toBe('string');
    expect(action.payload.id.length).toBeGreaterThan(5);
    const created = Date.parse(action.payload.createdAt);
    expect(created).toBeGreaterThanOrEqual(before);
    expect(created).toBeLessThanOrEqual(Date.now());
    expect(new Date(created).toISOString()).toBe(action.payload.createdAt);
  });

  it('makes up a different id every time', () => {
    const ids = new Set(
      Array.from({ length: 200 }, () => createList('Same name').payload.id),
    );
    expect(ids.size).toBe(200);
  });

  it('makes up different ids for lists created at the same moment', () => {
    const a = createList('A', undefined, AT).payload;
    const b = createList('B', undefined, AT).payload;
    expect(a.createdAt).toBe(AT);
    expect(b.createdAt).toBe(AT);
    expect(a.id).not.toBe(b.id);
  });

  it('uses the id and time passed in', () => {
    expect(createList('Weekend', 'my-id', AT).payload).toEqual({
      id: 'my-id',
      name: 'Weekend',
      createdAt: AT,
    });
  });
});

describe('renameList', () => {
  it('renames a list, tidying the new name', () => {
    const state = collectionsReducer(
      withLists('One', 'Two'),
      renameList({ id: 'list-1', name: '  First   list ' }),
    );
    expect(names(state)).toEqual(['Two', 'First list']);
  });

  it('keeps the id, the articles and the creation time', () => {
    let state = withLists('One');
    state = collectionsReducer(
      state,
      addToList({ listId: 'list-1', articleId: 'a1' }),
    );
    state = collectionsReducer(state, renameList({ id: 'list-1', name: 'Uno' }));
    expect(state.lists[0]).toEqual({
      id: 'list-1',
      name: 'Uno',
      createdAt: AT,
      articleIds: ['a1'],
    });
  });

  it('refuses an empty name', () => {
    const before = withLists('One');
    for (const name of ['', '   ', '\n']) {
      expect(
        collectionsReducer(before, renameList({ id: 'list-1', name })),
      ).toEqual(before);
    }
  });

  it('refuses the name of another list, whatever the case', () => {
    const before = withLists('One', 'Two');
    for (const name of ['Two', 'two', ' TWO ']) {
      expect(
        collectionsReducer(before, renameList({ id: 'list-1', name })),
      ).toEqual(before);
    }
  });

  it('lets a list change the case of its own name', () => {
    const state = collectionsReducer(
      withLists('weekend'),
      renameList({ id: 'list-1', name: 'Weekend' }),
    );
    expect(names(state)).toEqual(['Weekend']);
  });

  it('cuts a new name that is too long', () => {
    const state = collectionsReducer(
      withLists('One'),
      renameList({ id: 'list-1', name: 'z'.repeat(300) }),
    );
    expect(state.lists[0].name).toHaveLength(MAX_LIST_NAME);
  });

  it('does nothing for a list that does not exist', () => {
    const before = withLists('One');
    expect(
      collectionsReducer(before, renameList({ id: 'gone', name: 'Other' })),
    ).toEqual(before);
  });
});

describe('deleteList and restoreList', () => {
  it('removes the list and leaves the others in order', () => {
    const state = collectionsReducer(
      withLists('One', 'Two', 'Three'),
      deleteList('list-2'),
    );
    expect(names(state)).toEqual(['Three', 'One']);
  });

  it('does nothing for a list that does not exist', () => {
    const before = withLists('One');
    expect(collectionsReducer(before, deleteList('gone'))).toEqual(before);
  });

  it('keeps the notes: they belong to the articles, not to the list', () => {
    let state = withLists('One');
    state = collectionsReducer(
      state,
      addToList({ listId: 'list-1', articleId: 'a1' }),
    );
    state = collectionsReducer(
      state,
      setNote({ articleId: 'a1', text: 'Read twice' }),
    );
    state = collectionsReducer(state, deleteList('list-1'));
    expect(state.notes).toEqual({ a1: 'Read twice' });
  });

  it('puts a deleted list back where it was, with its articles', () => {
    let before = withLists('One', 'Two', 'Three');
    before = collectionsReducer(
      before,
      addToList({ listId: 'list-2', articleId: 'a1' }),
    );
    const index = before.lists.findIndex(l => l.id === 'list-2');
    const list = before.lists[index];

    const deleted = collectionsReducer(before, deleteList('list-2'));
    const restored = collectionsReducer(deleted, restoreList({ list, index }));

    expect(restored).toEqual(before);
  });

  it('restores at the start and at the end', () => {
    const before = withLists('One', 'Two', 'Three');
    for (const index of [0, 2]) {
      const list = before.lists[index];
      const deleted = collectionsReducer(before, deleteList(list.id));
      expect(
        collectionsReducer(deleted, restoreList({ list, index })),
      ).toEqual(before);
    }
  });

  it('keeps an index outside the lists within them', () => {
    const before = withLists('One', 'Two');
    const extra = {
      id: 'list-x',
      name: 'Extra',
      createdAt: AT,
      articleIds: ['a1'],
    };
    expect(
      names(
        collectionsReducer(before, restoreList({ list: extra, index: 99 })),
      ),
    ).toEqual(['Two', 'One', 'Extra']);
    expect(
      names(
        collectionsReducer(before, restoreList({ list: extra, index: -3 })),
      ),
    ).toEqual(['Extra', 'Two', 'One']);
  });

  it('does not restore a list that is already there', () => {
    const before = withLists('One', 'Two');
    const state = collectionsReducer(
      before,
      restoreList({ list: before.lists[0], index: 1 }),
    );
    expect(state).toEqual(before);
  });
});

describe('addToList and removeFromList', () => {
  const add = (state: CollectionsState, listId: string, articleId: string) =>
    collectionsReducer(state, addToList({ listId, articleId }));

  it('puts the newest addition first', () => {
    let state = withLists('One');
    state = add(state, 'list-1', 'a1');
    state = add(state, 'list-1', 'a2');
    state = add(state, 'list-1', 'a3');
    expect(state.lists[0].articleIds).toEqual(['a3', 'a2', 'a1']);
  });

  it('does not add an article twice, and leaves its place alone', () => {
    let state = withLists('One');
    state = add(state, 'list-1', 'a1');
    state = add(state, 'list-1', 'a2');
    state = add(state, 'list-1', 'a1');
    expect(state.lists[0].articleIds).toEqual(['a2', 'a1']);
  });

  it('lets one article be in several lists', () => {
    let state = withLists('One', 'Two');
    state = add(state, 'list-1', 'a1');
    state = add(state, 'list-2', 'a1');
    expect(selectList({ collections: state }, 'list-1')?.articleIds).toEqual([
      'a1',
    ]);
    expect(selectList({ collections: state }, 'list-2')?.articleIds).toEqual([
      'a1',
    ]);
  });

  it('does nothing for a list that does not exist', () => {
    const before = withLists('One');
    expect(add(before, 'gone', 'a1')).toEqual(before);
    expect(
      collectionsReducer(
        before,
        removeFromList({ listId: 'gone', articleId: 'a1' }),
      ),
    ).toEqual(before);
  });

  it('removes an article from one list only, keeping the order of the rest', () => {
    let state = withLists('One', 'Two');
    for (const id of ['a1', 'a2', 'a3']) {
      state = add(state, 'list-1', id);
      state = add(state, 'list-2', id);
    }
    state = collectionsReducer(
      state,
      removeFromList({ listId: 'list-1', articleId: 'a2' }),
    );
    expect(selectList({ collections: state }, 'list-1')?.articleIds).toEqual([
      'a3',
      'a1',
    ]);
    expect(selectList({ collections: state }, 'list-2')?.articleIds).toEqual([
      'a3',
      'a2',
      'a1',
    ]);
  });

  it('does nothing when the article is not in the list', () => {
    const before = add(withLists('One'), 'list-1', 'a1');
    expect(
      collectionsReducer(
        before,
        removeFromList({ listId: 'list-1', articleId: 'other' }),
      ),
    ).toEqual(before);
  });

  it('adds a removed article back as the newest', () => {
    let state = withLists('One');
    state = add(state, 'list-1', 'a1');
    state = add(state, 'list-1', 'a2');
    state = collectionsReducer(
      state,
      removeFromList({ listId: 'list-1', articleId: 'a1' }),
    );
    state = add(state, 'list-1', 'a1');
    expect(state.lists[0].articleIds).toEqual(['a1', 'a2']);
  });
});

describe('setNote', () => {
  const note = (state: CollectionsState, articleId: string, text: string) =>
    collectionsReducer(state, setNote({ articleId, text }));

  it('keeps a note for an article and replaces it when written again', () => {
    let state = note(collectionsInitialState, 'a1', 'First thought');
    expect(state.notes).toEqual({ a1: 'First thought' });
    state = note(state, 'a1', 'Second thought');
    state = note(state, 'a2', 'Another');
    expect(state.notes).toEqual({ a1: 'Second thought', a2: 'Another' });
  });

  it('keeps line breaks', () => {
    const state = note(collectionsInitialState, 'a1', 'line one\nline two');
    expect(state.notes.a1).toBe('line one\nline two');
  });

  it('cuts a note to the longest allowed', () => {
    const state = note(
      collectionsInitialState,
      'a1',
      'n'.repeat(MAX_NOTE_LENGTH + 500),
    );
    expect(state.notes.a1).toHaveLength(MAX_NOTE_LENGTH);
  });

  it('keeps a note of exactly the longest length whole', () => {
    const text = 'n'.repeat(MAX_NOTE_LENGTH);
    expect(note(collectionsInitialState, 'a1', text).notes.a1).toBe(text);
  });

  it('deletes the note when the text is empty or only spaces', () => {
    for (const empty of ['', '   ', '\n\t ']) {
      const state = note(
        note(collectionsInitialState, 'a1', 'Something'),
        'a1',
        empty,
      );
      expect(state.notes).toEqual({});
      expect('a1' in state.notes).toBe(false);
    }
  });

  it('does nothing when asked to delete a note that is not there', () => {
    expect(note(collectionsInitialState, 'a1', '').notes).toEqual({});
  });

  it('does not need the article to be in a list', () => {
    const state = note(withLists('One'), 'unlisted', 'Still noted');
    expect(selectNote({ collections: state }, 'unlisted')).toBe('Still noted');
  });
});

describe('collectionsRestored', () => {
  it('replaces the lists and notes with those of a backup', () => {
    const backup: CollectionsState = {
      lists: [{ id: 'b1', name: 'Backup', createdAt: AT, articleIds: ['x'] }],
      notes: { x: 'From the backup' },
    };
    let state = withLists('One', 'Two');
    state = collectionsReducer(state, setNote({ articleId: 'a', text: 'Mine' }));
    expect(collectionsReducer(state, collectionsRestored(backup))).toEqual(
      backup,
    );
  });
});

describe('selectors', () => {
  const state = (() => {
    let s = withLists('One', 'Two');
    s = collectionsReducer(s, addToList({ listId: 'list-1', articleId: 'a1' }));
    s = collectionsReducer(s, setNote({ articleId: 'a1', text: 'Noted' }));
    return { collections: s };
  })();

  it('read the lists, one list, the notes and one note', () => {
    expect(selectLists(state).map(l => l.id)).toEqual(['list-2', 'list-1']);
    expect(selectList(state, 'list-1')?.name).toBe('One');
    expect(selectList(state, 'nope')).toBeUndefined();
    expect(selectNotes(state)).toEqual({ a1: 'Noted' });
    expect(selectNote(state, 'a1')).toBe('Noted');
    expect(selectNote(state, 'a2')).toBe('');
  });

  it('fall back when the slice is missing from a store saved before it existed', () => {
    const old = {};
    expect(selectLists(old)).toEqual([]);
    expect(selectNotes(old)).toEqual({});
    expect(selectNote(old, 'a1')).toBe('');
    expect(selectList(old, 'list-1')).toBeUndefined();
  });

  it('fall back when the slice is there but incomplete', () => {
    const partial = { collections: {} };
    expect(selectLists(partial)).toEqual([]);
    expect(selectNotes(partial)).toEqual({});
    expect(selectNote(partial, 'a1')).toBe('');
    expect(selectList(partial, 'list-1')).toBeUndefined();
    expect(selectNote({ collections: { lists: [] } }, 'a1')).toBe('');
  });

  it('give the same empty values every time, so nothing re-renders', () => {
    expect(selectLists({})).toBe(selectLists({ collections: {} }));
    expect(selectNotes({})).toBe(selectNotes({ collections: {} }));
  });
});

describe('articlesOfList', () => {
  const saved = [
    { id: 'a1', title: 'One' },
    { id: 'a2', title: 'Two' },
    { id: 'a3', title: 'Three' },
  ];
  const list = (articleIds: string[]) => ({
    id: 'l',
    name: 'L',
    createdAt: AT,
    articleIds,
  });

  it('gives the saved articles in the order of the list, not of the bookmarks', () => {
    expect(
      articlesOfList(list(['a3', 'a1', 'a2']), saved).map(a => a.id),
    ).toEqual(['a3', 'a1', 'a2']);
  });

  it('skips ids that are no longer saved', () => {
    expect(
      articlesOfList(list(['gone', 'a2', 'also-gone', 'a1']), saved).map(
        a => a.id,
      ),
    ).toEqual(['a2', 'a1']);
  });

  it('brings an article back when it is saved again', () => {
    const l = list(['a1', 'a2']);
    expect(articlesOfList(l, [saved[0]]).map(a => a.id)).toEqual(['a1']);
    expect(articlesOfList(l, saved).map(a => a.id)).toEqual(['a1', 'a2']);
  });

  it('returns the saved objects themselves', () => {
    expect(articlesOfList(list(['a2']), saved)[0]).toBe(saved[1]);
  });

  it('gives nothing for a missing list, an empty list or no bookmarks', () => {
    expect(articlesOfList(undefined, saved)).toEqual([]);
    expect(articlesOfList(list([]), saved)).toEqual([]);
    expect(articlesOfList(list(['a1']), [])).toEqual([]);
  });
});
