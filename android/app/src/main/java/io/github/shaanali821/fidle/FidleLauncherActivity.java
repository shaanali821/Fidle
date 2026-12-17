package io.github.shaanali821.fidle;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.animation.DecelerateInterpolator;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.browser.customtabs.CustomTabsIntent;

public final class FidleLauncherActivity extends Activity {
    private static final int PHOTO = 1;
    private FrameLayout root;
    private View cover;
    private WebView page;
    private Uri home;
    private String destination;
    private boolean loading;
    private ValueCallback<Uri[]> photoCallback;
    // A slow load can still succeed while the retry control is visible.
    private final Runnable timeout = () -> showCover(R.string.launch_failed);

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.launcher);
        home = Uri.parse(getString(R.string.start_url));
        root = findViewById(R.id.root);
        cover = findViewById(R.id.cover);
        findViewById(R.id.launch_retry).setOnClickListener(v -> open(destination));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        String initial = link(getIntent().getData());
        // Draw the native cover before initializing WebView on a cold start.
        root.post(() -> {
            if (!isFinishing() && !isDestroyed() && destination == null)
                open(initial == null ? home.toString() : initial);
        });
    }

    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && home.getHost().equals(uri.getEncodedAuthority());
    }

    // Rebuild every incoming link from a fixed origin, including OAuth returns.
    private String link(Uri uri) {
        if (uri == null) return null;
        if (trusted(uri) && "/".equals(uri.getPath())) {
            return home.buildUpon().fragment(uri.getFragment()).build().toString();
        }
        if ("io.github.shaanali821.fidle".equals(uri.getScheme())
                && "signin".equals(uri.getEncodedAuthority())) {
            String path = uri.getPath();
            if (path != null && path.matches("/[0-9a-f-]{36}")) return home + "?finish=1#signin" + path;
            String reason = uri.getQueryParameter("auth");
            if (reason != null && reason.matches("[a-z]{1,24}")) return home + "?auth=" + reason + "#signin";
        }
        return null;
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String next = link(intent.getData());
        if (next == null) return;
        if (page != null && !loading && cover.getVisibility() == View.GONE && trusted(intent.getData())) {
            page.loadUrl(next);
        } else open(next);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createPage() {
        WebView web = new WebView(this);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setBackgroundColor(getColor(R.color.fidle_chrome));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " FidleAndroid/0.3");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || !trusted(url)) return true;
                if ("/".equals(url.getPath())) return false;
                // Google requires an external user agent for its consent screen.
                if (url.getPath().matches("/auth/(google|facebook)/start")
                        && String.valueOf(url.getQuery()).matches("pages=[0-9a-f-]{36}")) {
                    try {
                        new CustomTabsIntent.Builder().setShowTitle(true).build()
                                .launchUrl(FidleLauncherActivity.this, url);
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(view.getContext(), R.string.signin_failed, Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
                if (!trusted(Uri.parse(url))) {
                    view.stopLoading();
                    fail(R.string.launch_failed);
                }
            }

            private boolean critical(WebResourceRequest request) {
                String path = request.getUrl().getPath();
                return request.isForMainFrame() || (loading && path != null
                        && path.matches("/(app|messages|connection)\\.js"));
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (page == view && critical(req)) fail(R.string.launch_failed);
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse error) {
                if (page == view && critical(req)) fail(R.string.launch_failed);
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == page) {
                    disposePage();
                    fail(R.string.launch_failed);
                }
                return true;
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (!loading || page != view || !trusted(Uri.parse(url))) return;
                // Ignore callbacks from an aborted blank document. Do not wait for
                // another JavaScript round trip on the critical first frame.
                String title = view.getTitle();
                if (title == null || !title.startsWith("Fidle")) return;
                loading = false;
                root.removeCallbacks(timeout);
                view.clearHistory();
                cover.animate().alpha(0f).setDuration(200).withEndAction(() -> cover.setVisibility(View.GONE));
                view.requestFocus();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (photoCallback != null) photoCallback.onReceiveValue(null);
                photoCallback = callback;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                            .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/jpeg","image/png","image/webp"}), PHOTO);
                } catch (ActivityNotFoundException e) {
                    finishPhoto(null);
                }
                return true;
            }
        });
        return web;
    }

    private void open(String url) {
        destination = url;
        disposePage();
        showCover(0);
        try {
            page = createPage();
        } catch (RuntimeException unavailable) {
            fail(R.string.webview_required);
            return;
        }
        root.addView(page, 0);
        loading = true;
        root.postDelayed(timeout, 45000);
        page.loadUrl(url);
    }

    private void showCover(int error) {
        cover.animate().cancel();
        cover.setAlpha(1);
        cover.setVisibility(View.VISIBLE);
        TextView status = findViewById(R.id.launch_status);
        status.setVisibility(error == 0 ? View.GONE : View.VISIBLE);
        findViewById(R.id.launch_retry).setVisibility(status.getVisibility());
        findViewById(R.id.progress).setVisibility(error == 0 ? View.VISIBLE : View.GONE);
        if (error != 0) { status.setText(error); return; }
        View logo = findViewById(R.id.quill);
        logo.setTranslationY(12 * getResources().getDisplayMetrics().density);
        logo.setRotation(-12);
        logo.animate().translationY(0).rotation(0).setDuration(380).setInterpolator(new DecelerateInterpolator());
    }

    private void fail(int message) {
        loading = false;
        root.removeCallbacks(timeout);
        showCover(message);
    }

    private void finishPhoto(Uri uri) {
        if (photoCallback != null) photoCallback.onReceiveValue(uri == null ? null : new Uri[]{uri});
        photoCallback = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PHOTO) return;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        finishPhoto(uri != null && "content".equals(uri.getScheme()) ? uri : null);
    }

    private void back() {
        if (page == null || cover.getVisibility() == View.VISIBLE) { finish(); return; }
        WebView current = page;
        current.evaluateJavascript("(() => {const d=document.querySelector('dialog[open]');"
                + "if(d){d.close();return true}return false})()", closed -> {
            if (page != current || "true".equals(closed)) return;
            if (current.canGoBack()) current.goBack();
            else finish();
        });
    }

    // Only used before API 33. Newer Android registers the predictive back
    // callback in onCreate, including for gesture navigation on Android 16.
    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { back(); }

    @Override protected void onPause() {
        if (page != null) {
            page.onPause();
            CookieManager.getInstance().flush();
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (page != null) page.onResume();
    }

    private void disposePage() {
        root.removeCallbacks(timeout);
        finishPhoto(null);
        if (page != null) {
            WebView old = page;
            page = null;
            root.removeView(old);
            old.destroy();
        }
    }

    @Override protected void onDestroy() {
        disposePage();
        super.onDestroy();
    }
}
