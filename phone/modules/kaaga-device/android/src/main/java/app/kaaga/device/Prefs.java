package app.kaaga.device;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;

/** What the app keeps: the connection (the token sealed by Vault), his choices, the last day it read. */
final class Prefs {
    static final String THEME_LIGHT = "light";
    static final String THEME_DARK = "dark";
    static final String THEME_SYSTEM = "system";

    private final SharedPreferences sp;

    private Prefs(Context ctx) {
        sp = ctx.getApplicationContext().getSharedPreferences("recollect", Context.MODE_PRIVATE);
    }

    static Prefs of(Context ctx) {
        return new Prefs(ctx);
    }

    // ── The connection ────────────────────────────────────────────────────────────────

    String server() {
        return sp.getString("server", null);
    }

    /** The plain token, or null (not connected, or the keystore can't open it). */
    String token() {
        return Vault.open(sp.getString("token", null));
    }

    boolean connected() {
        return server() != null && sp.contains("token");
    }

    void connect(String server, String token) {
        sp.edit().putString("server", server).putString("token", Vault.seal(token)).remove("failure").remove("failure_at").remove("picture_key").apply();
    }

    /** Forgets the server's side; his choices (screens, theme, quiet hours) stay for next time. */
    void disconnect() {
        sp.edit().remove("server").remove("token").remove("ambient").remove("ok_at").remove("failure").remove("failure_at").remove("picture_key").remove("lock_key").remove("home_key").remove("plain_key").remove("refusals").remove("refused_at").apply();
    }

    // ── His choices ───────────────────────────────────────────────────────────────────

    /** The lock screen is where the picture helps most (no icons over it): on by default (off in the QA app). */
    boolean lock() {
        return sp.getBoolean("lock", !BuildConfig.QA);
    }

    /** The home screen has the widget for the same lines: off by default. */
    boolean home() {
        return sp.getBoolean("home", false);
    }

    void setLock(boolean on) {
        sp.edit().putBoolean("lock", on).remove("picture_key").apply();
    }

    void setHome(boolean on) {
        sp.edit().putBoolean("home", on).remove("picture_key").apply();
    }

    /** The live lock screen (0.4.0): the app's own live wallpaper, with the notification icons. Off by default. */
    boolean live() {
        return sp.getBoolean("live", false);
    }

    void setLive(boolean on) {
        sp.edit().putBoolean("live", on).remove("picture_key").apply();
    }

    String theme() {
        return sp.getString("theme", THEME_SYSTEM);
    }

    /** 0.7.0 (stage 19): the widget wears the app's look, "paper" (the app's default) or "slate", as its page last said. */
    String widgetLook() {
        return sp.getString("widget_look", "paper");
    }

    /** True when it changed (the widget is redrawn). */
    boolean setWidgetLook(String look) {
        if (look == null || look.equals(widgetLook())) return false;
        sp.edit().putString("widget_look", look).apply();
        return true;
    }

    /** The pictures' style (the server's list; "sky" by default) and its colour (null: the style's first). */
    String style() {
        return sp.getString("style", "sky");
    }

    String color() {
        return sp.getString("color", null);
    }

    void setLook(String style, String color) {
        // Both screens (the older bridge's one look): each screen's own look gives way to it.
        sp.edit().putString("style", style).putString("color", color).remove("lock_style").remove("lock_color").remove("home_style").remove("home_color").remove("picture_key").apply();
    }

    /** Stage 11 (his decision 4): the lock screen's own look, else the look both screens shared. */
    ScreenLook lockLook() {
        return ScreenLook.of(sp.getString("lock_style", null), sp.getString("lock_color", null), style(), color());
    }

    /** Stage 11: the home screen's own look, else the shared one. */
    ScreenLook homeLook() {
        return ScreenLook.of(sp.getString("home_style", null), sp.getString("home_color", null), style(), color());
    }

    /** Stage 11: one screen's look ("lock" or "home"); the other screen keeps its own. */
    void setScreenLook(String screen, String style, String color) {
        String k = "home".equals(screen) ? "home" : "lock";
        sp.edit().putString(k + "_style", style).putString(k + "_color", color).remove("picture_key").apply();
    }

    /**
     * 11-22 (the owner): each screen's layout, his choice on Look: "classic" (the words on the picture), "glass" (one frosted
     * panel) or "stack" (a frosted card each). The lock screen starts on glass, the home screen on classic.
     */
    String layout(String screen) {
        String v = sp.getString(("home".equals(screen) ? "home" : "lock") + "_layout", null);
        if ("classic".equals(v) || "glass".equals(v) || "stack".equals(v)) return v;
        return "home".equals(screen) ? "classic" : "glass";
    }

    void setLayout(String screen, String layout) {
        sp.edit().putString(("home".equals(screen) ? "home" : "lock") + "_layout", layout).remove("picture_key").apply();
    }

    /** Stage 11 (his item 10c): when the pictures were last put on the screens (ms; 0: never). */
    long picturesAt() {
        return sp.getLong("pictures_at", 0L);
    }

    void setPicturesAt(long at) {
        sp.edit().putLong("pictures_at", at).apply();
    }

    /** The styles the server offers (GET /api/ambient/styles), as it sent them. */
    String stylesJson() {
        return sp.getString("styles", null);
    }

    void saveStyles(String json) {
        sp.edit().putString("styles", json).apply();
    }

    void setTheme(String theme) {
        sp.edit().putString("theme", theme).apply();
    }

    boolean quiet() {
        return sp.getBoolean("quiet", true);
    }

    void setQuiet(boolean on) {
        sp.edit().putBoolean("quiet", on).apply();
    }

    /** Minutes after midnight; 23:00 to 07:00 by default. */
    int quietFrom() {
        return sp.getInt("quiet_from", 23 * 60);
    }

    int quietTo() {
        return sp.getInt("quiet_to", 7 * 60);
    }

    void setQuietTimes(int from, int to) {
        sp.edit().putInt("quiet_from", from).putInt("quiet_to", to).apply();
    }

    boolean hideTitles() {
        return sp.getBoolean("hide_titles", false);
    }

    void setHideTitles(boolean on) {
        sp.edit().putBoolean("hide_titles", on).apply();
    }

    /** He ticked "Keep a copy of my wallpaper" when connecting. */
    boolean keepCopy() {
        return sp.getBoolean("keep_copy", false);
    }

    void setKeepCopy(boolean on) {
        sp.edit().putBoolean("keep_copy", on).apply();
    }

    /** A notification when the buddy leaves a new note (0.3.0): on by default. */
    boolean notesOn() {
        return sp.getBoolean("notify", true);
    }

    void setNotesOn(boolean on) {
        sp.edit().putBoolean("notify", on).apply();
    }

    /** Reminders ring on this phone (0.5.0): on by default. */
    boolean remindersOn() {
        return sp.getBoolean("reminders", true);
    }

    void setRemindersOn(boolean on) {
        sp.edit().putBoolean("reminders", on).apply();
    }

    /** The alarms set for reminders ([{ id, at, text }]), so they can be cancelled and set again after a reboot. */
    String alarmsJson() {
        return sp.getString("alarms", "[]");
    }

    void saveAlarms(String json) {
        sp.edit().putString("alarms", json).apply();
    }

    /** The ids last told to the server as held by this phone (sorted, joined): only a change is sent again. */
    String alarmsAcked() {
        return sp.getString("alarms_acked", "");
    }

    void setAlarmsAcked(String ids) {
        sp.edit().putString("alarms_acked", ids).apply();
    }

    /** Android 13+: the app asked for notifications once already. */
    boolean askedNotify() {
        return sp.getBoolean("asked_notify", false);
    }

    void setAskedNotify() {
        sp.edit().putBoolean("asked_notify", true).apply();
    }

    /** The last note he was told about (a notification) or saw on the app's screen. */
    String seenNote() {
        return sp.getString("seen_note", null);
    }

    void setSeenNote(String id) {
        sp.edit().putString("seen_note", id).apply();
    }

    /** Notifications sent on `day` ("2026-11-16"): at most two a day. */
    int notifiedOn(String day) {
        return day.equals(sp.getString("notified_day", "")) ? sp.getInt("notified_count", 0) : 0;
    }

    void countNotified(String day) {
        sp.edit().putString("notified_day", day).putInt("notified_count", notifiedOn(day) + 1).apply();
    }

    /** Why the last alarm did or did not start ringing (AlarmRule.Start's name), for the checklist. */
    void setAlarmStart(String start, long at) {
        sp.edit().putString("alarm_start", start).putLong("alarm_start_at", at).apply();
    }

    String alarmStart() {
        return sp.getString("alarm_start", "");
    }

    long alarmStartAt() {
        return sp.getLong("alarm_start_at", 0);
    }

    boolean inQuietHours(Calendar now) {
        return quiet() && Schedule.inQuiet(now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE), quietFrom(), quietTo());
    }

    // ── What it last read ─────────────────────────────────────────────────────────────

    void saveAmbient(JSONObject data, long at) {
        sp.edit().putString("ambient", data.toString()).putLong("ok_at", at).remove("failure").remove("failure_at").apply();
    }

    /** The last day it read as the server sent it (to write a new thumb into), or null. */
    JSONObject ambientJson() {
        String raw = sp.getString("ambient", null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (JSONException e) {
            return null;
        }
    }

    /** The same day with a change of his own (a thumb): the time of the last refresh stays. */
    void replaceAmbient(JSONObject data) {
        sp.edit().putString("ambient", data.toString()).apply();
    }

    /** The last day it read, or null. */
    Ambient ambient() {
        String raw = sp.getString("ambient", null);
        if (raw == null) return null;
        try {
            return Ambient.parse(new JSONObject(raw));
        } catch (JSONException e) {
            return null;
        }
    }

    long okAt() {
        return sp.getLong("ok_at", 0);
    }

    void saveFailure(String text, long at) {
        sp.edit().putString("failure", text).putLong("failure_at", at).apply();
    }

    // ── Refusals (0.5.2) ──────────────────────────────────────────────────────────────

    /** Refusals counted before the app gives the connection up. */
    static final int REFUSALS_TO_FORGET = 3;
    /** A refusal counts only this long after the one before (a burst is one). */
    static final long REFUSAL_GAP_MS = 30 * 60_000L;

    /**
     * The server refused the code (401). One refusal no longer ends the connection (a server restarting,
     * a proxy, a clock): it ends after 3, each at least 30 minutes after the one before. True: give up now.
     */
    boolean noteRefusal(long now) {
        long last = sp.getLong("refused_at", 0);
        int count = sp.getInt("refusals", 0);
        if (last > 0 && now - last < REFUSAL_GAP_MS) return count >= REFUSALS_TO_FORGET;
        count++;
        sp.edit().putInt("refusals", count).putLong("refused_at", now).apply();
        return count >= REFUSALS_TO_FORGET;
    }

    /** The server answered: the count starts again. */
    void clearRefusals() {
        if (sp.contains("refusals")) sp.edit().remove("refusals").remove("refused_at").apply();
    }

    /** The last problem, worded for him, or null when the last try worked. */
    String failure() {
        return sp.getString("failure", null);
    }

    /** 0.6.0: the plain twins' key as last fetched. */
    String plainKey() {
        return sp.getString("plain_key", null);
    }

    void setPlainKey(String key) {
        sp.edit().putString("plain_key", key).apply();
    }

    String pictureKey() {
        return sp.getString("picture_key", null);
    }

    void setPictureKey(String key) {
        sp.edit().putString("picture_key", key).apply();
    }

    /** 0.7.3: each screen's picture key as last fetched ("lock" or "home"), so a change to one screen fetches only its picture. */
    String screenKey(String screen) {
        return sp.getString(screen + "_key", null);
    }

    void setScreenKey(String screen, String key) {
        sp.edit().putString(screen + "_key", key).apply();
    }
}
