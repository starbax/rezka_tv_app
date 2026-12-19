package com.homebrew.rezkatv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.UiModeManager;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Оболонка Rezka TV для Android TV: WebView із тим самим застосунком, що й на LG (тека app/).
 * Сторінка не може задати User-Agent і Cookie та бере DNS у провайдера, тому запити до сайту
 * вона передає сюди через міст RezkaAndroid, а Http робить їх сам (див. Http.java).
 */
public class MainActivity extends Activity {
    private WebView web;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    // Слухає відтворення відео, щоб екран не гас посеред фільму.
    private static final String PAGE_HOOKS =
            "(function(){if(window.__rzHooks)return;window.__rzHooks=1;" +
            "function s(){var v=document.querySelector('video');RezkaAndroid.keepAwake(!!v&&!v.paused&&!v.ended);}" +
            "['play','playing','pause','ended','emptied'].forEach(function(e){document.addEventListener(e,s,true);});})();";

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        s.setTextZoom(100);
        web.setWebChromeClient(new WebChromeClient() {
            // Без цього WebView показує сіру заглушку з кнопкою «Пуск», поки відео вантажиться.
            @Override
            public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(PAGE_HOOKS, null);
            }
        });
        web.addJavascriptInterface(new Bridge(), "RezkaAndroid");
        setContentView(web);
        hideSystemUi();
        // Стан застосунку (вхід, історія, дзеркало) лежить у localStorage, тож сторінку
        // завжди відкриваємо заново: відновлений WebView після перестворення вікна буває порожнім.
        web.loadUrl("file:///android_asset/index.html");
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();      // сторінка отримує visibilitychange і зберігає позицію перегляду
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        pool.shutdownNow();
        web.destroy();
        super.onDestroy();
    }

    /**
     * Кнопки пульта, яких сторінка сама не отримує, передаємо їй кодами LG webOS,
     * які застосунок уже розуміє: «Назад» — 461, медіакнопки — 415/19/413/417/412,
     * «Пуск/пауза» однією кнопкою — 10252. Стрілки й OK WebView передає сам.
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int js;
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE: js = 461; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: js = 415; break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: js = 19; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_HEADSETHOOK: js = 10252; break;
            case KeyEvent.KEYCODE_MEDIA_STOP: js = 413; break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: js = 417; break;
            case KeyEvent.KEYCODE_MEDIA_REWIND: js = 412; break;
            default: return super.dispatchKeyEvent(e);
        }
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            web.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:" + js
                    + ",which:" + js + ",bubbles:true,cancelable:true}))", null);
        }
        return true;
    }

    /** Міст, доступний сторінці як window.RezkaAndroid. */
    private class Bridge {
        /** Запит до сайту; відповідь приходить у window.__rzAndroidCb(id, res). */
        @JavascriptInterface
        public void request(final String id, final String json) {
            pool.execute(new Runnable() {
                @Override
                public void run() {
                    final String res = Http.handle(json)
                            .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                    final String js = "window.__rzAndroidCb&&window.__rzAndroidCb("
                            + Http.quote(id) + "," + res + ")";
                    web.post(new Runnable() {
                        @Override
                        public void run() { web.evaluateJavascript(js, null); }
                    });
                }
            });
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { finish(); }
            });
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public int sdk() { return Build.VERSION.SDK_INT; }

        /** Планшет або телефон із сенсорним екраном (не телевізор). */
        @JavascriptInterface
        public boolean isTouch() {
            UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            boolean tv = ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
            return !tv && getPackageManager().hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN);
        }
    }
}
