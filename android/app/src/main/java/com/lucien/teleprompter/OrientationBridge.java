package com.lucien.teleprompter;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.webkit.JavascriptInterface;

/** 提词舞台开始/结束时切换屏幕方向。 */
public class OrientationBridge {
    private final Activity activity;

    public OrientationBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void setStageMode(boolean stage) {
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).setStageMode(stage);
        }
    }

    @JavascriptInterface
    public void setStageOrientation(boolean landscape) {
        activity.runOnUiThread(() -> {
            try {
                activity.setRequestedOrientation(landscape
                    ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            } catch (Exception ignored) {}
        });
    }
}
