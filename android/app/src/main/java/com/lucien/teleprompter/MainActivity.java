package com.lucien.teleprompter;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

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
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST = 1001;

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
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    startActivityForResult(Intent.createChooser(intent, "选择提词文档"),
                        FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }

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
        webView.addJavascriptInterface(new ScanBridge(this), "TeleprompterScanner");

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
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] uris = null;
                if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                    uris = new Uri[]{data.getData()};
                }
                filePathCallback.onReceiveValue(uris);
                filePathCallback = null;
            }
            return;
        }
        IntentResult result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (result == null) return;
        String content = result.getContents();
        if (content == null) return;
        try {
            Uri uri = Uri.parse(content);
            String scheme = uri.getScheme();
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                Toast.makeText(this, "二维码不是遥控地址", Toast.LENGTH_SHORT).show();
                return;
            }
            Intent intent = new Intent(this, RemoteActivity.class);
            intent.putExtra(RemoteActivity.EXTRA_URL, content);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开遥控页面", Toast.LENGTH_SHORT).show();
        }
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
