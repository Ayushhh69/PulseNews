package com.pulsenews

import android.app.NotificationManager
import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.pulsenews.push.TopicMessagingLoader

/**
 * Push notifications for followed topics, as seen from JavaScript
 * (src/services/notifications/notificationService.ts).
 *
 * The module itself has no Firebase code and is always compiled. It asks
 * TopicMessagingLoader for the Firebase implementation, which exists only
 * in builds that have android/app/google-services.json; without it
 * isAvailable() resolves false and the app keeps to its in-app banner.
 *
 * Asking for the POST_NOTIFICATIONS permission is done in JavaScript
 * (PermissionsAndroid), from the button in settings.
 */
class PulseMessagingModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  @ReactMethod
  fun isAvailable(promise: Promise) {
    val messaging = TopicMessagingLoader.load()
    promise.resolve(messaging != null && messaging.isReady(reactApplicationContext))
  }

  @ReactMethod
  fun areNotificationsEnabled(promise: Promise) {
    try {
      val manager =
          reactApplicationContext.getSystemService(Context.NOTIFICATION_SERVICE)
              as? NotificationManager
      promise.resolve(manager?.areNotificationsEnabled() ?: false)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun subscribe(topic: String, promise: Promise) {
    val messaging = TopicMessagingLoader.load()
    if (messaging == null || !messaging.isReady(reactApplicationContext)) {
      promise.resolve(false)
      return
    }
    messaging.subscribe(topic) { ok -> promise.resolve(ok) }
  }

  @ReactMethod
  fun unsubscribe(topic: String, promise: Promise) {
    val messaging = TopicMessagingLoader.load()
    if (messaging == null || !messaging.isReady(reactApplicationContext)) {
      promise.resolve(false)
      return
    }
    messaging.unsubscribe(topic) { ok -> promise.resolve(ok) }
  }

  /**
   * The article of the notification that opened the app, once. When a
   * notification shown by Firebase is tapped, its "data" fields arrive as
   * string extras of the launch intent. The fields are read here and
   * validated in JavaScript (articleFromFields); they are then removed so
   * the same tap is not handled twice.
   */
  @ReactMethod
  fun consumeLaunchArticle(promise: Promise) {
    try {
      val intent = reactApplicationContext.currentActivity?.intent
      val extras = intent?.extras
      // Only intents that came from a Firebase notification carry this
      if (intent == null || extras == null || !extras.containsKey(FCM_MARKER)) {
        promise.resolve(null)
        return
      }
      val url = extras.getString("url")
      if (url.isNullOrEmpty()) {
        promise.resolve(null)
        return
      }
      val fields = Arguments.createMap()
      for (key in FIELDS) {
        extras.getString(key)?.let { fields.putString(key, it) }
      }
      for (key in FIELDS) {
        intent.removeExtra(key)
      }
      intent.removeExtra(FCM_MARKER)
      promise.resolve(fields)
    } catch (_: Exception) {
      promise.resolve(null)
    }
  }

  companion object {
    const val NAME = "PulseMessaging"
    private const val FCM_MARKER = "google.message_id"
    private val FIELDS = listOf("url", "title", "source", "description", "image", "publishedAt")
  }
}
