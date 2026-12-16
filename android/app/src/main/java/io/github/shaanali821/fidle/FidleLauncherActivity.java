package io.github.shaanali821.fidle;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.util.List;

import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

public final class FidleLauncherActivity extends LauncherActivity {
    private static final String TAG = "FidleLauncher";
    private final Handler mainThread = new Handler(Looper.getMainLooper());
    private final Runnable showRecovery = this::showBrowserRecovery;
    private boolean recoveryShown;

    @Override
    protected void onCreate(Bundle state) {
        try {
            super.onCreate(state);
            if (!isFinishing() && !recoveryShown) mainThread.postDelayed(showRecovery,5000);
        } catch (RuntimeException error) {
            Log.e(TAG, "Fidle launcher could not start", error);
            showBrowserRecovery();
        }
    }

    @Override
    protected void onDestroy() {
        mainThread.removeCallbacks(showRecovery);
        super.onDestroy();
    }

    @Override
    protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
        return (context, builder, provider, onComplete) -> {
            if (provider != null) {
                try {
                    TwaLauncher.CCT_FALLBACK_STRATEGY.launch(context, builder, provider, onComplete);
                    return;
                } catch (ActivityNotFoundException | SecurityException error) {
                    Log.w(TAG, "Browser tab could not start", error);
                }
            }
            showBrowserRecovery();
        };
    }

    private void showBrowserRecovery() {
        if (recoveryShown || isFinishing()) return;
        recoveryShown = true;
        mainThread.removeCallbacks(showRecovery);
        Intent openFidle = browserIntent();
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
                .setTitle(R.string.launch_problem)
                .setNegativeButton(android.R.string.cancel, (window, which) -> finish())
                .setOnCancelListener(window -> finish());

        if (openFidle == null) {
            dialog.setMessage(R.string.browser_required);
        } else {
            dialog.setMessage(R.string.browser_recovery)
                    .setPositiveButton(R.string.open_in_browser, (window, which) -> {
                        try {
                            startActivity(openFidle);
                            finish();
                        } catch (ActivityNotFoundException | SecurityException error) {
                            Log.w(TAG, "System browser could not start", error);
                            new AlertDialog.Builder(this)
                                    .setTitle(R.string.launch_problem)
                                    .setMessage(R.string.browser_required)
                                    .setPositiveButton(android.R.string.ok, (notice, button) -> finish())
                                    .setOnCancelListener(notice -> finish())
                                    .show();
                        }
                    });
        }
        dialog.show();
    }

    private Intent browserIntent() {
        // Resolve browsers for a generic address so Android can't choose Fidle's own App Link.
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com/"))
                .addCategory(Intent.CATEGORY_BROWSABLE);
        PackageManager packages = getPackageManager();
        ResolveInfo preferred = packages.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
        List<ResolveInfo> browsers = packages.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY);
        String firstBrowser = null;
        for (ResolveInfo candidate : browsers) {
            String browser = candidate.activityInfo.packageName;
            if (getPackageName().equals(browser)) continue;
            if (preferred != null && preferred.activityInfo.packageName.equals(browser)) {
                return openWith(browser);
            }
            if (firstBrowser == null) firstBrowser = browser;
        }
        return firstBrowser == null ? null : openWith(firstBrowser);
    }

    private Intent openWith(String browserPackage) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.start_url)))
                .addCategory(Intent.CATEGORY_BROWSABLE)
                .setPackage(browserPackage);
    }
}
