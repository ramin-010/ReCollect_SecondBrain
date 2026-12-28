package app.kaaga.device;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** The app's own links (kaaga:///...): what the widget, the notifications and the alarm open. The app's router reads them. */
final class OpenApp {
    private OpenApp() {}

    /** The app at one of its screens: "" is Home, "settings", "doc/<id>". Never another app that knows the scheme. */
    static Intent at(Context ctx, String path) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("kaaga:///" + path)).setPackage(ctx.getPackageName());
    }

    /** The note a link of the server's web app names (".../docs/<id>"), or null for any other link. */
    static String noteOf(String link, String appUrl) {
        if (link == null || appUrl == null || !link.startsWith(appUrl)) return null;
        String rest = link.substring(appUrl.length());
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^/docs/([A-Za-z0-9_-]+)").matcher(rest);
        return m.find() ? m.group(1) : null;
    }
}
