package org.neuralos.vision;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import org.tensorflow.lite.support.image.TensorImage;
import org.tensorflow.lite.task.core.BaseOptions;
import org.tensorflow.lite.task.vision.detector.ObjectDetector;
import org.tensorflow.lite.task.vision.detector.Detection;
import java.io.InputStream;
import java.util.List;

/** Executes the bundled model with a real image on Android, without networking. */
@RunWith(AndroidJUnit4.class)
public class DetectorTest {
    @Test public void testBundledModelDetectsDog() throws Exception {
        ObjectDetector.ObjectDetectorOptions options = ObjectDetector.ObjectDetectorOptions.builder()
            .setBaseOptions(BaseOptions.builder().setNumThreads(2).build())
            .setScoreThreshold(.45f).setMaxResults(6).build();
        try (ObjectDetector detector = ObjectDetector.createFromFileAndOptions(
                InstrumentationRegistry.getInstrumentation().getContext(), "efficientdet-lite0.tflite", options);
             InputStream input = InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("dogs.jpg")) {
            Bitmap image = BitmapFactory.decodeStream(input);
            assertNotNull(image);
            List<Detection> results = detector.detect(TensorImage.fromBitmap(image));
            boolean found = false;
            for (Detection result : results) {
                if (result.getCategories().get(0).getLabel().equals("dog")) found = true;
                assertTrue(result.getBoundingBox().width() > 0);
                assertTrue(result.getBoundingBox().height() > 0);
            }
            image.recycle();
            assertTrue("The offline model should identify a dog in the reference image", found);
        }
    }

    @Test public void compatibilityCpuDetectsDogRepeatedly() throws Exception {
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getContext();
        java.io.File file=new java.io.File(InstrumentationRegistry.getInstrumentation().getTargetContext().getCacheDir(), "compat-test.tflite");
        try (InputStream in=context.getAssets().open("efficientdet-lite0.tflite"); java.io.FileOutputStream out=new java.io.FileOutputStream(file)) {
            byte[] buffer=new byte[16384]; int count;
            while((count=in.read(buffer))!=-1)out.write(buffer,0,count);
        }
        try(LocalDetector detector=LocalDetector.openCpu(file);InputStream input=context.getAssets().open("dogs.jpg")) {
            Bitmap image=BitmapFactory.decodeStream(input);
            try {
                for(int run=0;run<3;run++) {
                    List<Detection> results=detector.detect(image);
                    boolean found=false;
                    for(Detection result:results) {
                        if(result.getCategories().get(0).getLabel().equals("dog"))found=true;
                        assertTrue(result.getBoundingBox().width()>0);assertTrue(result.getBoundingBox().height()>0);
                        assertTrue(result.getBoundingBox().left>=0);assertTrue(result.getBoundingBox().right<=image.getWidth());
                    }
                    assertTrue("Compatibility interpreter should identify dog on run "+run,found);
                }
                assertFalse(image.isRecycled());
            } finally {image.recycle();}
        } finally {file.delete();}
    }
}
