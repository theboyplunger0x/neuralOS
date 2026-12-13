package org.neuralos.vision;

import android.Manifest;
import android.animation.ValueAnimator;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Size;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.ListenableFuture;
import org.json.JSONArray;
import org.json.JSONObject;
import org.tensorflow.lite.task.vision.detector.Detection;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends ComponentActivity {
    private static final int SETUP_NAME = 0, SETUP_CONNECT = 1, SETUP_MODEL = 2, HOME = 3, CAMERA = 4;
    private static final int BG = 0xFF101112, MUTED = 0xFF85878B;
    private final ExecutorService inference = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService network = Executors.newSingleThreadScheduledExecutor();
    private final java.util.concurrent.Executor main = command -> runOnUiThread(command);
    private final AtomicBoolean reportPending = new AtomicBoolean();
    private FrameLayout host;
    private LinearLayout page;
    private TextView state, connection;
    private Button action;
    private EditText address;
    private ProgressBar progress;
    private VisionView vision;
    private Glyph shutter;
    private LocalDetector detector;
    private ProcessCameraProvider camera;
    private ImageAnalysis analysis;
    private CoordinatorClient coordinator;
    private ModelStore models;
    private ModelDiagnostics diagnostics;
    private UpdateController updates;
    private ScheduledFuture<?> heartbeat;
    private String nodeId, deviceName;
    private boolean setupComplete, modelReady, modelInstalled, connected, syncingCameraUi, permissionPending;
    private android.widget.Switch cameraSwitch;
    private TextView cameraStatus;
    private volatile boolean running, destroyed;
    private volatile int session, operation;
    private boolean resumed;
    private int screen;
    private long lastFrame, lastReport;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        diagnostics = new ModelDiagnostics(this);
        models = new ModelStore(this);
        updates = new UpdateController(this);
        nodeId = getPreferences(MODE_PRIVATE).getString("node_id", null);
        if (nodeId == null) {
            nodeId = UUID.randomUUID().toString();
            getPreferences(MODE_PRIVATE).edit().putString("node_id", nodeId).apply();
        }
        host = new FrameLayout(this);
        host.setBackgroundColor(BG);
        host.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(0, insets.getSystemWindowInsetTop(), 0, insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(host);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (screen == CAMERA) { showHome(false); }
                else if (screen == SETUP_MODEL) { operation++; if (setupComplete) returnHome(); else showConnect(true); }
                else if (screen == SETUP_CONNECT) { operation++; if (setupComplete) returnHome(); else showName(true); }
                else finish();
            }
        });
        deviceName = getPreferences(MODE_PRIVATE).getString("device_name", android.os.Build.MODEL);
        setupComplete = getPreferences(MODE_PRIVATE).getBoolean("setup_complete", false);
        if (setupComplete) { showHome(false); restoreSession(); }
        else showName(false);
        if (diagnostics.interrupted()) main.execute(() -> { if (!destroyed) diagnostics.show(); });
    }
    private LinearLayout newPage(int next, boolean slide) {
        screen = next;
        LinearLayout old = page;
        LinearLayout result = new LinearLayout(this);
        result.setOrientation(LinearLayout.VERTICAL);
        result.setPadding(dp(28), 0, dp(28), 0);
        host.addView(result, new FrameLayout.LayoutParams(-1, -1));
        page = result;
        if (old != null) host.removeView(old);
        if (slide && ValueAnimator.areAnimatorsEnabled()) {
            result.setAlpha(0); result.setTranslationX(dp(32));
            result.animate().alpha(1).translationX(0).setDuration(280).setInterpolator(new DecelerateInterpolator()).start();
        }
        return result;
    }
    private void header(LinearLayout target, boolean back, String detail) {
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        if (back) {
            Glyph button = new Glyph(this, Glyph.BACK);
            button.setContentDescription("Back");
            button.setOnClickListener(v -> {
                if (screen == SETUP_MODEL) { operation++; if (setupComplete) returnHome(); else showConnect(true); }
                else if (screen == SETUP_CONNECT) { operation++; if (setupComplete) returnHome(); else showName(true); }
            });
            bar.addView(button, new LinearLayout.LayoutParams(dp(44), dp(48)));
        }
        TextView brand = text("Neural", 20, Color.WHITE);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        bar.addView(brand, new LinearLayout.LayoutParams(0, dp(68), 1));
        TextView update = text("Updates", 13, MUTED);
        update.setGravity(Gravity.CENTER);
        update.setPadding(dp(12), dp(12), dp(12), dp(12));
        update.setOnClickListener(v -> updates.show());
        bar.addView(update, new LinearLayout.LayoutParams(-2, dp(48)));
        TextView tag = text(detail, 11, MUTED);
        bar.addView(tag);
        target.addView(bar);
    }
    private void spacer(LinearLayout target, float weight) { target.addView(new View(this), new LinearLayout.LayoutParams(1, 0, weight)); }
    private TextView heading(LinearLayout target, String value) {
        TextView title = text(value, 36, Color.WHITE);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setLetterSpacing(-.045f);
        title.setPadding(0, dp(24), 0, dp(26));
        target.addView(title);
        return title;
    }
    private void steps(LinearLayout target, int step) {
        LinearLayout track = new LinearLayout(this);
        for (int i = 0; i < 3; i++) {
            View segment = new View(this);
            segment.setBackgroundColor(i <= step ? Color.WHITE : 0xFF303236);
            LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(0, dp(2), 1);
            size.rightMargin = i == 2 ? 0 : dp(6);
            track.addView(segment, size);
        }
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(-1, dp(2));
        size.topMargin = dp(28); size.bottomMargin = dp(32);
        target.addView(track, size);
    }
    private void showName(boolean slide) {
        LinearLayout target = newPage(SETUP_NAME, slide);
        header(target, false, "01 / 03");
        spacer(target, 1);
        target.addView(new Glyph(this, Glyph.DEVICE), new LinearLayout.LayoutParams(dp(64), dp(64)));
        heading(target, "Name your\ndevice");
        EditText name = input(deviceName, "Device name");
        name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(40)});
        target.addView(name, new LinearLayout.LayoutParams(-1, dp(56)));
        state = text("", 13, MUTED);
        target.addView(state);
        spacer(target, 1.3f);
        Button next = button("Continue");
        next.setOnClickListener(v -> {
            String value = name.getText().toString().trim();
            if (value.isEmpty()) { state.setText("Choose a device name"); return; }
            deviceName = value;
            getPreferences(MODE_PRIVATE).edit().putString("device_name", value).apply();
            ((android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(name.getWindowToken(), 0);
            showConnect(true);
        });
        target.addView(next, new LinearLayout.LayoutParams(-1, dp(54)));
        steps(target, 0);
    }
    private EditText input(String value, String description) {
        EditText field = new EditText(this);
        field.setSingleLine(true); field.setText(value); field.setTextColor(Color.WHITE);
        field.setTextSize(15); field.setContentDescription(description);
        field.setPadding(dp(16), 0, dp(16), 0);
        field.setBackground(surface(0xFF191B1F, 12, 0xFF303236));
        return field;
    }
    private void returnHome() {
        if (detector != null) modelReady = true;
        showHome(false);
        if (coordinator != null) startHeartbeat(operation);
        if (!modelReady) restoreSession();
    }
    private void completeSetup() {
        setupComplete = true;
        getPreferences(MODE_PRIVATE).edit().putBoolean("setup_complete", true).apply();
        showHome(true);
    }
    private final CodePanel codePanel = new CodePanel(this);

    private void showHome(boolean slide) {
        LinearLayout target = newPage(HOME, slide);
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = text("Neural", 20, Color.WHITE);
        top.addView(brand, new LinearLayout.LayoutParams(0, dp(68), 1));
        Glyph settings = new Glyph(this, Glyph.DEVICE);
        settings.setContentDescription("Device settings");
        settings.setOnClickListener(v -> deviceSettings());
        top.addView(settings, new LinearLayout.LayoutParams(dp(44), dp(48)));
        target.addView(top);
        spacer(target, .5f);
        heading(target, deviceName);
        connection = text(connected ? "Connected" : "Offline", 13, MUTED);
        connection.setPadding(0, 0, 0, dp(38));
        connection.setOnClickListener(v -> showConnect(false));
        target.addView(connection);
        TextView label = text("AVAILABLE", 11, MUTED);
        label.setLetterSpacing(.12f);
        label.setPadding(0, 0, 0, dp(14));
        target.addView(label);
        LinearLayout capability = new LinearLayout(this);
        capability.setGravity(Gravity.CENTER_VERTICAL);
        capability.setPadding(dp(12), dp(14), dp(16), dp(14));
        capability.setBackground(surface(0xFF191B1F, 14, 0xFF303236));
        capability.addView(new Glyph(this, Glyph.CAMERA), new LinearLayout.LayoutParams(dp(44), dp(44)));
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL); words.setPadding(dp(12), 0, 0, 0);
        words.addView(text("Camera", 18, Color.WHITE));
        cameraStatus = text(running ? "Active" : modelReady ? "Object detection" : "Loading model…", 12, MUTED);
        words.addView(cameraStatus);
        capability.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        TextView open = text("View", 13, Color.WHITE);
        open.setGravity(Gravity.CENTER);
        open.setContentDescription("View camera");
        open.setOnClickListener(v -> { if (modelReady) showCamera(); });
        capability.addView(open, new LinearLayout.LayoutParams(dp(48), dp(48)));
        cameraSwitch = new android.widget.Switch(this);
        cameraSwitch.setShowText(false);
        cameraSwitch.setContentDescription("Camera enabled");
        cameraSwitch.setEnabled(modelReady);
        cameraSwitch.setChecked(running);
        cameraSwitch.setThumbTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));
        cameraSwitch.setTrackTintList(new android.content.res.ColorStateList(
            new int[][]{new int[]{android.R.attr.state_checked}, new int[]{}}, new int[]{0xFF888B90, 0xFF3B3E43}));
        cameraSwitch.setOnCheckedChangeListener((view, checked) -> {
            if (syncingCameraUi) return;
            if (checked) requestCamera(); else stopCamera();
        });
        capability.addView(cameraSwitch, new LinearLayout.LayoutParams(dp(56), dp(48)));
        target.addView(capability, new LinearLayout.LayoutParams(-1, -2));
        codePanel.addTo(target);
        spacer(target, 1.5f);
        TextView footer = text("EfficientDet Lite0 · On device", 12, MUTED);
        footer.setPadding(0, 0, 0, dp(32));
        target.addView(footer);
    }
    private void deviceSettings() {
        new android.app.AlertDialog.Builder(this).setTitle(deviceName)
            .setItems(new String[]{"Device name", "Orchestrator", "Updates", "Diagnostics"}, (dialog, item) -> {
                if (item == 3) { diagnostics.show(); return; }
                if (item == 2) { updates.show(); return; }
                if (item == 1) { showConnect(false); return; }
                EditText name = input(deviceName, "Device name");
                name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(40)});
                new android.app.AlertDialog.Builder(this).setTitle("Device name").setView(name)
                    .setNegativeButton("Cancel", null).setPositiveButton("Save", (d, which) -> {
                        String value = name.getText().toString().trim();
                        if (value.isEmpty()) return;
                        deviceName = value;
                        getPreferences(MODE_PRIVATE).edit().putString("device_name", value).apply();
                        if (coordinator != null) network.execute(() -> {
                            int current = operation;
                            try { coordinator.connect(nodeId, deviceName); updates.setChannel(coordinator.updateChannel()); connectionState(current, true); }
                            catch (Exception error) { connectionState(current, false); }
                        });
                        showHome(false);
                    }).show();
            }).setNegativeButton("Close", null).show();
    }
    private void restoreSession() {
        int current = operation;
        inference.execute(() -> {
            try {
                if (!diagnostics.interrupted() && models.installed()) prepareModelOnWorker(current);
                else main.execute(() -> { if (!destroyed && current == operation && screen == HOME) showModel(false); });
            } catch (Exception | LinkageError | OutOfMemoryError error) {
                diagnostics.failed(error);
                main.execute(() -> { if (!destroyed && current == operation && screen == HOME) showModel(false); });
            }
        });
        String endpoint = getPreferences(MODE_PRIVATE).getString("address", "");
        if (endpoint.isEmpty()) return;
        network.execute(() -> {
            try {
                CoordinatorClient client = new CoordinatorClient(endpoint);
                coordinator = client;
                client.connect(nodeId, deviceName); updates.setChannel(client.updateChannel());
                connectionState(current, true);
            } catch (Exception error) { connectionState(current, false); }
            main.execute(() -> { if (!destroyed && current == operation) startHeartbeat(current); });
        });
    }
    private void showConnect(boolean slide) {
        LinearLayout target = newPage(SETUP_CONNECT, slide);
        header(target, true, setupComplete ? "" : "02 / 03");
        spacer(target, 1);
        target.addView(new Glyph(this, Glyph.NETWORK), new LinearLayout.LayoutParams(dp(64), dp(64)));
        heading(target, "Connect to\norchestrator");
        address = new EditText(this);
        address.setSingleLine(true);
        address.setTextColor(Color.WHITE); address.setHintTextColor(0xFF676A70);
        address.setTextSize(15);
        address.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("http://192.168.1.10:8787");
        address.setContentDescription("Orchestrator address");
        String initialAddress = android.os.Build.HARDWARE.contains("ranchu") || android.os.Build.HARDWARE.contains("goldfish") ? "http://10.0.2.2:8787" : "";
        address.setText(getPreferences(MODE_PRIVATE).getString("address", initialAddress));
        address.setPadding(dp(16), 0, dp(16), 0);
        address.setBackground(surface(0xFF191B1F, 12, 0xFF303236));
        target.addView(address, new LinearLayout.LayoutParams(-1, dp(56)));
        state = text("Same network. Your compute.", 13, MUTED);
        state.setPadding(0, dp(14), 0, 0);
        target.addView(state);
        spacer(target, 1.3f);
        action = button("Connect");
        action.setOnClickListener(v -> connect());
        target.addView(action, new LinearLayout.LayoutParams(-1, dp(54)));
        if (!setupComplete) steps(target, 1);
        else action.setPadding(0, dp(12), 0, dp(12));
    }
    private void connect() {
        String endpoint = address.getText().toString().trim();
        if (endpoint.isEmpty()) { state.setText("Enter the orchestrator address"); return; }
        action.setEnabled(false); action.setText("Connecting…");
        state.setText("");
        int current = ++operation;
        network.execute(() -> {
            try {
                CoordinatorClient candidate = new CoordinatorClient(endpoint);
                candidate.connect(nodeId, deviceName); updates.setChannel(candidate.updateChannel());
                boolean installed = models.installed();
                main.execute(() -> {
                    if (destroyed || current != operation) return;
                    coordinator = candidate; connected = true;
                    getPreferences(MODE_PRIVATE).edit().putString("address", endpoint).apply();
                    ((android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(address.getWindowToken(), 0);
                    startHeartbeat(current);
                    if (setupComplete && modelReady) showHome(false);
                    else { modelInstalled = installed; showModel(!setupComplete); }
                });
            } catch (Exception error) {
                main.execute(() -> {
                    if (destroyed || current != operation) return;
                    state.setText(error instanceof IllegalArgumentException ? "Enter a valid http:// or https:// address" : "Couldn’t connect. Check the address.");
                    action.setEnabled(true); action.setText("Connect");
                });
            }
        });
    }
    private void showModel(boolean slide) {
        LinearLayout target = newPage(SETUP_MODEL, slide);
        header(target, true, setupComplete ? "" : "03 / 03");
        spacer(target, 1);
        target.addView(new Glyph(this, Glyph.CAMERA), new LinearLayout.LayoutParams(dp(64), dp(64)));
        heading(target, "Add vision.");
        TextView name = text("EfficientDet Lite0", 19, Color.WHITE);
        target.addView(name);
        TextView details = text("4.6 MB · On-device detection", 13, MUTED);
        details.setPadding(0, dp(8), 0, dp(28));
        target.addView(details);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));
        progress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF303236));
        progress.setVisibility(View.INVISIBLE);
        target.addView(progress, new LinearLayout.LayoutParams(-1, dp(3)));
        state = text("Connected", 13, MUTED);
        state.setPadding(0, dp(14), 0, 0);
        target.addView(state);
        spacer(target, 1.3f);
        TextView diagnose = text("Diagnostics", 13, MUTED);
        diagnose.setPadding(0, dp(12), 0, dp(12));
        diagnose.setOnClickListener(v -> diagnostics.show());
        target.addView(diagnose);
        action = button(modelReady ? "Continue" : modelInstalled ? "Open model" : "Download model");
        action.setOnClickListener(v -> {
            if (modelReady) completeSetup();
            else if (modelInstalled) prepareModel(operation);
            else downloadModel();
        });
        target.addView(action, new LinearLayout.LayoutParams(-1, dp(54)));
        if (!setupComplete) steps(target, 2);
    }
    private void downloadModel() {
        action.setEnabled(false); action.setText("Downloading…");
        progress.setVisibility(View.VISIBLE);
        int current = operation;
        inference.execute(() -> {
            try {
                if (!models.installed()) models.download(percent -> main.execute(() -> {
                    if (!destroyed && operation == current && screen == SETUP_MODEL) {
                        progress.setProgress(percent, true); state.setText(percent + "%");
                    }
                }), () -> destroyed || operation != current);
                if (!destroyed && current == operation) prepareModelOnWorker(current);
            } catch (Exception | LinkageError | OutOfMemoryError error) { diagnostics.failed(error); modelFailed(current); }
        });
    }
    private void prepareModel(int current) {
        if (screen != SETUP_MODEL) return;
        action.setEnabled(false); action.setText("Opening model…");
        inference.execute(() -> {
            try { prepareModelOnWorker(current); } catch (Exception | LinkageError | OutOfMemoryError error) { diagnostics.failed(error); modelFailed(current); }
        });
    }
    private void prepareModelOnWorker(int current) throws Exception {
        if (destroyed || current != operation) return;
        if (detector == null) {
            diagnostics.opening(LocalDetector.runtime());
            detector = LocalDetector.open(models.file());
            diagnostics.opened();
        }
        main.execute(() -> {
            if (destroyed || current != operation) return;
            modelReady = true;
            if (screen == SETUP_MODEL) completeSetup();
            else if (screen == HOME) showHome(false);
        });
    }
    private void modelFailed(int current) {
        main.execute(() -> {
            if (destroyed || current != operation || screen != SETUP_MODEL) return;
            state.setText("Model could not open. Check Diagnostics in device settings.");
            action.setText("Retry"); action.setEnabled(true);
        });
    }
    private void showCamera() {
        LinearLayout target = newPage(CAMERA, false);
        target.setPadding(0, 0, 0, 0);
        FrameLayout stage = new FrameLayout(this);
        vision = new VisionView(this);
        stage.addView(vision, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout top = new LinearLayout(this);
        top.setPadding(dp(16), 0, dp(24), 0);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setBackgroundColor(0xCC101112);
        Glyph back = new Glyph(this, Glyph.BACK);
        back.setContentDescription("Back to device");
        back.setOnClickListener(v -> showHome(false));
        top.addView(back, new LinearLayout.LayoutParams(dp(48), dp(60)));
        TextView title = text("Vision", 17, Color.WHITE);
        top.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        connection = text(connected ? "Connected" : "Offline", 12, MUTED);
        top.addView(connection);
        stage.addView(top, new FrameLayout.LayoutParams(-1, dp(60), Gravity.TOP));
        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.VERTICAL);
        controls.setGravity(Gravity.CENTER);
        controls.setPadding(0, dp(16), 0, dp(28));
        controls.setBackgroundColor(0xDD101112);
        state = text("Ready", 12, MUTED);
        controls.addView(state);
        shutter = new Glyph(this, Glyph.SHUTTER);
        shutter.setContentDescription("Start camera");
        shutter.setOnClickListener(v -> { if (running) stopCamera(); else requestCamera(); });
        LinearLayout.LayoutParams shutterSize = new LinearLayout.LayoutParams(dp(76), dp(76));
        shutterSize.topMargin = 0;
        controls.addView(shutter, shutterSize);
        stage.addView(controls, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        target.addView(stage, new LinearLayout.LayoutParams(-1, -1));
        refreshCameraControls();
    }
    private void startHeartbeat(int current) {
        if (heartbeat != null) heartbeat.cancel(false);
        heartbeat = network.scheduleWithFixedDelay(() -> {
            CoordinatorClient client = coordinator;
            if (client == null || destroyed || current != operation) return;
            try {
                client.heartbeat(nodeId, running);
                connectionState(current, true);
            } catch (Exception error) {
                connectionState(current, false);
                try { client.connect(nodeId, deviceName); updates.setChannel(client.updateChannel()); connectionState(current, true); } catch (Exception ignored) { }
            }
        }, 3, 5, TimeUnit.SECONDS);
    }
    private void connectionState(int current, boolean connected) {
        main.execute(() -> {
            if (destroyed || current != operation) return;
            this.connected = connected;
            if ((screen == CAMERA || screen == HOME) && connection != null) connection.setText(connected ? "Connected" : "Reconnecting…");
        });
    }
    private void publish(List<Detection> detections, long elapsed, Bitmap frame) {
        if (destroyed || !running || SystemClock.elapsedRealtime() - lastReport < 1000 || !reportPending.compareAndSet(false, true)) return;
        lastReport = SystemClock.elapsedRealtime();
        final JSONObject report = new JSONObject();
        try {
            JSONArray objects = new JSONArray();
            for (Detection item : detections) {
                if (item.getCategories().isEmpty()) continue;
                org.tensorflow.lite.support.label.Category label = item.getCategories().get(0);
                android.graphics.RectF box = item.getBoundingBox();
                objects.put(new JSONObject().put("label", label.getLabel()).put("confidence", label.getScore())
                    .put("box", new JSONArray().put(box.left).put(box.top).put(box.right).put(box.bottom)));
            }
            report.put("timestamp_ms", System.currentTimeMillis()).put("inference_ms", elapsed)
                .put("image_width", frame.getWidth()).put("image_height", frame.getHeight()).put("objects", objects);
            try {
                JSONObject capture = FrameCapture.encode(frame);
                if (capture != null) report.put("capture", capture);
            } catch (Exception | OutOfMemoryError error) {
                android.util.Log.w("neural-capture", "Report sent without capture", error);
            }
        } catch (Exception error) { reportPending.set(false); return; }
        int current = operation;
        network.execute(() -> {
            try {
                if (current == operation && coordinator != null) { coordinator.report(nodeId, report); connectionState(current, true); }
            } catch (Exception error) { connectionState(current, false); }
            finally { reportPending.set(false); }
        });
    }
    private void requestCamera() {
        if ((screen != HOME && screen != CAMERA) || !modelReady || detector == null) return;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            permissionPending = true;
            refreshCameraControls();
            requestPermissions(new String[]{Manifest.permission.CAMERA}, 10); return;
        }
        startCamera();
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        boolean requested = permissionPending;
        permissionPending = false;
        if (screen != HOME && screen != CAMERA) return;
        if (requested && code == 10 && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED && resumed) startCamera();
        else { refreshCameraControls(); cameraMessage("Camera permission needed"); }
    }
    private void startCamera() {
        if (running || !resumed) return;
        running = true;
        int current = ++session;
        refreshCameraControls();
        cameraMessage("Starting…");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            if (!running || current != session || destroyed) return;
            try {
                camera = future.get();
                analysis = new ImageAnalysis.Builder().setTargetResolution(new Size(640, 480))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).build();
                lastFrame = 0;
                analysis.setAnalyzer(inference, image -> analyze(image, current));
                camera.unbindAll(); camera.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, analysis);
            } catch (Exception error) { stopCamera(); cameraMessage("Camera unavailable. Try again."); }
        }, main);
    }
    private void analyze(ImageProxy image, int current) {
        Bitmap frame = null;
        try {
            long now = SystemClock.elapsedRealtime();
            if (!running || current != session || now - lastFrame < 160) return;
            lastFrame = now;
            frame = toBitmap(image);
            int rotation = image.getImageInfo().getRotationDegrees();
            if (rotation != 0) {
                Matrix matrix = new Matrix(); matrix.postRotate(rotation);
                Bitmap upright = Bitmap.createBitmap(frame, 0, 0, frame.getWidth(), frame.getHeight(), matrix, false);
                if (upright != frame) frame.recycle(); frame = upright;
            }
            long start = SystemClock.elapsedRealtime();
            List<Detection> results = detector.detect(frame);
            long elapsed = SystemClock.elapsedRealtime() - start;
            publish(results, elapsed, frame);
            Bitmap result = frame; frame = null;
            main.execute(() -> {
                if (!running || current != session || destroyed) { result.recycle(); return; }
                if (screen == CAMERA && vision != null) vision.show(result, results); else result.recycle();
                cameraMessage(results.size() + (results.size() == 1 ? " object · " : " objects · ") + elapsed + " ms");
            });
        } catch (Exception | LinkageError error) {
            main.execute(() -> { if (current == session && running) { stopCamera(); cameraMessage("Detection failed. Try again."); } });
            android.util.Log.e("NeuralVision", "Inference failed", error);
        } finally { if (frame != null) frame.recycle(); image.close(); }
    }
    private static Bitmap toBitmap(ImageProxy image) {
        ImageProxy.PlaneProxy plane = image.getPlanes()[0];
        ByteBuffer bytes = plane.getBuffer();
        int width = image.getWidth(), height = image.getHeight();
        int[] pixels = new int[width * height];
        int rowStride = plane.getRowStride(), pixelStride = plane.getPixelStride();
        int offset = bytes.position();
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int index = offset + y * rowStride + x * pixelStride;
                int r = bytes.get(index) & 255, g = bytes.get(index + 1) & 255, b = bytes.get(index + 2) & 255;
                pixels[y * width + x] = 0xFF000000 | r << 16 | g << 8 | b;
            }
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888);
    }

    private void stopCamera() {
        running = false; session++;
        if (analysis != null) analysis.clearAnalyzer();
        if (camera != null) camera.unbindAll();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (vision != null) vision.clear();
        permissionPending = false;
        refreshCameraControls();
    }
    private void cameraMessage(String message) {
        if (screen == CAMERA) state.setText(message);
        else if (screen == HOME && cameraStatus != null) cameraStatus.setText(message);
    }
    private void refreshCameraControls() {
        if (screen == HOME && cameraSwitch != null) {
            syncingCameraUi = true;
            cameraSwitch.setChecked(running || permissionPending);
            cameraSwitch.setEnabled(modelReady);
            syncingCameraUi = false;
            cameraStatus.setText(running ? "Active" : modelReady ? "Object detection" : "Loading model…");
        } else if (screen == CAMERA && shutter != null) {
            shutter.setActive(running);
            shutter.setContentDescription(running ? "Stop camera" : "Start camera");
            if (!running) state.setText("Ready");
        }
    }
    @Override protected void onResume() { super.onResume(); if (updates != null) updates.onResume(); }
    @Override protected void onStart() { super.onStart(); resumed = true; }
    @Override protected void onStop() { resumed = false; codePanel.stop(); if (running) stopCamera(); super.onStop(); }
    @Override protected void onDestroy() {
        destroyed = true; operation++;
        if (updates != null) updates.destroy();
        if (running) stopCamera();
        if (heartbeat != null) heartbeat.cancel(false);
        network.shutdownNow();
        inference.execute(() -> { if (detector != null) detector.close(); });
        inference.shutdown();
        super.onDestroy();
    }
    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value); view.setTextSize(size); view.setTextColor(color); view.setGravity(Gravity.CENTER_VERTICAL);
        return view;
    }
    private Button button(String label) {
        Button button = new Button(this);
        button.setAllCaps(false); button.setText(label); button.setTextSize(15);
        button.setTextColor(BG); button.setBackground(surface(Color.WHITE, 14, Color.WHITE));
        button.setStateListAnimator(null);
        return button;
    }
    private GradientDrawable surface(int color, int radius, int border) {
        GradientDrawable result = new GradientDrawable(); result.setColor(color); result.setCornerRadius(dp(radius)); result.setStroke(dp(1), border); return result;
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}
