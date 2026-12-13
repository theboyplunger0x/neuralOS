package org.neuralos.vision;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.CancellationException;

/** Verified, atomic model installation in app-private storage. */
final class ModelStore {
    static final String HASH = "2e04c53bfeac0ac2a30c057c7e2a777594ce39baaac35a92f74fb1e8c4fc4e0b";
    static final String URL_STRING = "https://storage.googleapis.com/download.tensorflow.org/models/tflite/task_library/object_detection/rpi/lite-model_efficientdet_lite0_detection_metadata_1.tflite";
    static final long SIZE = 4563519;
    interface Progress { void update(int percent); }
    interface Cancelled { boolean get(); }
    private final File file;
    ModelStore(Context context) { file = new File(context.getFilesDir(), "efficientdet-lite0.tflite"); }
    File file() { return file; }
    boolean installed() throws Exception { return file.isFile() && file.length() == SIZE && HASH.equals(digest(file)); }
    void download(Progress progress, Cancelled cancelled) throws Exception {
        File partial = new File(file.getPath() + ".part");
        HttpURLConnection connection = (HttpURLConnection) new URL(URL_STRING).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(15000);
        try {
            if (connection.getResponseCode() != 200) throw new IllegalStateException("Download unavailable");
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(partial)) {
                byte[] buffer = new byte[32768];
                long total = 0;
                int count, last = -1;
                while ((count = input.read(buffer)) != -1) {
                    if (cancelled.get()) throw new CancellationException();
                    total += count;
                    if (total > SIZE) throw new IllegalStateException("Unexpected model size");
                    output.write(buffer, 0, count);
                    int percent = (int) (total * 100 / SIZE);
                    if (percent != last) { progress.update(percent); last = percent; }
                }
                output.getFD().sync();
            }
            if (cancelled.get()) throw new CancellationException();
            if (partial.length() != SIZE || !HASH.equals(digest(partial))) throw new IllegalStateException("Model verification failed");
            if (!partial.renameTo(file)) throw new IllegalStateException("Cannot install model");
        } finally { connection.disconnect(); partial.delete(); }
    }
    private static String digest(File file) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[32768]; int count;
            while ((count = input.read(buffer)) != -1) hash.update(buffer, 0, count);
        }
        StringBuilder hex = new StringBuilder();
        for (byte value : hash.digest()) hex.append(String.format(java.util.Locale.US, "%02x", value & 255));
        return hex.toString();
    }
}
