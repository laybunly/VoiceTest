package de.lgremote;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final int BG = Color.rgb(0x11, 0x13, 0x17);

    private WebView webView;
    private TvController tv;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(BG));
        w.setStatusBarColor(BG);
        w.setNavigationBarColor(BG);

        webView = new WebView(this);
        webView.setBackgroundColor(BG);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient());
        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);

        tv = new TvController(this, new TvController.Emitter() {
            @Override public void emit(final JSONObject msg) {
                final String js = "window.__bridgeMsg && window.__bridgeMsg(" + msg.toString() + ")";
                main.post(new Runnable() {
                    @Override public void run() {
                        if (webView != null) webView.evaluateJavascript(js, null);
                    }
                });
            }
        });
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.loadUrl("file:///android_asset/index.html");
        setContentView(webView);
        tv.start();
    }

    /** Wird aus JavaScript aufgerufen: AndroidBridge.send(json). */
    private final class Bridge {
        @JavascriptInterface
        public void send(String json) {
            tv.handleFromUi(json);
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // Lautstärketasten des Handys steuern den Fernseher, solange verbunden
        if (tv != null && tv.isConnected()) {
            if (keyCode == KeyEvent.KEYCODE_VOLUME_UP) { tv.volumeKey(true); return true; }
            if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) { tv.volumeKey(false); return true; }
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (tv != null && tv.isConnected()
                && (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("(function(){var d=document.getElementById('dlg');if(d&&d.open){d.close();return true}return false})()",
                new android.webkit.ValueCallback<String>() {
                    @Override public void onReceiveValue(String handled) {
                        if (!"true".equals(handled)) MainActivity.super.onBackPressed();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (tv != null) tv.shutdown();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
