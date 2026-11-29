package com.lucien.teleprompter.speech;

/**
 * V1.0.0 预留：实时语音识别桥接。
 *
 * 当前版本不注册到 WebView、不申请 RECORD_AUDIO、不启动识别，
 * 因此 APK 仍然完全离线且无麦克风权限。
 *
 * 未来接入建议：
 * 1. 在 AndroidManifest 增加 RECORD_AUDIO，并在运行时请求权限；
 * 2. 使用 Android SpeechRecognizer（优先 EXTRA_PREFER_OFFLINE）或本地 ASR 模型；
 * 3. 由 MainActivity 在识别回调中执行：
 *      webView.evaluateJavascript(
 *        "window.TeleprompterVoice.feedTranscript('识别文本', {final:true})",
 *        null);
 * 4. 保持 Web 端 TeleprompterVoice 接口不变，滚动/换行由 app.js 的
 *    seekToCharIndex 处理。
 */
public final class SpeechBridge {

    private SpeechBridge() {
    }

    public static boolean isAvailable() {
        return false;
    }
}
