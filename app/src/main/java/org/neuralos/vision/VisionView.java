package org.neuralos.vision;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import org.tensorflow.lite.task.vision.detector.Detection;
import org.tensorflow.lite.support.label.Category;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Displays each analyzed frame with its own detections, avoiding preview drift. */
final class VisionView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private Bitmap frame;
    private List<Detection> detections = Collections.emptyList();
    private final float density;

    VisionView(Context context) {
        super(context);
        density = getResources().getDisplayMetrics().density;
        setContentDescription("Camera stopped");
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
    }
    void show(Bitmap image, List<Detection> results) {
        Bitmap old = frame;
        frame = image;
        detections = results;
        if (old != null) old.recycle();
        StringBuilder description = new StringBuilder("Camera. ");
        for (Detection detection : results) {
            if (!detection.getCategories().isEmpty()) description.append(detection.getCategories().get(0).getLabel()).append(". ");
        }
        setContentDescription(description.toString());
        invalidate();
    }
    void clear() {
        if (frame != null) frame.recycle();
        frame = null;
        detections = Collections.emptyList();
        setContentDescription("Camera stopped");
        invalidate();
    }
    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        canvas.drawColor(0xFF171717);
        if (frame == null) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setColor(0xFF686868);
            paint.setStrokeWidth(density);
            float cx = getWidth() / 2f, cy = getHeight() / 2f - 18 * density;
            canvas.drawRoundRect(cx - 21 * density, cy - 16 * density, cx + 21 * density, cy + 16 * density, 5 * density, 5 * density, paint);
            canvas.drawCircle(cx, cy, 7 * density, paint);
            paint.setStyle(Paint.Style.FILL);
            paint.setTextSize(14 * density);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText("Local vision", cx, cy + 50 * density, paint);
            paint.setTextAlign(Paint.Align.LEFT);
            return;
        }
        float scale = Math.min((float) getWidth() / frame.getWidth(), (float) getHeight() / frame.getHeight());
        float left = (getWidth() - frame.getWidth() * scale) / 2;
        float top = (getHeight() - frame.getHeight() * scale) / 2;
        paint.setStyle(Paint.Style.FILL);
        canvas.drawBitmap(frame, null, new RectF(left, top, left + frame.getWidth() * scale, top + frame.getHeight() * scale), paint);
        for (Detection detection : detections) {
            if (detection.getCategories().isEmpty()) continue;
            Category category = detection.getCategories().get(0);
            RectF bounds = detection.getBoundingBox();
            RectF box = new RectF(left + bounds.left * scale, top + bounds.top * scale, left + bounds.right * scale, top + bounds.bottom * scale);
            paint.setColor(Color.WHITE);
            paint.setStrokeWidth(1.5f * density);
            paint.setStyle(Paint.Style.STROKE);
            canvas.drawRect(box, paint);
            String label = String.format(Locale.US, "%s %d%%", category.getLabel(), Math.round(category.getScore() * 100));
            paint.setStyle(Paint.Style.FILL);
            paint.setTextSize(12 * density);
            float labelWidth = paint.measureText(label) + 12 * density;
            float x = Math.max(0, Math.min(box.left, getWidth() - labelWidth));
            float y = Math.max(22 * density, box.top);
            canvas.drawRect(x, y - 22 * density, x + labelWidth, y, paint);
            paint.setColor(Color.BLACK);
            canvas.drawText(label, x + 6 * density, y - 6 * density, paint);
        }
    }
}
