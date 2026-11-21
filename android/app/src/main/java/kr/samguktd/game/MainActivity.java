package kr.samguktd.game;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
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
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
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
 * the browser, and a load failure shows a Korean retry screen. No ads, no billing (step 2).
 */
public class MainActivity extends ComponentActivity {
    private WebView web;
    private View offline;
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
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // (while the app is in front)

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#14100c"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#14100c"));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        offline = buildOffline();
        offline.setVisibility(View.GONE); // (only on a load failure)
        root.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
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
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline();
            }
        });

        ViewCompat.setOnApplyWindowInsetsListener(web, (v, wi) -> {
            Insets i = wi.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            insetsJs = String.format(Locale.US, "window.__insets={l:%.1f,r:%.1f,t:%.1f,b:%.1f};", i.left / d, i.right / d, i.top / d, i.bottom / d);
            registerInsetsScript();
            pushInsets();
            return WindowInsetsCompat.CONSUMED;
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (offline.getVisibility() == View.VISIBLE) {
                    confirmExit();
                    return;
                }
                web.evaluateJavascript(BACK_JS, r -> {
                    if (!"true".equals(r)) confirmExit();
                });
            }
        });

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(BuildConfig.START_URL);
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
                .setMessage("게임을 종료할까요?")
                .setPositiveButton("종료", (d, w) -> finish())
                .setNegativeButton("취소", null)
                .show();
    }

    private void showOffline() {
        failed = true;
        offline.setVisibility(View.VISIBLE);
    }

    /** "연결이 끊겼어요" + 다시 시도: a native screen over the WebView (no page of its own needed). */
    private View buildOffline() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#14100c"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText("인터넷에 연결되어 있지 않아요");
        title.setTextColor(Color.parseColor("#f3dfb3"));
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        TextView sub = new TextView(this);
        sub.setText("삼국지 TD는 온라인으로 즐기는 게임이에요.\n연결을 확인한 뒤 다시 시도해 주세요.");
        sub.setTextColor(Color.parseColor("#c8b28a"));
        sub.setTextSize(15);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, pad / 2, 0, pad);
        Button retry = new Button(this);
        retry.setText("다시 시도");
        retry.setOnClickListener(v -> {
            failed = false;
            web.loadUrl(BuildConfig.START_URL);
        });
        box.addView(title);
        box.addView(sub);
        box.addView(retry);
        box.setClickable(true); // (taps never reach the WebView under it)
        return box;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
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
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
