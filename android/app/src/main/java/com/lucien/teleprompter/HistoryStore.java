package com.lucien.teleprompter;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** 原生侧题词历史，供遥控 Activity 写入、主编辑页合并。 */
public final class HistoryStore {
    private static final String PREFS = "tp_native_history";
    private static final String KEY = "items";
    private static final int LIMIT = 10;

    private HistoryStore() {}

    public static synchronized String read(Context context) {
        SharedPreferences sp = context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = sp.getString(KEY, "[]");
        try {
            JSONArray array = new JSONArray(raw);
            return array.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    public static synchronized void append(Context context, String text) {
        if (text == null || text.trim().isEmpty()) return;
        String value = text.trim();
        SharedPreferences sp = context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray old;
        try {
            old = new JSONArray(sp.getString(KEY, "[]"));
        } catch (Exception e) {
            old = new JSONArray();
        }
        JSONArray next = new JSONArray();
        try {
            JSONObject first = new JSONObject();
            first.put("text", value);
            first.put("ts", System.currentTimeMillis());
            next.put(first);
            for (int i = 0; i < old.length() && next.length() < LIMIT; i++) {
                JSONObject item = old.optJSONObject(i);
                if (item == null) continue;
                String t = item.optString("text", "");
                if (t.isEmpty() || t.equals(value)) continue;
                next.put(item);
            }
        } catch (Exception ignored) {}
        sp.edit().putString(KEY, next.toString()).apply();
    }
}
