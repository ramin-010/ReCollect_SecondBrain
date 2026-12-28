package app.kaaga.device;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * A reminder's alarm went off (Reminders): a real alarm (AlarmService), else the plain notification. Nothing when
 * ringing is off or the phone is not connected any more (a snooze set before a Disconnect used to ring after it).
 */
public final class ReminderAlarm extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        Prefs p = Prefs.of(ctx);
        String id = intent.getStringExtra(Reminders.EXTRA_ID);
        if (id == null) return;
        Reminders.fired(ctx, id);
        if (!p.connected() || !p.remindersOn()) return;
        String text = intent.getStringExtra(Reminders.EXTRA_TEXT);
        if (!AlarmService.start(ctx, id, text)) Reminders.ring(ctx, AlarmRule.baseId(id), text);
    }
}
