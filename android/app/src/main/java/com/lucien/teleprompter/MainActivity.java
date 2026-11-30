package com.lucien.teleprompter;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * 提词器 V1.0.0 的 Android WebView 壳。
 *
 * 完全离线：
 * - APK 不申请 INTERNET 权限；
 * - WebView 直接加载 APK 内的 file:///android_asset/www/index.html；
 * - 所有 JS/CSS/图标都是本地 assets；
 * - 外部 URL 一律拦截。
 */
public class MainActivity extends Activity {

    private static final String TAG = "Teleprompter";
    private static final String START_URL = "file:///android_asset/www/index.html";

    private WebView webView;
    private RemoteControlManager remoteControlManager;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        requestFullscreen();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        // 本地 assets 页面需要读取同目录的 JS/CSS/图标。
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // 只允许本地 file:// 页面，外部链接全部拦截。
                return uri == null || !"file".equals(uri.getScheme());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Page finished: " + url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    String message = "页面加载失败: "
                        + error.getErrorCode() + " - " + error.getDescription();
                    Log.e(TAG, message);
                    Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView view, String url, String message,
                                       final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> {
                        result.confirm();
                        requestFullscreen();
                    })
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> {
                        result.cancel();
                        requestFullscreen();
                    })
                    .setOnCancelListener(dialog -> {
                        result.cancel();
                        requestFullscreen();
                    })
                    .show();
                return true;
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message,
                                     final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> {
                        result.confirm();
                        requestFullscreen();
                    })
                    .setOnCancelListener(dialog -> {
                        result.cancel();
                        requestFullscreen();
                    })
                    .show();
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, consoleMessage.message() + " @" + consoleMessage.lineNumber());
                return true;
            }
        });

        webView.addJavascriptInterface(new ClipboardBridge(this), "TeleprompterAndroid");
        webView.addJavascriptInterface(new StorageBridge(this), "TeleprompterStorage");

        remoteControlManager = new RemoteControlManager(this, webView);
        webView.addJavascriptInterface(
            new RemoteControlBridge(remoteControlManager), "TeleprompterRemoteNative");

        setContentView(webView);
        webView.loadUrl(START_URL);
    }

    void requestFullscreen() {
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            requestFullscreen();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }

        String js = "(function(){"
            + "var cp=document.getElementById('colorPanel');"
            + "if(cp&&!cp.hidden){document.getElementById('closeColorBtn').click();return true;}"
            + "var s=document.getElementById('stageView');"
            + "if(s&&!s.hidden){document.getElementById('backBtn').click();return true;}"
            + "return false;})()";

        webView.evaluateJavascript(js, value -> {
            if (!"true".equals(value)) {
                finish();
            }
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (remoteControlManager != null) {
            remoteControlManager.onStart();
        }
    }

    @Override
    protected void onStop() {
        if (remoteControlManager != null) {
            remoteControlManager.onStop();
        }
        super.onStop();
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        requestFullscreen();
    }

    @Override
    protected void onDestroy() {
        if (remoteControlManager != null) {
            remoteControlManager.destroy();
            remoteControlManager = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("TeleprompterAndroid");
            webView.removeJavascriptInterface("TeleprompterStorage");
            webView.removeJavascriptInterface("TeleprompterRemoteNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
