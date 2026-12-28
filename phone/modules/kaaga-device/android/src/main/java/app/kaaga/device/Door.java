package app.kaaga.device;

import android.Manifest;
import android.app.Activity;
import android.app.TimePickerDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognizerIntent;
import android.text.format.DateFormat;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The phone's side of the one door the screens use (PHONE_APP_RN_PLAN P4; `phone/src/device/index.ts`). It is the
 * web view shell's bridge (Shell.java's `RcShell`: 20 calls, 4 events) carried over call for call, as plain Java
 * with no web view and no React Native in it, so it compiles against the platform alone; the React Native module
 * (KaagaDeviceModule) only passes calls through and hands the events on.
 *
 * What changed while moving (§A5, "fixed while moving"):
 *   - the bars are painted by the screens themselves; setBars only keeps the widget in the same look;
 *   - "keep a copy of my wallpaper" is gone (it could not work), and Disconnect says the earlier wallpaper has
 *     to be set again;
 *   - Disconnect no longer signs a web page out: the app's own sign-out does that;
 *   - giving up after three refusals cleans up like Disconnect (forgetAll);
 *   - notifications are asked for at the moment they are needed (a switch turned on), as before, and the answer
 *     comes back through onPermissionResult;
 *   - opening the app silences a sounding alarm and tells the screens to show it (AlarmRule, rule 2).
 */
public final class Door {
    private Door() {}

    /** Events for the screens: changed | heard | voice-none | diagnostics | alarm. */
    public interface Listener {
        void emit(String kind, String text);
    }

    public static final int ASK_VOICE = 21;
    public static final int ASK_NOTIFY = 22;

    private static final ExecutorService work = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static volatile Listener listener;
    private static volatile boolean refreshing;

    public static void setListener(Listener l) {
        listener = l;
    }

    static void emit(String kind, String text) {
        Listener l = listener;
        if (l != null) l.emit(kind, text);
    }

    // ── What the phone's side reports about itself ──────────────────────────────────────

    public static String state(Context ctx) {
        Prefs p = Prefs.of(ctx);
        JSONObject o = new JSONObject();
        try {
            o.put("version", BuildConfig.VERSION);
            o.put("versionCode", BuildConfig.VERSION_CODE);
            o.put("connected", p.connected());
            o.put("server", p.server() == null ? JSONObject.NULL : ConnectLink.hostOf(p.server()));
            o.put("okAt", p.okAt());
            o.put("failure", p.failure() == null ? JSONObject.NULL : p.failure());
            o.put("busy", refreshing);
            o.put("voice", canListen(ctx));
            o.put("lock", p.lock());
            o.put("home", p.home());
            o.put("live", p.live());
            o.put("hideTitles", p.hideTitles());
            o.put("style", p.style());
            o.put("color", p.color() == null ? JSONObject.NULL : p.color());
            ScreenLook lockLook = p.lockLook();
            ScreenLook homeLook = p.homeLook();
            o.put("lockStyle", lockLook.style);
            o.put("lockColor", lockLook.color == null ? JSONObject.NULL : lockLook.color);
            o.put("homeStyle", homeLook.style);
            o.put("homeColor", homeLook.color == null ? JSONObject.NULL : homeLook.color);
            o.put("lockLayout", p.layout("lock"));
            o.put("homeLayout", p.layout("home"));
            o.put("theme", p.theme());
            o.put("pictureTheme", Refresher.pictureTheme(ctx, p.theme()));
            o.put("picturesAt", p.picturesAt());
            o.put("liveAllowed", NotifIcons.allowed(ctx));
            o.put("liveActive", Live.active(ctx));
            o.put("widgetPlaced", DayWidget.placed(ctx));
            android.appwidget.AppWidgetManager widgets = ctx.getSystemService(android.appwidget.AppWidgetManager.class);
            o.put("widgetCanAdd", widgets != null && widgets.isRequestPinAppWidgetSupported());
            o.put("quiet", p.quiet());
            o.put("quietFrom", p.quietFrom());
            o.put("quietTo", p.quietTo());
            o.put("notes", p.notesOn());
            o.put("reminders", p.remindersOn());
            o.put("permissions", permissionsOf(ctx));
            o.put("update", Updates.state(ctx));
            // The alarm (AlarmRule): whether one could ring now and why not, why the last one did or did not, and
            // one that sounds or waits for Stop or Snooze, for the app to show.
            o.put("alarmMay", AlarmService.mayRing(ctx).name());
            o.put("alarmLast", p.alarmStart());
            o.put("alarmLastAt", p.alarmStartAt());
            String id = AlarmService.ringingId != null ? AlarmService.ringingId : AlarmService.waitingId;
            String words = AlarmService.ringingId != null ? AlarmService.ringingText : AlarmService.waitingText;
            o.put("alarm", id == null ? JSONObject.NULL : new JSONObject().put("id", id).put("text", words == null ? "" : words).put("sounding", AlarmService.ringingId != null));
        } catch (JSONException e) {
            return "{}";
        }
        return o.toString();
    }

    /** Each permission the app needs, with its state (ScreenLook's verdicts: ok, needed, not_asked, unknown). */
    static JSONObject permissionsOf(Context ctx) throws JSONException {
        android.app.AlarmManager am = ctx.getSystemService(android.app.AlarmManager.class);
        boolean exact = Build.VERSION.SDK_INT < 31 || (am != null && am.canScheduleExactAlarms());
        android.app.NotificationManager nm = ctx.getSystemService(android.app.NotificationManager.class);
        android.os.PowerManager pm = ctx.getSystemService(android.os.PowerManager.class);
        boolean battery = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        JSONObject o = new JSONObject();
        o.put("exactAlarms", ScreenLook.exactAlarms(Build.VERSION.SDK_INT, exact));
        o.put("notifications", ScreenLook.notifications(Build.VERSION.SDK_INT, mayNotify(ctx), nm != null && nm.areNotificationsEnabled()));
        o.put("battery", ScreenLook.battery(battery));
        o.put("autoStart", ScreenLook.autoStart(Build.MANUFACTURER));
        // Only the live lock screen needs it (its notification icons): optional.
        o.put("notificationAccess", NotifIcons.allowed(ctx) ? ScreenLook.OK : ScreenLook.NEEDED);
        // Android 14 may refuse the alarm's full screen; the alarm still rings with its notification (AlarmRule, rule 1).
        o.put("fullScreenAlarm", Build.VERSION.SDK_INT < 34 || (nm != null && nm.canUseFullScreenIntent()) ? ScreenLook.OK : ScreenLook.NEEDED);
        return o;
    }

    private static boolean mayNotify(Context ctx) {
        return Build.VERSION.SDK_INT < 33 || ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean canListen(Context ctx) {
        return !ctx.getPackageManager().queryIntentActivities(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH), 0).isEmpty();
    }

    // ── The app came to the front ───────────────────────────────────────────────────────

    /** What the shell did in onResume, and the alarm's rule 2: a sounding alarm goes silent and the screens show it. */
    public static void appOpened(Context ctx) {
        Session.inFront = true;
        Schedule.ensure(ctx);
        Reminders.rearm(ctx);
        ScreenOn.check(ctx, () -> emit("changed", null));
        if (AlarmService.appOpened(ctx) != null) emit("alarm", null);
        emit("changed", null);
    }

    public static void appLeft() {
        Session.inFront = false;
    }

    /** Stop or Snooze from the app's own screen, on an alarm that sounds or waits. */
    public static void answerAlarm(Context ctx, boolean snooze) {
        String id = AlarmService.ringingId != null ? AlarmService.ringingId : AlarmService.waitingId;
        String text = AlarmService.ringingId != null ? AlarmService.ringingText : AlarmService.waitingText;
        if (id != null) AlarmService.send(ctx, snooze ? AlarmService.ACTION_SNOOZE : AlarmService.ACTION_STOP, id, text);
    }

    // ── The day read again, connect, disconnect ─────────────────────────────────────────

    /** The new pictures are on the screens; what still loads behind them is nobody's wait. */
    static void picturesSet() {
        if (!refreshing) return;
        refreshing = false;
        emit("changed", null);
    }

    private static void refreshInBackground(Context ctx) {
        final Context app = ctx.getApplicationContext();
        refreshing = true;
        emit("changed", null);
        work.execute(() -> {
            Refresher.Outcome out = Refresher.run(app, true);
            if (out.revoked) forgetAll(app);
            refreshing = false;
            emit("changed", null);
        });
    }

    public static void refresh(Context ctx) {
        if (Prefs.of(ctx).connected()) refreshInBackground(ctx);
    }

    /** Connects this phone with a code the signed-in app just made (the narrow `ambient` scope). */
    public static void connect(Context ctx, String server, String token) {
        if (server == null || token == null) return;
        final ConnectLink link;
        try {
            link = ConnectLink.parse("kaaga://connect?server=" + Uri.encode(server) + "&token=" + Uri.encode(token));
        } catch (ConnectLink.Refused r) {
            emit("changed", null);
            return;
        }
        final Context app = ctx.getApplicationContext();
        final Prefs p = Prefs.of(app);
        refreshing = true;
        emit("changed", null);
        work.execute(() -> {
            String failedWhy = null;
            try {
                JSONObject data = new Api(link.server, link.token).widget(!p.hideTitles()); // the code works
                p.setKeepCopy(false);
                p.connect(link.server, link.token);
                p.saveAmbient(data, System.currentTimeMillis());
            } catch (Api.Failure f) {
                failedWhy = Refresher.words(app, f, link.server);
            }
            if (failedWhy == null) {
                Refresher.run(app, true);
                Schedule.next(app);
                DayWidget.updateAll(app);
            }
            refreshing = false;
            final String why = failedWhy;
            if (why != null) main.post(() -> Toast.makeText(app, why, Toast.LENGTH_LONG).show());
            emit("changed", null);
        });
    }

    /** Everything the phone held for the connection goes: what Disconnect does, and what giving up after three refusals does too. */
    static void forgetAll(Context app) {
        Prefs p = Prefs.of(app);
        Wallpapers.putBack(app, p.home(), p.lock());
        Wallpapers.forgetCopy(app);
        Reminders.cancelAll(app);
        Asks.clear(app);
        Laters.clear(app);
        Pictures.clear(app);
        Session.forget(app);
    }

    /** Ends the phone's code on the server and clears the phone (the app's own sign-out follows in the screens). */
    public static void disconnect(Context ctx, Runnable done) {
        final Context app = ctx.getApplicationContext();
        final Prefs p = Prefs.of(app);
        final String server = p.server();
        final String token = p.token();
        work.execute(() -> {
            if (server != null && token != null) {
                try {
                    new Api(server, token).disconnect();
                } catch (Api.Failure ignored) {
                    // Unreachable: the code still ends when it is revoked in the web app, under Settings › Agents.
                }
            }
            forgetAll(app);
            emit("changed", null);
            if (done != null) main.post(done);
        });
    }

    // ── Switches, looks, the widget ─────────────────────────────────────────────────────

    /** The widget wears the app's look (Paper or Slate), named by its ground colour as #RRGGBB. */
    public static void setBars(Context ctx, String ground) {
        if (ground == null || !ground.matches("#[0-9a-fA-F]{6}")) return;
        if (Prefs.of(ctx).setWidgetLook(CardRule.lookOfGround(ground))) DayWidget.updateAll(ctx.getApplicationContext());
    }

    public static void setSwitch(Activity act, String key, boolean on) {
        if (act == null || key == null) return;
        main.post(() -> {
            Prefs p = Prefs.of(act);
            switch (key) {
                case "lock":
                    p.setLock(on);
                    // The live lock screen lives on the lock screen: off with it.
                    if (!on && p.live()) p.setLive(false);
                    if (on) refreshInBackground(act);
                    else takeOff(act, false, true);
                    break;
                case "home":
                    p.setHome(on);
                    if (on) refreshInBackground(act);
                    else takeOff(act, true, false);
                    break;
                case "hideTitles":
                    p.setHideTitles(on);
                    refreshInBackground(act);
                    break;
                case "notes":
                    p.setNotesOn(on);
                    if (on) askToNotify(act);
                    break;
                case "reminders":
                    // Off cancels every alarm, a snoozed one and one sounding now too (the email then covers them).
                    p.setRemindersOn(on);
                    if (on) {
                        askToNotify(act);
                        refreshInBackground(act);
                    } else Reminders.cancelAll(act);
                    break;
                case "quiet":
                    p.setQuiet(on);
                    Schedule.next(act);
                    break;
                case "live":
                    p.setLive(on);
                    if (!on) {
                        refreshInBackground(act);
                        if (!p.home()) takeOff(act, true, false);
                    } else if (!NotifIcons.allowed(act)) openPermission(act, "notificationAccess");
                    else if (!Live.active(act)) openLivePicker(act);
                    else refreshInBackground(act);
                    break;
                default:
                    return;
            }
            emit("changed", null);
        });
    }

    /** Android 13 and later: asked at the moment a switch that needs it is turned on. */
    private static void askToNotify(Activity act) {
        if (Build.VERSION.SDK_INT >= 33 && !mayNotify(act)) act.requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
    }

    /** The answer to that question (from the activity). Refused: notes go off, and a line says so. */
    public static void onPermissionResult(Context ctx, int code, int[] results) {
        if (code != ASK_NOTIFY) return;
        if (results.length == 0 || results[0] != PackageManager.PERMISSION_GRANTED) {
            Prefs.of(ctx).setNotesOn(false);
            Toast.makeText(ctx, R.string.notify_denied, Toast.LENGTH_LONG).show();
        }
        emit("changed", null);
    }

    /** A screen switched off: our picture comes off it. */
    private static void takeOff(Context ctx, boolean home, boolean lock) {
        final Context app = ctx.getApplicationContext();
        final Prefs p = Prefs.of(app);
        work.execute(() -> {
            int result = Wallpapers.putBack(app, home, lock);
            if (p.home() || p.lock()) Refresher.run(app, true);
            int words = result == Wallpapers.RESTORED ? R.string.put_back
                    : result == Wallpapers.HOME_BUILT_IN_BACK ? R.string.home_built_in
                    : result == Wallpapers.LOCK_SHOWS_HOME ? R.string.lock_shows_home
                    : home ? R.string.home_kept : R.string.lock_kept;
            main.post(() -> Toast.makeText(app, words, Toast.LENGTH_LONG).show());
            emit("changed", null);
        });
    }

    /** One look for both screens (older callers). */
    public static void setStyle(Context ctx, String style, String color) {
        if (style == null || !style.matches("[a-z]{1,20}") || (color != null && !color.matches("[a-z]{1,20}"))) return;
        Prefs.of(ctx).setLook(style, color);
        refreshInBackground(ctx);
    }

    public static void setScreenStyle(Context ctx, String screen, String style, String color) {
        if (!("lock".equals(screen) || "home".equals(screen)) || !ScreenLook.valid(style) || (color != null && !ScreenLook.valid(color))) return;
        Prefs.of(ctx).setScreenLook(screen, style, color);
        refreshInBackground(ctx);
    }

    /** One screen's layout and look together (Look's Apply). */
    public static void setScreenDesign(Context ctx, String screen, String layout, String style, String color) {
        if (!("lock".equals(screen) || "home".equals(screen)) || !("classic".equals(layout) || "glass".equals(layout) || "stack".equals(layout)) || !ScreenLook.valid(style) || (color != null && !ScreenLook.valid(color))) return;
        Prefs p = Prefs.of(ctx);
        p.setLayout(screen, layout);
        p.setScreenLook(screen, style, color);
        // Setting a design puts it on that screen (one refresh, so the picture is set once).
        if ("lock".equals(screen)) p.setLock(true);
        else p.setHome(true);
        refreshInBackground(ctx);
    }

    /** The pictures' light or dark: "light", "dark" or "system" (the phone's own). */
    public static void setPictureTheme(Context ctx, String theme) {
        if (!(Prefs.THEME_LIGHT.equals(theme) || Prefs.THEME_DARK.equals(theme) || Prefs.THEME_SYSTEM.equals(theme))) return;
        Prefs p = Prefs.of(ctx);
        if (theme.equals(p.theme())) return;
        p.setTheme(theme);
        DayWidget.updateAll(ctx.getApplicationContext());
        refreshInBackground(ctx);
    }

    /** Android asks the person to place the widget; nothing is added without their tap. */
    public static void addWidget(Context ctx) {
        android.appwidget.AppWidgetManager widgets = ctx.getSystemService(android.appwidget.AppWidgetManager.class);
        if (widgets != null && widgets.isRequestPinAppWidgetSupported()) widgets.requestPinAppWidget(new android.content.ComponentName(ctx, DayWidget.class), null, null);
    }

    public static void openLivePicker(Context ctx) {
        Intent i = new Intent(android.app.WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        i.putExtra(android.app.WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, new android.content.ComponentName(ctx, DayWallpaper.class));
        try {
            ctx.startActivity(i);
        } catch (ActivityNotFoundException e) {
            ctx.startActivity(new Intent(android.app.WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }

    // ── The checklist ───────────────────────────────────────────────────────────────────

    /** The system's own screen for one permission; the app's details page when the phone has no better one. */
    public static void openPermission(Activity act, String kind) {
        if (act == null || kind == null) return;
        String pkg = act.getPackageName();
        Uri pkgUri = Uri.parse("package:" + pkg);
        List<Intent> tries = new ArrayList<>();
        switch (kind) {
            case "exactAlarms":
                if (Build.VERSION.SDK_INT >= 31) tries.add(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkgUri));
                break;
            case "notifications":
                if (Build.VERSION.SDK_INT >= 33 && !mayNotify(act)) {
                    act.requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                    return;
                }
                tries.add(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, pkg));
                break;
            case "fullScreenAlarm":
                if (Build.VERSION.SDK_INT >= 34) tries.add(new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkgUri));
                break;
            case "battery":
                tries.add(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                break;
            case "notificationAccess":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    tries.add(new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new android.content.ComponentName(act, NotifIcons.class).flattenToString()));
                }
                tries.add(new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                break;
            case "autoStart":
                // The makers' own auto-start screens (each may move between versions: the next one is tried).
                String[][] makers = {
                    {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
                    {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                    {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
                    {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
                    {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                    {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
                    {"com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"},
                    {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
                };
                for (String[] m : makers) tries.add(new Intent().setComponent(new android.content.ComponentName(m[0], m[1])));
                break;
            default:
                return;
        }
        tries.add(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri));
        for (Intent i : tries) {
            try {
                act.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            } catch (RuntimeException ignored) {
                // Not on this phone: the next.
            }
        }
    }

    /** The phone's facts for the owner: model, Android, screen, the wallpapers, permissions, last times. Nothing personal. */
    static JSONObject diagnostics(Context ctx, Prefs p) throws JSONException {
        int[] size = Wallpapers.screenSize(ctx);
        JSONObject screen = new JSONObject().put("width", size[0]).put("height", size[1]).put("density", ctx.getResources().getDisplayMetrics().density);
        ScreenLook lock = p.lockLook();
        ScreenLook home = p.homeLook();
        JSONObject wallpaper = new JSONObject()
            .put("lock", p.lock() ? lock.style : "own")
            .put("home", p.home() ? home.style : "own")
            .put("live", p.live())
            .put("zoom", Math.round(Wallpapers.homeZoom() * 100) / 100.0);
        JSONObject last = new JSONObject().put("read", p.okAt()).put("pictures", p.picturesAt()).put("alarm", p.alarmStart()).put("alarmAt", p.alarmStartAt());
        return new JSONObject()
            .put("appVersion", BuildConfig.VERSION)
            .put("maker", Build.MANUFACTURER == null ? JSONObject.NULL : Build.MANUFACTURER.trim())
            .put("model", Build.MODEL == null ? JSONObject.NULL : Build.MODEL.trim())
            .put("android", Build.VERSION.RELEASE)
            .put("sdk", Build.VERSION.SDK_INT)
            .put("screen", screen)
            .put("wallpaper", wallpaper)
            .put("permissions", permissionsOf(ctx))
            .put("lastUpdates", last);
    }

    /** Sends the phone's facts to the server; answers the event "diagnostics" with "sent" or "failed". */
    public static void sendDiagnostics(Context ctx) {
        final Context app = ctx.getApplicationContext();
        work.execute(() -> {
            Prefs p = Prefs.of(app);
            String token = p.token();
            boolean ok = false;
            if (p.connected() && token != null) {
                try {
                    new Api(p.server(), token).diagnostics(diagnostics(app, p));
                    ok = true;
                } catch (Api.Failure | JSONException f) {
                    ok = false;
                }
            }
            emit("diagnostics", ok ? "sent" : "failed");
        });
    }

    /** Quiet hours' start ("from") or end (anything else), on Android's own clock. */
    public static void pickTime(Activity act, String which) {
        if (act == null) return;
        final boolean from = "from".equals(which);
        main.post(() -> {
            Prefs p = Prefs.of(act);
            int m = from ? p.quietFrom() : p.quietTo();
            new TimePickerDialog(act, (picker, hour, minute) -> {
                int value = hour * 60 + minute;
                if (from) p.setQuietTimes(value, p.quietTo());
                else p.setQuietTimes(p.quietFrom(), value);
                Schedule.next(act);
                emit("changed", null);
            }, m / 60, m % 60, DateFormat.is24HourFormat(act)).show();
        });
    }

    // ── The app's own update ────────────────────────────────────────────────────────────

    public static void checkUpdate(Context ctx, String api, boolean now) {
        Context app = ctx.getApplicationContext();
        Updates.setApi(app, api);
        Updates.checkSoon(app, now ? 0 : UpdateRule.OPEN_GAP_MS);
    }

    public static void startUpdate(Context ctx) {
        Updates.start(ctx.getApplicationContext());
    }

    /** Android's "Install unknown apps" switch for this app (asked once, before the first update). */
    public static void allowInstalls(Context ctx) {
        Uri pkg = Uri.parse("package:" + ctx.getPackageName());
        try {
            ctx.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            ctx.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }

    public static void hideUpdate(Context ctx) {
        Updates.hide(ctx.getApplicationContext());
        emit("changed", null);
    }

    // ── The mic ─────────────────────────────────────────────────────────────────────────

    /** Android's own speech recognizer, one result. The activity starts it for a result with ASK_VOICE. */
    public static Intent listenIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        return i;
    }

    /** What the recognizer heard, from the activity's result: the words, or null. */
    public static String heard(int resultCode, Intent data) {
        ArrayList<String> said = resultCode == Activity.RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        return said != null && !said.isEmpty() && said.get(0) != null && !said.get(0).trim().isEmpty() ? said.get(0).trim() : null;
    }
}
