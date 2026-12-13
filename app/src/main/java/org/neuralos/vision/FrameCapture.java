package org.neuralos.vision;
import android.graphics.Bitmap;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import org.json.JSONObject;

/** Small JPEG from the exact analyzed frame; never stored on the phone. */
final class FrameCapture {
    static JSONObject encode(Bitmap source) throws Exception {
        for (int edge : new int[]{480, 320}) {
            float scale = Math.min(1f, (float) edge / Math.max(source.getWidth(), source.getHeight()));
            Bitmap small = Bitmap.createScaledBitmap(source, Math.max(1, Math.round(source.getWidth()*scale)), Math.max(1, Math.round(source.getHeight()*scale)), true);
            try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                if (small.compress(Bitmap.CompressFormat.JPEG, edge == 480 ? 55 : 35, out) && out.size() <= 40*1024) {
                    return new JSONObject().put("jpeg", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                }
            } finally { if (small != source) small.recycle(); }
        }
        return null;
    }
}
