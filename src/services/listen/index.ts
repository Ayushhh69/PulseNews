/**
 * The app's one listen controller, on the platform's speech engine.
 */
import { ListenController } from './ListenController';
import { createSpeechEngine } from '../speech/speechEngine';

export const listenController = new ListenController(createSpeechEngine());

// A page that is being left must not keep talking
const host = globalThis as {
  addEventListener?: (name: string, handler: () => void) => void;
};
if (typeof host.addEventListener === 'function') {
  host.addEventListener('pagehide', () => listenController.stop());
}
