package org.neuralos.vision;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONObject;
import java.io.InputStream;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class FrameCaptureTest {
 @Test public void captureIsSmallDecodableAndLeavesSourceAlive() throws Exception {
  try(InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("dogs.jpg")) {
   Bitmap source=BitmapFactory.decodeStream(in);
   JSONObject capture=FrameCapture.encode(source);
   assertNotNull(capture);
   byte[] data=Base64.decode(capture.getString("jpeg"),Base64.NO_WRAP);
   assertTrue(data.length<=40*1024);
   Bitmap decoded=BitmapFactory.decodeByteArray(data,0,data.length);
   assertNotNull(decoded);assertTrue(decoded.getWidth()<=480);assertTrue(decoded.getHeight()<=480);
   assertFalse(source.isRecycled());decoded.recycle();source.recycle();
  }
 }
}
