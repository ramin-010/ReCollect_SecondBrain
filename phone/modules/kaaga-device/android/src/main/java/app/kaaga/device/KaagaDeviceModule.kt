package app.kaaga.device

import android.content.Context
import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The React Native end of the one door (phone/src/device/index.ts). It only passes calls through to Door and hands
 * Door's events on; every rule lives in the Java beside it.
 */
class KaagaDeviceModule : Module() {
  private val ctx: Context
    get() = requireNotNull(appContext.reactContext).applicationContext

  /** The mic's answer goes back to the call that asked. */
  private var listening: Promise? = null

  /** Text shared from another app, waiting for the screens to take it (once). */
  private var shared: String? = null

  private fun takeShare(intent: Intent?) {
    if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("text/") != true) return
    // A share is read once: Android hands the same intent again when the app is rebuilt or reopened from Recents.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val words = listOfNotNull(intent.getStringExtra(Intent.EXTRA_SUBJECT), intent.getStringExtra(Intent.EXTRA_TEXT)).joinToString("\n").trim().take(4000)
    intent.action = Intent.ACTION_MAIN
    if (words.isNotEmpty()) shared = words
  }

  override fun definition() = ModuleDefinition {
    Name("KaagaDevice")
    Events("door")

    OnCreate {
      Door.setListener { kind, text -> sendEvent("door", mapOf("kind" to kind, "text" to text)) }
    }
    OnDestroy {
      Door.setListener(null)
    }
    OnActivityEntersForeground {
      Door.appOpened(ctx)
    }
    OnActivityEntersBackground {
      Door.appLeft()
    }
    OnNewIntent { intent ->
      takeShare(intent)
      if (shared != null) sendEvent("door", mapOf("kind" to "shared", "text" to null))
    }
    OnActivityResult { _, result ->
      if (result.requestCode == Door.ASK_VOICE) {
        listening?.resolve(Door.heard(result.resultCode, result.data))
        listening = null
      }
    }

    /** The screens are up: what coming to the front does (this module may be made after the activity came to it). */
    Function("opened") {
      Door.appOpened(ctx)
    }
    Function("state") { Door.state(ctx) }
    Function("takeShared") {
      takeShare(appContext.currentActivity?.intent)
      shared.also { shared = null }
    }
    AsyncFunction("listen") { promise: Promise ->
      val act = appContext.currentActivity
      listening?.resolve(null)
      listening = null
      if (act == null) {
        promise.resolve(null)
      } else {
        listening = promise
        try {
          act.startActivityForResult(Door.listenIntent(), Door.ASK_VOICE)
        } catch (e: RuntimeException) {
          listening = null
          promise.resolve(null)
        }
      }
    }.runOnQueue(Queues.MAIN)

    Function("connect") { server: String, token: String -> Door.connect(ctx, server, token) }
    AsyncFunction("disconnect") { promise: Promise -> Door.disconnect(ctx) { promise.resolve(null) } }
    Function("refresh") { Door.refresh(ctx) }
    Function("answerAlarm") { snooze: Boolean -> Door.answerAlarm(ctx, snooze) }
    Function("setBars") { ground: String -> Door.setBars(ctx, ground) }
    Function("setSwitch") { key: String, on: Boolean -> Door.setSwitch(appContext.currentActivity, key, on) }
    Function("setScreenDesign") { screen: String, layout: String, style: String, color: String? -> Door.setScreenDesign(ctx, screen, layout, style, color) }
    Function("setPictureTheme") { theme: String -> Door.setPictureTheme(ctx, theme) }
    Function("addWidget") { Door.addWidget(ctx) }
    Function("openLivePicker") { Door.openLivePicker(ctx) }
    Function("openPermission") { kind: String -> Door.openPermission(appContext.currentActivity, kind) }
    Function("sendDiagnostics") { Door.sendDiagnostics(ctx) }
    Function("pickTime") { which: String -> Door.pickTime(appContext.currentActivity, which) }
    Function("checkUpdate") { api: String, now: Boolean -> Door.checkUpdate(ctx, api, now) }
    Function("startUpdate") { Door.startUpdate(ctx) }
    Function("allowInstalls") { Door.allowInstalls(ctx) }
    Function("hideUpdate") { Door.hideUpdate(ctx) }
  }
}
