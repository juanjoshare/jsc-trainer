package com.routinetrainer.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native Android top-level WebView overlay for displaying external websites
 * (Songsterr, Ultimate Guitar, docs, blogs, PDFs, etc.) inside JSCTrainer
 * without iframe X-Frame-Options / CSP frame-ancestors restrictions,
 * while keeping a live workout timer & playback controls docked at the top.
 */
@CapacitorPlugin(name = "EmbeddedWebView")
public class EmbeddedWebViewPlugin extends Plugin {
    private FrameLayout overlayRoot;
    private LinearLayout mainColumn;
    private LinearLayout headerContainer;
    private LinearLayout workoutRow;
    private View accentStripe;
    private TextView timerView;
    private TextView intervalLabelView;
    private TextView playPauseBtn;
    private TextView backWebBtn;
    private TextView titleView;
    private ProgressBar progressBar;
    private WebView webView;

    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private OnBackPressedCallback backPressedCallback;
    private String currentUrl = "";
    private String customTitle = "";
    private boolean isOpen = false;

    @PluginMethod
    public void open(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (!isValidHttpUrl(rawUrl)) {
            call.reject("Invalid http(s) URL.");
            return;
        }

        String title = call.getString("title", "");
        boolean showWorkoutControls = Boolean.TRUE.equals(call.getBoolean("showWorkoutControls", false));
        String timerText = call.getString("timerText", "");
        String intervalLabel = call.getString("intervalLabel", "");
        boolean isPaused = Boolean.TRUE.equals(call.getBoolean("isPaused", false));
        String accentColor = call.getString("accentColor", "#6c63ff");

        AppCompatActivity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }

        activity.runOnUiThread(() -> {
            ensureOverlayCreated(activity);
            currentUrl = rawUrl;
            customTitle = title != null ? title.trim() : "";

            workoutRow.setVisibility(showWorkoutControls ? View.VISIBLE : View.GONE);
            applyWorkoutHeader(timerText, intervalLabel, isPaused, accentColor);
            updateTitleDisplay(customTitle.isEmpty() ? extractHost(rawUrl) : customTitle);

            overlayRoot.setVisibility(View.VISIBLE);
            overlayRoot.bringToFront();
            isOpen = true;
            if (backPressedCallback != null) {
                backPressedCallback.setEnabled(true);
            }

            if (webView != null) {
                webView.onResume();
                webView.loadUrl(rawUrl);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void updateWorkoutHeader(PluginCall call) {
        String timerText = call.getString("timerText", "");
        String intervalLabel = call.getString("intervalLabel", "");
        boolean isPaused = Boolean.TRUE.equals(call.getBoolean("isPaused", false));
        String accentColor = call.getString("accentColor", "#6c63ff");

        AppCompatActivity activity = getActivity();
        if (activity == null || !isOpen) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            if (overlayRoot != null && isOpen) {
                applyWorkoutHeader(timerText, intervalLabel, isPaused, accentColor);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            closeOverlayInternal(false);
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        AppCompatActivity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                if (backPressedCallback != null) {
                    backPressedCallback.remove();
                    backPressedCallback = null;
                }
                if (webView != null) {
                    try {
                        webView.stopLoading();
                        webView.loadUrl("about:blank");
                        webView.destroy();
                    } catch (Exception ignored) {
                    }
                    webView = null;
                }
                if (overlayRoot != null && overlayRoot.getParent() instanceof ViewGroup) {
                    ((ViewGroup) overlayRoot.getParent()).removeView(overlayRoot);
                }
                overlayRoot = null;
            });
        }
        super.handleOnDestroy();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void ensureOverlayCreated(AppCompatActivity activity) {
        if (overlayRoot != null) return;

        overlayRoot = new FrameLayout(activity);
        overlayRoot.setBackgroundColor(Color.parseColor("#0a0a0f"));
        overlayRoot.setClickable(true);
        overlayRoot.setFocusable(true);
        overlayRoot.setVisibility(View.GONE);

        mainColumn = new LinearLayout(activity);
        mainColumn.setOrientation(LinearLayout.VERTICAL);
        overlayRoot.addView(mainColumn, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        headerContainer = new LinearLayout(activity);
        headerContainer.setOrientation(LinearLayout.VERTICAL);
        headerContainer.setBackgroundColor(Color.parseColor("#16161f"));
        mainColumn.addView(headerContainer, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        accentStripe = new View(activity);
        accentStripe.setBackgroundColor(Color.parseColor("#6c63ff"));
        headerContainer.addView(accentStripe, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(activity, 3)
        ));

        // ── Row 1: Live Workout HUD (timer + interval + prev / pause / next) ──
        workoutRow = new LinearLayout(activity);
        workoutRow.setOrientation(LinearLayout.HORIZONTAL);
        workoutRow.setGravity(Gravity.CENTER_VERTICAL);
        workoutRow.setPadding(dp(activity, 12), dp(activity, 6), dp(activity, 8), dp(activity, 4));

        timerView = new TextView(activity);
        timerView.setText("00:00");
        timerView.setTextColor(Color.parseColor("#6c63ff"));
        timerView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        timerView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        workoutRow.addView(timerView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        intervalLabelView = new TextView(activity);
        intervalLabelView.setText("");
        intervalLabelView.setTextColor(Color.parseColor("#f0f0fa"));
        intervalLabelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        intervalLabelView.setTypeface(Typeface.DEFAULT_BOLD);
        intervalLabelView.setSingleLine(true);
        intervalLabelView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        labelLp.setMargins(dp(activity, 10), 0, dp(activity, 6), 0);
        workoutRow.addView(intervalLabelView, labelLp);

        TextView prevBtn = createHeaderButton(activity, "⏮", "#1e1e2e", "#f0f0fa");
        prevBtn.setContentDescription("Previous interval");
        prevBtn.setOnClickListener(v -> emitAction("prev"));
        workoutRow.addView(prevBtn, createBtnParams(activity, 40, 34, 4));

        playPauseBtn = createHeaderButton(activity, "⏸", "#6c63ff", "#ffffff");
        playPauseBtn.setContentDescription("Pause or resume workout");
        playPauseBtn.setOnClickListener(v -> emitAction("toggle_pause"));
        workoutRow.addView(playPauseBtn, createBtnParams(activity, 44, 34, 4));

        TextView nextBtn = createHeaderButton(activity, "⏭", "#1e1e2e", "#f0f0fa");
        nextBtn.setContentDescription("Next interval");
        nextBtn.setOnClickListener(v -> emitAction("next"));
        workoutRow.addView(nextBtn, createBtnParams(activity, 40, 34, 0));

        headerContainer.addView(workoutRow, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        // ── Row 2: Compact Browser Bar (back, reload, title, external, close) ──
        LinearLayout browserRow = new LinearLayout(activity);
        browserRow.setOrientation(LinearLayout.HORIZONTAL);
        browserRow.setGravity(Gravity.CENTER_VERTICAL);
        browserRow.setPadding(dp(activity, 8), dp(activity, 4), dp(activity, 8), dp(activity, 6));

        backWebBtn = createHeaderButton(activity, "←", "#1e1e2e", "#b4b4d0");
        backWebBtn.setContentDescription("Web back");
        backWebBtn.setAlpha(0.45f);
        backWebBtn.setOnClickListener(v -> {
            if (webView != null && webView.canGoBack()) {
                webView.goBack();
            }
        });
        browserRow.addView(backWebBtn, createBtnParams(activity, 36, 32, 4));

        TextView reloadBtn = createHeaderButton(activity, "↻", "#1e1e2e", "#b4b4d0");
        reloadBtn.setContentDescription("Reload page");
        reloadBtn.setOnClickListener(v -> {
            if (webView != null) webView.reload();
        });
        browserRow.addView(reloadBtn, createBtnParams(activity, 36, 32, 8));

        titleView = new TextView(activity);
        titleView.setTextColor(Color.parseColor("#b4b4d0"));
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        titleView.setSingleLine(true);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleLp.setMargins(0, 0, dp(activity, 6), 0);
        browserRow.addView(titleView, titleLp);

        TextView externalBtn = createHeaderButton(activity, "↗", "#1e1e2e", "#b4b4d0");
        externalBtn.setContentDescription("Open in external browser");
        externalBtn.setOnClickListener(v -> {
            String target = (webView != null && isValidHttpUrl(webView.getUrl())) ? webView.getUrl() : currentUrl;
            if (isValidHttpUrl(target)) {
                try {
                    activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target)));
                } catch (Exception ignored) {
                }
            }
        });
        browserRow.addView(externalBtn, createBtnParams(activity, 36, 32, 4));

        TextView closeBtn = createHeaderButton(activity, "✕", "#c81e3a", "#ffffff");
        closeBtn.setContentDescription("Close web viewer");
        closeBtn.setOnClickListener(v -> closeOverlayInternal(true));
        browserRow.addView(closeBtn, createBtnParams(activity, 38, 32, 0));

        headerContainer.addView(browserRow, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        // ── Progress bar ──
        progressBar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        mainColumn.addView(progressBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(activity, 3)
        ));

        // ── Top-level Android WebView ──
        webView = new WebView(activity);
        webView.setBackgroundColor(Color.WHITE);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null && defaultUa.contains("; wv")) {
            settings.setUserAgentString(defaultUa.replace("; wv", ""));
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return false;
                String scheme = uri.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    return false; // Stay inside the embedded WebView
                }
                // Security best practice: block intent:// redirection from untrusted web pages; allow only mailto/tel
                if ("mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
                    try {
                        activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                updateBackButtonState();
                if (customTitle.isEmpty() && isValidHttpUrl(url)) {
                    String pageTitle = view.getTitle();
                    updateTitleDisplay(!TextUtils.isEmpty(pageTitle) ? pageTitle : extractHost(url));
                }
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                updateBackButtonState();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (progressBar == null) return;
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                }
            }

            @Override
            public void onReceivedTitle(WebView view, String pageTitle) {
                if (customTitle.isEmpty() && !TextUtils.isEmpty(pageTitle)) {
                    updateTitleDisplay(pageTitle);
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customFullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customFullscreenView = view;
                customViewCallback = callback;
                if (fullscreenContainer == null) {
                    fullscreenContainer = new FrameLayout(activity);
                    fullscreenContainer.setBackgroundColor(Color.BLACK);
                    overlayRoot.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                }
                fullscreenContainer.removeAllViews();
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                ));
                fullscreenContainer.setVisibility(View.VISIBLE);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreenView();
            }
        });

        mainColumn.addView(webView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        // Respect Android system status bar & navigation bar safe areas
        ViewCompat.setOnApplyWindowInsetsListener(overlayRoot, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            headerContainer.setPadding(bars.left, bars.top, bars.right, 0);
            overlayRoot.setPadding(0, 0, 0, bars.bottom);
            return insets;
        });

        ViewGroup rootContent = activity.findViewById(android.R.id.content);
        rootContent.addView(overlayRoot, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        ViewCompat.requestApplyInsets(overlayRoot);

        // Handle Android system Back button / gesture inside the overlay
        backPressedCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                if (customFullscreenView != null) {
                    exitFullscreenView();
                } else if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    closeOverlayInternal(true);
                }
            }
        };
        activity.getOnBackPressedDispatcher().addCallback(activity, backPressedCallback);
    }

    private void exitFullscreenView() {
        if (fullscreenContainer != null) {
            fullscreenContainer.removeAllViews();
            fullscreenContainer.setVisibility(View.GONE);
        }
        if (customViewCallback != null) {
            try {
                customViewCallback.onCustomViewHidden();
            } catch (Exception ignored) {
            }
            customViewCallback = null;
        }
        customFullscreenView = null;
    }

    private void closeOverlayInternal(boolean notifyJs) {
        exitFullscreenView();
        isOpen = false;
        if (backPressedCallback != null) {
            backPressedCallback.setEnabled(false);
        }
        if (webView != null) {
            try {
                webView.stopLoading();
                webView.loadUrl("about:blank");
                webView.onPause();
            } catch (Exception ignored) {
            }
        }
        if (progressBar != null) {
            progressBar.setVisibility(View.GONE);
        }
        if (overlayRoot != null) {
            overlayRoot.setVisibility(View.GONE);
        }
        if (notifyJs) {
            emitAction("closed");
        }
    }

    private void applyWorkoutHeader(String timerText, String intervalLabel, boolean isPaused, String accentColor) {
        int parsedColor = parseSafeColor(accentColor, Color.parseColor("#6c63ff"));
        if (accentStripe != null) {
            accentStripe.setBackgroundColor(parsedColor);
        }
        if (timerView != null) {
            timerView.setText(TextUtils.isEmpty(timerText) ? "00:00" : timerText);
            timerView.setTextColor(parsedColor);
        }
        if (intervalLabelView != null) {
            intervalLabelView.setText(intervalLabel != null ? intervalLabel : "");
        }
        if (playPauseBtn != null) {
            playPauseBtn.setText(isPaused ? "▶" : "⏸");
        }
    }

    private void updateTitleDisplay(String text) {
        if (titleView != null) {
            titleView.setText(text != null ? text : "");
        }
    }

    private void updateBackButtonState() {
        if (backWebBtn != null && webView != null) {
            boolean canBack = webView.canGoBack();
            backWebBtn.setEnabled(canBack);
            backWebBtn.setAlpha(canBack ? 1f : 0.4f);
        }
    }

    private void emitAction(String action) {
        JSObject ret = new JSObject();
        ret.put("action", action);
        notifyListeners("embeddedWebViewAction", ret);
    }

    private static boolean isValidHttpUrl(String rawUrl) {
        if (TextUtils.isEmpty(rawUrl)) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            return ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                && !TextUtils.isEmpty(uri.getHost());
        } catch (Exception e) {
            return false;
        }
    }

    private static String extractHost(String rawUrl) {
        try {
            String host = Uri.parse(rawUrl).getHost();
            return host != null ? host.replaceFirst("^www\\.", "") : rawUrl;
        } catch (Exception e) {
            return rawUrl;
        }
    }

    private static int parseSafeColor(String hex, int fallback) {
        if (TextUtils.isEmpty(hex)) return fallback;
        try {
            return Color.parseColor(hex.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static TextView createHeaderButton(AppCompatActivity activity, String label, String bgHex, String fgHex) {
        TextView btn = new TextView(activity);
        btn.setText(label);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setGravity(Gravity.CENTER);
        btn.setClickable(true);
        btn.setFocusable(true);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setCornerRadius(dp(activity, 8));
        btn.setBackground(bg);
        return btn;
    }

    private static LinearLayout.LayoutParams createBtnParams(AppCompatActivity activity, int widthDp, int heightDp, int rightMarginDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(activity, widthDp), dp(activity, heightDp));
        lp.setMargins(0, 0, dp(activity, rightMarginDp), 0);
        return lp;
    }

    private static int dp(AppCompatActivity activity, int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            activity.getResources().getDisplayMetrics()
        ));
    }
}
