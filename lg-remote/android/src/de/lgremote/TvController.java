package de.lgremote;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Steuert einen LG webOS Fernseher über das SSAP-Protokoll.
 * Entspricht der Logik von server.js, läuft aber direkt auf dem Handy.
 */
public class TvController {

    public interface Emitter {
        void emit(JSONObject msg);
    }

    private interface DataCallback {
        void onData(JSONObject payload);
    }

    private static final class Pending {
        final boolean subscribe;
        final DataCallback callback;
        final CountDownLatch latch = new CountDownLatch(1);
        JSONObject result;
        String error;

        Pending(boolean subscribe, DataCallback callback) {
            this.subscribe = subscribe;
            this.callback = callback;
        }
    }

    private static final Map<String, String> SIMPLE = new HashMap<String, String>();
    static {
        SIMPLE.put("volumeUp", "ssap://audio/volumeUp");
        SIMPLE.put("volumeDown", "ssap://audio/volumeDown");
        SIMPLE.put("channelUp", "ssap://tv/channelUp");
        SIMPLE.put("channelDown", "ssap://tv/channelDown");
        SIMPLE.put("play", "ssap://media.controls/play");
        SIMPLE.put("pause", "ssap://media.controls/pause");
        SIMPLE.put("stop", "ssap://media.controls/stop");
        SIMPLE.put("rewind", "ssap://media.controls/rewind");
        SIMPLE.put("fastForward", "ssap://media.controls/fastForward");
        SIMPLE.put("powerOff", "ssap://system/turnOff");
        SIMPLE.put("enter", "ssap://com.webos.service.ime/sendEnterKey");
    }

    private final Context context;
    private final Emitter emitter;
    private final SharedPreferences prefs;
    private final String pairingJson;
    private final ExecutorService actions = Executors.newSingleThreadExecutor();
    private final ExecutorService background = Executors.newCachedThreadPool();
    private final Map<String, Pending> pending = new ConcurrentHashMap<String, Pending>();
    private final AtomicInteger nextId = new AtomicInteger(1);
    private final Object lock = new Object();

    private volatile MiniWebSocket ws;
    private volatile MiniWebSocket pointer;
    private volatile String state = "disconnected";
    private volatile String ip;
    private volatile int generation;
    private volatile boolean manualClose;
    private volatile long retryDelay = 2000;
    private volatile boolean shutdown;
    private volatile String pairingType = "PIN";

    private volatile Integer volume;
    private volatile Boolean muted;
    private volatile String foregroundApp;
    private volatile Boolean keyboardFocus;
    private volatile String keyboardValue;
    private volatile String model;
    private volatile JSONArray apps = new JSONArray();
    private volatile JSONArray inputs = new JSONArray();

    public TvController(Context context, Emitter emitter) {
        this.context = context.getApplicationContext();
        this.emitter = emitter;
        this.prefs = context.getSharedPreferences("lgremote", Context.MODE_PRIVATE);
        this.pairingJson = readAsset("pairing.json");
    }

    private String readAsset(String name) {
        try {
            InputStream in = context.getAssets().open(name);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            return new String(bos.toByteArray(), "UTF-8");
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    // ------------------------------------------------------------ Lebenszyklus

    public void start() {
        String saved = prefs.getString("tvIp", null);
        if (saved != null) connect(saved);
    }

    public void shutdown() {
        shutdown = true;
        disconnect(true);
        actions.shutdownNow();
        background.shutdownNow();
    }

    // ------------------------------------------------------------ Nachrichten an die Oberfläche

    private void emit(String type, Object... kv) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", type);
            for (int i = 0; i + 1 < kv.length; i += 2) o.put((String) kv[i], kv[i + 1] == null ? JSONObject.NULL : kv[i + 1]);
            emitter.emit(o);
        } catch (JSONException ignored) { }
    }

    private volatile String shownPairingType;

    private void setState(String s, String reason) {
        state = s;
        emit("status", "state", s, "ip", ip != null ? ip : prefs.getString("tvIp", null),
                "reason", reason, "hasMac", prefs.getString("mac", null) != null,
                "pairingType", "pairing".equals(s) ? shownPairingType : null);
    }

    private void sendSnapshot() {
        setState(state, null);
        if ("connected".equals(state)) {
            emit("volume", "volume", volume, "muted", muted);
            emit("app", "appId", foregroundApp);
            emit("info", "model", model);
            emit("lists", "apps", apps, "inputs", inputs);
            if (keyboardFocus != null) emit("keyboard", "focus", keyboardFocus, "value", keyboardValue);
        }
    }

    // ------------------------------------------------------------ Verbindung

    public void connect(final String targetIp) {
        disconnect(false);
        final int gen;
        synchronized (lock) {
            gen = ++generation;
            ip = targetIp;
            manualClose = false;
        }
        setState("connecting", null);
        background.execute(new Runnable() {
            @Override public void run() {
                String[] urls = {"wss://" + targetIp + ":3001", "ws://" + targetIp + ":3000"};
                for (String url : urls) {
                    if (gen != generation) return;
                    final MiniWebSocket sock = new MiniWebSocket();
                    certMismatch = false;
                    try {
                        sock.connect(url, 4000, new MiniWebSocket.Listener() {
                            @Override public void onText(String text) {
                                if (gen == generation) onMessage(text);
                            }
                            @Override public void onClose() {
                                if (gen != generation || ws != sock) return;
                                cleanup();
                                ws = null;
                                if (!manualClose) scheduleReconnect("Verbindung getrennt");
                            }
                        }, certCheck(targetIp));
                    } catch (IOException e) {
                        if (certMismatch) {
                            // Nicht auf unverschlüsselt ausweichen – das könnte ein Angreifer im Netz sein
                            manualClose = true;
                            setState("disconnected", "Das Zertifikat des Fernsehers hat sich geändert. "
                                    + "Falls du den TV zurückgesetzt hast: ⚙︎ → Kopplung löschen und neu verbinden.");
                            return;
                        }
                        continue;
                    }
                    if (gen != generation) { sock.close(); return; }
                    ws = sock;
                    retryDelay = 2000;
                    try {
                        JSONObject payload = new JSONObject(pairingJson);
                        String key = prefs.getString("clientKey", null);
                        if (key != null) payload.put("client-key", key);
                        payload.put("pairingType", pairingType);
                        JSONObject reg = new JSONObject();
                        reg.put("type", "register");
                        reg.put("id", "register_0");
                        reg.put("payload", payload);
                        sock.send(reg.toString());
                    } catch (Exception e) {
                        sock.close();
                    }
                    return;
                }
                if (gen == generation) scheduleReconnect("TV nicht erreichbar");
            }
        });
    }

    // ------------------------------------------------------------ Zertifikat (Trust on First Use)

    private volatile boolean certMismatch;
    private volatile String pendingCertFp;

    /**
     * Der TV nutzt ein selbst signiertes Zertifikat. Beim ersten Kontakt wird sein SHA-256-Fingerabdruck
     * gemerkt (gespeichert nach erfolgreicher Kopplung), danach wird nur noch genau dieses Zertifikat akzeptiert.
     */
    private MiniWebSocket.CertCheck certCheck(final String host) {
        return new MiniWebSocket.CertCheck() {
            @Override public void check(X509Certificate cert) throws CertificateException {
                String fp;
                try {
                    byte[] d = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
                    StringBuilder sb = new StringBuilder();
                    for (byte b : d) sb.append(String.format("%02x", b & 0xff));
                    fp = sb.toString();
                } catch (Exception e) {
                    throw new CertificateException(e.toString());
                }
                String stored = prefs.getString("cert_" + host, null);
                if (stored == null) {
                    pendingCertFp = fp;
                } else if (!stored.equals(fp)) {
                    certMismatch = true;
                    throw new CertificateException("Zertifikat des Fernsehers hat sich geändert");
                }
            }
        };
    }

    private void scheduleReconnect(String reason) {
        setState("disconnected", reason);
        if (manualClose || ip == null || shutdown) return;
        final int gen = generation;
        final String target = ip;
        final long delay = retryDelay;
        retryDelay = Math.min(retryDelay * 2, 30000);
        background.execute(new Runnable() {
            @Override public void run() {
                try { Thread.sleep(delay); } catch (InterruptedException e) { return; }
                if (gen == generation && !manualClose && !shutdown && !"connected".equals(state)) connect(target);
            }
        });
    }

    private void cleanup() {
        for (Pending p : pending.values()) {
            p.error = "Verbindung getrennt";
            p.latch.countDown();
        }
        pending.clear();
        MiniWebSocket ptr = pointer;
        pointer = null;
        if (ptr != null) ptr.close();
    }

    public void disconnect(boolean manual) {
        synchronized (lock) {
            manualClose = manual;
            generation++;
        }
        MiniWebSocket old = ws;
        ws = null;
        cleanup();
        if (old != null) old.close();
        if (manual) setState("disconnected", null);
    }

    private void onMessage(String raw) {
        JSONObject msg;
        try { msg = new JSONObject(raw); } catch (JSONException e) { return; }
        String id = msg.optString("id");
        String type = msg.optString("type");
        JSONObject payload = msg.optJSONObject("payload");

        if ("register_0".equals(id)) {
            if ("response".equals(type) && payload != null && payload.has("pairingType")) {
                shownPairingType = payload.optString("pairingType");
                setState("pairing", null);
            } else if ("registered".equals(type)) {
                String key = payload != null ? payload.optString("client-key", null) : null;
                SharedPreferences.Editor ed = prefs.edit();
                if (key != null && key.length() > 0) ed.putString("clientKey", key);
                if (pendingCertFp != null && ip != null) { ed.putString("cert_" + ip, pendingCertFp); pendingCertFp = null; }
                ed.putString("tvIp", ip).apply();
                setState("connected", null);
                background.execute(new Runnable() {
                    @Override public void run() { onConnected(); }
                });
            } else if ("error".equals(type)) {
                boolean hadKey = prefs.getString("clientKey", null) != null;
                prefs.edit().remove("clientKey").apply();
                manualClose = true;
                MiniWebSocket s = ws;
                if (s != null) s.close();
                String hint = "PIN".equals(pairingType) && !hadKey
                        ? " – evtl. falscher Code oder Kopplung per Code nicht unterstützt" : "";
                setState("disconnected", "Kopplung fehlgeschlagen: " + msg.optString("error") + hint);
            }
            return;
        }

        Pending p = pending.get(id);
        if (p == null) return;
        boolean failed = "error".equals(type) || (payload != null && payload.has("returnValue") && !payload.optBoolean("returnValue", true));
        if (p.subscribe) {
            if (!failed && payload != null) p.callback.onData(payload);
            return;
        }
        pending.remove(id);
        if (failed) {
            String err = msg.optString("error", null);
            if ((err == null || err.isEmpty()) && payload != null) err = payload.optString("errorText", "Fehler");
            p.error = err == null || err.isEmpty() ? "Fehler" : err;
        } else {
            p.result = payload != null ? payload : new JSONObject();
        }
        p.latch.countDown();
    }

    private JSONObject request(String uri, JSONObject payload) throws Exception {
        MiniWebSocket sock = ws;
        if (sock == null || !"connected".equals(state)) throw new Exception("Nicht verbunden");
        String id = "r" + nextId.getAndIncrement();
        Pending p = new Pending(false, null);
        pending.put(id, p);
        JSONObject m = new JSONObject();
        m.put("type", "request");
        m.put("id", id);
        m.put("uri", uri);
        m.put("payload", payload != null ? payload : new JSONObject());
        sock.send(m.toString());
        if (!p.latch.await(8, TimeUnit.SECONDS)) {
            pending.remove(id);
            throw new Exception("Zeitüberschreitung");
        }
        if (p.error != null) throw new Exception(p.error);
        return p.result;
    }

    /** Kopplungscode senden – vor der Registrierung, daher ohne "connected"-Prüfung. */
    private JSONObject sendPin(String pin) throws Exception {
        MiniWebSocket sock = ws;
        if (sock == null || !"pairing".equals(state)) throw new Exception("Keine Kopplung aktiv");
        String id = "pin" + nextId.getAndIncrement();
        Pending p = new Pending(false, null);
        pending.put(id, p);
        JSONObject m = new JSONObject();
        m.put("type", "request");
        m.put("id", id);
        m.put("uri", "ssap://pairing/setPin");
        m.put("payload", new JSONObject().put("pin", pin));
        sock.send(m.toString());
        if (!p.latch.await(8, TimeUnit.SECONDS)) { pending.remove(id); return new JSONObject(); }
        if (p.error != null) throw new Exception(p.error);
        return p.result;
    }

    private void subscribe(String uri, DataCallback cb) {
        MiniWebSocket sock = ws;
        if (sock == null) return;
        String id = "s" + nextId.getAndIncrement();
        pending.put(id, new Pending(true, cb));
        try {
            JSONObject m = new JSONObject();
            m.put("type", "subscribe");
            m.put("id", id);
            m.put("uri", uri);
            m.put("payload", new JSONObject());
            sock.send(m.toString());
        } catch (Exception ignored) { }
    }

    private void onConnected() {
        subscribe("ssap://audio/getVolume", new DataCallback() {
            @Override public void onData(JSONObject d) {
                JSONObject vs = d.optJSONObject("volumeStatus");
                JSONObject src = vs != null ? vs : d;
                if (src.has("volume")) volume = src.optInt("volume");
                if (vs != null && vs.has("muteStatus")) muted = vs.optBoolean("muteStatus");
                else if (d.has("muted")) muted = d.optBoolean("muted");
                emit("volume", "volume", volume, "muted", muted);
            }
        });
        subscribe("ssap://com.webos.applicationManager/getForegroundAppInfo", new DataCallback() {
            @Override public void onData(JSONObject d) {
                foregroundApp = d.optString("appId", null);
                emit("app", "appId", foregroundApp);
            }
        });
        // Als Fernbedienungs-Tastatur anmelden: nötig, damit insertText auf neueren webOS-Versionen
        // ankommt, und liefert Ereignisse, wenn am TV ein Textfeld den Fokus bekommt/verliert.
        subscribe("ssap://com.webos.service.ime/registerRemoteKeyboard", new DataCallback() {
            @Override public void onData(JSONObject d) {
                JSONObject w = d.optJSONObject("currentWidget");
                if (w == null) return;
                keyboardFocus = w.optBoolean("focus");
                keyboardValue = w.has("value") ? w.optString("value") : null;
                emit("keyboard", "focus", keyboardFocus, "value", keyboardValue);
            }
        });
        try {
            JSONObject sys = request("ssap://system/getSystemInfo", null);
            model = sys.optString("modelName", null);
            emit("info", "model", model);
        } catch (Exception ignored) { }
        try {
            JSONObject net = request("ssap://com.webos.service.connectionmanager/getinfo", null);
            String mac = null;
            JSONObject wired = net.optJSONObject("wiredInfo");
            JSONObject wifi = net.optJSONObject("wifiInfo");
            if (wired != null) mac = wired.optString("macAddress", null);
            if ((mac == null || mac.isEmpty()) && wifi != null) mac = wifi.optString("macAddress", null);
            if (mac != null && !mac.isEmpty()) prefs.edit().putString("mac", mac).apply();
        } catch (Exception ignored) { }
        loadLists();
    }

    private void loadLists() {
        try {
            JSONObject lp = request("ssap://com.webos.applicationManager/listLaunchPoints", null);
            JSONArray points = lp.optJSONArray("launchPoints");
            JSONArray out = new JSONArray();
            if (points != null) {
                for (int i = 0; i < points.length(); i++) {
                    JSONObject a = points.optJSONObject(i);
                    if (a == null || a.optBoolean("hidden")) continue;
                    JSONObject o = new JSONObject();
                    o.put("id", a.optString("id"));
                    o.put("title", a.optString("title"));
                    String icon = a.optString("icon", "");
                    if (icon.isEmpty()) icon = a.optString("largeIcon", "");
                    o.put("icon", icon.isEmpty() ? JSONObject.NULL : icon);
                    out.put(o);
                }
            }
            apps = out;
        } catch (Exception ignored) { }
        try {
            JSONObject inp = request("ssap://tv/getExternalInputList", null);
            JSONArray devices = inp.optJSONArray("devices");
            JSONArray out = new JSONArray();
            if (devices != null) {
                for (int i = 0; i < devices.length(); i++) {
                    JSONObject d = devices.optJSONObject(i);
                    if (d == null) continue;
                    JSONObject o = new JSONObject();
                    o.put("id", d.optString("id"));
                    o.put("label", d.optString("label", d.optString("id")));
                    o.put("connected", d.optBoolean("connected"));
                    out.put(o);
                }
            }
            inputs = out;
        } catch (Exception ignored) { }
        emit("lists", "apps", apps, "inputs", inputs);
    }

    // ------------------------------------------------------------ Pointer-Socket (Tasten, Maus)

    private void pointerSend(String text) throws Exception {
        MiniWebSocket p = pointer;
        if (p == null || !p.isOpen()) {
            JSONObject r = request("ssap://com.webos.service.networkinput/getPointerInputSocket", null);
            final MiniWebSocket sock = new MiniWebSocket();
            sock.connect(r.getString("socketPath"), 4000, new MiniWebSocket.Listener() {
                @Override public void onText(String t) { }
                @Override public void onClose() { if (pointer == sock) pointer = null; }
            }, certCheck(ip));
            pointer = sock;
            p = sock;
        }
        p.send(text);
    }

    // ------------------------------------------------------------ Aktionen von der Oberfläche

    public void handleFromUi(final String json) {
        final JSONObject msg;
        try { msg = new JSONObject(json); } catch (JSONException e) { return; }
        String action = msg.optString("action");
        ExecutorService ex = ("discover".equals(action) || "powerOn".equals(action)) ? background : actions;
        try {
            ex.execute(new Runnable() {
                @Override public void run() {
                    Object id = msg.opt("id");
                    try {
                        JSONObject result = handle(msg);
                        if (id != null) emit("result", "id", id, "ok", true, "result", result != null ? result : new JSONObject());
                    } catch (Exception e) {
                        if (id != null) emit("result", "id", id, "ok", false, "error", e.getMessage() != null ? e.getMessage() : e.toString());
                    }
                }
            });
        } catch (Exception ignored) { }
    }

    private JSONObject handle(JSONObject msg) throws Exception {
        String action = msg.optString("action");
        switch (action) {
            case "hello":
                sendSnapshot();
                return null;
            case "discover": {
                JSONObject r = new JSONObject();
                r.put("devices", discover(3000));
                return r;
            }
            case "connect": {
                String target = msg.optString("ip").trim();
                if (!target.matches("^[\\w.:-]+$")) throw new Exception("Ungültige IP-Adresse");
                if (msg.has("pairing")) pairingType = "PROMPT".equals(msg.optString("pairing")) ? "PROMPT" : "PIN";
                connect(target);
                return null;
            }
            case "disconnect":
                disconnect(true);
                return null;
            case "pin": {
                String pin = msg.optString("pin").replaceAll("\\s", "");
                if (!pin.matches("^[0-9A-Za-z]{1,16}$")) throw new Exception("Ungültiger Code");
                return sendPin(pin);
            }
            case "forget":
                disconnect(true);
                prefs.edit().clear().apply();
                ip = null;
                setState("disconnected", null);
                return null;
            case "powerOn": {
                if ("connected".equals(state)) return null;
                String mac = msg.optString("mac", prefs.getString("mac", null));
                wakeOnLan(mac);
                final String target = ip != null ? ip : prefs.getString("tvIp", null);
                if (target != null) {
                    background.execute(new Runnable() {
                        @Override public void run() {
                            try { Thread.sleep(4000); } catch (InterruptedException e) { return; }
                            if (!"connected".equals(state)) connect(target);
                        }
                    });
                }
                return null;
            }
            case "button":
                pointerSend("type:button\nname:" + msg.optString("name").toUpperCase().replaceAll("[^A-Z0-9_]", "") + "\n\n");
                return null;
            case "move":
                pointerSend("type:move\ndx:" + Math.round(msg.optDouble("dx", 0)) + "\ndy:" + Math.round(msg.optDouble("dy", 0)) + "\ndown:0\n\n");
                return null;
            case "scroll":
                pointerSend("type:scroll\ndx:" + Math.round(msg.optDouble("dx", 0)) + "\ndy:" + Math.round(msg.optDouble("dy", 0)) + "\n\n");
                return null;
            case "click":
                pointerSend("type:click\n\n");
                return null;
            case "mute": {
                boolean target = msg.has("mute") ? msg.optBoolean("mute") : !(muted != null && muted);
                return request("ssap://audio/setMute", new JSONObject().put("mute", target));
            }
            case "setVolume":
                return request("ssap://audio/setVolume", new JSONObject().put("volume", Math.max(0, Math.min(100, msg.optInt("volume")))));
            case "launch":
                return request("ssap://system.launcher/launch", new JSONObject().put("id", msg.optString("id")));
            case "input":
                return request("ssap://tv/switchInput", new JSONObject().put("inputId", msg.optString("id")));
            case "text":
                try {
                    return request("ssap://com.webos.service.ime/insertText", new JSONObject().put("text", msg.optString("text")).put("replace", 0));
                } catch (Exception e) {
                    throw new Exception("Kein Textfeld am TV aktiv – öffne zuerst z. B. die YouTube-Suche (" + e.getMessage() + ")");
                }
            case "deleteChars":
                return request("ssap://com.webos.service.ime/deleteCharacters", new JSONObject().put("count", msg.optInt("count", 1)));
            case "toast":
                return request("ssap://system.notifications/createToast", new JSONObject().put("message", msg.optString("message")));
            case "openUrl":
                return request("ssap://system.launcher/open", new JSONObject().put("target", msg.optString("url")));
            case "refresh":
                loadLists();
                return null;
            default:
                String uri = SIMPLE.get(action);
                if (uri == null) throw new Exception("Unbekannte Aktion: " + action);
                return request(uri, null);
        }
    }

    /** Hardware-Lautstärketasten des Handys. */
    public void volumeKey(boolean up) {
        if (!"connected".equals(state)) return;
        handleFromUi("{\"action\":\"" + (up ? "volumeUp" : "volumeDown") + "\"}");
    }

    public boolean isConnected() {
        return "connected".equals(state);
    }

    // ------------------------------------------------------------ Wake-on-LAN

    private void wakeOnLan(String mac) throws Exception {
        String hex = mac == null ? "" : mac.replaceAll("[^0-9a-fA-F]", "");
        if (hex.length() != 12) throw new Exception("Keine gültige MAC-Adresse bekannt");
        byte[] macBytes = new byte[6];
        for (int i = 0; i < 6; i++) macBytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        byte[] packet = new byte[6 + 16 * 6];
        for (int i = 0; i < 6; i++) packet[i] = (byte) 0xff;
        for (int i = 0; i < 16; i++) System.arraycopy(macBytes, 0, packet, 6 + i * 6, 6);

        List<InetAddress> targets = new ArrayList<InetAddress>();
        targets.add(InetAddress.getByName("255.255.255.255"));
        for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!ni.isUp() || ni.isLoopback()) continue;
            for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
            }
        }
        DatagramSocket sock = new DatagramSocket();
        try {
            sock.setBroadcast(true);
            for (int n = 0; n < 3; n++) {
                for (InetAddress t : targets) {
                    try { sock.send(new DatagramPacket(packet, packet.length, t, 9)); } catch (IOException ignored) { }
                }
            }
        } finally {
            sock.close();
        }
    }

    // ------------------------------------------------------------ SSDP-Suche

    private JSONArray discover(int timeoutMs) throws Exception {
        WifiManager wifi = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
        WifiManager.MulticastLock mlock = null;
        if (wifi != null) {
            mlock = wifi.createMulticastLock("lgremote-ssdp");
            mlock.setReferenceCounted(false);
            mlock.acquire();
        }
        Map<String, String> found = new LinkedHashMap<String, String>();
        DatagramSocket sock = new DatagramSocket();
        try {
            byte[] req = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\n" +
                    "ST: urn:lge-com:service:webos-second-screen:1\r\n\r\n").getBytes("UTF-8");
            InetAddress group = InetAddress.getByName("239.255.255.250");
            sock.send(new DatagramPacket(req, req.length, group, 1900));
            long sentSecond = System.currentTimeMillis() + 800;
            boolean second = false;
            long deadline = System.currentTimeMillis() + timeoutMs;
            byte[] buf = new byte[4096];
            Pattern namePat = Pattern.compile("(?im)^DLNADeviceName\\.lge\\.com:\\s*(.+)$");
            while (true) {
                long now = System.currentTimeMillis();
                if (now >= deadline) break;
                if (!second && now >= sentSecond) {
                    second = true;
                    sock.send(new DatagramPacket(req, req.length, group, 1900));
                }
                sock.setSoTimeout((int) Math.max(1, Math.min(deadline - now, second ? deadline - now : sentSecond - now)));
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try {
                    sock.receive(p);
                } catch (SocketTimeoutException e) {
                    continue;
                }
                String text = new String(p.getData(), 0, p.getLength(), "UTF-8");
                if (!text.toLowerCase().contains("webos") && !text.toLowerCase().contains("lge")) continue;
                String name = "LG webOS TV";
                Matcher m = namePat.matcher(text);
                if (m.find()) {
                    try { name = URLDecoder.decode(m.group(1).trim(), "UTF-8"); } catch (Exception ignored) { }
                }
                found.put(p.getAddress().getHostAddress(), name);
            }
        } finally {
            sock.close();
            if (mlock != null) mlock.release();
        }
        JSONArray arr = new JSONArray();
        Iterator<Map.Entry<String, String>> it = found.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, String> e = it.next();
            arr.put(new JSONObject().put("ip", e.getKey()).put("name", e.getValue()));
        }
        return arr;
    }
}
