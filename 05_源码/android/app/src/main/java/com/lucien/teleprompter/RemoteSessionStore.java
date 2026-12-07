package com.lucien.teleprompter;

import android.content.Context;
import android.content.SharedPreferences;

/** 记住最近一次扫码得到的遥控页地址，用于 App 返回后恢复遥控界面。 */
public final class RemoteSessionStore {
    private static final String PREFS = "remote_session";
    private static final String KEY_URL = "last_url";

    private RemoteSessionStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void remember(Context context, String url) {
        if (url == null || url.isEmpty()) return;
        prefs(context).edit().putString(KEY_URL, url).apply();
    }

    public static String lastUrl(Context context) {
        return prefs(context).getString(KEY_URL, null);
    }

    public static void clear(Context context) {
        prefs(context).edit().remove(KEY_URL).apply();
    }
}
