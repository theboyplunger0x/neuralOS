package org.neuralos.vision;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;

/** Explicit update channel, bounded downloads, integrity and package identity checks. */
final class UpdateStore {
    static final long MAX_SIZE = 128L * 1024 * 1024;
    static final class Release {
        final long versionCode, size;
        final String versionName, sha256, url;
        Release(JSONObject json, URI channel) throws Exception {
            versionCode = json.getLong("version_code");
            versionName = json.getString("version_name");
            size = json.getLong("size");
            sha256 = json.getString("sha256");
            URI apk = channel.resolve(json.getString("url"));
            validateUri(apk);
            if (!channel.getScheme().equals(apk.getScheme()) || !channel.getHost().equals(apk.getHost()) || channel.getPort() != apk.getPort())
                throw new IllegalArgumentException("APK must come from the update channel");
            if (versionCode < 1 || versionName.isEmpty() || versionName.length() > 64 || size < 1 || size > MAX_SIZE || !sha256.matches("[0-9a-f]{64}"))
                throw new IllegalArgumentException("Invalid release");
            url = apk.toString();
        }
    }
    interface Progress { void update(int value); }
    interface Cancelled { boolean get(); }
    private final Context context;
    private final File directory;
    UpdateStore(Context context) { this.context = context; directory = new File(context.getCacheDir(), "updates"); }
    static long version(PackageInfo info) { return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode; }
    String currentName() throws Exception { return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName; }
    long currentVersion() throws Exception { return version(context.getPackageManager().getPackageInfo(context.getPackageName(), 0)); }
    Release check(String address) throws Exception {
        URI channel = new URI(address.trim()); validateUri(channel);
        HttpURLConnection connection = connect(channel.toURL());
        try (InputStream input = connection.getInputStream(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048]; int n;
            while ((n = input.read(buffer)) != -1) {
                if (output.size() + n > 16384) throw new IllegalArgumentException("Invalid channel response");
                output.write(buffer, 0, n);
            }
            Release release = new Release(new JSONObject(output.toString("UTF-8")), channel);
            return release.versionCode > currentVersion() ? release : null;
        } finally { connection.disconnect(); }
    }
    File download(Release release, Progress progress, Cancelled cancelled) throws Exception {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IllegalStateException("Storage unavailable");
        File destination = new File(directory, "update.apk");
        File partial = new File(directory, "update.part");
        HttpURLConnection connection = connect(new URL(release.url));
        try {
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(partial)) {
                byte[] buffer = new byte[65536]; long total = 0; int n, last = -1;
                while ((n = input.read(buffer)) != -1) {
                    if (cancelled.get()) throw new java.util.concurrent.CancellationException();
                    total += n;
                    if (total > release.size) throw new IllegalStateException("Unexpected APK size");
                    output.write(buffer, 0, n);
                    int value = (int) (100 * total / release.size);
                    if (value != last) { progress.update(value); last = value; }
                }
                output.getFD().sync();
            }
            if (cancelled.get()) throw new java.util.concurrent.CancellationException();
            verify(partial, release);
            if (!partial.renameTo(destination)) throw new IllegalStateException("Cannot save update");
            return destination;
        } finally { connection.disconnect(); partial.delete(); }
    }
    void verify(File file, Release release) throws Exception {
        if (file.length() != release.size || !digest(file).equals(release.sha256)) throw new IllegalStateException("APK checksum mismatch");
        PackageManager manager = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo candidate = manager.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        PackageInfo installed = manager.getPackageInfo(context.getPackageName(), flags);
        if (candidate == null || !context.getPackageName().equals(candidate.packageName)
            || version(candidate) != release.versionCode || version(candidate) <= version(installed)
            || !signers(candidate).equals(signers(installed)) || signers(candidate).isEmpty()
            || candidate.applicationInfo == null || candidate.applicationInfo.minSdkVersion > Build.VERSION.SDK_INT)
            throw new IllegalStateException("APK identity or version mismatch");
    }
    private static Set<String> signers(PackageInfo info) {
        Signature[] signatures = Build.VERSION.SDK_INT >= 28
            ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners()) : info.signatures;
        Set<String> result = new HashSet<>();
        if (signatures != null) for (Signature signature : signatures) result.add(signature.toCharsString());
        return result;
    }
    private static void validateUri(URI uri) {
        if (!("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) || uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null)
            throw new IllegalArgumentException("Invalid update address");
    }
    private static HttpURLConnection connect(URL url) throws Exception {
        HttpURLConnection result = (HttpURLConnection) url.openConnection();
        result.setConnectTimeout(10000); result.setReadTimeout(20000); result.setInstanceFollowRedirects(false);
        if (result.getResponseCode() != 200) { result.disconnect(); throw new IllegalStateException("Update channel unavailable"); }
        return result;
    }
    private static String digest(File file) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[65536]; int n;
            while ((n = input.read(buffer)) != -1) hash.update(buffer, 0, n);
        }
        StringBuilder result = new StringBuilder();
        for (byte b : hash.digest()) result.append(String.format(java.util.Locale.US, "%02x", b & 255));
        return result.toString();
    }
}
