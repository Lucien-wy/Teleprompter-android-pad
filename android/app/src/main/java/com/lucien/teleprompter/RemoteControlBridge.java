package com.lucien.teleprompter;

import android.webkit.JavascriptInterface;

/** WebView 与原生遥控服务之间的桥。 */
public class RemoteControlBridge {

    private final RemoteControlManager manager;

    public RemoteControlBridge(RemoteControlManager manager) {
        this.manager = manager;
    }

    @JavascriptInterface
    public void publishState(String json) {
        manager.publishState(json);
    }

    @JavascriptInterface
    public void setScript(String text) {
        manager.setScript(text);
    }

    @JavascriptInterface
    public void setPreviewLines(String json) {
        manager.setPreviewLines(json);
    }

    @JavascriptInterface
    public boolean isClientActive() {
        return manager.isClientActive();
    }

    @JavascriptInterface
    public void showPanel() {
        manager.showPanel();
    }

}
