package org.neuralos.vision;

import android.Manifest;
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
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.ComponentActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.ListenableFuture;
import org.tensorflow.lite.support.image.TensorImage;
import org.tensorflow.lite.task.core.BaseOptions;
import org.tensorflow.lite.task.vision.detector.Detection;
import org.tensorflow.lite.task.vision.detector.ObjectDetector;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Standalone local vision experiment. Frames never leave this process. */
public final class MainActivity extends ComponentActivity {
    private final ExecutorService inference = Executors.newSingleThreadExecutor();
    private final java.util.concurrent.Executor main = command -> runOnUiThread(command);
    private ObjectDetector detector;
    private ProcessCameraProvider camera;
    private ImageAnalysis analysis;
    private VisionView vision;
    private TextView state;
    private Button action;
    private volatile boolean running;
    private volatile int session;
    private long lastFrame;
    private boolean modelReady;
    private boolean destroyed;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(16, 16, 16));
        root.setPadding(dp(24), 0, dp(24), 0);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(dp(24), insets.getSystemWindowInsetTop(), dp(24), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        TextView brand = text("neuralOS", 22, Color.WHITE);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        brand.setPadding(0, dp(22), 0, dp(26));
        root.addView(brand);
        vision = new VisionView(this);
        root.addView(vision, new LinearLayout.LayoutParams(-1, 0, 1));
        TextView model = text("EfficientDet Lite0 · On device", 12, 0xFF939393);
        model.setPadding(0, dp(22), 0, dp(10));
        root.addView(model);
        state = text("Loading model…", 15, Color.WHITE);
        state.setMinHeight(dp(48));
        state.setMaxLines(2);
        root.addView(state);
        action = new Button(this);
        action.setText("Open camera");
        action.setAllCaps(false);
        action.setTextSize(15);
        action.setTextColor(Color.BLACK);
        action.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(10));
        action.setBackground(background);
        action.setEnabled(false);
        LinearLayout.LayoutParams button = new LinearLayout.LayoutParams(-1, dp(52));
        button.bottomMargin = dp(24);
        root.addView(action, button);
        action.setOnClickListener(v -> {
            if (running) stopCamera();
            else if (!modelReady) loadModel();
            else requestCamera();
        });
        setContentView(root);
        loadModel();
    }

    private void loadModel() {
        action.setEnabled(false);
        state.setText("Loading model…");
        inference.execute(() -> {
            try {
                ObjectDetector.ObjectDetectorOptions options = ObjectDetector.ObjectDetectorOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setNumThreads(2).build())
                    .setScoreThreshold(0.45f).setMaxResults(6).build();
                detector = ObjectDetector.createFromFileAndOptions(this, "efficientdet-lite0.tflite", options);
                main.execute(() -> {
                    if (destroyed) return;
                    modelReady = true;
                    state.setText("Ready");
                    action.setText("Open camera");
                    action.setEnabled(true);
                });
            } catch (Exception | LinkageError error) {
                main.execute(() -> {
                    if (destroyed) return;
                    state.setText("Model unavailable");
                    action.setText("Retry");
                    action.setEnabled(true);
                });
                android.util.Log.e("NeuralVision", "Model initialization failed", error);
            }
        });
    }

    private void requestCamera() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, 10);
            return;
        }
        startCamera();
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == 10 && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startCamera();
        else state.setText("Camera permission needed");
    }

    private void startCamera() {
        running = true;
        int current = ++session;
        state.setText("Opening camera…");
        action.setText("Stop camera");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            if (!running || current != session || destroyed) return;
            try {
                camera = future.get();
                analysis = new ImageAnalysis.Builder()
                    .setTargetResolution(new Size(640, 480))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).build();
                lastFrame = 0;
                analysis.setAnalyzer(inference, image -> analyze(image, current));
                camera.unbindAll();
                camera.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, analysis);
            } catch (Exception error) {
                stopCamera();
                state.setText("Camera unavailable. Try again.");
                android.util.Log.e("NeuralVision", "Camera startup failed", error);
            }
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
                Matrix matrix = new Matrix();
                matrix.postRotate(rotation);
                Bitmap upright = Bitmap.createBitmap(frame, 0, 0, frame.getWidth(), frame.getHeight(), matrix, false);
                if (upright != frame) frame.recycle();
                frame = upright;
            }
            long start = SystemClock.elapsedRealtime();
            List<Detection> detections = detector.detect(TensorImage.fromBitmap(frame));
            long elapsed = SystemClock.elapsedRealtime() - start;
            Bitmap result = frame;
            frame = null;
            main.execute(() -> {
                if (!running || current != session || destroyed) { result.recycle(); return; }
                vision.show(result, detections);
                state.setText(detections.isEmpty() ? "No objects · " + elapsed + " ms" :
                    String.format(Locale.US, "%d %s · %d ms", detections.size(), detections.size() == 1 ? "object" : "objects", elapsed));
            });
        } catch (Exception | LinkageError error) {
            android.util.Log.e("NeuralVision", "Inference failed", error);
            main.execute(() -> {
                if (current != session || !running) return;
                stopCamera();
                state.setText("Detection failed. Try again.");
            });
        } finally {
            if (frame != null) frame.recycle();
            image.close();
        }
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
        running = false;
        session++;
        if (analysis != null) analysis.clearAnalyzer();
        if (camera != null) camera.unbindAll();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        vision.clear();
        action.setText("Open camera");
        state.setText(modelReady ? "Ready" : "Model unavailable");
    }
    @Override protected void onStop() {
        if (running) stopCamera();
        super.onStop();
    }
    @Override protected void onDestroy() {
        destroyed = true;
        if (running) stopCamera();
        inference.execute(() -> { if (detector != null) detector.close(); });
        inference.shutdown();
        vision.clear();
        super.onDestroy();
    }
    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value); view.setTextSize(size); view.setTextColor(color);
        view.setGravity(Gravity.CENTER_VERTICAL);
        return view;
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}
