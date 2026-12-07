package com.lucien.teleprompter;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.net.HttpURLConnection;
import java.net.URL;

/** 主界面“扫码遥控”入口，使用应用内 CameraX + ZXing 扫码。 */
public class ScanBridge {
    private final Activity activity;
    private volatile boolean checking = false;

    public ScanBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void scanRemote() {
        if (checking) return;
        final String last = RemoteSessionStore.lastUrl(activity);
        if (last == null || last.isEmpty()) {
            openScanner();
            return;
        }

        checking = true;
        new Thread(() -> {
            boolean alive = probe(last);
            activity.runOnUiThread(() -> {
                checking = false;
                if (alive) {
                    openRemote(last);
                } else {
                    RemoteSessionStore.clear(activity);
                    openScanner();
                }
            });
        }, "remote-session-probe").start();
    }

    /**
     * 探测上一次遥控地址是否仍是当前活跃的 Pad 服务。
     * 用 /api/state 的 PIN 校验，避免 Pad 已换 PIN/停止后还打开旧页面。
     */
    private boolean probe(String rawUrl) {
        HttpURLConnection connection = null;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            if (!"http".equals(scheme) && !"https".equals(scheme)) return false;
            String pin = uri.getQueryParameter("pin");
            Uri probe = uri.buildUpon()
                .path("/api/state")
                .clearQuery()
                .appendQueryParameter("pin", pin == null ? "" : pin)
                .build();
            connection = (HttpURLConnection) new URL(probe.toString()).openConnection();
            connection.setConnectTimeout(1200);
            connection.setReadTimeout(1200);
            connection.setRequestMethod("GET");
            return connection.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void openRemote(String url) {
        try {
            Intent intent = new Intent(activity, RemoteActivity.class);
            intent.putExtra(RemoteActivity.EXTRA_URL, url);
            activity.startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(activity, "无法恢复遥控界面", Toast.LENGTH_SHORT).show();
        }
    }

    private void openScanner() {
        try {
            Intent intent = new Intent(activity, ScannerActivity.class);
            activity.startActivityForResult(intent, MainActivity.REQUEST_SCAN);
        } catch (Throwable e) {
            Toast.makeText(activity, "无法打开扫码界面", Toast.LENGTH_SHORT).show();
        }
    }
}
