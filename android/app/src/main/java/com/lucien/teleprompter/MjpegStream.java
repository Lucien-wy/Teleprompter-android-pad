package com.lucien.teleprompter;

import java.io.IOException;
import java.io.InputStream;
import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 供手机浏览器 <img> 使用的 MJPEG 流，约 15 fps。
 * 每帧按需触发一次 WebView 捕获；客户端断开时线程自动退出。
 */
public class MjpegStream extends InputStream {

    private static final long FALLBACK_INTERVAL_MS = 400L;
    private static final int PIPE_BUFFER = 1024 * 1024;

    private final PipedInputStream input;
    private final PipedOutputStream output;
    private final Thread producer;
    private volatile boolean closed;

    public MjpegStream(RemoteControlManager manager) throws IOException {
        input = new PipedInputStream(PIPE_BUFFER);
        output = new PipedOutputStream(input);
        producer = new Thread(() -> produce(manager), "teleprompter-mjpeg");
        producer.setDaemon(true);
        producer.start();
    }

    private void produce(RemoteControlManager manager) {
        byte[] crlf = "\r\n".getBytes(StandardCharsets.US_ASCII);
        try {
            while (!closed) {
                if (!manager.isStageActive()) {
                    sleep(200);
                    continue;
                }
                long interval = manager.getPreviewFrameIntervalMs();
                if (!(interval > 0)) interval = FALLBACK_INTERVAL_MS;
                long frameStart = System.currentTimeMillis();
                byte[] jpeg = manager.capturePreview();
                if (jpeg != null && jpeg.length > 0) {
                    String header = "--frame\r\n"
                        + "Content-Type: image/jpeg\r\n"
                        + "Content-Length: " + jpeg.length + "\r\n\r\n";
                    output.write(header.getBytes(StandardCharsets.US_ASCII));
                    output.write(jpeg);
                    output.write(crlf);
                    output.flush();
                }
                long elapsed = System.currentTimeMillis() - frameStart;
                sleep(Math.max(0, interval - elapsed));
            }
        } catch (Exception ignored) {
            // 客户端断开、Activity 退出或流被关闭时结束。
        } finally {
            closeQuietly();
        }
    }

    private void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            closed = true;
        }
    }

    @Override
    public int read() throws IOException {
        return input.read();
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws IOException {
        return input.read(buffer, offset, length);
    }

    @Override
    public int available() throws IOException {
        return input.available();
    }

    @Override
    public void close() throws IOException {
        closed = true;
        producer.interrupt();
        closeQuietly();
    }

    private void closeQuietly() {
        try {
            output.close();
        } catch (IOException ignored) {}
        try {
            input.close();
        } catch (IOException ignored) {}
    }
}
