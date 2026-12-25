/**
 * ListenController - plays a queue of articles through a speech engine.
 *
 * It owns the listening state: which article of the queue is being read,
 * which chunk of it, and whether it is playing or paused. The engine only
 * speaks one chunk and says when it ended; everything else is here, so it
 * behaves the same on every platform and can be tested without one.
 *
 * Nothing starts by itself: play() is only ever called from a press.
 */
import type { SpeechEngine } from '../speech/speechEngine';

export interface ListenItem {
  /** Article id */
  id: string;
  title: string;
  source: string;
  /** What is read, in order (see buildSpokenChunks) */
  chunks: string[];
  /** BCP 47 language of the text */
  lang: string;
}

export type ListenStatus = 'idle' | 'playing' | 'paused';

export interface ListenSnapshot {
  status: ListenStatus;
  /** The queue without its text: what the UI shows */
  queue: { id: string; title: string; source: string }[];
  /** Position in the queue (0 when idle) */
  index: number;
  /** True when the last session ended because speech failed */
  failed: boolean;
}

const IDLE: ListenSnapshot = {
  status: 'idle',
  queue: [],
  index: 0,
  failed: false,
};

type Listener = (snapshot: ListenSnapshot) => void;

export class ListenController {
  private items: ListenItem[] = [];
  private index = 0;
  private chunk = 0;
  private status: ListenStatus = 'idle';
  private failed = false;
  /** Bumped whenever what is being spoken changes; stale callbacks check it */
  private turn = 0;
  private listeners = new Set<Listener>();

  constructor(private readonly engine: SpeechEngine) {}

  isAvailable(): boolean {
    return this.engine.isAvailable();
  }

  getSnapshot(): ListenSnapshot {
    if (this.status === 'idle') {
      return { ...IDLE, failed: this.failed };
    }
    return {
      status: this.status,
      queue: this.items.map(({ id, title, source }) => ({ id, title, source })),
      index: this.index,
      failed: false,
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Start reading a queue from one of its items; replaces any session */
  play(items: ListenItem[], startIndex = 0): void {
    const playable = items.filter(item => item.chunks.length > 0);
    if (playable.length === 0 || !this.engine.isAvailable()) {
      return;
    }
    const startId = items[startIndex]?.id;
    const start = Math.max(
      0,
      playable.findIndex(item => item.id === startId),
    );
    this.engine.stop();
    this.items = playable;
    this.index = start;
    this.chunk = 0;
    this.status = 'playing';
    this.failed = false;
    this.speakCurrent();
    this.emit();
  }

  pause(): void {
    if (this.status !== 'playing') {
      return;
    }
    this.turn++;
    this.engine.stop();
    this.status = 'paused';
    this.emit();
  }

  /** Continue from the start of the chunk that was interrupted */
  resume(): void {
    if (this.status !== 'paused') {
      return;
    }
    this.status = 'playing';
    this.speakCurrent();
    this.emit();
  }

  stop(): void {
    if (this.status === 'idle' && !this.failed) {
      return;
    }
    this.reset(false);
  }

  /** Skip to the next article; at the end of the queue, stop */
  next(): void {
    this.move(1);
  }

  /** Back to the start of this article, or to the one before it */
  previous(): void {
    if (this.status === 'idle') {
      return;
    }
    if (this.chunk > 1 || this.index === 0) {
      this.move(0);
    } else {
      this.move(-1);
    }
  }

  private move(step: number): void {
    if (this.status === 'idle') {
      return;
    }
    const target = this.index + step;
    if (target >= this.items.length) {
      this.reset(false);
      return;
    }
    this.turn++;
    this.engine.stop();
    this.index = Math.max(0, target);
    this.chunk = 0;
    if (this.status === 'playing') {
      this.speakCurrent();
    }
    this.emit();
  }

  private reset(failed: boolean): void {
    this.turn++;
    this.engine.stop();
    this.items = [];
    this.index = 0;
    this.chunk = 0;
    this.status = 'idle';
    this.failed = failed;
    this.emit();
  }

  private speakCurrent(): void {
    const item = this.items[this.index];
    const text = item?.chunks[this.chunk];
    if (!item || text === undefined) {
      this.reset(false);
      return;
    }
    const turn = ++this.turn;
    this.engine.speak(text, {
      lang: item.lang,
      onDone: () => {
        if (turn !== this.turn || this.status !== 'playing') {
          return;
        }
        this.advance();
      },
      onError: () => {
        if (turn !== this.turn) {
          return;
        }
        this.reset(true);
      },
    });
  }

  private advance(): void {
    const item = this.items[this.index];
    if (item && this.chunk + 1 < item.chunks.length) {
      this.chunk++;
      this.speakCurrent();
      return;
    }
    if (this.index + 1 < this.items.length) {
      this.index++;
      this.chunk = 0;
      this.speakCurrent();
      this.emit();
      return;
    }
    this.reset(false);
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    this.listeners.forEach(listener => listener(snapshot));
  }
}
