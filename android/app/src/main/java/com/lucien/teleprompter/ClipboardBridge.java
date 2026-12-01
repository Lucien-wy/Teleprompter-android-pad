package com.lucien.teleprompter;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

/**
 * 让 Web 页面（window.TeleprompterAndroid）一键读取系统剪贴板。
 * Android 10+ 仅允许前台应用读取；读取失败返回空字符串，由 Web 回退到长按粘贴。
 */
public class ClipboardBridge {

    private final Context context;
    private final WebView webView;

    public ClipboardBridge(Context context, WebView webView) {
        this.context = context;
        this.webView = webView;
    }

    private String readClipboard() {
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

    @JavascriptInterface
    public String getClipboardText() {
        return readClipboard();
    }

    /** 直接把剪贴板文本注入 WebView，绕过 JS 接口返回值丢失问题。 */
    @JavascriptInterface
    public boolean pasteDirect() {
        String text = readClipboard();
        if (webView == null) return false;
        if (text == null || text.isEmpty()) {
            // 某些系统限制直接读取剪贴板，改用系统粘贴快捷键作为兜底。
            webView.post(() -> {
                try {
                    webView.requestFocus();
                    long now = SystemClock.uptimeMillis();
                    webView.dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN,
                        KeyEvent.KEYCODE_V, 0, KeyEvent.META_CTRL_ON));
                    webView.dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP,
                        KeyEvent.KEYCODE_V, 0, KeyEvent.META_CTRL_ON));
                } catch (Exception ignored) {}
            });
            return true;
        }
        final String quoted;
        try { quoted = JSONObject.quote(text); } catch (Exception e) { return false; }
        webView.post(() -> {
            try {
                webView.evaluateJavascript(
                    "window.TeleprompterPaste&&window.TeleprompterPaste.receive("
                        + quoted + ");", null);
            } catch (Exception ignored) {}
        });
        return true;
    }
}
