package org.neuralos.vision;

import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Small versioned HTTP contract shared with the orchestrator interface. */
final class CoordinatorClient {
    private final String base;
    private String token;
    private String updateChannel;
    String updateChannel() { return updateChannel; }
    CoordinatorClient(String address) throws Exception {
        URI uri = new URI(address.trim());
        String scheme = uri.getScheme();
        if (!("http".equals(scheme) || "https".equals(scheme)) || uri.getHost() == null
                || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                || !(uri.getPath().isEmpty() || uri.getPath().equals("/"))) {
            throw new IllegalArgumentException("Enter an http:// or https:// address");
        }
        base = address.trim().replaceAll("/+$", "");
    }
    String connect(String nodeId) throws Exception { return connect(nodeId, Build.MANUFACTURER + " " + Build.MODEL); }
    String connect(String nodeId, String deviceName) throws Exception {
        JSONObject body = new JSONObject();
        body.put("node_id", nodeId);
        body.put("name", deviceName);
        body.put("capabilities", new JSONArray().put("object_detection"));
        JSONObject response = post("/v1/nodes/register", body);
        if (!nodeId.equals(response.getString("node_id"))) throw new IllegalStateException("Unexpected node response");
        token = response.getString("session_token");
        if (token.isEmpty()) throw new IllegalStateException("Missing session token");
        URI channel = new URI(base + "/").resolve(response.optString("update_channel", "/v1/updates/channel.json"));
        URI origin = new URI(base);
        if (!origin.getScheme().equals(channel.getScheme()) || !origin.getHost().equals(channel.getHost()) || origin.getPort()!=channel.getPort())
            throw new IllegalStateException("Update channel must use the coordinator origin");
        updateChannel = channel.toString();
        return response.getString("orchestrator");
    }
    void heartbeat(String nodeId, boolean observing) throws Exception {
        post("/v1/nodes/heartbeat", new JSONObject().put("node_id", nodeId).put("observing", observing));
    }
    void report(String nodeId, JSONObject report) throws Exception {
        post("/v1/reports", report.put("node_id", nodeId));
    }
    private JSONObject post(String path, JSONObject body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(base + path).openConnection();
        connection.setConnectTimeout(4000);
        connection.setReadTimeout(4000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestMethod("POST");
        connection.setRequestProperty("Content-Type", "application/json");
        if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
        connection.setDoOutput(true);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        connection.setFixedLengthStreamingMode(bytes.length);
        try {
            try (java.io.OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            if (connection.getResponseCode() != 200) throw new IllegalStateException("Orchestrator rejected connection");
            try (InputStream input = connection.getInputStream(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
                byte[] buffer = new byte[2048];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (output.size() + count > 65536) throw new IllegalStateException("Response too large");
                    output.write(buffer, 0, count);
                }
                return new JSONObject(output.toString("UTF-8"));
            }
        } finally { connection.disconnect(); }
    }
}
