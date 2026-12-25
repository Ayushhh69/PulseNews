import {
  MAX_CHUNK_CHARS,
  buildSpokenChunks,
  splitIntoChunks,
} from '../src/services/listen/chunks';
import {
  ListenController,
  type ListenItem,
  type ListenSnapshot,
} from '../src/services/listen/ListenController';
import {
  NATIVE_SPEECH_EVENT,
  createNativeSpeechEngine,
  createSpeechEngine,
  createWebSpeechEngine,
  noopSpeechEngine,
  type SpeakOptions,
  type SpeechEngine,
} from '../src/services/speech/speechEngine';
import listenReducer, {
  listenChanged,
  selectIsListeningTo,
  selectListenCurrent,
} from '../src/store/slices/listenSlice';
import { MAX_QUEUE, toListenItem } from '../src/hooks/useListen';

/** An engine that speaks nothing and ends a chunk when the test says so */
function fakeEngine(available = true) {
  const spoken: { text: string; lang: string }[] = [];
  let active: SpeakOptions | null = null;
  let stops = 0;
  const engine: SpeechEngine = {
    isAvailable: () => available,
    speak(text, options) {
      spoken.push({ text, lang: options.lang });
      active = options;
    },
    stop() {
      stops++;
      active = null;
    },
  };
  return {
    engine,
    spoken,
    texts: () => spoken.map(s => s.text),
    stops: () => stops,
    /** The chunk being spoken ends */
    finish() {
      const options = active;
      active = null;
      options?.onDone();
    },
    fail() {
      const options = active;
      active = null;
      options?.onError();
    },
    speaking: () => active !== null,
  };
}

const item = (id: string, chunks: string[], lang = 'en-US'): ListenItem => ({
  id,
  title: `Title ${id}`,
  source: 'Example Times',
  chunks,
  lang,
});

describe('splitIntoChunks', () => {
  it('returns nothing for empty text', () => {
    expect(splitIntoChunks('')).toEqual([]);
    expect(splitIntoChunks('  \n ')).toEqual([]);
  });

  it('keeps short text whole', () => {
    expect(splitIntoChunks('One sentence. And another one.')).toEqual([
      'One sentence. And another one.',
    ]);
  });

  it('cuts at sentence ends and loses no words', () => {
    const text = Array.from(
      { length: 30 },
      (_, i) => `Sentence number ${i} says something of moderate length here.`,
    ).join(' ');
    const chunks = splitIntoChunks(text);
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
      expect(chunk.endsWith('.')).toBe(true);
    }
    expect(chunks.join(' ')).toBe(text);
  });

  it('breaks an over-long sentence at commas or spaces', () => {
    const long = `${'a very long clause, '.repeat(30)}the end.`;
    const chunks = splitIntoChunks(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    }
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(long);
  });

  it('handles text with no spaces or Latin punctuation', () => {
    const japanese = '日本銀行は金利を据え置いた。'.repeat(40);
    const chunks = splitIntoChunks(japanese);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    }
    // Sentences are joined with a space, which speech ignores
    expect(chunks.join('').replace(/ /g, '')).toBe(japanese);

    const unbroken = '字'.repeat(700);
    const cut = splitIntoChunks(unbroken);
    expect(cut.every(chunk => chunk.length <= MAX_CHUNK_CHARS)).toBe(true);
    expect(cut.join('')).toBe(unbroken);
  });

  it('keeps closing quotes with their sentence', () => {
    expect(splitIntoChunks('He said "stop." Then he left.', 20)).toEqual([
      'He said "stop."',
      'Then he left.',
    ]);
  });
});

describe('buildSpokenChunks', () => {
  const article = {
    title: 'Central bank holds rates',
    source: 'Example Times',
    description: 'The bank held its key rate on Thursday.',
    content:
      'The bank held its key rate on Thursday. Markets rose… [+2314 chars]',
  };

  it('reads the headline, the publisher, then the text', () => {
    expect(buildSpokenChunks(article)).toEqual([
      'Central bank holds rates.',
      'From Example Times.',
      'The bank held its key rate on Thursday. Markets rose',
    ]);
  });

  it('prefers the full text of a saved article', () => {
    const chunks = buildSpokenChunks(article, 'Full text here.\n\nSecond paragraph.');
    expect(chunks.slice(2)).toEqual(['Full text here. Second paragraph.']);
  });

  it('joins a description and content that differ, and copes with neither', () => {
    expect(
      buildSpokenChunks({ ...article, description: 'A standfirst.' })[2],
    ).toBe('A standfirst. The bank held its key rate on Thursday. Markets rose');
    expect(
      buildSpokenChunks({ title: 'Only a headline?', source: '', description: '', content: '' }),
    ).toEqual(['Only a headline?']);
  });
});

describe('ListenController', () => {
  function setup(available = true) {
    const fake = fakeEngine(available);
    const controller = new ListenController(fake.engine);
    const seen: ListenSnapshot[] = [];
    controller.subscribe(snapshot => seen.push(snapshot));
    return { fake, controller, seen };
  }

  it('is idle until play is called', () => {
    const { controller, fake } = setup();
    expect(controller.getSnapshot()).toEqual({
      status: 'idle',
      queue: [],
      index: 0,
      failed: false,
    });
    expect(fake.spoken).toEqual([]);
  });

  it('reads the chunks of an article in order, then stops', () => {
    const { controller, fake, seen } = setup();
    controller.play([item('a', ['one', 'two', 'three'], 'fr-FR')]);
    expect(controller.getSnapshot().status).toBe('playing');
    expect(fake.spoken).toEqual([{ text: 'one', lang: 'fr-FR' }]);
    fake.finish();
    fake.finish();
    expect(fake.texts()).toEqual(['one', 'two', 'three']);
    fake.finish();
    expect(controller.getSnapshot().status).toBe('idle');
    expect(seen[seen.length - 1]).toMatchObject({ status: 'idle', failed: false });
  });

  it('moves through a queue and reports the position', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1']), item('b', ['b1', 'b2']), item('c', ['c1'])]);
    expect(controller.getSnapshot()).toMatchObject({
      index: 0,
      queue: [
        { id: 'a', title: 'Title a', source: 'Example Times' },
        { id: 'b', title: 'Title b', source: 'Example Times' },
        { id: 'c', title: 'Title c', source: 'Example Times' },
      ],
    });
    fake.finish();
    expect(controller.getSnapshot().index).toBe(1);
    fake.finish();
    fake.finish();
    expect(controller.getSnapshot().index).toBe(2);
    fake.finish();
    expect(controller.getSnapshot().status).toBe('idle');
    expect(fake.texts()).toEqual(['a1', 'b1', 'b2', 'c1']);
  });

  it('pauses, and resumes from the start of the interrupted chunk', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['one', 'two', 'three'])]);
    fake.finish(); // now speaking "two"
    controller.pause();
    expect(controller.getSnapshot().status).toBe('paused');
    expect(fake.speaking()).toBe(false);
    controller.resume();
    expect(controller.getSnapshot().status).toBe('playing');
    expect(fake.texts()).toEqual(['one', 'two', 'two']);
    fake.finish();
    expect(fake.texts()).toEqual(['one', 'two', 'two', 'three']);
  });

  it('ignores the end of a chunk that was cut off', () => {
    const fake = fakeEngine();
    // An engine that (wrongly) still reports the stopped chunk as done
    let late: SpeakOptions | null = null;
    const leaky: SpeechEngine = {
      ...fake.engine,
      speak(text, options) {
        late = options;
        fake.engine.speak(text, options);
      },
    };
    const controller = new ListenController(leaky);
    controller.play([item('a', ['one', 'two'])]);
    const first = late!;
    controller.pause();
    first.onDone();
    expect(controller.getSnapshot().status).toBe('paused');
    expect(fake.texts()).toEqual(['one']);
    controller.stop();
    first.onDone();
    first.onError();
    expect(controller.getSnapshot()).toMatchObject({ status: 'idle', failed: false });
  });

  it('stops on request and forgets the queue', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['one', 'two']), item('b', ['b1'])]);
    controller.stop();
    expect(controller.getSnapshot()).toEqual({
      status: 'idle',
      queue: [],
      index: 0,
      failed: false,
    });
    expect(fake.speaking()).toBe(false);
    controller.resume();
    controller.next();
    expect(fake.texts()).toEqual(['one']);
  });

  it('skips to the next article, and stops after the last', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1', 'a2']), item('b', ['b1'])]);
    controller.next();
    expect(controller.getSnapshot().index).toBe(1);
    expect(fake.texts()).toEqual(['a1', 'b1']);
    controller.next();
    expect(controller.getSnapshot().status).toBe('idle');
  });

  it('skips while paused without starting to speak', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1']), item('b', ['b1'])]);
    controller.pause();
    controller.next();
    expect(controller.getSnapshot()).toMatchObject({ status: 'paused', index: 1 });
    expect(fake.texts()).toEqual(['a1']);
    controller.resume();
    expect(fake.texts()).toEqual(['a1', 'b1']);
  });

  it('goes back to the start of the article, or to the one before', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1']), item('b', ['b1', 'b2', 'b3'])]);
    fake.finish(); // b1
    controller.previous(); // early in b: back to a
    expect(controller.getSnapshot().index).toBe(0);
    fake.finish(); // b1
    fake.finish(); // b2
    fake.finish(); // b3
    controller.previous(); // deep in b: restart b
    expect(controller.getSnapshot().index).toBe(1);
    expect(fake.texts()).toEqual(['a1', 'b1', 'a1', 'b1', 'b2', 'b3', 'b1']);
  });

  it('starts a queue at the requested article and leaves out empty ones', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1']), item('empty', []), item('c', ['c1'])], 2);
    expect(controller.getSnapshot()).toMatchObject({ index: 1 });
    expect(controller.getSnapshot().queue.map(q => q.id)).toEqual(['a', 'c']);
    expect(fake.texts()).toEqual(['c1']);
  });

  it('replaces the session when play is called again', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1', 'a2'])]);
    controller.play([item('b', ['b1'])]);
    expect(controller.getSnapshot().queue.map(q => q.id)).toEqual(['b']);
    fake.finish();
    expect(controller.getSnapshot().status).toBe('idle');
    expect(fake.texts()).toEqual(['a1', 'b1']);
  });

  it('ends the session and says so when speech fails', () => {
    const { controller, fake } = setup();
    controller.play([item('a', ['a1', 'a2'])]);
    fake.fail();
    expect(controller.getSnapshot()).toMatchObject({ status: 'idle', failed: true });
    controller.stop(); // dismisses the note
    expect(controller.getSnapshot().failed).toBe(false);
  });

  it('does nothing where speech is unavailable or there is nothing to read', () => {
    const none = setup(false);
    expect(none.controller.isAvailable()).toBe(false);
    none.controller.play([item('a', ['a1'])]);
    expect(none.controller.getSnapshot().status).toBe('idle');
    expect(none.fake.spoken).toEqual([]);

    const empty = setup();
    empty.controller.play([item('a', [])]);
    empty.controller.play([]);
    expect(empty.controller.getSnapshot().status).toBe('idle');
  });

  it('stops notifying a listener that unsubscribed', () => {
    const fake = fakeEngine();
    const controller = new ListenController(fake.engine);
    const listener = jest.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.play([item('a', ['a1'])]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    controller.stop();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('speech engines', () => {
  it('the no-op engine is unavailable and fails politely', () => {
    const onError = jest.fn();
    const onDone = jest.fn();
    expect(noopSpeechEngine.isAvailable()).toBe(false);
    noopSpeechEngine.speak('x', { lang: 'en-US', onDone, onError });
    noopSpeechEngine.stop();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('falls back to the no-op engine where there is no speech (Jest)', () => {
    expect(createSpeechEngine().isAvailable()).toBe(false);
  });

  describe('web', () => {
    function host() {
      const utterances: any[] = [];
      const synth = {
        speak: jest.fn((u: any) => utterances.push(u)),
        cancel: jest.fn(),
      };
      class Utterance {
        lang = '';
        rate = 0;
        onend: any = null;
        onerror: any = null;
        constructor(public text: string) {}
      }
      return {
        utterances,
        synth,
        host: { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance as any },
      };
    }

    it('is unavailable without speechSynthesis', () => {
      const engine = createWebSpeechEngine({});
      const onError = jest.fn();
      expect(engine.isAvailable()).toBe(false);
      engine.speak('x', { lang: 'en-US', onDone: jest.fn(), onError });
      expect(onError).toHaveBeenCalled();
      expect(() => engine.stop()).not.toThrow();
    });

    it('speaks an utterance in the given language and reports its end', () => {
      const h = host();
      const engine = createWebSpeechEngine(h.host);
      const onDone = jest.fn();
      engine.speak('Bonjour.', { lang: 'fr-FR', onDone, onError: jest.fn() });
      expect(h.utterances[0]).toMatchObject({ text: 'Bonjour.', lang: 'fr-FR', rate: 1 });
      h.utterances[0].onend();
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('reports nothing for an utterance that was stopped or replaced', () => {
      const h = host();
      const engine = createWebSpeechEngine(h.host);
      const first = { lang: 'en-US', onDone: jest.fn(), onError: jest.fn() };
      const second = { lang: 'en-US', onDone: jest.fn(), onError: jest.fn() };
      engine.speak('one', first);
      engine.speak('two', second);
      // Browsers fire "interrupted"/"canceled" errors for a cut-off utterance
      h.utterances[0].onerror({ error: 'interrupted' });
      h.utterances[0].onend();
      expect(first.onDone).not.toHaveBeenCalled();
      expect(first.onError).not.toHaveBeenCalled();
      engine.stop();
      h.utterances[1].onerror({ error: 'canceled' });
      expect(second.onError).not.toHaveBeenCalled();
      expect(h.synth.cancel).toHaveBeenCalled();
    });

    it('reports an error when the browser refuses to speak', () => {
      const h = host();
      h.synth.speak.mockImplementation(() => {
        throw new Error('not allowed');
      });
      const onError = jest.fn();
      createWebSpeechEngine(h.host).speak('x', {
        lang: 'en-US',
        onDone: jest.fn(),
        onError,
      });
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  describe('native', () => {
    function native() {
      const module = { speak: jest.fn(), stop: jest.fn() };
      let handler: (event: any) => void = () => {};
      const events = {
        addListener: jest.fn((_name: string, h: (event: any) => void) => {
          handler = h;
        }),
      };
      return { module, events, emit: (event: any) => handler(event) };
    }

    it('passes text, language and an id to the module and matches the event', () => {
      const n = native();
      const engine = createNativeSpeechEngine(n.module, n.events);
      const onDone = jest.fn();
      engine.speak('Hello.', { lang: 'en-GB', onDone, onError: jest.fn() });
      expect(n.events.addListener).toHaveBeenCalledWith(
        NATIVE_SPEECH_EVENT,
        expect.any(Function),
      );
      const [text, lang, id] = n.module.speak.mock.calls[0];
      expect([text, lang]).toEqual(['Hello.', 'en-GB']);
      n.emit({ id: 'someone-else', type: 'done' });
      expect(onDone).not.toHaveBeenCalled();
      n.emit({ id, type: 'done' });
      n.emit({ id, type: 'done' });
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('reports errors, and nothing after stop', () => {
      const n = native();
      const engine = createNativeSpeechEngine(n.module, n.events);
      const first = { lang: 'en-US', onDone: jest.fn(), onError: jest.fn() };
      engine.speak('one', first);
      n.emit({ id: n.module.speak.mock.calls[0][2], type: 'error' });
      expect(first.onError).toHaveBeenCalledTimes(1);

      const second = { lang: 'en-US', onDone: jest.fn(), onError: jest.fn() };
      engine.speak('two', second);
      engine.stop();
      n.emit({ id: n.module.speak.mock.calls[1][2], type: 'done' });
      expect(second.onDone).not.toHaveBeenCalled();
      expect(n.module.stop).toHaveBeenCalledTimes(1);
      // One subscription, however many chunks
      expect(n.events.addListener).toHaveBeenCalledTimes(1);
    });

    it('reports an error when the module throws', () => {
      const n = native();
      n.module.speak.mockImplementation(() => {
        throw new Error('dead');
      });
      const onError = jest.fn();
      createNativeSpeechEngine(n.module, n.events).speak('x', {
        lang: 'en-US',
        onDone: jest.fn(),
        onError,
      });
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });
});

describe('listen slice and queue items', () => {
  const playing: ListenSnapshot = {
    status: 'playing',
    queue: [
      { id: 'a', title: 'A', source: 'S' },
      { id: 'b', title: 'B', source: 'S' },
    ],
    index: 1,
    failed: false,
  };

  it('mirrors the controller and names the current article', () => {
    const idle = listenReducer(undefined, { type: '@@init' });
    expect(selectListenCurrent({ listen: idle })).toBeNull();
    const state = listenReducer(idle, listenChanged(playing));
    expect(selectListenCurrent({ listen: state })).toEqual({
      id: 'b',
      title: 'B',
      source: 'S',
    });
    expect(selectIsListeningTo({ listen: state }, 'b')).toBe(true);
    expect(selectIsListeningTo({ listen: state }, 'a')).toBe(false);
  });

  it('builds a queue item from an article', () => {
    const built = toListenItem(
      {
        id: 'x',
        title: 'Headline',
        description: 'A description of the story.',
        content: '',
        url: 'https://news.example.com/x',
        imageUrl: null,
        source: 'Example Times',
        author: null,
        publishedAt: '2026-12-01T00:00:00Z',
        category: 'general',
        apiSource: 'gnews',
      },
      'de-DE',
    );
    expect(built).toEqual({
      id: 'x',
      title: 'Headline',
      source: 'Example Times',
      lang: 'de-DE',
      chunks: ['Headline.', 'From Example Times.', 'A description of the story.'],
    });
    expect(MAX_QUEUE).toBeGreaterThan(1);
  });
});
