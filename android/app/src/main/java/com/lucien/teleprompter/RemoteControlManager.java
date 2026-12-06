package com.lucien.teleprompter;

import android.app.Activity;
import android.util.Log;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 手机局域网遥控的生命周期、状态和命令中转。
 * 服务只在用户主动打开面板后启用，App 退到后台时停止。
 */
public class RemoteControlManager {

    private static final String TAG = "RemoteControl";
    private static final int MIN_PORT = 8765;
    private static final int MAX_PORT = 8775;
    private static final int MAX_STATE_BYTES = 8192;
    private static final int MAX_PIN_FAILURES = 5;
    private static final long LOCKOUT_MS = 30_000L;
    private static final long CLIENT_TIMEOUT_MS = 4_000L;

    private static final String INITIAL_STATE = "{"
        + "\"v\":1,\"view\":\"edit\",\"playing\":false,\"completed\":false,"
        + "\"cpm\":280,\"fontSize\":100,\"lineHeight\":1.6,\"sideMargin\":5,"
        + "\"mirror\":false,\"progress\":0,\"remainingSeconds\":0,"
        + "\"remainingText\":\"--:--\",\"charCount\":0,\"controlsHidden\":false,\"ts\":0}";

    private final Activity activity;
    private final WebView webView;
    private final RemotePreviewCapture previewCapture = new RemotePreviewCapture();
    private final AtomicReference<String> stateJson = new AtomicReference<>(INITIAL_STATE);
    private final SecureRandom random = new SecureRandom();

    private RemoteControlServer server;
    private String pin;
    private int port;
    private boolean enabled;
    private int failedPinAttempts;
    private long lockoutUntil;
    private volatile long lastClientSeen;
    private volatile long lastCommandAt;
    private volatile String script = "";
    private volatile String previewLines = "";
    private volatile long generation;

    public RemoteControlManager(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    /** 用户点击“手机遥控”时调用。 */
    public void showPanel() {
        activity.runOnUiThread(() -> {
            if (!enable()) {
                Toast.makeText(activity, "无法启动手机遥控，请检查网络后重试",
                    Toast.LENGTH_LONG).show();
                return;
            }
            new RemoteControlDialog(activity, this).show();
        });
    }

    public synchronized boolean enable() {
        if (enabled && server != null) {
            return true;
        }
        if (pin == null) {
            pin = String.format(Locale.US, "%06d", random.nextInt(1_000_000));
        }
        return startServer();
    }

    private synchronized boolean startServer() {
        if (server != null) {
            enabled = true;
            return true;
        }
        if (pin == null) {
            pin = String.format(Locale.US, "%06d", random.nextInt(1_000_000));
        }

        long nextGeneration = ++generation;
        int base = (port >= MIN_PORT && port <= MAX_PORT) ? port : MIN_PORT;
        int span = MAX_PORT - MIN_PORT + 1;
        for (int i = 0; i < span; i++) {
            int candidate = MIN_PORT + ((base - MIN_PORT + i) % span);
            try {
                RemoteControlServer next = new RemoteControlServer(
                    activity, this, candidate, nextGeneration);
                next.start(4000, false);
                server = next;
                port = candidate;
                enabled = true;
                Log.i(TAG, "Remote server started on port " + candidate);
                return true;
            } catch (Exception e) {
                Log.w(TAG, "Port " + candidate + " unavailable: " + e.getMessage());
            }
        }
        enabled = false;
        Log.e(TAG, "Unable to start remote server");
        return false;
    }

    public synchronized void disable() {
        generation++;
        if (server != null) {
            try {
                server.stop();
            } catch (Exception ignored) {}
            server = null;
        }
        enabled = false;
        pin = null;
        port = 0;
        lastClientSeen = 0;
        Log.i(TAG, "Remote server stopped");
    }

    /** Activity.onStart：如果用户之前开启过，恢复服务。 */
    public synchronized void onStart() {
        if (enabled && server == null) {
            if (!startServer()) {
                enabled = false;
                Toast.makeText(activity, "手机遥控恢复失败，请重新打开", Toast.LENGTH_SHORT).show();
            }
        }
    }

    /** Activity.onStop：切后台立即停止监听。 */
    public synchronized void onStop() {
        if (server != null) {
            try {
                server.stop();
            } catch (Exception ignored) {}
            server = null;
        }
        // 保留 enabled/pin/port，回前台时用同一 PIN 恢复。
    }

    public synchronized void destroy() {
        disable();
        previewCapture.destroy();
    }

    public synchronized boolean isEnabled() {
        return enabled;
    }

    /** 播放中 30fps；暂停/静态时降到约 2.5fps；命令后短暂恢复 30fps。 */
    public long getPreviewFrameIntervalMs() {
        boolean playing = false;
        try {
            playing = new JSONObject(stateJson.get()).optBoolean("playing", false);
        } catch (Exception ignored) {}
        if (playing || System.currentTimeMillis() - lastCommandAt < 1500L) {
            return 33L;
        }
        return 400L;
    }

    /** 手机端是否在最近几秒内成功请求过状态/预览。 */
    public synchronized void touchClient(long generationAtCall) {
        if (generationAtCall != generation || !enabled || server == null) return;
        lastClientSeen = System.currentTimeMillis();
    }

    public synchronized boolean isCurrentGeneration(long generationAtCall) {
        return generationAtCall == generation;
    }

    public synchronized boolean isClientActive() {
        return enabled
            && server != null
            && lastClientSeen > 0
            && System.currentTimeMillis() - lastClientSeen < CLIENT_TIMEOUT_MS;
    }

    public synchronized String getPin() {
        return pin;
    }

    public synchronized int getPort() {
        return port;
    }

    public String getStateJson() {
        return stateJson.get();
    }

    public void importText(String text) {
        if (text == null) return;
        final String quoted = org.json.JSONObject.quote(text);
        webView.post(() -> {
            try {
                webView.evaluateJavascript(
                    "window.TeleprompterRemote&&window.TeleprompterRemote.importText("
                        + quoted + ");", null);
            } catch (Exception ignored) {}
        });
    }

    public void setScript(String text) {
        script = text == null ? "" : text;
    }

    public String getScript() {
        return script;
    }

    public void setPreviewLines(String json) {
        previewLines = json == null ? "" : json;
    }

    public String getPreviewLines() {
        return previewLines;
    }

    public void publishState(String json) {
        if (json == null || json.length() > MAX_STATE_BYTES) return;
        if (!json.startsWith("{")) return;
        stateJson.set(json);
    }

    public boolean isStageActive() {
        try {
            return "stage".equals(new JSONObject(stateJson.get()).optString("view"));
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 原生只做白名单和类型校验；真正的范围钳制在 core.normalizeRemoteCommand
     * 与 app.js 的既有 setter 中完成。
     */
    public boolean dispatchCommand(JSONObject command) {
        String action = command.optString("action", "");
        if (!isStageActive() && !"startStage".equals(action)) return false;
        JSONObject normalized = new JSONObject();
        try {
            normalized.put("action", action);
            switch (action) {
                case "togglePlay":
                case "restart":
                case "startStage":
                    break;
                case "setCpm":
                case "setFontSize":
                case "setLineHeight":
                case "setSideMargin":
                case "seekRatio": {
                    Object raw = command.opt("value");
                    if (!(raw instanceof Number)) return false;
                    normalized.put("value", ((Number) raw).doubleValue());
                    break;
                }
                case "setMirror":
                case "setEyeLine": {
                    Object raw = command.opt("value");
                    if (!(raw instanceof Boolean)) return false;
                    normalized.put("value", ((Boolean) raw).booleanValue());
                    break;
                }
                case "setEyeLineY": {
                    Object raw = command.opt("value");
                    if (!(raw instanceof Number)) return false;
                    normalized.put("value", ((Number) raw).doubleValue());
                    break;
                }
                default:
                    return false;
            }
        } catch (Exception e) {
            return false;
        }

        if (webView == null) return false;
        lastCommandAt = System.currentTimeMillis();
        final String payload = normalized.toString();
        webView.post(() -> {
            try {
                webView.evaluateJavascript(
                    "window.TeleprompterRemote&&window.TeleprompterRemote.applyCommand("
                        + JSONObject.quote(payload) + ");", null);
            } catch (Exception e) {
                Log.w(TAG, "Command dispatch failed: " + e.getMessage());
            }
        });
        return true;
    }

    public byte[] capturePreview() {
        if (!isStageActive() || webView == null) return null;
        return previewCapture.captureBlocking(webView, activity.getWindow(), 1500);
    }

    public synchronized boolean isLockedOut() {
        return System.currentTimeMillis() < lockoutUntil;
    }

    public synchronized boolean checkPin(String candidate) {
        if (pin == null) return false;
        if (isLockedOut()) return false;

        boolean ok = false;
        try {
            byte[] expected = pin.getBytes(StandardCharsets.UTF_8);
            byte[] actual = candidate == null
                ? new byte[0]
                : candidate.getBytes(StandardCharsets.UTF_8);
            ok = MessageDigest.isEqual(expected, actual);
        } catch (Exception ignored) {}

        if (ok) {
            failedPinAttempts = 0;
            lockoutUntil = 0;
            lastClientSeen = System.currentTimeMillis();
            return true;
        }

        failedPinAttempts += 1;
        if (failedPinAttempts >= MAX_PIN_FAILURES) {
            failedPinAttempts = 0;
            lockoutUntil = System.currentTimeMillis() + LOCKOUT_MS;
        }
        return false;
    }

    public synchronized List<String> getUrls() {
        if (pin == null || port == 0) return Collections.emptyList();
        List<String> urls = new ArrayList<>();
        for (String ip : getLanIpv4Addresses()) {
            urls.add("http://" + ip + ":" + port + "/?pin=" + pin);
        }
        return urls;
    }

    public void restoreFullscreen() {
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).restoreChrome();
        }
    }

    private List<String> getLanIpv4Addresses() {
        List<IpEntry> entries = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces == null) return Collections.emptyList();
            while (interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (iface == null || !iface.isUp() || iface.isLoopback()) continue;
                String name = iface.getName() == null ? "" : iface.getName();
                String lower = name.toLowerCase(Locale.ROOT);
                if (lower.startsWith("tun") || lower.startsWith("tap")
                    || lower.startsWith("ppp") || lower.startsWith("rmnet")
                    || lower.startsWith("ccmni") || lower.startsWith("clat")
                    || lower.startsWith("dummy") || lower.startsWith("p2p")
                    || lower.startsWith("v4-") || lower.startsWith("ip6tnl")
                    || lower.startsWith("sit")) continue;
                for (InterfaceAddress address : iface.getInterfaceAddresses()) {
                    if (address == null) continue;
                    InetAddress ip = address.getAddress();
                    if (!(ip instanceof Inet4Address)) continue;
                    if (!ip.isSiteLocalAddress()) continue;
                    entries.add(new IpEntry(name, ip.getHostAddress()));
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to enumerate LAN addresses: " + e.getMessage());
        }

        entries.sort(Comparator
            .comparingInt((IpEntry e) -> priority(e.name))
            .thenComparing(e -> e.name)
            .thenComparing(e -> e.ip));

        boolean hasLanInterface = !entries.isEmpty() && priority(entries.get(0).name) < 4;
        Set<String> unique = new LinkedHashSet<>();
        for (IpEntry entry : entries) {
            if (hasLanInterface && priority(entry.name) >= 4) continue;
            unique.add(entry.ip);
        }
        return new ArrayList<>(unique);
    }

    private int priority(String name) {
        String n = name == null ? "" : name;
        if (n.startsWith("wlan")) return 0;
        if (n.startsWith("ap")) return 1;
        if (n.startsWith("swlan")) return 2;
        if (n.startsWith("eth")) return 3;
        return 4;
    }

    private static final class IpEntry {
        final String name;
        final String ip;

        IpEntry(String name, String ip) {
            this.name = name;
            this.ip = ip;
        }
    }
}
