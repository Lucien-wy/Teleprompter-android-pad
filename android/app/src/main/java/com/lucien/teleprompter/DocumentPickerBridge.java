package com.lucien.teleprompter;

import android.webkit.JavascriptInterface;

/** 主界面原生文档选择器，避免 WebView content:// 读取差异。 */
public class DocumentPickerBridge {
    private final MainActivity activity;

    public DocumentPickerBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void pickDocument() {
        activity.runOnUiThread(activity::pickDocument);
    }
}
