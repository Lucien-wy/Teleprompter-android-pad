package com.lucien.teleprompter;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

/**
 * 为 file:// 页面提供稳定的本地存储。
 * Web 端仍优先使用 localStorage；Android 上通过该桥写入 SharedPreferences，
 * 避免部分 WebView 对 file:// localStorage 的限制。
 */
public class StorageBridge {

    private final SharedPreferences prefs;

    public StorageBridge(Context context) {
        prefs = context.getApplicationContext()
            .getSharedPreferences("teleprompter_storage", Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String getItem(String key) {
        if (key == null) {
            return null;
        }
        try {
            return prefs.getString(key, null);
        } catch (Exception e) {
            return null;
        }
    }

    @JavascriptInterface
    public boolean setItem(String key, String value) {
        if (key == null) {
            return false;
        }
        try {
            if (value == null) {
                return prefs.edit().remove(key).commit();
            }
            return prefs.edit().putString(key, value).commit();
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean removeItem(String key) {
        if (key == null) {
            return false;
        }
        try {
            return prefs.edit().remove(key).commit();
        } catch (Exception e) {
            return false;
        }
    }
}
