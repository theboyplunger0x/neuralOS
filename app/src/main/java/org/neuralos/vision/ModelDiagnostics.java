package org.neuralos.vision;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Process;

/** On-device diagnostics only; nothing is sent unless the owner shares it. */
final class ModelDiagnostics {
    private final Activity activity;
    private final SharedPreferences preferences;
    private final boolean interrupted;
    private final long openingAt;
    ModelDiagnostics(Activity activity) {
        this.activity = activity;
        preferences = activity.getSharedPreferences("model-diagnostics", Context.MODE_PRIVATE);
        interrupted = preferences.getBoolean("opening", false);
        openingAt = preferences.getLong("opening_at", 0);
        if (interrupted) preferences.edit().putBoolean("opening", false).commit();
    }
    boolean interrupted() { return interrupted; }
    void opening(String runtime) {
        preferences.edit().putString("runtime",runtime).putBoolean("opening", true).putLong("opening_at", System.currentTimeMillis()).remove("error").commit();
    }
    void opened() { preferences.edit().putBoolean("opening", false).commit(); }
    void failed(Throwable error) {
        android.util.Log.e("neural-model", "Model initialization failed", error);
        preferences.edit().putBoolean("opening", false)
            .putString("error", error.getClass().getSimpleName() + ": " + String.valueOf(error.getMessage())).commit();
    }
    String report() {
        StringBuilder text = new StringBuilder("neural model diagnostics\n");
        try {
            android.content.pm.PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            text.append("App: ").append(info.versionName).append(" (version code ").append(info.versionCode).append(")\n");
        } catch (Exception ignored) { }
        text.append("Device: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
            .append("\nAndroid: ").append(Build.VERSION.RELEASE).append(" / API ").append(Build.VERSION.SDK_INT)
            .append("\nABIs: ").append(java.util.Arrays.toString(Build.SUPPORTED_ABIS))
            .append("\nProcess: ").append(Process.is64Bit() ? "64-bit" : "32-bit")
            .append("\nDetector runtime: ").append(preferences.getString("runtime","not recorded"))
            .append("\nJava heap limit: ").append(Runtime.getRuntime().maxMemory() / 1048576).append(" MB")
            .append("\nPrevious opening interrupted: ").append(interrupted)
            .append("\nError: ").append(preferences.getString("error", "none recorded"));
        ActivityManager manager = (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
        if (manager != null) {
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo(); manager.getMemoryInfo(memory);
            text.append("\nRAM available: ").append(memory.availMem / 1048576).append(" MB")
                .append("\nLow memory: ").append(memory.lowMemory);
            if (Build.VERSION.SDK_INT >= 30) {
                for (ApplicationExitInfo exit : manager.getHistoricalProcessExitReasons(activity.getPackageName(), 0, 3)) {
                    if (openingAt > 0 && exit.getTimestamp() < openingAt) continue;
                    text.append("\nLast exit: ").append(reason(exit.getReason()))
                        .append(" / status ").append(exit.getStatus())
                        .append(" / ").append(exit.getDescription());
                }
            } else text.append("\nAndroid exit history unavailable below API 30");
        }
        return text.toString();
    }
    private String reason(int value) {
        switch (value) {
            case 3: return "low memory";
            case 4: return "Java crash";
            case 5: return "native crash";
            case 6: return "app not responding";
            case 2: return "signal";
            case 10: return "user stopped app";
            default: return "reason " + value;
        }
    }
    void show() {
        String report = report();
        android.widget.TextView text = new android.widget.TextView(activity);
        text.setText(report); text.setTextSize(13); text.setTextIsSelectable(true);
        int padding = (int) (20 * activity.getResources().getDisplayMetrics().density);
        text.setPadding(padding, padding, padding, padding);
        android.widget.ScrollView scroll = new android.widget.ScrollView(activity); scroll.addView(text);
        new AlertDialog.Builder(activity).setTitle("Model diagnostics").setView(scroll)
            .setNegativeButton("Close", null).setPositiveButton("Share", (dialog, which) -> {
                Intent intent = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_SUBJECT, "neural model diagnostics").putExtra(Intent.EXTRA_TEXT, report);
                activity.startActivity(Intent.createChooser(intent, "Share diagnostics"));
            }).show();
    }
}
