package com.pulsenews.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.text.format.DateFormat
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import com.pulsenews.MainActivity
import com.pulsenews.R
import java.util.Date

/**
 * The home-screen widget: the top headlines the app last loaded.
 *
 * It never uses the network. It draws what WidgetStore holds, and is
 * redrawn (a) by the app whenever it writes new headlines and (b) by the
 * system every 30 minutes (updatePeriodMillis in
 * res/xml/headlines_widget_info.xml), which keeps the "2 hr. ago" times
 * honest. Fresh headlines arrive when the app is next opened.
 *
 * A tap on a headline opens that article in the app; a tap anywhere else
 * opens the app.
 */
class HeadlinesWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetIds: IntArray,
  ) {
    for (id in appWidgetIds) {
      appWidgetManager.updateAppWidget(id, buildViews(context))
    }
  }

  companion object {
    private val ROWS = intArrayOf(R.id.widget_row_1, R.id.widget_row_2, R.id.widget_row_3)
    private val TITLES = intArrayOf(R.id.widget_title_1, R.id.widget_title_2, R.id.widget_title_3)
    private val METAS = intArrayOf(R.id.widget_meta_1, R.id.widget_meta_2, R.id.widget_meta_3)

    /** Redraw every placed widget; called by the app after it writes headlines */
    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context) ?: return
      val ids =
          manager.getAppWidgetIds(ComponentName(context, HeadlinesWidgetProvider::class.java))
      if (ids.isEmpty()) {
        return
      }
      val views = buildViews(context)
      for (id in ids) {
        manager.updateAppWidget(id, views)
      }
    }

    private fun buildViews(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_headlines)
      val headlines = WidgetStore.headlines(context)

      // The header and the empty state open the app
      val openApp = openAppIntent(context)
      views.setOnClickPendingIntent(R.id.widget_root, openApp)

      val updatedAt = WidgetStore.updatedAt(context)
      views.setTextViewText(
          R.id.widget_updated,
          if (headlines.isEmpty() || updatedAt <= 0L) {
            ""
          } else {
            context.getString(
                R.string.widget_updated,
                DateFormat.getTimeFormat(context).format(Date(updatedAt)),
            )
          },
      )

      views.setViewVisibility(
          R.id.widget_empty,
          if (headlines.isEmpty()) View.VISIBLE else View.GONE,
      )

      for (index in ROWS.indices) {
        val headline = headlines.getOrNull(index)
        if (headline == null) {
          views.setViewVisibility(ROWS[index], View.GONE)
          continue
        }
        views.setViewVisibility(ROWS[index], View.VISIBLE)
        views.setTextViewText(TITLES[index], headline.title)
        views.setTextViewText(METAS[index], metaLine(headline))
        views.setOnClickPendingIntent(ROWS[index], openArticleIntent(context, index, headline))
      }
      return views
    }

    private fun metaLine(headline: WidgetHeadline): CharSequence {
      if (headline.publishedMs <= 0L) {
        return headline.source
      }
      val ago =
          DateUtils.getRelativeTimeSpanString(
              headline.publishedMs,
              System.currentTimeMillis(),
              DateUtils.MINUTE_IN_MILLIS,
              DateUtils.FORMAT_ABBREV_RELATIVE,
          )
      return if (headline.source.isEmpty()) ago else "${headline.source} · $ago"
    }

    private fun openAppIntent(context: Context): PendingIntent {
      val intent =
          Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_MAIN
            addCategory(Intent.CATEGORY_LAUNCHER)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
          }
      return PendingIntent.getActivity(
          context,
          0,
          intent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    /**
     * An explicit intent to MainActivity carrying the article link as its
     * data. React Native's Linking module hands the link to JavaScript,
     * which validates it and opens the article (src/utils/articleLink.ts).
     */
    private fun openArticleIntent(
        context: Context,
        index: Int,
        headline: WidgetHeadline,
    ): PendingIntent {
      val intent =
          Intent(Intent.ACTION_VIEW, Uri.parse(headline.link), context, MainActivity::class.java)
              .apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }
      // One request code per row, so the rows do not share a PendingIntent
      return PendingIntent.getActivity(
          context,
          index + 1,
          intent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }
  }
}
