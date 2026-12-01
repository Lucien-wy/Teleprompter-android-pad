package com.lucien.teleprompter;

import android.app.Activity;
import android.webkit.JavascriptInterface;

/** 主编辑页读取原生历史。 */
public class NativeHistoryBridge {
    private final Activity activity;
    public NativeHistoryBridge(Activity activity) { this.activity = activity; }

    @JavascriptInterface
    public String read() {
        return HistoryStore.read(activity);
    }
}
