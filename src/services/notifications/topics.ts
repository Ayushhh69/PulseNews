/**
 * How followed topics map to Firebase Cloud Messaging topic names.
 *
 * A followed topic is free text ("Climate change", "ИИ"); an FCM topic name
 * may only contain [a-zA-Z0-9-_.~%]. The name is "pulse-topic-" followed by
 * the lower-cased topic, percent-encoded:
 *
 *   "Climate change" -> pulse-topic-climate%20change
 *   "AI"             -> pulse-topic-ai
 *   "ИИ"             -> pulse-topic-%D0%B8%D0%B8
 *
 * Whoever sends a notification for a topic computes the same name (the
 * README shows how), so no list of topics is kept on any server.
 */
import { normalizeTopic, topicKey } from '../../utils/personalization';

export const FCM_TOPIC_PREFIX = 'pulse-topic-';
/** FCM's own limit on a topic name */
const MAX_FCM_TOPIC_LENGTH = 900;

const FCM_TOPIC_PATTERN = /^[a-zA-Z0-9\-_.~%]+$/;

/** The FCM topic name for a followed topic, or null if it has none */
export function topicToFcmName(topic: string): string | null {
  const key = topicKey(normalizeTopic(topic));
  if (!key) {
    return null;
  }
  const encoded = encodeURIComponent(key).replace(
    /[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const name = `${FCM_TOPIC_PREFIX}${encoded}`;
  return name.length <= MAX_FCM_TOPIC_LENGTH && FCM_TOPIC_PATTERN.test(name)
    ? name
    : null;
}

/** The FCM names for a list of followed topics, without repeats */
export function fcmNamesFor(topics: readonly string[]): string[] {
  const names = new Set<string>();
  for (const topic of topics) {
    const name = topicToFcmName(topic);
    if (name) {
      names.add(name);
    }
  }
  return [...names];
}

/** What to subscribe to and unsubscribe from to get from one set to another */
export function diffTopics(
  desired: readonly string[],
  current: readonly string[],
): { subscribe: string[]; unsubscribe: string[] } {
  const want = new Set(desired);
  const have = new Set(current);
  return {
    subscribe: [...want].filter(name => !have.has(name)),
    unsubscribe: [...have].filter(name => !want.has(name)),
  };
}
