package com.lucien.teleprompter;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.PixelCopy;
import android.view.Window;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 按需截取 WebView 画面，供手机端预览。
 * PixelCopy 在 UI 线程完成，缩放/JPEG 压缩放到单独线程，避免拖慢提词滚动。
 */
public class RemotePreviewCapture {

    private static final String TAG = "RemotePreview";
    private static final int MAX_WIDTH = 560;
    private static final int JPEG_QUALITY = 45;
    private static final long CACHE_MS = 15L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService compressor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean inFlight = new AtomicBoolean(false);
    private volatile byte[] lastJpeg;
    private volatile long lastAt;
    private Bitmap reusable;

    public byte[] captureBlocking(WebView webView, Window window, long timeoutMs) {
        if (webView == null || window == null) return lastJpeg;
        long now = System.currentTimeMillis();
        if (lastJpeg != null && now - lastAt < CACHE_MS) {
            return lastJpeg;
        }
        if (!inFlight.compareAndSet(false, true)) {
            return lastJpeg;
        }

        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<byte[]> result = new AtomicReference<>();
        final int width = webView.getWidth();
        final int height = webView.getHeight();
        if (width <= 0 || height <= 0) {
            inFlight.set(false);
            return lastJpeg;
        }

        try {
            webView.post(() -> captureOnUi(webView, window, width, height, result, latch));
            if (!latch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
                Log.w(TAG, "Preview capture timed out");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            inFlight.set(false);
        }

        byte[] jpeg = result.get();
        if (jpeg != null && jpeg.length > 0) {
            lastJpeg = jpeg;
            lastAt = System.currentTimeMillis();
            return jpeg;
        }
        return lastJpeg;
    }

    private void captureOnUi(WebView webView, Window window, int width, int height,
                             AtomicReference<byte[]> result, CountDownLatch latch) {
        try {
            if (webView.getWindowToken() == null) {
                latch.countDown();
                return;
            }

            int[] location = new int[2];
            webView.getLocationInWindow(location);
            int left = Math.max(0, location[0]);
            int top = Math.max(0, location[1]);
            int right = Math.min(window.getDecorView().getWidth(), location[0] + width);
            int bottom = Math.min(window.getDecorView().getHeight(), location[1] + height);
            if (right <= left || bottom <= top) {
                latch.countDown();
                return;
            }

            Rect rect = new Rect(left, top, right, bottom);
            final Bitmap target = obtainTarget(rect.width(), rect.height());
            PixelCopy.request(window, rect, target, copyResult -> {
                if (copyResult == PixelCopy.SUCCESS) {
                    submitCompress(target, result, latch, false);
                } else {
                    Log.w(TAG, "PixelCopy failed: " + copyResult);
                    Bitmap fallback = drawFallbackBitmap(webView);
                    if (fallback != null) {
                        submitCompress(fallback, result, latch, true);
                    } else {
                        latch.countDown();
                    }
                }
            }, mainHandler);
        } catch (Exception e) {
            Log.w(TAG, "Preview capture failed: " + e.getMessage());
            Bitmap fallback = drawFallbackBitmap(webView);
            if (fallback != null) {
                submitCompress(fallback, result, latch, true);
            } else {
                latch.countDown();
            }
        }
    }

    private Bitmap obtainTarget(int width, int height) {
        if (reusable == null || reusable.getWidth() != width || reusable.getHeight() != height) {
            if (reusable != null) reusable.recycle();
            reusable = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        }
        return reusable;
    }

    private void submitCompress(Bitmap bitmap, AtomicReference<byte[]> result,
                                CountDownLatch latch, boolean recycle) {
        try {
            compressor.execute(() -> {
                try {
                    result.set(compress(bitmap));
                } catch (Exception e) {
                    Log.w(TAG, "Preview compress failed: " + e.getMessage());
                } finally {
                    if (recycle) bitmap.recycle();
                    latch.countDown();
                }
            });
        } catch (RejectedExecutionException e) {
            if (recycle) bitmap.recycle();
            latch.countDown();
        }
    }

    private Bitmap drawFallbackBitmap(WebView webView) {
        try {
            int width = webView.getWidth();
            int height = webView.getHeight();
            if (width <= 0 || height <= 0) return null;
            Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            webView.draw(canvas);
            return bitmap;
        } catch (Exception e) {
            Log.w(TAG, "draw fallback failed: " + e.getMessage());
            return null;
        }
    }

    private byte[] compress(Bitmap source) {
        Bitmap scaled = source;
        try {
            if (source.getWidth() > MAX_WIDTH) {
                int targetHeight = Math.max(1,
                    Math.round(source.getHeight() * (MAX_WIDTH / (float) source.getWidth())));
                scaled = Bitmap.createScaledBitmap(source, MAX_WIDTH, targetHeight, true);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            scaled.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out);
            return out.toByteArray();
        } catch (Exception e) {
            Log.w(TAG, "JPEG encode failed: " + e.getMessage());
            return null;
        } finally {
            if (scaled != source) {
                scaled.recycle();
            }
        }
    }

    public void destroy() {
        lastJpeg = null;
        lastAt = 0;
        if (reusable != null) {
            reusable.recycle();
            reusable = null;
        }
        compressor.shutdownNow();
    }
}
