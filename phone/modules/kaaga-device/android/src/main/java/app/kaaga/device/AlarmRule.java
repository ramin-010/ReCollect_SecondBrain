package app.kaaga.device;

/**
 * The ringing alarm's rules (PHONE_APP_RN_PLAN §A5; the owner, 12-25: "when alarm rang it rang in the bg and there
 * was no option to stop it, it just keeps going and going, and we had to switch off the phone"). Pure, so they run
 * on the PC (AlarmRuleTest); AlarmService and its helpers only carry them out.
 *
 *   1. It always shows something that stops it: its notification with Stop, and its full-screen screen where
 *      Android allows one.
 *   2. The power key and a volume key silence it. Opening the app silences it and shows it.
 *      (A volume key is an answer. The screen going off silences this ring only: a screen can go off by itself.)
 *   3. It stops by itself after one minute, rings once more five minutes after it began, then leaves a plain
 *      notification. It never rings for ten minutes.
 *   4. When Android will show neither the screen nor the notification, it does not start ringing at all, and the
 *      app's checklist says why.
 *   5. Snooze survives a restart; Disconnect and "reminders off" cancel everything, a snoozed one too.
 */
public final class AlarmRule {
    private AlarmRule() {}

    /** One ring lasts a minute (rule 3). */
    public static final long RING_MS = 60_000L;
    /** Unanswered, the second ring begins five minutes after the first began (rule 3). */
    public static final long AGAIN_AFTER_MS = 5 * 60_000L;
    /** A reminder rings by itself this many times: the first ring and one more (rule 3). */
    public static final int RINGS = 2;
    public static final long SNOOZE_MS = 10 * 60_000L;
    /** The wake lock outlives a ring by this much, and no longer. */
    public static final long WAKE_SLACK_MS = 15_000L;

    /** Whether an alarm may start ringing, or why not (rule 4). The checklist shows the reason in words. */
    public enum Start {
        RING,
        /** Signed out or disconnected: nothing of the last person's rings (rule 5). */
        NOT_CONNECTED,
        /** "Ring for my reminders" is off (rule 5). */
        REMINDERS_OFF,
        /** The app's notifications are off: nothing that stops it could show. */
        NOTIFICATIONS_OFF,
        /** The Alarms channel is turned off in Android's settings: the same. */
        ALARM_CHANNEL_OFF
    }

    /**
     * Rule 4. The notification with Stop is what must be showable; the full-screen screen is extra (Android 14 may
     * refuse it, and realme shows it only when it likes). Without the notification there is nothing to stop it with,
     * so it does not ring; the caller then posts the plain reminder where it can.
     */
    public static Start mayRing(boolean connected, boolean remindersOn, boolean notificationsOn, boolean alarmChannelOn) {
        if (!connected) return Start.NOT_CONNECTED;
        if (!remindersOn) return Start.REMINDERS_OFF;
        if (!notificationsOn) return Start.NOTIFICATIONS_OFF;
        if (!alarmChannelOn) return Start.ALARM_CHANNEL_OFF;
        return Start.RING;
    }

    /**
     * Whether the screen going off was the power key. A display that times out by itself must never silence an alarm (on
     * a phone that shows no full screen that would happen within seconds), so it counts only while the alarm keeps the
     * display on: by its own wake lock, or by its screen being up.
     */
    public static boolean isPowerKey(boolean displayHeldOn, boolean alarmScreenUp) {
        return displayHeldOn || alarmScreenUp;
    }

    /** What ended a ring. */
    public enum End {
        /** Nobody touched anything for RING_MS. */
        UNANSWERED,
        /** Stop on the screen or on the notification. */
        STOP,
        /** Snooze on the screen or on the notification. */
        SNOOZE,
        /** A volume key (rule 2): he heard it for certain. */
        VOLUME_KEY,
        /**
         * The power key (rule 2): the screen went off while the alarm was holding it on (isPowerKey). A pocket's
         * sensor can turn a screen off too, so this silences the ring but is not an answer: the second ring still comes.
         */
        SCREEN_OFF,
        /** The app was opened while it rang (rule 2). */
        APP_OPENED,
        /** A newer alarm took the screen. */
        REPLACED,
        /** Disconnect, sign-out or "reminders off" while it rang (rule 5). */
        CANCELLED
    }

    /** What follows a ring's end. */
    public static final class After {
        /** The sound and the vibration stop. Always true: every end silences. */
        public final boolean silent = true;
        /** It rings again at this time (epoch ms), or 0. */
        public final long ringAgainAt;
        /** The plain reminder notification stays, so the reminder is not lost. */
        public final boolean leaveNote;
        /** The ringing notification stays up, silent, with Stop and Snooze (he silenced it by a key: it is still his to answer). */
        public final boolean keepControls;
        /** The app shows the alarm on its own screen (it was opened to it). */
        public final boolean showInApp;

        After(long ringAgainAt, boolean leaveNote, boolean keepControls, boolean showInApp) {
            this.ringAgainAt = ringAgainAt;
            this.leaveNote = leaveNote;
            this.keepControls = keepControls;
            this.showInApp = showInApp;
        }
    }

    /**
     * Rules 2, 3 and 5 as one table. `ring` is which ring this was (1 or 2), `began` when the FIRST ring of this
     * reminder began, `now` the moment it ended.
     */
    public static After after(End end, int ring, long began, long now) {
        switch (end) {
            case UNANSWERED:
                // The first ring, unanswered: once more, five minutes after it began. The second: a plain notification.
                if (ring < RINGS) return new After(began + AGAIN_AFTER_MS, false, false, false);
                return new After(0, true, false, false);
            case SNOOZE:
                return new After(now + SNOOZE_MS, false, false, false);
            case VOLUME_KEY:
                // He heard it: silent at once, no second ring by itself, and Stop and Snooze stay in reach.
                return new After(0, false, true, false);
            case SCREEN_OFF:
                // Silent at once, Stop and Snooze in reach. Not an answer: the first ring still comes once more.
                return new After(ring < RINGS ? began + AGAIN_AFTER_MS : 0, false, true, false);
            case APP_OPENED:
                return new After(0, false, true, true);
            case REPLACED:
                // The older alarm is not lost: it stays as its plain notification.
                return new After(0, true, false, false);
            case STOP:
            case CANCELLED:
            default:
                return new After(0, false, false, false);
        }
    }

    /** How long this ring may sound: a minute, never more, whatever the caller asks. */
    public static long ringFor(long asked) {
        return asked <= 0 || asked > RING_MS ? RING_MS : asked;
    }

    private static final String SNOOZE = "snooze:";
    private static final String AGAIN = "again:";

    /** The id a snoozed reminder is saved and set under (so a restart sets it again: rule 5). */
    public static String snoozeId(String id) {
        return SNOOZE + baseId(id);
    }

    /** The id the second ring is set under. */
    public static String againId(String id) {
        return AGAIN + baseId(id);
    }

    /** The reminder's own id, whichever alarm of it this is. */
    public static String baseId(String id) {
        if (id == null) return "";
        if (id.startsWith(SNOOZE)) return id.substring(SNOOZE.length());
        if (id.startsWith(AGAIN)) return id.substring(AGAIN.length());
        return id;
    }

    /** Which ring an alarm id stands for: the second for an "again" alarm, else the first. */
    public static int ringOf(String id) {
        return id != null && id.startsWith(AGAIN) ? 2 : 1;
    }

    /**
     * Rule 5: whether a saved alarm is the app's own follow-up (a snooze or a second ring). The server never names
     * these, so a refresh must keep them when it replaces the list, and "cancel everything" must cancel them too.
     */
    public static boolean isFollowUp(String id) {
        return id != null && (id.startsWith(SNOOZE) || id.startsWith(AGAIN));
    }

    /** A follow-up whose time has passed by more than a ring's length is dropped at a restart, never rung late. */
    public static boolean stillDue(long at, long now) {
        return at > now - RING_MS;
    }
}
