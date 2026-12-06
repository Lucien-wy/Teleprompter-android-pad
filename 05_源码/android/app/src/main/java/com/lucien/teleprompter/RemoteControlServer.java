package com.lucien.teleprompter;

import android.app.Activity;
import android.content.res.AssetManager;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import fi.iki.elonen.NanoHTTPD;

/**
 * 只服务于本地局域网的遥控 HTTP 服务。
 * - 静态遥控页公开加载；
 * - 状态/命令/预览必须带 PIN；
 * - 不代理、不访问任何外部地址。
 */
public class RemoteControlServer extends NanoHTTPD {

    private static final String TAG = "RemoteControlServer";
    private static final int MAX_COMMAND_BYTES = 4096;
    private static final String CSP =
        "default-src 'self'; img-src 'self' data:; connect-src 'self'; "
        + "script-src 'self'; style-src 'self' 'unsafe-inline'; "
        + "base-uri 'none'; form-action 'self'";

    private final AssetManager assets;
    private final RemoteControlManager manager;
    private final long generation;

    public RemoteControlServer(Activity activity, RemoteControlManager manager, int port,
                               long generation) {
        super(port);
        this.assets = activity.getAssets();
        this.manager = manager;
        this.generation = generation;
    }

    @Override
    public Response serve(IHTTPSession session) {
        if (!manager.isCurrentGeneration(generation)) {
            return text(Response.Status.GONE, "Remote session ended");
        }
        String uri = session.getUri();

        // 静态遥控页不要求 PIN，页面内的 API 才校验。
        if ("/".equals(uri) || "/index.html".equals(uri)) {
            return asset("remote/index.html", "text/html; charset=utf-8", true);
        }
        if ("/remote.css".equals(uri)) {
            return asset("remote/remote.css", "text/css; charset=utf-8", false);
        }
        if ("/remote.js".equals(uri)) {
            return asset("remote/remote.js", "application/javascript; charset=utf-8", false);
        }
        if ("/icon.png".equals(uri)) {
            return asset("remote/icon.png", "image/png", false);
        }
        if ("/vendor/mammoth.browser.min.js".equals(uri)) {
            return asset("remote/vendor/mammoth.browser.min.js",
                "application/javascript; charset=utf-8", false);
        }
        if ("/vendor/word-extractor.browser.js".equals(uri)) {
            return asset("remote/vendor/word-extractor.browser.js",
                "application/javascript; charset=utf-8", false);
        }

        if (!"/api/state".equals(uri)
            && !"/api/event".equals(uri)
            && !"/api/script".equals(uri)
            && !"/api/lines".equals(uri)
            && !"/api/import".equals(uri)
            && !"/api/command".equals(uri)
            && !"/preview.jpg".equals(uri)
            && !"/preview.mjpg".equals(uri)) {
            return text(Response.Status.NOT_FOUND, "Not found");
        }

        if (manager.isLockedOut()) {
            return text(Response.Status.TOO_MANY_REQUESTS, "PIN attempts locked");
        }

        String pin = session.getParms().get("pin");
        if (pin == null) {
            pin = session.getHeaders().get("x-remote-pin");
        }
        if (!manager.checkPin(pin)) {
            if (manager.isLockedOut()) {
                return text(Response.Status.TOO_MANY_REQUESTS, "PIN attempts locked");
            }
            return text(Response.Status.UNAUTHORIZED, "PIN required");
        }

        if ("/api/state".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            return json(manager.getStateJson());
        }

        if ("/api/event".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            Response response = newChunkedResponse(Response.Status.OK,
                "text/event-stream", sseStream());
            addSecurityHeaders(response, false);
            response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            response.addHeader("Connection", "keep-alive");
            response.addHeader("X-Accel-Buffering", "no");
            return response;
        }

        if ("/api/script".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            Response response = newFixedLengthResponse(Response.Status.OK,
                "text/plain; charset=utf-8", manager.getScript());
            addSecurityHeaders(response, false);
            response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            return response;
        }

        if ("/api/lines".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            Response response = newFixedLengthResponse(Response.Status.OK,
                "application/json; charset=utf-8",
                manager.getPreviewLines().isEmpty() ? "{\"v\":1,\"lines\":[]}"
                    : manager.getPreviewLines());
            addSecurityHeaders(response, false);
            response.addHeader("Cache-Control", "no-store");
            return response;
        }

        if ("/api/import".equals(uri)) {
            if (session.getMethod() != Method.POST) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "POST only");
            }
            String body = readBody(session, 2 * 1024 * 1024);
            if (body == null) {
                return text(Response.Status.BAD_REQUEST, "Document too large");
            }
            try {
                JSONObject json = new JSONObject(body);
                String text = json.optString("text", "");
                if (text.isEmpty()) {
                    return text(Response.Status.BAD_REQUEST, "Empty document");
                }
                manager.importText(text);
                return json("{\"ok\":true}");
            } catch (Exception e) {
                return text(Response.Status.BAD_REQUEST, "Invalid JSON");
            }
        }

        if ("/api/command".equals(uri)) {
            if (session.getMethod() != Method.POST) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "POST only");
            }
            String body = readBody(session);
            if (body == null) {
                return text(Response.Status.BAD_REQUEST, "Invalid body");
            }
            try {
                JSONObject command = new JSONObject(body);
                if (!manager.dispatchCommand(command)) {
                    return text(Response.Status.CONFLICT, "Command rejected");
                }
                return json("{\"ok\":true}");
            } catch (Exception e) {
                return text(Response.Status.BAD_REQUEST, "Invalid JSON");
            }
        }

        if ("/preview.mjpg".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            if (!manager.isStageActive()) {
                return text(Response.Status.NOT_FOUND, "Not in stage");
            }
            try {
                Response response = newChunkedResponse(
                    Response.Status.OK,
                    "multipart/x-mixed-replace; boundary=frame",
                    new MjpegStream(manager));
                addSecurityHeaders(response, false);
                response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
                return response;
            } catch (IOException e) {
                return text(Response.Status.SERVICE_UNAVAILABLE, "Preview unavailable");
            }
        }

        if ("/preview.jpg".equals(uri)) {
            if (session.getMethod() != Method.GET) {
                return text(Response.Status.METHOD_NOT_ALLOWED, "GET only");
            }
            if (!manager.isStageActive()) {
                return text(Response.Status.NOT_FOUND, "Not in stage");
            }
            byte[] jpeg = manager.capturePreview();
            if (jpeg == null || jpeg.length == 0) {
                return text(Response.Status.SERVICE_UNAVAILABLE, "Preview unavailable");
            }
            Response response = newFixedLengthResponse(
                Response.Status.OK, "image/jpeg",
                new ByteArrayInputStream(jpeg), jpeg.length);
            addSecurityHeaders(response, false);
            response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            return response;
        }

        return text(Response.Status.NOT_FOUND, "Not found");
    }

    private Response asset(String name, String mime, boolean html) {
        try (InputStream in = assets.open("www/" + name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            byte[] bytes = out.toByteArray();
            Response response = newFixedLengthResponse(
                Response.Status.OK, mime, new ByteArrayInputStream(bytes), bytes.length);
            addSecurityHeaders(response, html);
            response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            return response;
        } catch (IOException e) {
            Log.w(TAG, "Asset missing: " + name);
            return text(Response.Status.NOT_FOUND, "Not found");
        }
    }

    private Response text(Response.Status status, String body) {
        Response response = newFixedLengthResponse(status,
            "text/plain; charset=utf-8", body);
        addSecurityHeaders(response, false);
        response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        return response;
    }

    private Response json(String body) {
        Response response = newFixedLengthResponse(Response.Status.OK,
            "application/json; charset=utf-8", body);
        addSecurityHeaders(response, false);
        response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        return response;
    }

    /**
     * SSE：平板以 30Hz 发布状态时，手机只保持一条长连接，
     * 不再每秒发 30 次 HTTP 请求，避免轮询抖动造成预览卡顿。
     */
    private InputStream sseStream() {
        return new InputStream() {
            private byte[] data = new byte[0];
            private int offset = 0;
            private long nextAt = 0;

            @Override
            public int read() throws IOException {
                byte[] one = new byte[1];
                int n = read(one, 0, 1);
                return n < 0 ? -1 : (one[0] & 0xFF);
            }

            @Override
            public int read(byte[] buffer, int off, int len) throws IOException {
                while (offset >= data.length) {
                    long now = System.currentTimeMillis();
                    if (nextAt > now) {
                        try {
                            Thread.sleep(Math.min(100, nextAt - now));
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                            throw new IOException("interrupted", e);
                        }
                        continue;
                    }
                    manager.touchClient(generation);
                    String json = manager.getStateJson();
                    if (json == null || json.isEmpty()) {
                        nextAt = System.currentTimeMillis() + 20;
                        continue;
                    }
                    data = ("data: " + json + "\n\n").getBytes(StandardCharsets.UTF_8);
                    offset = 0;
                    nextAt = System.currentTimeMillis() + 16;
                }
                int n = Math.min(len, data.length - offset);
                System.arraycopy(data, offset, buffer, off, n);
                offset += n;
                return n;
            }
        };
    }

    private void addSecurityHeaders(Response response, boolean html) {
        response.addHeader("X-Content-Type-Options", "nosniff");
        if (html) {
            response.addHeader("Content-Security-Policy", CSP);
        }
    }

    private String readBody(IHTTPSession session) {
        return readBody(session, MAX_COMMAND_BYTES);
    }

    private String readBody(IHTTPSession session, int maxBytes) {
        int length = -1;
        for (Map.Entry<String, String> entry : session.getHeaders().entrySet()) {
            if (entry.getKey() != null && "content-length".equalsIgnoreCase(entry.getKey())) {
                try {
                    length = Integer.parseInt(entry.getValue());
                } catch (NumberFormatException ignored) {}
                break;
            }
        }
        if (length < 0 || length > maxBytes) return null;
        if (length == 0) return "";

        byte[] buffer = new byte[length];
        int offset = 0;
        try {
            InputStream in = session.getInputStream();
            while (offset < length) {
                int read = in.read(buffer, offset, length - offset);
                if (read < 0) break;
                offset += read;
            }
        } catch (IOException e) {
            return null;
        }
        if (offset != length) return null;
        return new String(buffer, StandardCharsets.UTF_8);
    }
}
