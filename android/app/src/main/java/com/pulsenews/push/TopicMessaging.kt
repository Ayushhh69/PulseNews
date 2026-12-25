package com.pulsenews.push

import android.content.Context

/**
 * Topic subscriptions with a push service, as the app needs them.
 *
 * The only implementation, FirebaseTopics, lives in src/firebase/java and is
 * compiled (together with the Firebase libraries) only when
 * android/app/google-services.json exists; see android/app/build.gradle.
 * Without that file there is no implementation, TopicMessagingLoader
 * returns null, and the app tells the reader that notifications are not
 * set up in this build.
 */
interface TopicMessaging {
  /** Whether a Firebase project is configured and initialised */
  fun isReady(context: Context): Boolean

  fun subscribe(topic: String, done: (Boolean) -> Unit)

  fun unsubscribe(topic: String, done: (Boolean) -> Unit)
}

object TopicMessagingLoader {
  private const val IMPLEMENTATION = "com.pulsenews.push.FirebaseTopics"

  private val instance: TopicMessaging? by lazy {
    try {
      Class.forName(IMPLEMENTATION).getDeclaredConstructor().newInstance() as? TopicMessaging
    } catch (_: Throwable) {
      // The class is not in this build: no google-services.json
      null
    }
  }

  fun load(): TopicMessaging? = instance
}
