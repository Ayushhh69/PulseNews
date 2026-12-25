package com.pulsenews

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/**
 * The app's own native modules, registered by hand in MainApplication:
 *
 * - PulseSpeech: text-to-speech for Listen mode.
 * - PulseMessaging: push notification topics (Firebase, when configured).
 * - PulseWidget: hands the latest headlines to the home-screen widget.
 *
 * They are plain (legacy-style) modules reached through NativeModules; the
 * New Architecture's interop layer loads them.
 */
class PulsePackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      when (name) {
        PulseSpeechModule.NAME -> PulseSpeechModule(reactContext)
        PulseMessagingModule.NAME -> PulseMessagingModule(reactContext)
        PulseWidgetModule.NAME -> PulseWidgetModule(reactContext)
        else -> null
      }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    MODULES.associateWith { name ->
      ReactModuleInfo(
          name, // name
          name, // className (informational)
          false, // canOverrideExistingModule
          false, // needsEagerInit
          false, // isCxxModule
          false, // isTurboModule
      )
    }
  }

  companion object {
    private val MODULES =
        listOf(PulseSpeechModule.NAME, PulseMessagingModule.NAME, PulseWidgetModule.NAME)
  }
}
