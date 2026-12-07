package com.lucien.teleprompter;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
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

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Base64;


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
    private boolean stageMode = false;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    public static final int REQUEST_SCAN = 3001;
    public static final int REQUEST_DOCUMENT = 4001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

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
        settings.setAllowContentAccess(true);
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
                restoreChrome();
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
                String title = message != null && message.contains("清空")
                    ? "清空提词稿？" : "请确认";
                String positive = message != null && message.contains("清空")
                    ? "清空" : "确定";
                AlertDialog dialog = new AlertDialog.Builder(MainActivity.this,
                    android.R.style.Theme_Material_Light_Dialog_Alert)
                    .setTitle(title)
                    .setMessage(message)
                    .setPositiveButton(positive, (d, which) -> {
                        result.confirm();
                        restoreChrome();
                    })
                    .setNegativeButton("取消", (d, which) -> {
                        result.cancel();
                        restoreChrome();
                    })
                    .setOnCancelListener(d -> {
                        result.cancel();
                        restoreChrome();
                    })
                    .create();
                styleDialog(dialog, 0xFFA64B4B);
                dialog.show();
                return true;
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message,
                                     final JsResult result) {
                AlertDialog dialog = new AlertDialog.Builder(MainActivity.this,
                    android.R.style.Theme_Material_Light_Dialog_Alert)
                    .setTitle("提示")
                    .setMessage(message)
                    .setPositiveButton("知道了", (d, which) -> {
                        result.confirm();
                        restoreChrome();
                    })
                    .setOnCancelListener(d -> {
                        result.cancel();
                        restoreChrome();
                    })
                    .create();
                styleDialog(dialog, 0xFF18212C);
                dialog.show();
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
        webView.addJavascriptInterface(new DocumentPickerBridge(this), "TeleprompterDocumentPicker");
        webView.addJavascriptInterface(new NativeHistoryBridge(this), "TeleprompterNativeHistory");
        webView.addJavascriptInterface(new OrientationBridge(this), "TeleprompterOrientation");

        remoteControlManager = new RemoteControlManager(this, webView);
        webView.addJavascriptInterface(
            new RemoteControlBridge(remoteControlManager), "TeleprompterRemoteNative");

        setContentView(webView);
        webView.loadUrl(START_URL);
        applyEditChrome();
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
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        }
    }

    private boolean isPhoneLayout() {
        return getResources().getConfiguration().smallestScreenWidthDp < 600;
    }

    private int statusBarHeightPx() {
        int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
        int height = id > 0 ? getResources().getDimensionPixelSize(id) : 0;
        if (height <= 0) {
            height = Math.round(24 * getResources().getDisplayMetrics().density);
        }
        return height;
    }

    private void setCssStatusHeight(int px) {
        if (webView == null) return;
        float dp = px / getResources().getDisplayMetrics().density;
        final String js = "document.documentElement.style.setProperty('--native-status-height','"
            + dp + "px');";
        webView.post(() -> {
            try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
        });
    }

    /** 主界面：手机显示透明沉浸式状态栏，图标由系统绘制在页面顶部。 */
    private void applyEditChrome() {
        if (!isPhoneLayout()) {
            requestFullscreen();
            setCssStatusHeight(0);
            return;
        }
        Window window = getWindow();
        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (webView != null) webView.setBackgroundColor(0xFFF1EFE9);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.show(WindowInsets.Type.statusBars());
                controller.hide(WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.setSystemBarsAppearance(
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        setCssStatusHeight(0);
    }

    private void applyStageChrome() {
        requestFullscreen();
        if (webView != null) webView.setBackgroundColor(Color.BLACK);
        setCssStatusHeight(0);
    }

    void restoreChrome() {
        if (stageMode) applyStageChrome();
        else applyEditChrome();
    }

    public void setStageMode(boolean stage) {
        stageMode = stage;
        runOnUiThread(this::restoreChrome);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            restoreChrome();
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
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(
                        "window.TeleprompterApp&&window.TeleprompterApp.mergeNativeHistory();",
                        null);
                } catch (Exception ignored) {}
            });
        }
        restoreChrome();
    }

    public void pickDocument() {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            startActivityForResult(Intent.createChooser(intent, "选择提词文档"),
                REQUEST_DOCUMENT);
        } catch (Throwable e) {
            Toast.makeText(this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    private void handleDocumentUri(Uri uri) {
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new Exception("open failed");
                String name = "document.docx";
                try (android.database.Cursor cursor = getContentResolver().query(
                        uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        String value = cursor.getString(0);
                        if (value != null && !value.isEmpty()) name = value;
                    }
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int read;
                int total = 0;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > 8 * 1024 * 1024) throw new Exception("too large");
                    out.write(buffer, 0, read);
                }
                String base64 = Base64.getEncoder().encodeToString(out.toByteArray());
                final String finalName = name;
                runOnUiThread(() -> {
                    if (webView == null) return;
                    String js = "window.TeleprompterDocumentReceiver&&"
                        + "window.TeleprompterDocumentReceiver.receive("
                        + JSONObject.quote(finalName) + ","
                        + JSONObject.quote(base64) + ");";
                    webView.evaluateJavascript(js, null);
                });
            } catch (Throwable e) {
                runOnUiThread(() -> Toast.makeText(this,
                    "读取文档失败，请换一个文件", Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    private void styleDialog(AlertDialog dialog, int positiveColor) {
        Window window = dialog.getWindow();
        if (window != null) {
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(0xFFF8F6F1);
            bg.setCornerRadius(dp(22));
            window.setBackgroundDrawable(bg);
            window.setGravity(Gravity.CENTER);
            int width = getResources().getDisplayMetrics().widthPixels;
            window.setLayout((int) (width * 0.88),
                WindowManager.LayoutParams.WRAP_CONTENT);
        }
        dialog.setOnShowListener(d -> {
            if (dialog.getButton(AlertDialog.BUTTON_POSITIVE) != null) {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(positiveColor);
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setAllCaps(false);
            }
            if (dialog.getButton(AlertDialog.BUTTON_NEGATIVE) != null) {
                dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(0xFF5F6875);
                dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setAllCaps(false);
            }
        });
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_DOCUMENT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                handleDocumentUri(data.getData());
            }
            return;
        }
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
        if (requestCode != REQUEST_SCAN || resultCode != RESULT_OK || data == null) return;
        String content = data.getStringExtra("url");
        if (content == null) return;
        try {
            Uri uri = Uri.parse(content);
            String scheme = uri.getScheme();
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                Toast.makeText(this, "二维码不是遥控地址", Toast.LENGTH_SHORT).show();
                return;
            }
            RemoteSessionStore.remember(this, content);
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
            webView.removeJavascriptInterface("TeleprompterNativeHistory");
            webView.removeJavascriptInterface("TeleprompterOrientation");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
