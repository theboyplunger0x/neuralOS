package org.neuralos.vision;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.View;

/** Small native line icons, without fonts or emoji. */
final class Glyph extends View {
    static final int NETWORK = 0, CAMERA = 1, BACK = 2, SHUTTER = 3, EYE = 4, DEVICE = 5, CODE = 6;
    private final int kind;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean active;
    Glyph(Context context, int kind) { super(context); this.kind = kind; }
    void setActive(boolean value) { active = value; invalidate(); }
    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        canvas.save();
        float unit = Math.min(getWidth(), getHeight()) / 64f;
        canvas.translate((getWidth() - 64 * unit) / 2, (getHeight() - 64 * unit) / 2); canvas.scale(unit, unit);
        paint.setColor(Color.WHITE); paint.setStrokeWidth(1.4f); paint.setStyle(Paint.Style.STROKE);
        if (kind == NETWORK) {
            canvas.drawLine(16, 20, 45, 32, paint); canvas.drawLine(16, 44, 45, 32, paint);
            paint.setStyle(Paint.Style.FILL); paint.setColor(0xFF101112);
            canvas.drawCircle(16, 20, 7, paint); canvas.drawCircle(16, 44, 7, paint); canvas.drawCircle(45, 32, 9, paint);
            paint.setColor(Color.WHITE); paint.setStyle(Paint.Style.STROKE);
            canvas.drawCircle(16, 20, 7, paint); canvas.drawCircle(16, 44, 7, paint); canvas.drawCircle(45, 32, 9, paint);
        } else if (kind == CAMERA) {
            canvas.drawRoundRect(7, 14, 57, 50, 8, 8, paint); canvas.drawCircle(32, 32, 10, paint);
        } else if (kind == BACK) {
            canvas.drawLine(38, 22, 28, 32, paint); canvas.drawLine(28, 32, 38, 42, paint);
        } else if (kind == EYE) {
            canvas.drawOval(12, 23, 52, 41, paint); canvas.drawCircle(32, 32, 6, paint);
            if (active) canvas.drawLine(14, 15, 50, 49, paint);
        } else if (kind == CODE) {
            canvas.drawLine(23, 21, 12, 32, paint); canvas.drawLine(12, 32, 23, 43, paint);
            canvas.drawLine(41, 21, 52, 32, paint); canvas.drawLine(52, 32, 41, 43, paint);
            canvas.drawLine(36, 18, 28, 46, paint);
        } else if (kind == DEVICE) {
            canvas.drawRoundRect(19, 10, 45, 54, 5, 5, paint);
            canvas.drawLine(27, 47, 37, 47, paint);
        } else {
            canvas.drawCircle(32, 32, 29, paint);
            paint.setStyle(Paint.Style.FILL);
            if (active) canvas.drawRoundRect(22, 22, 42, 42, 4, 4, paint);
            else canvas.drawCircle(32, 32, 23, paint);
        }
        canvas.restore();
    }
}
