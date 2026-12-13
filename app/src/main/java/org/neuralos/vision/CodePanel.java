package org.neuralos.vision;

import android.app.AlertDialog;
import android.os.Build;
import android.view.Gravity;
import android.widget.TextView;
import android.graphics.Color;
import android.view.View;
import android.widget.ProgressBar;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.widget.ScrollView;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.Toast;

final class CodePanel {
    private final MainActivity activity;
    private final CodeModels models;
    private final java.util.concurrent.ExecutorService worker =
        java.util.concurrent.Executors.newSingleThreadExecutor();
    private Session session;
    private boolean enabled;
    private TextView promptButton;
    private Switch toggle;
    private TextView modelButton;
    private ProgressBar progress;
    private boolean syncing;

    private static final class Session {
        volatile boolean stopped;
        volatile CodeEngine engine;
    }

    CodePanel(MainActivity activity) {
        this.activity = activity;
        models = new CodeModels(activity);
    }

    void addTo(LinearLayout target) {
        CapabilityRow row = new CapabilityRow(activity, Glyph.CODE, "Code");
        modelButton = row.status;
        row.words.setContentDescription("Choose code model");
        row.words.setOnClickListener(view -> { if (session == null && supported()) chooseModel(false); });
        toggle = row.toggle;
        toggle.setContentDescription("Code enabled");
        toggle.setChecked(enabled);
        toggle.setOnCheckedChangeListener((button, checked) -> {
            if (syncing) return;
            if (!checked) stop();
            else if (models.installed(models.selected())) enable();
            else chooseModel(true);
        });
        promptButton = row.action;
        promptButton.setContentDescription("View code");
        promptButton.setOnClickListener(view -> { if (enabled && session == null) start(models.selected()); });
        progress = row.progress;
        target.addView(row);
        refresh();
    }

    private void refresh() {
        if (modelButton == null) return;
        String id = models.selected();
        modelButton.setText(!supported() ? "Not available on this device" : models.installed(id) ? name(id) : "Choose a model");
        modelButton.setEnabled(session == null && supported());
        syncing = true;toggle.setChecked(enabled);syncing = false;
        toggle.setEnabled(supported() && (session == null || enabled));
        progress.setVisibility(View.GONE);
        promptButton.setEnabled(enabled && session == null);
        promptButton.setAlpha(enabled && session == null ? 1f : .4f);
    }

    private boolean supported() {
        return Build.SUPPORTED_64_BIT_ABIS.length > 0
            && "arm64-v8a".equals(Build.SUPPORTED_64_BIT_ABIS[0])
            && android.os.Process.is64Bit();
    }

    private String name(String id) {
        return CodeModels.SMALL.equals(id) ? "Qwen Coder 0.5B" : "Qwen Coder 1.5B";
    }

    private void chooseModel(boolean startAfter) {
        new AlertDialog.Builder(activity).setTitle("Code model")
            .setItems(new String[]{name(CodeModels.SMALL), name(CodeModels.LARGE)}, (dialog, choice) -> {
                String id = choice == 0 ? CodeModels.SMALL : CodeModels.LARGE;
                if (models.installed(id)) select(id, startAfter);
                else download(id, startAfter);
            })
            .setNegativeButton("Cancel", (dialog, button) -> { if (startAfter) stop(); })
            .setOnCancelListener(dialog -> { if (startAfter) stop(); }).show();
    }

    private void download(String id, boolean startAfter) {
        Session task = new Session();
        session = task;
        refresh();
        progress.setProgress(0);progress.setVisibility(View.VISIBLE);
        modelButton.setText("Downloading…");
        worker.execute(() -> {
            if (task.stopped) return;
            try {
                models.download(id, () -> task.stopped, (received, total) ->
                    activity.runOnUiThread(() -> {
                        if (session == task && modelButton != null) {
                            int percent=(int)(received*100/total);
                            modelButton.setText("Downloading · " + percent + "%");
                            progress.setProgress(percent);
                        }
                    }));
                activity.runOnUiThread(() -> {
                    if (session != task) return;
                    session = null;
                    select(id, startAfter);
                });
            } catch (Exception error) {
                activity.runOnUiThread(() -> {
                    if (session != task) return;
                    stop();
                    Toast.makeText(activity, error.getMessage(), Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void select(String id, boolean startAfter) {
        models.select(id);
        refresh();
        if (startAfter) enable();
    }

    private void enable() {
        enabled = true;
        refresh();
    }

    private void start(String id) {
        Session task = new Session();
        session = task;
        refresh();
        EditText prompt = new EditText(activity);
        prompt.setHint("Describe the code to generate");
        prompt.setHintTextColor(0xFF85878B);prompt.setTextColor(Color.WHITE);prompt.setTextSize(15);
        prompt.setGravity(Gravity.TOP);prompt.setMinLines(4);prompt.setMaxLines(8);prompt.setPadding(dp(16),dp(14),dp(16),dp(14));
        GradientDrawable surface=new GradientDrawable();surface.setColor(0xFF191B1F);surface.setCornerRadius(dp(12));surface.setStroke(dp(1),0xFF303236);prompt.setBackground(surface);
        LinearLayout content=new LinearLayout(activity);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(24),dp(8),dp(24),dp(8));
        TextView selected=new TextView(activity);selected.setText(name(id));selected.setTextSize(13);selected.setTextColor(0xFF85878B);selected.setPadding(0,0,0,dp(16));content.addView(selected);
        content.addView(prompt,new LinearLayout.LayoutParams(-1,-2));
        new AlertDialog.Builder(activity).setTitle("Code").setView(content)
            .setPositiveButton("Generate", (dialog, button) -> {
                if (session != task) return;
                String request = prompt.getText().toString().trim();
                if (request.isEmpty()) { finishPrompt(task); return; }
                generate(task, id, request);
            })
            .setNegativeButton("Cancel", (dialog, button) -> finishPrompt(task))
            .setOnCancelListener(dialog -> finishPrompt(task)).show();
    }

    private void generate(Session task, String id, String prompt) {
        modelButton.setText("Generating…");
        worker.execute(() -> {
            if (task.stopped) return;
            String output;
            try (CodeEngine engine = new CodeEngine()) {
                task.engine = engine;
                if (task.stopped) return;
                engine.load(models.file(id).getAbsolutePath());
                output = engine.generate(prompt, 256);
            } catch (Exception | LinkageError | OutOfMemoryError error) {
                output = "Generation failed: " + error.getMessage();
            }
            String result = output;
            activity.runOnUiThread(() -> {
                if (session != task) return;
                finishPrompt(task);
                TextView outputView=new TextView(activity);outputView.setText(result);outputView.setTextColor(Color.WHITE);outputView.setTextSize(14);outputView.setTypeface(Typeface.MONOSPACE);outputView.setTextIsSelectable(true);outputView.setPadding(dp(24),dp(12),dp(24),dp(24));
                ScrollView content=new ScrollView(activity);content.addView(outputView);
                new AlertDialog.Builder(activity).setTitle("Code").setView(content)
                    .setPositiveButton("Close", null).show();
            });
        });
    }

    private void finishPrompt(Session task) {
        if (session != task) return;
        session = null;
        refresh();
    }

    private int dp(int value) {return Math.round(value*activity.getResources().getDisplayMetrics().density);}

    void destroy() {
        stop();
        worker.shutdownNow();
    }

    void stop() {
        enabled = false;
        Session task = session;
        session = null;
        if (task != null) {
            task.stopped = true;
            CodeEngine engine = task.engine;
            if (engine != null) engine.cancel();
        }
        if (toggle != null && toggle.isChecked()) toggle.setChecked(false);
        refresh();
    }
}
