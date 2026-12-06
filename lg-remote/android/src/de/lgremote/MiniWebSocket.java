package de.lgremote;

import android.util.Base64;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Minimaler WebSocket-Client (RFC 6455) ohne externe Abhängigkeiten.
 * LG-Fernseher nutzen auf Port 3001 ein selbst signiertes Zertifikat. Statt einer
 * Zertifizierungsstelle prüft deshalb eine {@link CertCheck} das Zertifikat
 * (Trust on First Use: beim ersten Kontakt merken, danach nur noch dieses akzeptieren).
 */
public class MiniWebSocket {

    public interface Listener {
        void onText(String text);
        void onClose();
    }

    /** Prüft das Server-Zertifikat; wirft eine CertificateException, wenn es nicht vertrauenswürdig ist. */
    public interface CertCheck {
        void check(X509Certificate serverCert) throws CertificateException;
    }

    private static final SecureRandom RANDOM = new SecureRandom();

    private Socket socket;
    private OutputStream out;
    private volatile boolean closed;

    public void connect(String url, int timeoutMs, final Listener listener, CertCheck certCheck) throws IOException {
        URI uri = URI.create(url);
        boolean secure = "wss".equalsIgnoreCase(uri.getScheme());
        String host = uri.getHost();
        int port = uri.getPort() != -1 ? uri.getPort() : (secure ? 443 : 80);
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        if (uri.getRawQuery() != null) path += "?" + uri.getRawQuery();

        Socket plain = new Socket();
        plain.connect(new InetSocketAddress(host, port), timeoutMs);
        plain.setSoTimeout(timeoutMs);
        plain.setTcpNoDelay(true);
        if (secure) {
            if (certCheck == null) {
                plain.close();
                throw new IOException("Keine Zertifikatsprüfung für wss:// angegeben");
            }
            try {
                SSLContext ctx = SSLContext.getInstance("TLS");
                ctx.init(null, new TrustManager[]{new PinningTrustManager(certCheck)}, RANDOM);
                SSLSocket ssl = (SSLSocket) ctx.getSocketFactory().createSocket(plain, host, port, true);
                ssl.startHandshake();
                socket = ssl;
            } catch (IOException e) {
                try { plain.close(); } catch (IOException ignored) { }
                throw e;
            } catch (Exception e) {
                try { plain.close(); } catch (IOException ignored) { }
                throw new IOException(e.toString());
            }
        } else {
            socket = plain;
        }

        out = socket.getOutputStream();
        final InputStream in = new BufferedInputStream(socket.getInputStream());

        byte[] nonce = new byte[16];
        RANDOM.nextBytes(nonce);
        String key = Base64.encodeToString(nonce, Base64.NO_WRAP);
        String hostHeader = host + ":" + port;
        String req = "GET " + path + " HTTP/1.1\r\n" +
                "Host: " + hostHeader + "\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Key: " + key + "\r\n" +
                "Sec-WebSocket-Version: 13\r\n\r\n";
        out.write(req.getBytes("UTF-8"));
        out.flush();

        String status = readLine(in);
        if (status == null || !status.contains(" 101")) {
            close();
            throw new IOException("Handshake fehlgeschlagen: " + status);
        }
        String line;
        while ((line = readLine(in)) != null && !line.isEmpty()) { /* Header überspringen */ }

        socket.setSoTimeout(0);
        Thread reader = new Thread(new Runnable() {
            @Override public void run() { readLoop(in, listener); }
        }, "ws-reader");
        reader.setDaemon(true);
        reader.start();
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
        }
        if (c == -1 && sb.length() == 0) return null;
        return sb.toString();
    }

    private void readLoop(InputStream raw, Listener listener) {
        DataInputStream in = new DataInputStream(raw);
        ByteArrayOutputStream message = new ByteArrayOutputStream();
        int messageOpcode = 0;
        try {
            while (!closed) {
                int b0 = in.readUnsignedByte();
                int b1 = in.readUnsignedByte();
                boolean fin = (b0 & 0x80) != 0;
                int opcode = b0 & 0x0f;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7f;
                if (len == 126) len = in.readUnsignedShort();
                else if (len == 127) len = in.readLong();
                byte[] mask = null;
                if (masked) { mask = new byte[4]; in.readFully(mask); }
                if (len > 16 * 1024 * 1024) throw new IOException("Frame zu groß");
                byte[] payload = new byte[(int) len];
                in.readFully(payload);
                if (masked) for (int i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];

                if (opcode == 0x8) {               // close
                    try { sendFrame(0x8, new byte[0]); } catch (IOException ignored) { }
                    break;
                } else if (opcode == 0x9) {        // ping
                    sendFrame(0xA, payload);
                } else if (opcode == 0xA) {        // pong
                    // ignorieren
                } else {
                    if (opcode != 0) { messageOpcode = opcode; message.reset(); }
                    message.write(payload);
                    if (fin) {
                        if (messageOpcode == 0x1) listener.onText(new String(message.toByteArray(), "UTF-8"));
                        message.reset();
                    }
                }
            }
        } catch (IOException ignored) {
        } finally {
            close();
            listener.onClose();
        }
    }

    public void send(String text) throws IOException {
        sendFrame(0x1, text.getBytes("UTF-8"));
    }

    private synchronized void sendFrame(int opcode, byte[] payload) throws IOException {
        if (closed || out == null) throw new IOException("Socket geschlossen");
        ByteArrayOutputStream frame = new ByteArrayOutputStream(payload.length + 14);
        frame.write(0x80 | opcode);
        int len = payload.length;
        if (len < 126) {
            frame.write(0x80 | len);
        } else if (len < 65536) {
            frame.write(0x80 | 126);
            frame.write((len >> 8) & 0xff);
            frame.write(len & 0xff);
        } else {
            frame.write(0x80 | 127);
            for (int i = 7; i >= 0; i--) frame.write(i >= 4 ? 0 : (len >> (8 * i)) & 0xff);
        }
        byte[] mask = new byte[4];
        RANDOM.nextBytes(mask);
        frame.write(mask);
        for (int i = 0; i < len; i++) frame.write(payload[i] ^ mask[i & 3]);
        out.write(frame.toByteArray());
        out.flush();
    }

    public boolean isOpen() {
        return !closed && socket != null;
    }

    public void close() {
        closed = true;
        if (socket != null) {
            try { socket.close(); } catch (IOException ignored) { }
        }
    }

    private static final class PinningTrustManager implements X509TrustManager {
        private final CertCheck check;

        PinningTrustManager(CertCheck check) { this.check = check; }

        @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            throw new CertificateException("Client-Zertifikate werden nicht unterstützt");
        }

        @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            if (chain == null || chain.length == 0) throw new CertificateException("Kein Server-Zertifikat");
            // Kein Ablaufdatum prüfen: Viele Fernseher haben abgelaufene Zertifikate; maßgeblich ist der
            // gemerkte Fingerabdruck.
            check.check(chain[0]);
        }

        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
    }
}
