package com.lucien.teleprompter;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import com.google.zxing.integration.android.IntentIntegrator;

/** 主界面“扫码遥控”入口。 */
public class ScanBridge {
    private final Activity activity;

    public ScanBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void scanRemote() {
        activity.runOnUiThread(() -> {
            try {
                IntentIntegrator integrator =
                    new IntentIntegrator(activity);
                integrator.setDesiredBarcodeFormats(IntentIntegrator.QR_CODE);
                integrator.setPrompt("扫描 PAD 上的遥控二维码");
                integrator.setBeepEnabled(false);
                integrator.setOrientationLocked(false);
                integrator.initiateScan();
            } catch (Exception e) {
                Toast.makeText(activity, "无法打开扫码界面", Toast.LENGTH_SHORT).show();
            }
        });
    }
}
