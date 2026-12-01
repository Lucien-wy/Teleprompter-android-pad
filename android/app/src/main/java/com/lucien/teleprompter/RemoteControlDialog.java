package com.lucien.teleprompter;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * 平板上的“手机遥控”面板：显示地址、PIN、二维码和停止按钮。
 */
public class RemoteControlDialog {

    private final Activity activity;
    private final RemoteControlManager manager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private AlertDialog dialog;

    private final Runnable connectionCheck = new Runnable() {
        @Override
        public void run() {
            if (dialog == null || !dialog.isShowing()) return;
            if (manager.isClientActive()) {
                dialog.dismiss();
                Toast.makeText(activity, "遥控端已连接", Toast.LENGTH_SHORT).show();
                return;
            }
            handler.postDelayed(this, 500);
        }
    };

    public RemoteControlDialog(Activity activity, RemoteControlManager manager) {
        this.activity = activity;
        this.manager = manager;
    }

    public void show() {
        boolean connected = manager.isClientActive();
        List<String> urls = manager.getUrls();
        String primaryUrl = urls.isEmpty() ? null : urls.get(0);

        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        root.setPadding(pad, dp(8), pad, dp(18));

        TextView intro = new TextView(activity);
        intro.setText(connected
            ? "遥控端已连接，手机正在控制平板。需要断开时点下面的「停止遥控」。"
            : "手机与平板连接同一 Wi-Fi 或手机热点后，用手机相机扫码；也可以手动打开下面的地址并输入 PIN。");
        intro.setTextSize(14);
        intro.setLineSpacing(dp(3), 1f);
        root.addView(intro, matchWrap());

        TextView pinLabel = new TextView(activity);
        String pin = manager.getPin();
        pinLabel.setText(connected ? "遥控端已连接" : "PIN  " + (pin == null ? "----" : pin));
        pinLabel.setTextSize(30);
        pinLabel.setGravity(Gravity.CENTER);
        pinLabel.setPadding(0, dp(18), 0, dp(14));
        pinLabel.setTypeface(android.graphics.Typeface.MONOSPACE,
            android.graphics.Typeface.BOLD);
        root.addView(pinLabel, matchWrap());

        ImageView qrView = new ImageView(activity);
        qrView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        qrView.setBackgroundColor(Color.WHITE);
        qrView.setPadding(dp(10), dp(10), dp(10), dp(10));
        LinearLayout.LayoutParams qrParams =
            new LinearLayout.LayoutParams(dp(240), dp(240));
        qrParams.gravity = Gravity.CENTER_HORIZONTAL;
        qrView.setLayoutParams(qrParams);
        if (connected || primaryUrl == null) {
            qrView.setVisibility(View.GONE);
        } else {
            String qrContent = primaryUrl + (primaryUrl.contains("?") ? "&" : "?")
                + "pin=" + (pin == null ? "" : pin);
            Bitmap qr = makeQr(qrContent);
            if (qr != null) {
                qrView.setImageBitmap(qr);
            } else {
                qrView.setVisibility(View.GONE);
            }
        }
        root.addView(qrView);

        TextView address = new TextView(activity);
        address.setTextSize(13);
        address.setTextIsSelectable(true);
        address.setPadding(0, dp(12), 0, dp(4));
        if (urls.isEmpty()) {
            address.setText("未检测到局域网 IP。请先把平板连接到手机热点或同一 Wi-Fi，再重新打开此面板。");
        } else {
            StringBuilder builder = new StringBuilder("在手机浏览器打开：\n");
            for (int i = 0; i < urls.size(); i++) {
                builder.append(urls.get(i));
                if (i < urls.size() - 1) builder.append('\n');
            }
            address.setText(builder.toString());
        }
        root.addView(address, matchWrap());

        LinearLayout actions = new LinearLayout(activity);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.END);
        actions.setPadding(0, dp(16), 0, 0);

        Button copy = new Button(activity);
        copy.setText("复制地址");
        copy.setEnabled(primaryUrl != null);
        copy.setOnClickListener(v -> {
            if (primaryUrl == null) return;
            ClipboardManager clipboard =
                (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null) {
                clipboard.setPrimaryClip(ClipData.newPlainText("手机遥控地址", primaryUrl));
                Toast.makeText(activity, "地址已复制", Toast.LENGTH_SHORT).show();
            }
        });

        Button stop = new Button(activity);
        stop.setText("停止遥控");
        stop.setOnClickListener(v -> {
            manager.disable();
            Toast.makeText(activity, "手机遥控已停止", Toast.LENGTH_SHORT).show();
            if (dialog != null) dialog.dismiss();
        });

        Button close = new Button(activity);
        close.setText("关闭");
        close.setOnClickListener(v -> {
            if (dialog != null) dialog.dismiss();
        });

        actions.addView(copy, weighted());
        actions.addView(stop, weighted());
        actions.addView(close, weighted());
        root.addView(actions, matchWrap());

        ScrollView scroll = new ScrollView(activity);
        scroll.addView(root);

        dialog = new AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(connected ? "手机遥控 · 已连接" : "手机遥控")
            .setView(scroll)
            .setCancelable(true)
            .create();
        dialog.setOnDismissListener(d -> {
            handler.removeCallbacks(connectionCheck);
            manager.restoreFullscreen();
        });
        dialog.show();
        if (!connected) {
            handler.postDelayed(connectionCheck, 500);
        }
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private LinearLayout.LayoutParams weighted() {
        LinearLayout.LayoutParams params =
            new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        params.setMargins(dp(3), 0, dp(3), 0);
        return params;
    }

    private Bitmap makeQr(String content) {
        try {
            Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
            hints.put(EncodeHintType.MARGIN, 1);
            int size = 512;
            BitMatrix matrix = new QRCodeWriter()
                .encode(content, BarcodeFormat.QR_CODE, size, size, hints);
            int[] pixels = new int[size * size];
            for (int y = 0; y < size; y++) {
                int offset = y * size;
                for (int x = 0; x < size; x++) {
                    pixels[offset + x] = matrix.get(x, y) ? Color.BLACK : Color.WHITE;
                }
            }
            return Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888);
        } catch (Exception e) {
            return null;
        }
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
