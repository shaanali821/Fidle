package io.github.shaanali821.fidle;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import java.util.ArrayList;
import java.util.List;

public final class FidleLauncherActivity extends Activity {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable browserTimeout = this::showRecovery;
    private CustomTabsServiceConnection connection;
    private Uri launchUrl;
    private boolean handedOff;
    private boolean connecting;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri home = Uri.parse(getString(R.string.start_url));
        Uri incoming = getIntent().getData();
        launchUrl = isFidleLink(incoming, home) ? incoming : home;
        setContentView(R.layout.launcher);
        findViewById(R.id.launch_retry).setOnClickListener(view -> launchFidle());
        findViewById(R.id.launch_browser).setOnClickListener(view -> openBrowser());
        getWindow().getDecorView().post(this::launchFidle);
    }

    private boolean isFidleLink(Uri incoming, Uri home) {
        return incoming != null && "https".equalsIgnoreCase(incoming.getScheme())
                && home.getHost().equalsIgnoreCase(incoming.getHost())
                && incoming.getUserInfo() == null && (incoming.getPort() == -1 || incoming.getPort() == 443)
                && "/".equals(incoming.getPath());
    }

    private void launchFidle() {
        if (isFinishing() || handedOff || connecting) return;
        showStatus(R.string.launch_opening, false);
        String provider = CustomTabsClient.getPackageName(this, browserPackages());
        if (provider == null) {
            showRecovery();
            return;
        }
        CustomTabsServiceConnection candidate = new CustomTabsServiceConnection() {
            @Override
            public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                if (connection != this || !connecting || handedOff || isFinishing()) return;
                try {
                    CustomTabsSession session = client.newSession(null);
                    if (session == null) {
                        showRecovery();
                        return;
                    }
                    new TrustedWebActivityIntentBuilder(launchUrl).build(session)
                            .launchTrustedWebActivity(FidleLauncherActivity.this);
                    finishHandoff();
                } catch (RuntimeException error) {
                    showRecovery();
                }
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                if (connection == this && !handedOff) showRecovery();
            }
        };

        try {
            connecting = CustomTabsClient.bindCustomTabsService(this, provider, candidate);
        } catch (RuntimeException error) {
            connecting = false;
        }
        if (connecting) {
            connection = candidate;
            main.postDelayed(browserTimeout, 5000);
        } else {
            showRecovery();
        }
    }

    private void showRecovery() {
        if (handedOff || isFinishing()) return;
        disconnect();
        showStatus(R.string.browser_recovery, true);
    }

    private void showStatus(int message, boolean showRetry) {
        ((TextView) findViewById(R.id.launch_status)).setText(message);
        findViewById(R.id.launch_retry).setVisibility(showRetry ? View.VISIBLE : View.GONE);
    }

    private void openBrowser() {
        disconnect();
        for (String browser : browserPackages()) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, launchUrl)
                        .addCategory(Intent.CATEGORY_BROWSABLE).setPackage(browser));
                finishHandoff();
                return;
            } catch (RuntimeException error) {
                // Try another installed browser if the preferred one was disabled.
            }
        }
        showStatus(R.string.browser_required, true);
    }

    private List<String> browserPackages() {
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com/"))
                .addCategory(Intent.CATEGORY_BROWSABLE);
        PackageManager manager = getPackageManager();
        ResolveInfo preferred = manager.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
        List<String> result = new ArrayList<>();
        for (ResolveInfo match : manager.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY)) {
            String id = match.activityInfo.packageName;
            if (id.equals(getPackageName()) || result.contains(id)) continue;
            if (preferred != null && id.equals(preferred.activityInfo.packageName)) result.add(0, id);
            else result.add(id);
        }
        return result;
    }

    private void finishHandoff() {
        handedOff = true;
        disconnect();
        finish();
    }

    private void disconnect() {
        main.removeCallbacks(browserTimeout);
        connecting = false;
        if (connection == null) return;
        CustomTabsServiceConnection previous = connection;
        connection = null;
        unbindService(previous);
    }

    @Override
    protected void onDestroy() {
        disconnect();
        super.onDestroy();
    }
}
