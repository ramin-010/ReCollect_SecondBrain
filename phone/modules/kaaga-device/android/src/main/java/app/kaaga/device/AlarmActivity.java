package app.kaaga.device;

import android.app.Activity;
import android.view.KeyEvent;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ImageView;
import android.widget.TextClock;
import android.widget.TextView;


/**
 * 0.7.5: the ringing alarm's own screen, over the lock screen: the time, the reminder's words, Snooze (10 minutes)
 * and Dismiss. The sound and vibration belong to AlarmService; this screen closes when it stops.
 */
public final class AlarmActivity extends Activity {
    /** The reminder's words on screen. */
    private TextView words;
    /** The screen is up (the service's power-key rule counts on it: this screen keeps the display on, so only the key turns it off). */
    static volatile boolean showing;
    private static volatile long leftAt;

    /** Up now, or only just gone: Android may stop this screen a moment before it says that the display went off. */
    static boolean isUp() {
        return showing || System.currentTimeMillis() - leftAt < 1500L;
    }

    private final BroadcastReceiver stopped = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            // 12-18: a newer alarm rings while this screen is open: its words (the older one is a notification now).
            if (AlarmService.ACTION_RINGING.equals(intent.getAction()) && AlarmService.ringingId != null) {
                if (words != null) words.setText(wordsOf(AlarmService.ringingText));
                return;
            }
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (AlarmService.ringingId == null) {
            // Opened after it stopped (from an old notification): nothing to show.
            finish();
            return;
        }
        setContentView(build());
        IntentFilter f = new IntentFilter(AlarmService.ACTION_STOPPED);
        f.addAction(AlarmService.ACTION_RINGING);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(stopped, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(stopped, f);
    }

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    /**
     * What it is for and how to stop it, and nothing else: the time, the reminder's own words, Stop where the thumb is.
     * Kaaga's dark paper and its own letters; the bars above and below are the same ground.
     */
    private View build() {
        int ink = Color.parseColor("#F0EADF");
        int soft = Color.parseColor("#BDB4A4");
        int ground = Color.parseColor("#181613");
        getWindow().setStatusBarColor(ground);
        getWindow().setNavigationBarColor(ground);
        // Light signs on the dark ground (some phones keep dark ones from the app underneath).
        getWindow().getDecorView().setSystemUiVisibility(0);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(ground);
        root.setPadding(dp(24), dp(72), dp(24), dp(40));

        TextClock time = new TextClock(this);
        // The clock's own figures; "am" and "pm" small beside them, so the hour is what is read.
        time.setFormat12Hour(smallAmPm());
        time.setFormat24Hour("HH:mm");
        time.setTextColor(ink);
        time.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 76);
        time.setTypeface(getResources().getFont(R.font.figtree_medium));
        time.setLetterSpacing(-0.03f);
        time.setIncludeFontPadding(false);
        time.setGravity(Gravity.CENTER);
        root.addView(time, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        LinearLayout middle = new LinearLayout(this);
        middle.setOrientation(LinearLayout.VERTICAL);
        middle.setGravity(Gravity.CENTER);
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.ic_stat_buddy);
        mark.setColorFilter(soft);
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        middle.addView(mark, new LinearLayout.LayoutParams(dp(32), dp(32)));
        TextView text = new TextView(this);
        words = text;
        text.setText(wordsOf(AlarmService.ringingText));
        text.setTextColor(ink);
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        text.setTypeface(getResources().getFont(R.font.figtree_semibold));
        text.setLetterSpacing(-0.015f);
        text.setGravity(Gravity.CENTER);
        text.setLineSpacing(0, 1.12f);
        text.setMaxLines(5);
        text.setEllipsize(android.text.TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams t = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        t.topMargin = dp(20);
        middle.addView(text, t);
        root.addView(middle, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        Button snooze = button(getString(R.string.alarm_snooze), Color.parseColor("#2A2620"), ink, 17);
        snooze.setOnClickListener((v) -> send(AlarmService.ACTION_SNOOZE));
        root.addView(snooze, buttonParams(56));
        Button dismiss = button(getString(R.string.alarm_stop), ink, ground, 20);
        dismiss.setOnClickListener((v) -> send(AlarmService.ACTION_STOP));
        LinearLayout.LayoutParams p = buttonParams(72);
        p.topMargin = dp(12);
        root.addView(dismiss, p);
        return root;
    }

    private static CharSequence smallAmPm() {
        android.text.SpannableString s = new android.text.SpannableString("h:mm a");
        s.setSpan(new android.text.style.RelativeSizeSpan(0.3f), 4, 6, android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return s;
    }

    private String wordsOf(String text) {
        return text == null || text.isEmpty() ? getString(R.string.reminder_plain) : text;
    }

    private Button button(String text, int fill, int textColor, int size) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(textColor);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        b.setTypeface(getResources().getFont(R.font.figtree_semibold));
        b.setLetterSpacing(0);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fill);
        bg.setCornerRadius(dp(36));
        // The press is seen at once, on the button's own shape.
        b.setBackground(new RippleDrawable(ColorStateList.valueOf((textColor & 0x00FFFFFF) | 0x33000000), bg, null));
        b.setStateListAnimator(null);
        return b;
    }

    private LinearLayout.LayoutParams buttonParams(int height) {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(height));
    }

    private void send(String action) {
        AlarmService.send(this, action, AlarmService.ringingId, AlarmService.ringingText);
        finish();
    }

    /** AlarmRule's rule 2: a volume key silences it (this screen has the keys while it is up). */
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE) {
            send(AlarmService.ACTION_VOLUME);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onStart() {
        super.onStart();
        showing = true;
    }

    @Override
    protected void onStop() {
        showing = false;
        leftAt = System.currentTimeMillis();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(stopped);
        } catch (IllegalArgumentException ignored) {
            // never registered (it finished at once)
        }
        super.onDestroy();
    }

    /** Back doesn't dismiss by accident: the alarm keeps ringing until Snooze or Dismiss. */
    @Override
    public void onBackPressed() {
        KeyguardManager km = getSystemService(KeyguardManager.class);
        if (km != null && km.isKeyguardLocked()) return;
        moveTaskToBack(true);
    }
}
