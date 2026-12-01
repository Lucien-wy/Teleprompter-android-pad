package com.lucien.teleprompter;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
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
        final String primaryUrl = urls.isEmpty() ? null : urls.get(0);

        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(22);
        root.setPadding(pad, dp(22), pad, dp(18));
        root.setBackground(roundRect(0xFFF8F6F1, 24));

        TextView title = new TextView(activity);
        title.setText(connected ? "手机遥控 · 已连接" : "手机遥控");
        title.setTextSize(21);
        title.setTextColor(0xFF18212C);
        title.setTypeface(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD);
        root.addView(title, matchWrap());

        TextView sub = new TextView(activity);
        sub.setText(connected
            ? "手机正在控制平板，需要断开时点「停止遥控」。"
            : "手机和平板连接同一 Wi-Fi 或热点后，扫码即可开始遥控。");
        sub.setTextSize(13);
        sub.setTextColor(0xFF6F7784);
        sub.setLineSpacing(dp(3), 1f);
        sub.setPadding(0, dp(6), 0, dp(16));
        root.addView(sub, matchWrap());

        String pin = manager.getPin();
        TextView pinLabel = new TextView(activity);
        pinLabel.setText(connected ? "已连接" : (pin == null ? "----" : pin));
        pinLabel.setTextSize(connected ? 22 : 30);
        pinLabel.setGravity(Gravity.CENTER);
        pinLabel.setTypeface(android.graphics.Typeface.MONOSPACE, android.graphics.Typeface.BOLD);
        pinLabel.setTextColor(0xFF18212C);
        pinLabel.setPadding(dp(14), dp(12), dp(14), dp(12));
        pinLabel.setBackground(roundRect(0xFFE9EFF4, 14));
        LinearLayout.LayoutParams pinParams = matchWrap();
        pinParams.setMargins(0, 0, 0, dp(12));
        root.addView(pinLabel, pinParams);

        ImageView qrView = new ImageView(activity);
        qrView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        qrView.setBackgroundColor(Color.WHITE);
        qrView.setPadding(dp(8), dp(8), dp(8), dp(8));
        LinearLayout qrCard = new LinearLayout(activity);
        qrCard.setGravity(Gravity.CENTER);
        qrCard.setPadding(dp(8), dp(8), dp(8), dp(8));
        qrCard.setBackground(roundRect(Color.WHITE, 16));
        LinearLayout.LayoutParams qrParams =
            new LinearLayout.LayoutParams(dp(228), dp(228));
        qrParams.gravity = Gravity.CENTER_HORIZONTAL;
        qrView.setLayoutParams(qrParams);
        qrCard.addView(qrView);
        LinearLayout.LayoutParams cardParams = matchWrap();
        cardParams.gravity = Gravity.CENTER_HORIZONTAL;
        cardParams.setMargins(0, 0, 0, dp(12));
        if (connected || primaryUrl == null) {
            qrCard.setVisibility(View.GONE);
        } else {
            String qrContent = primaryUrl + (primaryUrl.contains("?") ? "&" : "?")
                + "pin=" + (pin == null ? "" : pin);
            Bitmap qr = makeQr(qrContent);
            if (qr != null) {
                qrView.setImageBitmap(qr);
                root.addView(qrCard, cardParams);
            }
        }

        TextView address = new TextView(activity);
        address.setTextSize(12);
        address.setTextColor(0xFF6F7784);
        address.setTextIsSelectable(true);
        address.setPadding(0, dp(2), 0, dp(10));
        if (urls.isEmpty()) {
            address.setText("未检测到局域网 IP。请先把平板连接到手机热点或同一 Wi-Fi，再重新打开此面板。");
        } else {
            StringBuilder builder = new StringBuilder("浏览器地址（也可在电脑浏览器打开）：\n");
            for (int i = 0; i < urls.size(); i++) {
                builder.append(urls.get(i));
                if (i < urls.size() - 1) builder.append('\n');
            }
            address.setText(builder.toString());
        }
        root.addView(address, matchWrap());

        LinearLayout actions = new LinearLayout(activity);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER);
        actions.setPadding(0, dp(6), 0, 0);

        Button copy = styledButton("复制地址", 0xFFE9EDF1, 0xFF263241);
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

        Button stop = styledButton("停止遥控", 0xFFF6E4E2, 0xFFA64B4B);
        stop.setOnClickListener(v -> {
            manager.disable();
            Toast.makeText(activity, "手机遥控已停止", Toast.LENGTH_SHORT).show();
            if (dialog != null) dialog.dismiss();
        });

        Button close = styledButton("关闭", 0xFFE9EDF1, 0xFF263241);
        close.setOnClickListener(v -> {
            if (dialog != null) dialog.dismiss();
        });

        actions.addView(copy, weighted());
        actions.addView(stop, weighted());
        actions.addView(close, weighted());
        root.addView(actions, matchWrap());

        ScrollView scroll = new ScrollView(activity);
        scroll.setFillViewport(true);
        scroll.addView(root);

        dialog = new AlertDialog.Builder(activity, android.R.style.Theme_Material_Light_Dialog_Alert)
            .setView(scroll)
            .setCancelable(true)
            .create();
        dialog.setOnDismissListener(d -> {
            handler.removeCallbacks(connectionCheck);
            manager.restoreFullscreen();
        });
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setGravity(Gravity.CENTER);
            int width = activity.getResources().getDisplayMetrics().widthPixels;
            window.setLayout((int) (width * 0.92), WindowManager.LayoutParams.WRAP_CONTENT);
        }
        dialog.show();
        if (!connected) {
            handler.postDelayed(connectionCheck, 500);
        }
    }

    private Button styledButton(String text, int background, int foreground) {
        Button button = new Button(activity);
        button.setText(text);
        button.setTextSize(13);
        button.setAllCaps(false);
        button.setTextColor(foreground);
        button.setMinHeight(0);
        button.setMinWidth(0);
        button.setPadding(dp(8), 0, dp(8), 0);
        button.setBackground(roundRect(background, 12));
        return button;
    }

    private GradientDrawable roundRect(int color, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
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
