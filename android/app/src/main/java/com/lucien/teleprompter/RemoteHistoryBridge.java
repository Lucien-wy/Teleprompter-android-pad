package com.lucien.teleprompter;

import android.app.Activity;
import android.webkit.JavascriptInterface;

/** 遥控页写入原生历史，返回主编辑页后合并。 */
public class RemoteHistoryBridge {
    private final Activity activity;
    public RemoteHistoryBridge(Activity activity) { this.activity = activity; }

    @JavascriptInterface
    public void add(String text) {
        HistoryStore.append(activity, text);
    }
}
