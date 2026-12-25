package com.pulsenews

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale

/**
 * Text-to-speech for Listen mode, on Android's own TextToSpeech engine.
 *
 * JavaScript (src/services/speech/speechEngine.ts) asks for one short chunk
 * of text at a time and is told when it ends through the "PulseSpeechEvent"
 * device event: { id, type: "done" | "error" }.
 *
 * The engine is created on the first speak() and shut down with the module.
 * All engine calls happen on the main thread.
 */
class PulseSpeechModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private val main = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var ready = false
  private var failed = false

  /** A chunk asked for while the engine was still starting */
  private var pending: Triple<String, String, String>? = null

  override fun getName(): String = NAME

  @ReactMethod
  fun speak(text: String, lang: String, utteranceId: String) {
    main.post {
      when {
        failed -> emit(utteranceId, "error")
        ready -> speakNow(text, lang, utteranceId)
        else -> {
          // Only the newest request matters; an older one is superseded
          pending = Triple(text, lang, utteranceId)
          ensureEngine()
        }
      }
    }
  }

  @ReactMethod
  fun stop() {
    main.post {
      pending = null
      try {
        tts?.stop()
      } catch (_: Exception) {
        // Nothing was being spoken
      }
    }
  }

  private fun ensureEngine() {
    if (tts != null) {
      return
    }
    tts =
        TextToSpeech(reactApplicationContext.applicationContext) { status ->
          main.post { onEngineReady(status) }
        }
  }

  private fun onEngineReady(status: Int) {
    val engine = tts
    val waiting = pending
    pending = null
    if (status != TextToSpeech.SUCCESS || engine == null) {
      failed = true
      waiting?.let { emit(it.third, "error") }
      return
    }
    engine.setOnUtteranceProgressListener(
        object : UtteranceProgressListener() {
          override fun onStart(utteranceId: String?) {}

          override fun onDone(utteranceId: String?) {
            emit(utteranceId, "done")
          }

          @Deprecated("Deprecated in Java")
          override fun onError(utteranceId: String?) {
            emit(utteranceId, "error")
          }

          override fun onError(utteranceId: String?, errorCode: Int) {
            emit(utteranceId, "error")
          }

          // onStop: the chunk was cut off by stop() or by the next chunk.
          // JavaScript has already moved on, so nothing is reported.
        }
    )
    ready = true
    waiting?.let { speakNow(it.first, it.second, it.third) }
  }

  private fun speakNow(text: String, lang: String, utteranceId: String) {
    val engine = tts
    if (engine == null) {
      emit(utteranceId, "error")
      return
    }
    try {
      val locale = Locale.forLanguageTag(lang)
      val support = engine.isLanguageAvailable(locale)
      if (support >= TextToSpeech.LANG_AVAILABLE) {
        engine.language = locale
      } else {
        // The country's voice is missing: try the language alone, and if
        // that is missing too, keep the engine's current voice
        val plain = Locale(locale.language)
        if (engine.isLanguageAvailable(plain) >= TextToSpeech.LANG_AVAILABLE) {
          engine.language = plain
        }
      }
      val limit = TextToSpeech.getMaxSpeechInputLength()
      val spoken = if (text.length > limit) text.substring(0, limit) else text
      val result = engine.speak(spoken, TextToSpeech.QUEUE_FLUSH, Bundle(), utteranceId)
      if (result != TextToSpeech.SUCCESS) {
        emit(utteranceId, "error")
      }
    } catch (_: Exception) {
      emit(utteranceId, "error")
    }
  }

  private fun emit(utteranceId: String?, type: String) {
    if (utteranceId == null) {
      return
    }
    val context = reactApplicationContext
    if (!context.hasActiveReactInstance()) {
      return
    }
    val event = Arguments.createMap()
    event.putString("id", utteranceId)
    event.putString("type", type)
    context.emitDeviceEvent(EVENT, event)
  }

  override fun invalidate() {
    main.post {
      pending = null
      try {
        tts?.stop()
        tts?.shutdown()
      } catch (_: Exception) {
        // Already gone
      }
      tts = null
      ready = false
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "PulseSpeech"
    const val EVENT = "PulseSpeechEvent"
  }
}
