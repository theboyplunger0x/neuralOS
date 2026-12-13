package org.neuralos.vision;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONObject;
import java.io.File;
import java.io.RandomAccessFile;
import java.net.URI;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class UpdateTest {
    @Test public void newerSignedApkDownloadsAndTamperingIsRejected() throws Exception {
        UpdateStore store = new UpdateStore(InstrumentationRegistry.getInstrumentation().getTargetContext());
        UpdateStore.Release release = store.check("http://10.0.2.2:8788/channel.json");
        assertNotNull(release);
        assertTrue(release.versionCode > store.currentVersion());
        int[] progress = {0};
        File apk = store.download(release, value -> progress[0] = value, () -> false);
        assertEquals(100, progress[0]);
        store.verify(apk, release);
        try (RandomAccessFile output = new RandomAccessFile(apk, "rw")) {
            output.seek(output.length() - 1);
            int value = output.read();
            output.seek(output.length() - 1);
            output.write(value ^ 1);
        }
        try { store.verify(apk, release); fail("Modified APK must be rejected"); }
        catch (IllegalStateException expected) { }
    }
    @Test public void releaseCannotRedirectToAnotherOrigin() throws Exception {
        JSONObject release = new JSONObject().put("version_code", 6).put("version_name", "0.5.1")
            .put("size", 1024).put("sha256", "0000000000000000000000000000000000000000000000000000000000000000").put("url", "https://another.example/update.apk");
        try { new UpdateStore.Release(release, new URI("https://updates.example/channel.json")); fail("Unexpected origin must be rejected"); }
        catch (IllegalArgumentException expected) { }
    }
}
