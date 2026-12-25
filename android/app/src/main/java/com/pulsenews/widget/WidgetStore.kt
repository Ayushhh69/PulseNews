package com.pulsenews.widget

import android.content.Context
import org.json.JSONObject

/** One headline as the widget draws it */
data class WidgetHeadline(
    val title: String,
    val source: String,
    val publishedMs: Long,
    val link: String,
)

/**
 * The storage the app and the widget share: one SharedPreferences file
 * holding the JSON the app last wrote (see src/services/widget/widgetBridge.ts
 * for its shape). The app writes it through PulseWidgetModule; the widget
 * only reads it.
 */
object WidgetStore {
  private const val FILE = "pulse_widget"
  private const val KEY_PAYLOAD = "headlines"
  private const val MAX_PAYLOAD_CHARS = 100_000
  private const val MAX_ITEMS = 10
  private const val LINK_PREFIX = "pulsenews://article?"

  fun save(context: Context, json: String) {
    if (json.length > MAX_PAYLOAD_CHARS) {
      return
    }
    context
        .getSharedPreferences(FILE, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_PAYLOAD, json)
        .apply()
  }

  /** When the app last wrote headlines (epoch ms), or 0 */
  fun updatedAt(context: Context): Long = parse(context)?.optLong("updatedAt", 0L) ?: 0L

  /** The stored headlines; empty when there are none or they cannot be read */
  fun headlines(context: Context): List<WidgetHeadline> {
    val payload = parse(context) ?: return emptyList()
    val items = payload.optJSONArray("items") ?: return emptyList()
    val result = ArrayList<WidgetHeadline>()
    for (index in 0 until minOf(items.length(), MAX_ITEMS)) {
      val item = items.optJSONObject(index) ?: continue
      val title = item.optString("title", "").trim()
      val link = item.optString("link", "")
      // Only the app's own article links are ever turned into a tap target
      if (title.isEmpty() || !link.startsWith(LINK_PREFIX)) {
        continue
      }
      result.add(
          WidgetHeadline(
              title = title,
              source = item.optString("source", "").trim(),
              publishedMs = item.optLong("publishedMs", 0L),
              link = link,
          )
      )
    }
    return result
  }

  private fun parse(context: Context): JSONObject? {
    val json =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY_PAYLOAD, null)
            ?: return null
    return try {
      JSONObject(json)
    } catch (_: Exception) {
      null
    }
  }
}
