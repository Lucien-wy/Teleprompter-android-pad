package com.lucien.teleprompter;

import android.app.Activity;
import android.content.Intent;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

/** 主界面“扫码遥控”入口，使用应用内 CameraX + ZXing 扫码。 */
public class ScanBridge {
    private final Activity activity;

    public ScanBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void scanRemote() {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(activity, ScannerActivity.class);
                activity.startActivityForResult(intent, MainActivity.REQUEST_SCAN);
            } catch (Throwable e) {
                Toast.makeText(activity, "无法打开扫码界面", Toast.LENGTH_SHORT).show();
            }
        });
    }
}
