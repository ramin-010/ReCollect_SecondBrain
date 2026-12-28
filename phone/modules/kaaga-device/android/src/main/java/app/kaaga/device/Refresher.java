package app.kaaga.device;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import org.json.JSONObject;

import java.io.IOException;
import java.util.Calendar;

/**
 * One refresh: read the day's lines, update the widget, and (outside quiet hours, when something
 * changed) fetch the picture at the screen's size and set it where he chose. If the server can't be
 * reached, nothing on the phone changes: no error picture, the last one stays.
 */
final class Refresher {
    static final String TAG = "Recollect";

    /** What a refresh did, for the settings screen. */
    static final class Outcome {
        final boolean ok;
        final String problem;
        final boolean revoked;

        Outcome(boolean ok, String problem, boolean revoked) {
            this.ok = ok;
            this.problem = problem;
            this.revoked = revoked;
        }
    }

    private Refresher() {}

    /** "light" or "dark" for the picture: his choice, or the phone's dark mode for System. */
    static String pictureTheme(Context ctx, String choice) {
        if (Prefs.THEME_LIGHT.equals(choice) || Prefs.THEME_DARK.equals(choice)) return choice;
        int night = ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return night == Configuration.UI_MODE_NIGHT_YES ? Prefs.THEME_DARK : Prefs.THEME_LIGHT;
    }

    /** Sets the reminders' alarms from the day's JSON and tells the server when the set it holds changed (a failure waits for the next refresh). */
    private static void reminders(Context ctx, Prefs p, Api api, JSONObject data) {
        if (!p.remindersOn()) {
            Reminders.cancelAll(ctx);
            return;
        }
        java.util.List<Reminders.Alarm> alarms = Reminders.parse(data.optJSONArray("alarms"));
        java.util.List<String> held = Reminders.schedule(ctx, alarms);
        // 12-18: each id with its time, and a phone holding none forgets what it told: the server forgets that the phone
        // holds a reminder it moved sooner or set again (Undo), under the same id, and must hear it again (else it emailed it
        // as well, or with emails off marked it failed).
        StringBuilder key = new StringBuilder();
        for (String id : held) {
            for (Reminders.Alarm a : alarms) {
                if (a.id.equals(id)) {
                    key.append(id).append('@').append(a.at).append(',');
                    break;
                }
            }
        }
        if (held.isEmpty()) p.setAlarmsAcked("");
        if (held.isEmpty() || key.toString().equals(p.alarmsAcked())) return;
        try {
            api.remindersScheduled(held);
            p.setAlarmsAcked(key.toString());
        } catch (Api.Failure ignored) {
            // told at the next refresh; meanwhile the server may still email one of them
        }
    }

    /** 12-18: told after every refresh (the job's, a screen-on's), so the app's open pages show the new day and pictures. */
    static volatile Runnable listener;

    /** `force`: Refresh now and his own changes (they set the picture even in quiet hours, and fetch it again). */
    static synchronized Outcome run(Context ctx, boolean force) {
        Outcome out = runOnce(ctx, force);
        Runnable l = listener;
        if (l != null) l.run();
        return out;
    }

    private static Outcome runOnce(Context ctx, boolean force) {
        Prefs p = Prefs.of(ctx);
        String server = p.server();
        String token = p.token();
        if (server == null || token == null) return new Outcome(false, null, false);
        // 0.7.3 (the owner, 11-22: the widget is optional): the home picture shows everything, the widget's item too; the
        // widget is there for its Later button. (0.7.0 left the widget's item off the picture with card=0.)
        boolean placed = false;
        Api api = new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home"));
        boolean titles = !p.hideTitles();
        long now = System.currentTimeMillis();
        long started = System.currentTimeMillis();
        int fetched = 0;
        try {
            // 0.7.0: a Later tapped on the widget that waits goes first, so the day read next already moved on from it.
            Laters.flush(ctx, api);
            boolean quiet = p.inQuietHours(Calendar.getInstance());
            JSONObject data = api.widget(titles, quiet);
            p.clearRefusals();
            long dayMs = System.currentTimeMillis() - started;
            // 12-18: a read of its own in quiet hours (the hourly one, a screen-on) only sets the reminders' alarms. The
            // server's quiet day has another shape (no end times, no questions, no plain key) and the pictures kept here
            // were drawn from the day before quiet hours: saved, it could put a picture's old words back on the lock screen
            // at night (a question that was the line reads as no words, so the words picture passes for the plain one) or
            // show them at the end of quiet hours until the next read. The day and the pictures wait for the first read after.
            if (quiet && !force) {
                reminders(ctx, p, api, data);
                android.util.Log.i(TAG, "refresh: quiet hours, alarms only, day " + dayMs + " ms");
                return new Outcome(true, null, false);
            }
            p.saveAmbient(data, now);
            DayWidget.updateAll(ctx);
            Ambient a = Ambient.parse(data);
            // 0.6.0: the answers given on this phone that wait go first, then the questions' notifications.
            Asks.flush(ctx, api);
            Asks.show(ctx, a);
            // A new note from the buddy: one notification (quiet hours and the day's limit allowing).
            if (!Session.inFront) Notes.maybeNotify(ctx, a);
            // 0.5.0: the reminders to come ring on this phone; the server is told which, so no email goes for them.
            reminders(ctx, p, api, data);
            // 0.9.0 (PHONE_UPDATE_PLAN): at most every 12 hours, whether a newer app is out (one notification per version).
            Updates.maybeCheck(ctx);
            boolean anywhere = p.home() || p.lock();
            // The QA app (build.mjs --qa) fetches the home picture for its preview even with both screens
            // off, and sets nothing: a test of the pictures never touches his wallpapers.
            boolean previewOnly = BuildConfig.QA && !anywhere;
            if ((anywhere || previewOnly) && (force || !p.inQuietHours(Calendar.getInstance()))) {
                String theme = pictureTheme(ctx, p.theme());
                int[] size = Wallpapers.screenSize(ctx);
                // The live lock screen (0.4.0): the app's live wallpaper draws both pictures itself (no
                // system zoom), with a band under the lock picture's words for the notification icons.
                boolean live = p.lock() && p.live() && Live.active(ctx);
                // The home screen shows its wallpaper zoomed (Android 11+); the lock screen doesn't (checked on his phone 11-16).
                float zoom = live ? 1f : Wallpapers.homeZoom();
                // His choices that shape every picture; each picture's own key comes from the server.
                // Stage 11: each screen its own look (his decision 4).
                ScreenLook lockLook = p.lockLook();
                ScreenLook homeLook = p.homeLook();
                // 0.7.0: which item the home picture leaves out (the widget's card) is one of them too.
                String choices = theme + "|" + size[0] + "x" + size[1] + "|" + titles + "|" + p.home() + "|" + p.lock() + "|" + ScreenLook.key(lockLook, homeLook) + "|" + zoom + "|" + live
                        + "|layout:" + p.layout("lock") + "/" + p.layout("home")
                        + "|card:" + (placed ? (a.next != null ? a.next.id : "-") : "off");
                String key = a.pictureKey() + "|" + choices;
                // 0.5.2: pictures are fetched only when they changed (the server's key, his choices), even for
                // Refresh now (it re-downloaded both full-screen pictures every time); `force` still sets them in quiet hours.
                boolean changed = !key.equals(p.pictureKey()) || (live && !Live.hasPictures(ctx));
                // 0.6.0: the plain twins (no words from the buddy), fetched when the day has words and they changed:
                // their own key (the server's, without the words) and his choices, so new words alone fetch nothing more.
                boolean words = a.line != null || a.hasInsight;
                String plainKey = a.plainKey == null ? null : a.plainKey + "|" + choices;
                boolean plainChanged = words && plainKey != null && !plainKey.equals(p.plainKey());
                if (live && changed) {
                    // Both at once, each on its own connection (the lock call's icon band stays its own).
                    byte[][] lockAndHome = both(api, new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home")),size, theme, titles, lockLook, homeLook, 1f, true, true, true);
                    fetched = 2;
                    byte[] lockPng = lockAndHome[0];
                    String slot = api.lastIcons;
                    byte[] homePng = lockAndHome[1];
                    Live.save(ctx, lockPng, slot, homePng);
                    Wallpapers.clearLock(ctx);
                    p.setPictureKey(key);
                }
                if (live && plainChanged) {
                    Api plainApi = new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home"));
                    byte[] lockPlain = plainApi.wallpaper(size[0], size[1], theme, titles, "lock", lockLook.style, lockLook.color, 1f, true, true);
                    String plainSlot = plainApi.lastIcons;
                    byte[] homePlain = plainApi.wallpaper(size[0], size[1], theme, titles, "home", homeLook.style, homeLook.color, 1f, false, true);
                    fetched += 2;
                    Live.savePlain(ctx, lockPlain, plainSlot, homePlain);
                    p.setPlainKey(plainKey);
                } else if (!live && (changed || plainChanged) && !previewOnly) {
                    // 0.6.0: all four pictures are kept; Pictures shows the right one now and switches at the next end time.
                    // 0.7.3 (the owner: a new look took too long to show): only the screen whose own key changed is fetched,
                    // the wallpapers are set as soon as those pictures are in, and the plain twins come after, side by side.
                    String common = theme + "|" + size[0] + "x" + size[1] + "|" + titles + "|" + a.pictureKey();
                    String lockKey = common + "|" + lockLook.style + ":" + lockLook.color + "|" + p.layout("lock") + "|" + zoom;
                    String homeKey = common + "|" + homeLook.style + ":" + homeLook.color + "|" + p.layout("home") + "|" + zoom + "|card:" + (placed ? (a.next != null ? a.next.id : "-") : "off");
                    boolean lockNew = p.lock() && (changed && !lockKey.equals(p.screenKey("lock")) || !Pictures.has(ctx, Pictures.LOCK));
                    boolean homeNew = p.home() && (changed && !homeKey.equals(p.screenKey("home")) || !Pictures.has(ctx, Pictures.HOME));
                    byte[][] lockAndHome = lockNew || homeNew ? both(api, new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home")), size, theme, titles, lockLook, homeLook, zoom, lockNew, homeNew, false) : new byte[2][];
                    Pictures.keep(ctx, Pictures.LOCK, lockAndHome[0]);
                    Pictures.keep(ctx, Pictures.HOME, lockAndHome[1]);
                    fetched = (lockAndHome[0] == null ? 0 : 1) + (lockAndHome[1] == null ? 0 : 1);
                    if (changed) {
                        Wallpapers.beforeFirstPicture(ctx, p.keepCopy());
                        if (lockNew) p.setScreenKey("lock", lockKey);
                        if (homeNew) p.setScreenKey("home", homeKey);
                        p.setPictureKey(key);
                    }
                    // On the screens now (the twins may still be the old look's for a moment: they follow next).
                    Pictures.forget(ctx);
                    Pictures.apply(ctx);
                    // Set: the app says so now, not when the twins are in too (some seconds later).
                    Door.picturesSet();
                    if (words && (plainChanged || lockNew || homeNew)) {
                        byte[][] plain = bothPlain(new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home")), new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home")), size, theme, titles, lockLook, homeLook, zoom, p.lock() && (plainChanged || lockNew), p.home() && (plainChanged || homeNew));
                        Pictures.keep(ctx, Pictures.LOCK_PLAIN, plain[0]);
                        Pictures.keep(ctx, Pictures.HOME_PLAIN, plain[1]);
                        fetched += (plain[0] == null ? 0 : 1) + (plain[1] == null ? 0 : 1);
                        if (plainKey != null) p.setPlainKey(plainKey);
                        // The twins' files changed under the same names: the apply below sets them again (a screen showing
                        // its twin, in quiet hours or after its words' end, kept the old one: found on his phone, 11-22).
                        Pictures.forget(ctx);
                    }
                } else if (!live && changed) {
                    // Each screen its own picture: the lock screen the ring and the buddy's line, the home screen the day in numbers.
                    // The QA app also keeps the live lock picture (with its band) for its preview.
                    byte[][] lockAndHome = both(api, new Api(server, token).withoutCard(placed).withLayouts(p.layout("lock"), p.layout("home")),size, theme, titles, lockLook, homeLook, zoom, p.lock() || previewOnly, p.home() || previewOnly, previewOnly);
                    byte[] lockPng = lockAndHome[0];
                    byte[] homePng = lockAndHome[1];
                    fetched = (lockPng == null ? 0 : 1) + (homePng == null ? 0 : 1);
                    if (previewOnly && lockPng != null) Live.save(ctx, lockPng, api.lastIcons, null);
                    Bitmap lockPicture = lockPng == null ? null : BitmapFactory.decodeByteArray(lockPng, 0, lockPng.length);
                    Bitmap homePicture = homePng == null ? null : BitmapFactory.decodeByteArray(homePng, 0, homePng.length);
                    if ((lockPng != null && lockPicture == null) || (homePng != null && homePicture == null)) throw new Api.Failure(Api.Failure.BAD_DATA, 200, null);
                    if (!previewOnly) Wallpapers.beforeFirstPicture(ctx, p.keepCopy());
                    if (homePicture != null && !previewOnly) {
                        Wallpapers.set(ctx, homePicture, true, false);
                        homePicture.recycle();
                    }
                    if (lockPicture != null && !previewOnly) Wallpapers.set(ctx, lockPicture, false, true);
                    if (lockPicture != null) lockPicture.recycle();
                    if (homePicture != null && previewOnly) homePicture.recycle();
                    p.setPictureKey(key);
                }
            }
            // 0.6.0: the right picture on each screen now (the words, or the plain twin), and the alarm for the next change.
            Pictures.apply(ctx);
            // Stage 11 (his item 10c): when the pictures last changed, for the permissions checklist and the diagnostics.
            if (fetched > 0) p.setPicturesAt(System.currentTimeMillis());
            // Times and counts only (never what the day holds): enough to see what a refresh costs.
            android.util.Log.i(TAG, "refresh: day " + dayMs + " ms, " + fetched + " picture(s), total " + (System.currentTimeMillis() - started) + " ms" + (force ? " (asked)" : ""));
            return new Outcome(true, null, false);
        } catch (Api.Failure f) {
            // 0.5.2: one refusal keeps the connection (it ends after 3, at least 30 minutes apart).
            boolean refused = f.kind == Api.Failure.REVOKED;
            boolean giveUp = refused && p.noteRefusal(now);
            String problem = refused && !giveUp ? ctx.getString(R.string.fail_refused) : words(ctx, f, server);
            p.saveFailure(problem, now);
            DayWidget.updateAll(ctx);
            android.util.Log.i(TAG, "refresh failed: kind " + f.kind + (refused ? giveUp ? " (refused: gave up)" : " (refused: kept)" : ""));
            return new Outcome(false, problem, giveUp);
        } catch (IOException | RuntimeException e) {
            String problem = ctx.getString(R.string.fail_wallpaper);
            p.saveFailure(problem, now);
            return new Outcome(false, problem, false);
        } catch (Exception e) {
            String problem = ctx.getString(R.string.fail_data);
            p.saveFailure(problem, now);
            return new Outcome(false, problem, false);
        }
    }

    /**
     * The lock and home pictures at once (0.5.2: they came one after another), each on its own Api so the
     * lock call's icon band stays its own; null for a screen not wanted. A failure of either is the refresh's.
     */
    private static byte[][] both(Api lockApi, Api homeApi, int[] size, String theme, boolean titles, ScreenLook lockLook, ScreenLook homeLook, float homeZoom, boolean lock, boolean home, boolean lockIcons) throws Api.Failure {
        final byte[][] out = new byte[2][];
        final Api.Failure[] homeFailed = new Api.Failure[1];
        Thread second = null;
        if (home) {
            second = new Thread(() -> {
                try {
                    out[1] = homeApi.wallpaper(size[0], size[1], theme, titles, "home", homeLook.style, homeLook.color, homeZoom);
                } catch (Api.Failure f) {
                    homeFailed[0] = f;
                }
            }, "recollect-home-picture");
            second.start();
        }
        // 0.7.3 (his phone, 11-22): the lock screen now shows its picture zoomed as the home screen does (the words reached
        // the edges), so its words are drawn for the same zoom; the live wallpaper draws itself at 1.
        if (lock) out[0] = lockApi.wallpaper(size[0], size[1], theme, titles, "lock", lockLook.style, lockLook.color, lockIcons ? 1f : homeZoom, lockIcons);
        if (second != null) {
            try {
                second.join();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new Api.Failure(Api.Failure.UNREACHABLE, 0, e);
            }
            if (homeFailed[0] != null) throw homeFailed[0];
        }
        return out;
    }

    /** The plain twins (no words from the buddy) of both screens at once; null for a screen not wanted. */
    private static byte[][] bothPlain(Api lockApi, Api homeApi, int[] size, String theme, boolean titles, ScreenLook lockLook, ScreenLook homeLook, float homeZoom, boolean lock, boolean home) throws Api.Failure {
        final byte[][] out = new byte[2][];
        final Api.Failure[] homeFailed = new Api.Failure[1];
        Thread second = null;
        if (home) {
            second = new Thread(() -> {
                try {
                    out[1] = homeApi.wallpaper(size[0], size[1], theme, titles, "home", homeLook.style, homeLook.color, homeZoom, false, true);
                } catch (Api.Failure f) {
                    homeFailed[0] = f;
                }
            }, "recollect-home-plain");
            second.start();
        }
        if (lock) out[0] = lockApi.wallpaper(size[0], size[1], theme, titles, "lock", lockLook.style, lockLook.color, homeZoom, false, true);
        if (second != null) {
            try {
                second.join();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new Api.Failure(Api.Failure.UNREACHABLE, 0, e);
            }
            if (homeFailed[0] != null) throw homeFailed[0];
        }
        return out;
    }

    /** A failure in his words: what went wrong and what to do next. */
    static String words(Context ctx, Api.Failure f, String server) {
        switch (f.kind) {
            case Api.Failure.UNREACHABLE:
                return ctx.getString(R.string.fail_unreachable, ConnectLink.hostOf(server));
            case Api.Failure.REVOKED:
                return ctx.getString(R.string.fail_revoked);
            case Api.Failure.FORBIDDEN:
                return ctx.getString(R.string.fail_forbidden);
            case Api.Failure.BAD_DATA:
                return ctx.getString(R.string.fail_data);
            default:
                return ctx.getString(R.string.fail_server, f.status);
        }
    }
}
