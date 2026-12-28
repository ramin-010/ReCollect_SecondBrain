import app.kaaga.device.AlarmRule;
import app.kaaga.device.AlarmRule.After;
import app.kaaga.device.AlarmRule.End;
import app.kaaga.device.AlarmRule.Start;

/**
 * The alarm's five rules (PHONE_APP_RN_PLAN §A5), run on the PC:
 *   javac -d out native/java/app/kaaga/phone/AlarmRule.java native/test/AlarmRuleTest.java && java -cp out AlarmRuleTest
 */
public final class AlarmRuleTest {
    private static int passed;
    private static int failed;

    private static void check(String name, boolean ok) {
        if (ok) passed++;
        else failed++;
        System.out.println((ok ? "pass " : "FAIL ") + name);
    }

    public static void main(String[] args) {
        long t0 = 1_800_000_000_000L;

        // Rule 3: a minute, once more at five minutes, then a plain notification. Never ten minutes.
        check("a ring lasts one minute", AlarmRule.RING_MS == 60_000L);
        check("a ring is never longer than a minute, whatever is asked", AlarmRule.ringFor(10 * 60_000L) == 60_000L && AlarmRule.ringFor(0) == 60_000L && AlarmRule.ringFor(-5) == 60_000L);
        check("a shorter ring is allowed", AlarmRule.ringFor(20_000L) == 20_000L);
        After first = AlarmRule.after(End.UNANSWERED, 1, t0, t0 + AlarmRule.RING_MS);
        check("unanswered, the first ring comes once more five minutes after it began", first.ringAgainAt == t0 + 5 * 60_000L && !first.leaveNote);
        After second = AlarmRule.after(End.UNANSWERED, 2, t0, t0 + 6 * 60_000L);
        check("unanswered twice, it leaves the plain notification and rings no more", second.ringAgainAt == 0 && second.leaveNote);
        check("it sounds for two minutes in all at most", AlarmRule.RINGS * AlarmRule.RING_MS == 120_000L);
        check("the wake lock is held a little past a ring, not ten minutes", AlarmRule.RING_MS + AlarmRule.WAKE_SLACK_MS <= 90_000L);

        // Rule 2: the power key, a volume key and opening the app silence it.
        for (End end : End.values()) check("every end silences: " + end, AlarmRule.after(end, 1, t0, t0 + 1000).silent);
        After key = AlarmRule.after(End.VOLUME_KEY, 1, t0, t0 + 3000);
        check("a volume key silences it without a second ring, and Stop and Snooze stay in reach", key.ringAgainAt == 0 && key.keepControls && !key.leaveNote);
        After power = AlarmRule.after(End.SCREEN_OFF, 1, t0, t0 + 3000);
        check("the power key silences this ring and keeps Stop and Snooze; the second ring still comes", power.keepControls && power.ringAgainAt == t0 + 5 * 60_000L);
        check("the power key on the second ring ends the ringing", AlarmRule.after(End.SCREEN_OFF, 2, t0, t0 + 6 * 60_000L).ringAgainAt == 0);
        After opened = AlarmRule.after(End.APP_OPENED, 1, t0, t0 + 3000);
        check("opening the app silences it and shows it", opened.showInApp && opened.keepControls && opened.ringAgainAt == 0);

        check("a display that times out by itself never silences an alarm", !AlarmRule.isPowerKey(false, false));
        check("the screen going off while the alarm keeps it on is the power key", AlarmRule.isPowerKey(true, false) && AlarmRule.isPowerKey(false, true));

        // Stop and Snooze.
        After stop = AlarmRule.after(End.STOP, 1, t0, t0 + 2000);
        check("Stop ends it: no second ring, no notification left", stop.ringAgainAt == 0 && !stop.leaveNote && !stop.keepControls);
        After snooze = AlarmRule.after(End.SNOOZE, 1, t0, t0 + 2000);
        check("Snooze rings again ten minutes from the tap", snooze.ringAgainAt == t0 + 2000 + 10 * 60_000L);
        After replaced = AlarmRule.after(End.REPLACED, 1, t0, t0 + 2000);
        check("an alarm a newer one replaces is kept as its notification", replaced.leaveNote && replaced.ringAgainAt == 0);

        // Rule 4: nothing to stop it with means it does not start.
        check("it rings when its notification can show", AlarmRule.mayRing(true, true, true, true) == Start.RING);
        check("notifications off: it does not start", AlarmRule.mayRing(true, true, false, true) == Start.NOTIFICATIONS_OFF);
        check("the Alarms channel off: it does not start", AlarmRule.mayRing(true, true, true, false) == Start.ALARM_CHANNEL_OFF);

        // Rule 5: reminders off and disconnect cancel everything, a snoozed one too.
        check("reminders off: nothing rings", AlarmRule.mayRing(true, false, true, true) == Start.REMINDERS_OFF);
        check("disconnected: nothing rings", AlarmRule.mayRing(false, true, true, true) == Start.NOT_CONNECTED);
        After cancelled = AlarmRule.after(End.CANCELLED, 1, t0, t0 + 2000);
        check("a cancel while ringing leaves nothing behind", cancelled.ringAgainAt == 0 && !cancelled.leaveNote && !cancelled.keepControls);
        check("a snooze has its own id", AlarmRule.snoozeId("r1").equals("snooze:r1"));
        check("a snooze of a snooze is still one snooze of that reminder", AlarmRule.snoozeId("snooze:r1").equals("snooze:r1") && AlarmRule.snoozeId("again:r1").equals("snooze:r1"));
        check("the second ring has its own id", AlarmRule.againId("r1").equals("again:r1") && AlarmRule.ringOf("again:r1") == 2 && AlarmRule.ringOf("r1") == 1 && AlarmRule.ringOf("snooze:r1") == 1);
        check("every alarm of a reminder names the same reminder", AlarmRule.baseId("snooze:r1").equals("r1") && AlarmRule.baseId("again:r1").equals("r1") && AlarmRule.baseId("r1").equals("r1") && AlarmRule.baseId(null).isEmpty());
        check("follow-ups are the app's own (kept across a refresh, cancelled with everything)", AlarmRule.isFollowUp("snooze:r1") && AlarmRule.isFollowUp("again:r1") && !AlarmRule.isFollowUp("r1") && !AlarmRule.isFollowUp(null));
        check("after a restart a snooze still ahead is set again", AlarmRule.stillDue(t0 + 60_000L, t0));
        check("one that passed long ago is dropped, never rung late", !AlarmRule.stillDue(t0 - 5 * 60_000L, t0));

        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
