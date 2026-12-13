package org.neuralos.vision;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.provider.Settings;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** User-initiated updates. Installation always belongs to Android's installer. */
final class UpdateController {
    private final Activity activity;
    private final UpdateStore store;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean destroyed;
    private AlertDialog dialog;
    private EditText source;
    private TextView status;
    private ProgressBar progress;
    private UpdateStore.Release release;
    private File downloaded;
    private boolean busy, waitingForPermission;

    UpdateController(Activity activity) { this.activity = activity; store = new UpdateStore(activity); }
    void setChannel(String channel) {
        if (channel != null && !channel.isEmpty()) activity.getSharedPreferences("updates", 0).edit().putString("channel", channel).apply();
    }
    void show() {
        if (dialog != null && dialog.isShowing()) return;
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        int padding = dp(24); layout.setPadding(padding, dp(8), padding, dp(8));
        TextView current = new TextView(activity);
        try { current.setText("Version " + store.currentName()); } catch (Exception error) { current.setText("Neural"); }
        current.setTextColor(0xFF92959A); current.setTextSize(13);
        layout.addView(current);
        source = new EditText(activity);
        source.setSingleLine(true); source.setTextSize(13); source.setTextColor(Color.WHITE);
        source.setHint("Update channel URL"); source.setHintTextColor(0xFF92959A);
        source.setContentDescription("Update channel URL");
        source.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        String initial = android.os.Build.HARDWARE.contains("ranchu") || android.os.Build.HARDWARE.contains("goldfish") ? "http://10.0.2.2:8788/channel.json" : "";
        source.setText(activity.getSharedPreferences("updates", 0).getString("channel", initial));
        source.setVisibility(View.GONE);
        android.widget.Button change = new android.widget.Button(activity);
        change.setText("Change source"); change.setAllCaps(false);
        change.setOnClickListener(v -> source.setVisibility(source.getVisibility()==View.VISIBLE ? View.GONE : View.VISIBLE));
        layout.addView(change);
        layout.addView(source, new LinearLayout.LayoutParams(-1, dp(56)));
        progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100); progress.setVisibility(View.GONE);
        layout.addView(progress, new LinearLayout.LayoutParams(-1, dp(4)));
        status = new TextView(activity); status.setTextColor(Color.WHITE); status.setTextSize(14); status.setPadding(0, dp(16), 0, dp(8));
        layout.addView(status);
        dialog = new AlertDialog.Builder(activity).setTitle("Updates").setView(layout)
            .setNegativeButton("Close", null).setPositiveButton("Check", null).create();
        dialog.setOnShowListener(d -> {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> act());
            render();
        });
        dialog.show();
    }
    private void act() {
        if (busy) return;
        if (downloaded != null) { verifyAndInstall(); return; }
        if (release != null) { download(); return; }
        String channel = source.getText().toString().trim();
        if (channel.isEmpty()) { status.setText("Connect once to discover updates"); return; }
        setBusy(true, "Checking…");
        worker.execute(() -> {
            try {
                UpdateStore.Release candidate = store.check(channel);
                activity.runOnUiThread(() -> {
                    if (destroyed) return;
                    release = candidate;
                    activity.getSharedPreferences("updates", 0).edit().putString("channel", channel).apply();
                    setBusy(false, candidate == null ? "You’re up to date" : "Version " + candidate.versionName + " available");
                });
            } catch (Exception error) { fail("Couldn’t check for updates"); }
        });
    }
    private void download() {
        setBusy(true, "Downloading…"); progress.setProgress(0); progress.setVisibility(View.VISIBLE);
        worker.execute(() -> {
            try {
                File apk = store.download(release, percent -> activity.runOnUiThread(() -> {
                    if (!destroyed) { progress.setProgress(percent); status.setText("Downloading · " + percent + "%"); }
                }), () -> destroyed);
                activity.runOnUiThread(() -> {
                    if (destroyed) return;
                    downloaded = apk;
                    setBusy(false, "Ready to install " + release.versionName);
                });
            } catch (Exception error) { fail("Download or verification failed. Retry."); }
        });
    }
    private void verifyAndInstall() {
        setBusy(true, "Verifying…");
        worker.execute(() -> {
            try {
                store.verify(downloaded, release);
                activity.runOnUiThread(() -> {
                    if (destroyed) return;
                    setBusy(false, "Ready to install " + release.versionName);
                    requestInstaller();
                });
            } catch (Exception error) {
                downloaded = null; release = null;
                fail("Update unavailable. Check again.");
            }
        });
    }
    private void requestInstaller() {
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                waitingForPermission = true;
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName())));
                return;
            }
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", downloaded);
            Intent install = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            install.setClipData(ClipData.newRawUri("Neural update", uri));
            activity.startActivity(install);
        } catch (Exception error) { status.setText("Couldn’t open Android installer"); }
    }
    void onResume() {
        if (!waitingForPermission) return;
        waitingForPermission = false;
        if (activity.getPackageManager().canRequestPackageInstalls()) verifyAndInstall();
        else if (status != null) status.setText("Allow installation to continue");
    }
    private void setBusy(boolean value, String message) {
        busy = value; status.setText(message); render();
    }
    private void render() {
        if (dialog == null || !dialog.isShowing()) return;
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(!busy);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setText(busy ? "Please wait" : downloaded != null ? "Install" : release != null ? "Download" : "Check");
        source.setEnabled(!busy && release == null);
    }
    private void fail(String message) {
        activity.runOnUiThread(() -> { if (!destroyed) setBusy(false, message); });
    }
    void destroy() { destroyed = true; worker.shutdownNow(); if (dialog != null) dialog.dismiss(); }
    private int dp(int value) { return Math.round(value * activity.getResources().getDisplayMetrics().density); }
}
