package com.pulsenews.push

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Topic subscriptions on Firebase Cloud Messaging.
 *
 * This file is outside the main source set on purpose: it is added to the
 * build, with the Firebase dependencies and the Google services plugin,
 * only when android/app/google-services.json exists.
 *
 * Notifications themselves need no code here. A message sent to a topic
 * with a "notification" part is shown by the Firebase SDK when the app is
 * in the background or closed; a tap opens MainActivity with the message's
 * "data" fields as intent extras, which PulseMessagingModule hands to
 * JavaScript.
 */
class FirebaseTopics : TopicMessaging {

  override fun isReady(context: Context): Boolean =
      try {
        FirebaseApp.getApps(context).isNotEmpty()
      } catch (_: Exception) {
        false
      }

  override fun subscribe(topic: String, done: (Boolean) -> Unit) {
    try {
      FirebaseMessaging.getInstance().subscribeToTopic(topic).addOnCompleteListener { task ->
        done(task.isSuccessful)
      }
    } catch (_: Exception) {
      // An invalid topic name, or Firebase not initialised
      done(false)
    }
  }

  override fun unsubscribe(topic: String, done: (Boolean) -> Unit) {
    try {
      FirebaseMessaging.getInstance().unsubscribeFromTopic(topic).addOnCompleteListener { task ->
        done(task.isSuccessful)
      }
    } catch (_: Exception) {
      done(false)
    }
  }
}
