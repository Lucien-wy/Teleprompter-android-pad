package com.lucien.teleprompter;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.webkit.JavascriptInterface;

/**
 * 让 Web 页面（window.TeleprompterAndroid）一键读取系统剪贴板。
 * Android 10+ 仅允许前台应用读取；读取失败返回空字符串，由 Web 回退到长按粘贴。
 */
public class ClipboardBridge {

    private final Context context;

    public ClipboardBridge(Context context) {
        this.context = context.getApplicationContext();
    }

    @JavascriptInterface
    public String getClipboardText() {
        try {
            ClipboardManager manager =
                (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
            if (manager == null || !manager.hasPrimaryClip()) {
                return "";
            }
            ClipData clip = manager.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) {
                return "";
            }
            CharSequence text = clip.getItemAt(0).coerceToText(context);
            return text == null ? "" : text.toString();
        } catch (Exception e) {
            return "";
        }
    }
}
