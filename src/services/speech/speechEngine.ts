/**
 * Speech engines: one small interface over the platform's text-to-speech.
 *
 * - Web:     the browser's Web Speech API (speechSynthesis).
 * - Android: the PulseSpeech native module, a thin wrapper over Android's
 *            own TextToSpeech (android/.../PulseSpeechModule.kt).
 * - Anywhere speech is missing (iOS in this project, a browser without
 *   speechSynthesis, Jest): a no-op engine whose isAvailable() is false,
 *   so the Listen controls are simply not shown.
 *
 * An engine speaks one short chunk at a time and reports when it ends.
 * Pausing is done by the controller (stop, then speak the chunk again), so
 * engines need no pause of their own; platform pause support is uneven.
 */
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export interface SpeakOptions {
  /** BCP 47 tag, e.g. "en-US" */
  lang: string;
  /** The chunk was spoken to its end */
  onDone: () => void;
  /** The chunk could not be spoken */
  onError: () => void;
}

export interface SpeechEngine {
  isAvailable(): boolean;
  /** Speak one chunk; any chunk still being spoken is cut off first */
  speak(text: string, options: SpeakOptions): void;
  /** Stop speaking; no callback of the stopped chunk fires afterwards */
  stop(): void;
}

export const noopSpeechEngine: SpeechEngine = {
  isAvailable: () => false,
  speak: (_text, options) => options.onError(),
  stop: () => {},
};

// ─── Web ────────────────────────────────────────────────────────

interface WebUtterance {
  lang: string;
  rate: number;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

interface WebSpeechHost {
  speechSynthesis?: {
    speak(utterance: WebUtterance): void;
    cancel(): void;
  };
  SpeechSynthesisUtterance?: new (text: string) => WebUtterance;
}

export function createWebSpeechEngine(host: WebSpeechHost): SpeechEngine {
  // Callbacks of an utterance that was replaced or stopped are ignored
  let current = 0;
  // Held so the browser cannot collect the utterance mid-speech (a known
  // cause of onend never firing)
  const held: { utterance: WebUtterance | null } = { utterance: null };

  const available = () =>
    typeof host.speechSynthesis?.speak === 'function' &&
    typeof host.SpeechSynthesisUtterance === 'function';

  return {
    isAvailable: available,
    speak(text, options) {
      if (!available()) {
        options.onError();
        return;
      }
      const id = ++current;
      const utterance = new host.SpeechSynthesisUtterance!(text);
      utterance.lang = options.lang;
      utterance.rate = 1;
      utterance.onend = () => {
        if (id === current) {
          held.utterance = null;
          options.onDone();
        }
      };
      utterance.onerror = () => {
        if (id === current) {
          held.utterance = null;
          options.onError();
        }
      };
      held.utterance = utterance;
      try {
        host.speechSynthesis!.cancel();
        host.speechSynthesis!.speak(utterance);
      } catch {
        if (id === current) {
          held.utterance = null;
          options.onError();
        }
      }
    },
    stop() {
      current++;
      held.utterance = null;
      try {
        host.speechSynthesis?.cancel();
      } catch {
        /* nothing to stop */
      }
    },
  };
}

// ─── Android ────────────────────────────────────────────────────

interface NativeSpeechModule {
  speak(text: string, lang: string, utteranceId: string): void;
  stop(): void;
}

interface NativeSpeechEvent {
  id?: string;
  type?: 'done' | 'error';
}

/** The event PulseSpeechModule.kt emits when a chunk ends or fails */
export const NATIVE_SPEECH_EVENT = 'PulseSpeechEvent';

export function createNativeSpeechEngine(
  module: NativeSpeechModule,
  events: {
    addListener(
      name: string,
      handler: (event: NativeSpeechEvent) => void,
    ): unknown;
  },
): SpeechEngine {
  let counter = 0;
  let current: { id: string; options: SpeakOptions } | null = null;
  let listening = false;

  const listen = () => {
    if (listening) {
      return;
    }
    listening = true;
    events.addListener(NATIVE_SPEECH_EVENT, event => {
      if (!current || event?.id !== current.id) {
        return;
      }
      const { options } = current;
      current = null;
      if (event.type === 'done') {
        options.onDone();
      } else {
        options.onError();
      }
    });
  };

  return {
    isAvailable: () => true,
    speak(text, options) {
      listen();
      const id = `pulse-${++counter}`;
      current = { id, options };
      try {
        module.speak(text, options.lang, id);
      } catch {
        current = null;
        options.onError();
      }
    },
    stop() {
      current = null;
      try {
        module.stop();
      } catch {
        /* nothing to stop */
      }
    },
  };
}

// ─── Selection ──────────────────────────────────────────────────

export function createSpeechEngine(): SpeechEngine {
  if (Platform.OS === 'web') {
    const engine = createWebSpeechEngine(globalThis as WebSpeechHost);
    return engine.isAvailable() ? engine : noopSpeechEngine;
  }
  const native = (NativeModules as { PulseSpeech?: NativeSpeechModule })
    .PulseSpeech;
  if (
    native &&
    typeof native.speak === 'function' &&
    typeof native.stop === 'function'
  ) {
    return createNativeSpeechEngine(native, DeviceEventEmitter);
  }
  return noopSpeechEngine;
}
