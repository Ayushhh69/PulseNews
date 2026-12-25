package com.pulsenews

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.pulsenews.widget.HeadlinesWidgetProvider
import com.pulsenews.widget.WidgetStore

/**
 * The app's side of the home-screen widget: JavaScript
 * (src/services/widget/widgetBridge.ts) hands over the headlines it last
 * loaded as JSON; they are stored where the widget reads them and every
 * placed widget is redrawn.
 */
class PulseWidgetModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  @ReactMethod
  fun setHeadlines(json: String) {
    try {
      val context = reactApplicationContext.applicationContext
      WidgetStore.save(context, json)
      HeadlinesWidgetProvider.refreshAll(context)
    } catch (_: Exception) {
      // A widget that cannot be updated must never take the app down
    }
  }

  companion object {
    const val NAME = "PulseWidget"
  }
}
