package de.lgremote;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final int BG = Color.rgb(0x11, 0x13, 0x17);
    private static final String CLOSE_DIALOG_JS =
            "(function(){var d=document.getElementById('dlg');if(d&&d.open){d.close();return true}return false})()";

    private WebView webView;
    private TvController tv;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(BG));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        webView = new WebView(this);
        webView.setBackgroundColor(BG);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Nur die eingebaute Oberfläche aus den Assets laden; kein Zugriff auf andere Dateien
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient());
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setupEdgeToEdge(w, root);
        setupBack();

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
        setContentView(root);
        tv.start();
    }

    /**
     * Ab Android 15 zeichnen Apps immer bis an den Bildschirmrand. Die Oberfläche wird daher um
     * Statusleiste, Navigationsleiste, Kamera-Aussparung und Bildschirmtastatur eingerückt.
     */
    private void setupEdgeToEdge(Window w, final View root) {
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                            | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                // helle Symbole auf dunklem Hintergrund
                c.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        } else {
            w.setStatusBarColor(BG);
            w.setNavigationBarColor(BG);
        }
    }

    /** Zurück: zuerst einen offenen Dialog schließen, sonst die App beenden. */
    private void setupBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                        @Override public void onBackInvoked() { handleBack(); }
                    });
        }
    }

    private void handleBack() {
        if (webView == null) { finish(); return; }
        webView.evaluateJavascript(CLOSE_DIALOG_JS, new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();   // Android 12 und älter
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
    protected void onDestroy() {
        if (tv != null) tv.shutdown();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
