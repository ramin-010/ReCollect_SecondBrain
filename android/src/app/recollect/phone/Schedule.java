package app.recollect.phone;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;

import java.util.Calendar;

/**
 * When the picture refreshes: every 15 minutes while he is awake (0.5.1: was half an hour, so a reminder
 * reaches the phone sooner), and on the day's turns exactly (just
 * after midnight for the new date, noon and 18:00, when the server's states change: morning, working,
 * evening). Quiet hours: the pictures wait for their end, and the day is read every hour (12-18, for the
 * reminders' alarms; the rule and its tests are ShowRule.nextRefreshIn). One chained job (RefreshJob schedules
 * the next), persisted across restarts; a refresh that can't reach the server leaves everything as it was.
 */
final class Schedule {
    static final int JOB_ID = 1;

    private Schedule() {}

    /** Is minute-of-day `m` inside quiet hours from..to (which may wrap past midnight)? Equal ends mean none. */
    static boolean inQuiet(int m, int from, int to) {
        if (from == to) return false;
        return from < to ? (m >= from && m < to) : (m >= from || m < to);
    }

    static void next(Context ctx) {
        Prefs p = Prefs.of(ctx);
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js == null) return;
        if (!p.connected()) {
            js.cancel(JOB_ID);
            return;
        }
        Calendar now = Calendar.getInstance();
        int m = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        long delay = ShowRule.nextRefreshIn(m, p.quiet(), p.quietFrom(), p.quietTo()) * 60_000L - now.get(Calendar.SECOND) * 1000L;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, RefreshJob.class))
                .setMinimumLatency(Math.max(30_000L, delay))
                // Runs by then even without a network (it then fails quietly and tries the next turn).
                .setOverrideDeadline(Math.max(30_000L, delay) + 15 * 60_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    /** Schedules the next refresh unless one is already waiting. */
    static void ensure(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js == null) return;
        if (js.getPendingJob(JOB_ID) == null) next(ctx);
    }

    static void cancel(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js != null) js.cancel(JOB_ID);
    }
}
