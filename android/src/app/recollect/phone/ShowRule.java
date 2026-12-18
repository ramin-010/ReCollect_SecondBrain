package app.recollect.phone;

import java.util.Calendar;

/**
 * True when shown, on the phone (ECOSYSTEM_V2_PLAN §4.13, stage 6; app 0.6.0). The buddy's words show only
 * before their end time, outside quiet hours and while not answered on this phone; otherwise the plain
 * picture (the same day without them). The app sets itself an alarm for the next moment that changes, so this
 * holds offline and with or without the live wallpaper. Pure (no Android): tested on the PC
 * (android/test/ShowRuleTest.java, run by `node build.mjs --test`).
 */
final class ShowRule {
    private ShowRule() {}

    /** The words may show now: not past their end time (0: none known, an older server), not in quiet hours, not answered here. */
    static boolean wordsNow(long now, long until, boolean quiet, boolean answeredHere) {
        if (quiet || answeredHere) return false;
        return until <= 0 || now < until;
    }

    /** Is minute-of-day `m` inside quiet hours from..to (they may cross midnight; from == to: none)? */
    static boolean inQuiet(int m, int from, int to) {
        if (from == to) return false;
        return from < to ? (m >= from && m < to) : (m >= from || m < to);
    }

    /** The next time at minute-of-day `minute` after `now` (today's when still to come, else tomorrow's), in millis. */
    static long nextAt(Calendar now, int minute) {
        Calendar c = (Calendar) now.clone();
        c.set(Calendar.HOUR_OF_DAY, minute / 60);
        c.set(Calendar.MINUTE, minute % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        if (c.getTimeInMillis() <= now.getTimeInMillis()) c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }

    /** Minutes between the day's reads while he is awake (Schedule; 0.5.1: was half an hour). */
    static final int EVERY = 15;
    /** 12-18: minutes between the day's reads in quiet hours (no pictures then; the reminders' alarms still come). */
    static final int QUIET_EVERY = 60;
    /** The day's turns, in minutes after midnight: just after midnight for the new date, noon and 18:00. */
    private static final int[] TURNS = {1, 12 * 60, 18 * 60};

    /** Minutes from minute-of-day `m` forward to minute-of-day `target` (1..1440; never 0). */
    static int until(int m, int target) {
        int d = ((target - m) % 1440 + 1440) % 1440;
        return d == 0 ? 1440 : d;
    }

    /**
     * Minutes until the phone reads the day again, from minute-of-day `m` (Schedule). In quiet hours the pictures wait for
     * their end, which is a turn too (a minute after it, so the morning shows); 12-18: the day is still read every
     * QUIET_EVERY minutes, so a reminder made at night for the early morning reaches the phone's alarms (it waited for the
     * end before, and rang nowhere).
     */
    static int nextRefreshIn(int m, boolean quiet, int from, int to) {
        int next = EVERY;
        for (int t : TURNS) next = Math.min(next, until(m, t));
        if (quiet && from != to) {
            int end = until(m, (to + 1) % 1440);
            next = Math.min(next, end);
            if (inQuiet((m + next) % 1440, from, to)) next = Math.min(QUIET_EVERY, end);
        }
        return next;
    }

    /**
     * The next moment a picture must change by itself: the earliest end time still to come, or quiet hours
     * starting or ending (when they are on); 0 when there is none.
     */
    static long nextSwitch(Calendar now, long[] untils, boolean quietOn, int from, int to) {
        long t = now.getTimeInMillis();
        long next = 0;
        for (long u : untils) if (u > t && (next == 0 || u < next)) next = u;
        if (quietOn && from != to) {
            long start = nextAt(now, from);
            long end = nextAt(now, to);
            if (next == 0 || start < next) next = start;
            if (end < next) next = end;
        }
        return next;
    }
}
