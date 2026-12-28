package app.kaaga.device;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * A reminder that rings. Rewritten for the new app around AlarmRule's five rules (PHONE_APP_RN_PLAN §A5), after the
 * owner's alarm rang in the background with nothing on screen to stop it until the phone was switched off:
 *
 *   1. While it sounds there is always something that stops it: this service's notification with Stop and Snooze,
 *      public on the lock screen, and the full-screen AlarmActivity where Android shows one.
 *   2. A volume key or the power key silences it; so does opening the app, which then shows it.
 *   3. It sounds for one minute, once more five minutes after it began, then leaves the plain reminder. The wake
 *      lock ends with the minute. It never sounds for ten minutes.
 *   4. It starts only when its notification can show (start() answers false otherwise, and saves why for the
 *      checklist); the caller then posts the plain reminder where it can.
 *   5. Snooze and the second ring are saved with the other alarms (Reminders.follow), so a restart sets them again
 *      and "cancel everything" cancels them.
 *
 * Every way a ring ends goes through end(), which asks AlarmRule.after what follows.
 */
public final class AlarmService extends Service {
    static final String CHANNEL = "alarms";
    static final String ACTION_RING = "app.kaaga.device.ALARM_RING";
    static final String ACTION_SNOOZE = "app.kaaga.device.ALARM_SNOOZE";
    static final String ACTION_STOP = "app.kaaga.device.ALARM_STOP";
    /** The app was opened while it rang (rule 2). */
    static final String ACTION_OPENED = "app.kaaga.device.ALARM_OPENED";
    /** A volume key, seen by the alarm's own screen (rule 2). */
    static final String ACTION_VOLUME = "app.kaaga.device.ALARM_VOLUME";
    /** Disconnect, sign-out or "reminders off" (rule 5). */
    static final String ACTION_CANCEL = "app.kaaga.device.ALARM_CANCEL";
    /** The alarm's screen listens for this to close itself. */
    static final String ACTION_STOPPED = "app.kaaga.device.ALARM_STOPPED";
    /** And for this to show a newer alarm's words. */
    static final String ACTION_RINGING = "app.kaaga.device.ALARM_RINGING";
    /** Sent by the system when a volume changes (a volume key pressed anywhere). Not in the SDK's constants, but stable since Android 2. */
    private static final String VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION";
    static final int NOTE_ID = 0x5a1a;

    /** What is sounding now, or null (the alarm's screen and the app read these). */
    static volatile String ringingId;
    static volatile String ringingText;
    /** What was silenced by a key and still waits for Stop or Snooze: the app shows it when opened. */
    static volatile String waitingId;
    static volatile String waitingText;

    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private AudioFocusRequest focus;
    private Vibrator vibrator;
    private PowerManager.WakeLock wake;
    /** Lights the display and keeps it on for the minute it sounds: Stop is there to be seen, and only a key can turn it off. */
    private PowerManager.WakeLock display;
    /** Which ring of this reminder is sounding (1 or 2), and when its first ring began. */
    private int ring = 1;
    private long began;
    private long soundingSince;
    private boolean keysHeard;
    private final Runnable timeout = () -> end(AlarmRule.End.UNANSWERED);

    /** Rule 2: the keys, heard only while it sounds. */
    private final BroadcastReceiver keys = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            if (ringingId == null) return;
            // The first second is the alarm's own doing (its sound starting, the screen waking), not a key.
            if (System.currentTimeMillis() - soundingSince < 1000L) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                if (AlarmRule.isPowerKey(display != null && display.isHeld(), AlarmActivity.isUp())) end(AlarmRule.End.SCREEN_OFF);
            } else if (VOLUME_CHANGED.equals(intent.getAction())) end(AlarmRule.End.VOLUME_KEY);
        }
    };

    /** Whether the alarm's own notification can show now (rule 4). */
    static AlarmRule.Start mayRing(Context ctx) {
        Prefs p = Prefs.of(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        boolean notifications = nm != null && nm.areNotificationsEnabled();
        NotificationChannel own = nm == null ? null : nm.getNotificationChannel(CHANNEL);
        boolean channel = own == null || own.getImportance() != NotificationManager.IMPORTANCE_NONE;
        return AlarmRule.mayRing(p.connected(), p.remindersOn(), notifications, channel);
    }

    /** From ReminderAlarm: ring this reminder. False when it may not or could not start: the caller posts the plain reminder. */
    static boolean start(Context ctx, String id, String text) {
        AlarmRule.Start may = mayRing(ctx);
        // The checklist reads this: why the last alarm did not ring, in the rule's own word.
        Prefs.of(ctx).setAlarmStart(may.name(), System.currentTimeMillis());
        if (may != AlarmRule.Start.RING) return false;
        try {
            Intent i = new Intent(ctx, AlarmService.class).setAction(ACTION_RING).putExtra(Reminders.EXTRA_ID, id).putExtra(Reminders.EXTRA_TEXT, text);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
            else ctx.startService(i);
            return true;
        } catch (RuntimeException e) {
            // Android 12+ may refuse a foreground service from the background (an inexact alarm): the plain reminder shows.
            return false;
        }
    }

    /** Rule 2, for the app's own screen: it came to the front. Silences a sounding alarm; answers what the app should show, or null. */
    static String[] appOpened(Context ctx) {
        if (ringingId != null) {
            String[] shown = {ringingId, ringingText};
            send(ctx, ACTION_OPENED, ringingId, ringingText);
            return shown;
        }
        return waitingId == null ? null : new String[] {waitingId, waitingText};
    }

    /** Rule 5: nothing sounds and nothing waits (Disconnect, sign-out, "reminders off"). */
    static void cancel(Context ctx) {
        if (ringingId != null) send(ctx, ACTION_CANCEL, ringingId, ringingText);
        waitingId = null;
        waitingText = null;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(NOTE_ID);
    }

    static void send(Context ctx, String action, String id, String text) {
        try {
            ctx.startService(intentFor(ctx, action, id, text));
        } catch (RuntimeException ignored) {
            // The service cannot start from here: the ring's own minute ends it.
        }
    }

    /** An action's intent carries the reminder, so Stop and Snooze work on a waiting alarm after the app's process was ended. */
    static Intent intentFor(Context ctx, String action, String id, String text) {
        return new Intent(ctx, AlarmService.class).setAction(action).putExtra(Reminders.EXTRA_ID, id).putExtra(Reminders.EXTRA_TEXT, text);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        String id = intent == null ? null : intent.getStringExtra(Reminders.EXTRA_ID);
        String text = intent == null ? null : intent.getStringExtra(Reminders.EXTRA_TEXT);
        if (!ACTION_RING.equals(action)) {
            AlarmRule.End how = ACTION_SNOOZE.equals(action) ? AlarmRule.End.SNOOZE : ACTION_OPENED.equals(action) ? AlarmRule.End.APP_OPENED : ACTION_VOLUME.equals(action) ? AlarmRule.End.VOLUME_KEY : ACTION_CANCEL.equals(action) ? AlarmRule.End.CANCELLED : AlarmRule.End.STOP;
            if (ringingId != null) end(how);
            else answerWaiting(how, id, text);
            return START_NOT_STICKY;
        }
        if (id == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            // A second alarm while one sounds: the newer one takes the screen, the older one stays as its plain reminder.
            if (ringingId != null && !ringingId.equals(AlarmRule.baseId(id))) {
                Reminders.ring(this, ringingId, ringingText);
                quiet();
            }
            long now = System.currentTimeMillis();
            ring = AlarmRule.ringOf(id);
            ringingId = AlarmRule.baseId(id);
            ringingText = text;
            // The second ring begins five minutes after the first began, so the first began that long ago.
            began = ring == 1 ? now : now - AlarmRule.AGAIN_AFTER_MS;
            waitingId = null;
            waitingText = null;
            startForeground(NOTE_ID, notification(ringingId, text, true));
            play();
            listen();
            sendBroadcast(new Intent(ACTION_RINGING).setPackage(getPackageName()));
            // The app may be open already: its own sheet with Stop comes up.
            Door.emit("changed", null);
            main.removeCallbacks(timeout);
            main.postDelayed(timeout, AlarmRule.ringFor(AlarmRule.RING_MS));
        } catch (RuntimeException e) {
            ringingId = null;
            quiet();
            Reminders.ring(this, AlarmRule.baseId(id), text);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** Stop or Snooze on an alarm a key had silenced (nothing sounds; the notification was waiting). */
    private void answerWaiting(AlarmRule.End how, String id, String text) {
        String base = id != null ? AlarmRule.baseId(id) : waitingId;
        String words = text != null ? text : waitingText;
        waitingId = null;
        waitingText = null;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(NOTE_ID);
        if (base != null) {
            // Answered: the second ring a silenced first one had booked is not wanted any more.
            Reminders.unfollow(this, AlarmRule.againId(base));
            if (how == AlarmRule.End.SNOOZE) Reminders.follow(this, AlarmRule.snoozeId(base), System.currentTimeMillis() + AlarmRule.SNOOZE_MS, words);
        }
        sendBroadcast(new Intent(ACTION_STOPPED).setPackage(getPackageName()));
        // Answered: the app's sheet closes (it reads the state again).
        Door.emit("changed", null);
        stopSelf();
    }

    /** The alarm's notification. `sounding`: it rings now (it cannot be swiped away, and it brings the full screen). */
    private Notification notification(String id, String text, boolean sounding) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel c = new NotificationChannel(CHANNEL, getString(R.string.alarm_channel), NotificationManager.IMPORTANCE_HIGH);
            c.setDescription(getString(R.string.alarm_channel_description));
            // The sound and vibration are played by the service, for its one minute, not by the notification.
            c.setSound(null, null);
            c.enableVibration(false);
            c.setBypassDnd(true);
            c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(c);
        }
        String body = text == null || text.isEmpty() ? getString(R.string.reminder_plain) : text;
        int mutable = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent full = PendingIntent.getActivity(this, 11, new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION), mutable);
        PendingIntent snooze = PendingIntent.getService(this, 12, intentFor(this, ACTION_SNOOZE, id, text), mutable);
        PendingIntent stop = PendingIntent.getService(this, 13, intentFor(this, ACTION_STOP, id, text), mutable);
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_buddy)
                .setColor(getColor(R.color.accent_fill))
                .setContentTitle(getString(sounding ? R.string.alarm_title : R.string.alarm_waiting_title))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(sounding)
                .setContentIntent(sounding ? full : PendingIntent.getActivity(this, 14, OpenApp.at(this, "").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), mutable))
                // Stop first: it is the one a hurried thumb should find.
                .addAction(new Notification.Action.Builder(null, getString(R.string.alarm_stop), stop).build())
                .addAction(new Notification.Action.Builder(null, getString(R.string.alarm_snooze), snooze).build());
        if (sounding) b.setFullScreenIntent(full, true);
        // A waiting one swiped away is a Stop.
        else b.setDeleteIntent(stop);
        return b.build();
    }

    private void play() {
        soundingSince = System.currentTimeMillis();
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null && wake == null) {
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kaaga:alarm");
            wake.acquire(AlarmRule.RING_MS + AlarmRule.WAKE_SLACK_MS);
        }
        lightDisplay(pm);
        boolean onCall = onCall();
        AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        Uri sound = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        // On a phone call, or while one rings, it shows and buzzes but never sounds into it.
        if (!onCall) try {
            player = new MediaPlayer();
            player.setAudioAttributes(alarm);
            player.setDataSource(this, sound);
            player.setLooping(true);
            player.prepare();
            player.start();
            // A call that comes in while it sounds takes the sound; the screen, the buzz and the second ring stay.
            AudioManager am = getSystemService(AudioManager.class);
            if (am != null) {
                focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(alarm).setOnAudioFocusChangeListener((change) -> {
                    if (change < 0 && onCall()) releasePlayer();
                }, main).build();
                am.requestAudioFocus(focus);
            }
        } catch (Exception e) {
            // No sound to play (a phone without one): the vibration and the screen still ring.
            releasePlayer();
        }
        vibrator = getSystemService(Vibrator.class);
        if (vibrator != null && vibrator.hasVibrator()) vibrator.vibrate(VibrationEffect.createWaveform(new long[] {0, 700, 600}, 0), alarm);
    }

    /** Refused (Android 14 may, without its permission): the display is left alone, and its going off means nothing. */
    @SuppressWarnings("deprecation")
    private void lightDisplay(PowerManager pm) {
        if (pm == null || display != null) return;
        try {
            display = pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP, "kaaga:alarm-display");
            display.acquire(AlarmRule.RING_MS + AlarmRule.WAKE_SLACK_MS);
        } catch (RuntimeException e) {
            display = null;
        }
    }

    /** Rule 2: hear the keys while it sounds. */
    private void listen() {
        if (keysHeard) return;
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        f.addAction(VOLUME_CHANGED);
        // Both are the system's own broadcasts.
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(keys, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(keys, f);
        keysHeard = true;
    }

    /** A call is ringing or going on (needs no permission). */
    private boolean onCall() {
        AudioManager am = getSystemService(AudioManager.class);
        if (am == null) return false;
        int mode = am.getMode();
        return mode == AudioManager.MODE_RINGTONE || mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION;
    }

    private void releasePlayer() {
        if (focus != null) {
            AudioManager am = getSystemService(AudioManager.class);
            if (am != null) am.abandonAudioFocusRequest(focus);
            focus = null;
        }
        if (player == null) return;
        try {
            player.stop();
        } catch (IllegalStateException ignored) {
            // not started
        }
        player.release();
        player = null;
    }

    /** The sound and the vibration stop, the keys are not heard any more, the wake lock goes. */
    private void quiet() {
        main.removeCallbacks(timeout);
        releasePlayer();
        if (vibrator != null) vibrator.cancel();
        if (keysHeard) {
            try {
                unregisterReceiver(keys);
            } catch (IllegalArgumentException ignored) {
                // not registered
            }
            keysHeard = false;
        }
        if (wake != null && wake.isHeld()) wake.release();
        wake = null;
        if (display != null && display.isHeld()) display.release();
        display = null;
    }

    /** A ring ends, by any of its ways: the rule says what follows. */
    private void end(AlarmRule.End how) {
        String id = ringingId;
        String text = ringingText;
        long now = System.currentTimeMillis();
        AlarmRule.After after = AlarmRule.after(how, ring, began, now);
        quiet();
        ringingId = null;
        ringingText = null;
        if (id != null) {
            if (after.ringAgainAt > 0) Reminders.follow(this, how == AlarmRule.End.SNOOZE ? AlarmRule.snoozeId(id) : AlarmRule.againId(id), after.ringAgainAt, text);
            if (how == AlarmRule.End.STOP || how == AlarmRule.End.CANCELLED) {
                Reminders.unfollow(this, AlarmRule.againId(id));
                if (how == AlarmRule.End.CANCELLED) Reminders.unfollow(this, AlarmRule.snoozeId(id));
            }
        }
        sendBroadcast(new Intent(ACTION_STOPPED).setPackage(getPackageName()));
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (after.keepControls && id != null && nm != null) {
            // Silenced by a key or by opening the app: Stop and Snooze stay in reach, in a notification that can be swiped.
            waitingId = id;
            waitingText = text;
            stopForeground(STOP_FOREGROUND_DETACH);
            nm.notify(NOTE_ID, notification(id, text, false));
        } else {
            stopForeground(STOP_FOREGROUND_REMOVE);
        }
        if (after.leaveNote && id != null) Reminders.ring(this, id, text);
        // However it ended, the app's sheet follows: it stays with Stop and Snooze, or closes.
        Door.emit(after.showInApp ? "alarm" : "changed", null);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        quiet();
        super.onDestroy();
    }
}
