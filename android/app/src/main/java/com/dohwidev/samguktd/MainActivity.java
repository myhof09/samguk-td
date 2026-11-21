package com.dohwidev.samguktd;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.content.res.ColorStateList;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.Collections;
import java.util.Locale;

/**
 * 삼국지 TD (Google Play): one full-screen WebView on the live web game (BuildConfig.START_URL, ?app=play), portrait,
 * edge to edge. The safe-area insets go to the page as window.__insets (css px; src/game/stage.ts reads it first),
 * the back key asks the page to close what is open (window.__samgukBack, or the same rules inline for an older page)
 * and otherwise confirms leaving, the screen stays on while the app is in front, links off the game's host open in
 * the browser, and a load failure shows a retry screen in the phone language. A WebView older than the page's build
 * target (Chrome 111) gets an update screen instead of a blank page. No ads, no billing (step 2).
 */
public class MainActivity extends ComponentActivity {
    private WebView web;
    private View offline;
    private View old;
    private View splash;
    private long splashSince;
    private final Handler ui = new Handler(Looper.getMainLooper());
    /** The page's loading screen (index.html #boot) is gone - the title is drawn - or the page has none (older builds). */
    private static final String READY_JS = "(function(){return !!document.body&&!document.getElementById('boot')})()";
    /** The page's JS target (vite 8 default build.target: chrome111): an older WebView cannot run it. */
    private static final int MIN_WEBVIEW = 111;
    private String insetsJs = "";
    private ScriptHandler insetsScript;
    private boolean failed;

    /** The page's own back handler (newer builds), else its windows / dialogs / menus closed the same way. */
    private static final String BACK_JS = "(function(){try{if(window.__samgukBack)return !!window.__samgukBack();}catch(e){}"
            + "var vis=function(e){return !!e&&e.getClientRects().length>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'};"
            + "var a=document.querySelector('.modal.askmodal');if(vis(a)){var n=a.querySelector('.askrow .wbtn:not(.primary)');if(n){n.click();return true}}"
            + "var w=[].slice.call(document.querySelectorAll('.modal.creditsmodal')).filter(vis);var t=w[w.length-1];"
            + "if(t&&!t.classList.contains('resultmodal')){var x=t.querySelector('.winhead .icon');if(x)x.click();else t.remove();return true}"
            + "var m=document.querySelector('#mkpick.mksheet:not([hidden]) .mkx');if(vis(m)){m.click();return true}"
            + "if(vis(document.querySelector('#hud .hmenu'))){var b=document.querySelector('#hud .menubtn');if(b){b.click();return true}}"
            + "var ip=document.querySelector('.iostip button');if(vis(ip)){ip.click();return true}"
            + "return false})()";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT)); // (light icons on the dark strips)
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // (while the app is in front)

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#14100c"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#14100c"));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        offline = buildScreen(R.string.offline_title, R.string.offline_body, R.string.retry, v -> {
            failed = false;
            showSplash();
            web.loadUrl(BuildConfig.START_URL);
        });
        offline.setVisibility(View.GONE); // (only on a load failure)
        root.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        old = buildScreen(R.string.old_title, R.string.old_body, R.string.old_update, v -> updateWebView());
        old.setVisibility(View.GONE); // (only with a too old WebView)
        root.addView(old, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100); // (the system font size never breaks the layout)
        s.setUserAgentString(s.getUserAgentString() + " SamgukTD-Play/" + BuildConfig.VERSION_NAME);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String path = u.getPath() == null ? "" : u.getPath();
                // the game itself stays here (its page, reloads, ?query); everything else - other sites and the
                // site's own pages such as privacy.html - opens in the browser, so the game is never navigated away
                if (BuildConfig.HOST.equals(u.getHost()) && (path.isEmpty() || path.equals("/") || path.equals("/index.html"))) return false;
                openOutside(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!failed) offline.setVisibility(View.GONE);
                pushInsets();
                if (!failed) waitReady();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline();
            }
        });

        // the WebView sits between the status bar (and a notch) and the gesture / navigation bar - those strips are the
        // dark background - so no screen of the page (the title and lobby read env(), which a WebView leaves at 0)
        // ever lies under them; the page is told its own insets are 0
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, wi) -> {
            Insets i = wi.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            insetsJs = String.format(Locale.US, "window.__insets={l:%d,r:%d,t:%d,b:%d};", 0, 0, 0, 0);
            registerInsetsScript();
            pushInsets();
            return WindowInsetsCompat.CONSUMED;
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (offline.getVisibility() == View.VISIBLE || old.getVisibility() == View.VISIBLE) {
                    confirmExit();
                    return;
                }
                web.evaluateJavascript(BACK_JS, r -> {
                    if (!"true".equals(r)) confirmExit();
                });
            }
        });

        // always the game's page, fresh (a restored WebView state can come back blank after the process was killed;
        // the game keeps its own state on the server and in its storage)
        if (webViewTooOld()) {
            old.setVisibility(View.VISIBLE);
            splash.setVisibility(View.GONE);
        } else {
            showSplash();
            web.loadUrl(BuildConfig.START_URL);
        }
    }

    /** The logo and a spinner over the WebView while the game loads (no blank dark screen). */
    private View buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#14100c"));
        float dp = getResources().getDisplayMetrics().density;
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        logo.setContentDescription(getString(R.string.app_name));
        box.addView(logo, new LinearLayout.LayoutParams((int) (144 * dp), (int) (144 * dp)));
        ProgressBar spin = new ProgressBar(this);
        spin.setIndeterminate(true);
        spin.setIndeterminateTintList(ColorStateList.valueOf(Color.parseColor("#e8c46a")));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams((int) (36 * dp), (int) (36 * dp));
        lp.topMargin = (int) (28 * dp);
        box.addView(spin, lp);
        box.setClickable(true);
        return box;
    }

    private void showSplash() {
        splashSince = SystemClock.uptimeMillis();
        splash.animate().cancel();
        splash.setAlpha(1f);
        splash.setVisibility(View.VISIBLE);
    }

    /** After the page loaded: ask it (a few times a second) whether its first screen is drawn, then fade the splash
     *  out; never longer than 15 s. */
    private void waitReady() {
        if (splash.getVisibility() != View.VISIBLE) return;
        web.evaluateJavascript(READY_JS, r -> {
            if (failed || "true".equals(r) || SystemClock.uptimeMillis() - splashSince > 15000) hideSplash();
            else ui.postDelayed(this::waitReady, 250);
        });
    }

    private void hideSplash() {
        if (splash.getVisibility() != View.VISIBLE) return;
        splash.animate().alpha(0f).setDuration(220).withEndAction(() -> splash.setVisibility(View.GONE)).start();
    }

    private PackageInfo webViewPackage() {
        try {
            return WebViewCompat.getCurrentWebViewPackage(this);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** The WebView's Chrome major version below MIN_WEBVIEW (unknown: assume it is fine). */
    private boolean webViewTooOld() {
        PackageInfo p = webViewPackage();
        if (p == null || p.versionName == null) return false;
        try {
            return Integer.parseInt(p.versionName.split("\\.")[0].trim()) < MIN_WEBVIEW;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    /** The WebView's store page (Play), else the same page in the browser. */
    private void updateWebView() {
        PackageInfo p = webViewPackage();
        String id = p != null ? p.packageName : "com.google.android.webview";
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)));
        } catch (ActivityNotFoundException e) {
            openOutside(Uri.parse("https://play.google.com/store/apps/details?id=" + id));
        }
    }

    /** The insets before the page's own script runs (where the WebView allows), so the first layout is right. */
    private void registerInsetsScript() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        if (insetsScript != null) insetsScript.remove();
        insetsScript = WebViewCompat.addDocumentStartJavaScript(web, insetsJs, Collections.singleton("https://" + BuildConfig.HOST));
    }

    /** The insets now (and the page lays itself out again). */
    private void pushInsets() {
        if (!insetsJs.isEmpty()) web.evaluateJavascript(insetsJs + "window.dispatchEvent(new Event('resize'));", null);
    }

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException ignored) {
            // no browser: nothing to open it with
        }
    }

    private void confirmExit() {
        new AlertDialog.Builder(this)
                .setMessage(R.string.exit_ask)
                .setPositiveButton(R.string.exit_yes, (d, w) -> finish())
                .setNegativeButton(R.string.exit_no, null)
                .show();
    }

    private void showOffline() {
        failed = true;
        offline.setVisibility(View.VISIBLE);
        splash.animate().cancel();
        splash.setVisibility(View.GONE);
    }

    /** A native screen over the WebView (the offline one, the old-WebView one): title, text and one button, in the
     *  phone language (res/values-xx/strings.xml: en / ko / zh / ja). */
    private View buildScreen(int titleRes, int bodyRes, int buttonRes, View.OnClickListener onClick) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#14100c"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText(titleRes);
        title.setTextColor(Color.parseColor("#f3dfb3"));
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        TextView sub = new TextView(this);
        sub.setText(bodyRes);
        sub.setTextColor(Color.parseColor("#c8b28a"));
        sub.setTextSize(15);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, pad / 2, 0, pad);
        Button retry = new Button(this);
        retry.setText(buttonRes);
        retry.setOnClickListener(onClick);
        box.addView(title);
        box.addView(sub);
        box.addView(retry);
        box.setClickable(true); // (taps never reach the WebView under it)
        return box;
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause(); // (the page sees it hidden: the music pauses with it)
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (old.getVisibility() == View.VISIBLE && !webViewTooOld()) { // (back from updating it)
            old.setVisibility(View.GONE);
            showSplash();
            web.loadUrl(BuildConfig.START_URL);
        }
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }
}
