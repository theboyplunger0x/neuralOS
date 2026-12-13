package org.neuralos.vision;

import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import org.tensorflow.lite.task.vision.detector.ObjectDetector;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class ConnectionTest {
    @Test public void registerHeartbeatAndReportReachHost() throws Exception {
        // Requires tools/orchestrator.py on the emulator host, bound to port 8787.
        CoordinatorClient client = new CoordinatorClient("http://10.0.2.2:8787");
        String id = "test-" + UUID.randomUUID();
        assertEquals("neuralOS", client.connect(id, "Room camera"));
        client.heartbeat(id, true);
        client.report(id, new JSONObject().put("timestamp_ms", System.currentTimeMillis())
            .put("inference_ms", 1).put("image_width", 640).put("image_height", 480).put("objects", new JSONArray()));
        // A new registration preserves identity and replaces the session token.
        assertEquals("neuralOS", client.connect(id, "Room camera"));
        client.heartbeat(id, false);
    }
    @Test public void cancelledDownloadLeavesNoInstalledModel() throws Exception {
        ModelStore store = new ModelStore(InstrumentationRegistry.getInstrumentation().getTargetContext());
        store.file().delete();
        try {
            store.download(value -> {}, () -> true);
            fail("Cancellation must stop installation");
        } catch (CancellationException expected) {
            assertFalse(store.installed());
            assertFalse(new java.io.File(store.file().getPath() + ".part").exists());
        }
    }
    @Test public void downloadedModelVerifiesAndInitializes() throws Exception {
        ModelStore store = new ModelStore(InstrumentationRegistry.getInstrumentation().getTargetContext());
        final int[] progress = {0};
        store.download(value -> progress[0] = value, () -> false);
        assertEquals(100, progress[0]);
        assertTrue(store.installed());
        try (ObjectDetector detector = ObjectDetector.createFromFile(store.file())) {
            assertNotNull(detector);
        }
    }
}
