package com.telegramdrive.tv;

import android.annotation.SuppressLint;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

/**
 * Sideload Android TV shell: bundled React app over https://appassets.androidplatform.net/
 * ServiceWorkerClient routes SW script + /stream/ fetches through WebViewAssetLoader.
 */
public class MainActivity extends AppCompatActivity {

    private static final String START_URL =
            "https://appassets.androidplatform.net/assets/index.html?tv=1";

    @Nullable
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0f1419"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.requestFocus();
        setContentView(webView);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClientCompat() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view,
                    WebResourceRequest request
            ) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                view.evaluateJavascript(
                        "window.TelegramDriveTV=true;"
                                + "try{localStorage.setItem('tg-drive-tv','1');}catch(e){}"
                                + "document.body&&document.body.classList.add('tv-mode');",
                        null
                );
            }
        });

        webView.loadUrl(START_URL);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (webView == null) {
            return super.onKeyDown(keyCode, event);
        }
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            webView.evaluateJavascript(
                    "(function(){try{"
                            + "var r=window.__tgTvRequestBack&&window.__tgTvRequestBack();"
                            + "if(r==='handled'||r===true)return 'handled';"
                            + "if(r==='exit')return 'exit';"
                            + "}catch(e){}"
                            + "window.dispatchEvent(new KeyboardEvent('keydown',{"
                            + "key:'Back',bubbles:true,cancelable:true,keyCode:4"
                            + "}));"
                            + "return 'keydown';})();",
                    value -> {
                        if (value != null && value.contains("exit")) {
                            runOnUiThread(MainActivity.this::finish);
                        }
                    }
            );
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
            webView.evaluateJavascript(
                    "window.dispatchEvent(new KeyboardEvent('keydown',"
                            + "{key:'MediaPlayPause',bubbles:true,cancelable:true}));",
                    null
            );
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER
                || keyCode == KeyEvent.KEYCODE_ENTER
                || keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER) {
            webView.evaluateJavascript(
                    "(function(){try{"
                            + "if(window.__tgTvRequestOk&&window.__tgTvRequestOk())return 'handled';"
                            + "}catch(e){}"
                            + "window.dispatchEvent(new KeyboardEvent('keydown',{"
                            + "key:'Enter',code:'Enter',bubbles:true,cancelable:true,keyCode:13"
                            + "}));"
                            + "return 'enter';})();",
                    null
            );
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            webView.evaluateJavascript(
                    "(function(){try{"
                            + "if(window.__tgTvLogout){window.__tgTvLogout();return 'logout';}"
                            + "}catch(e){}"
                            + "return 'none';})();",
                    null
            );
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}