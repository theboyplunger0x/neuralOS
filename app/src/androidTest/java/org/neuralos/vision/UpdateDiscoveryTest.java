package org.neuralos.vision;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

@RunWith(AndroidJUnit4.class)
public class UpdateDiscoveryTest {
 @Test public void registrationDiscoversSameOriginChannel() throws Exception {
  try(ServerSocket server=new ServerSocket(0)) {
   Thread reply=new Thread(()->{
    try(Socket socket=server.accept()) {
     java.io.InputStream in=socket.getInputStream();StringBuilder headers=new StringBuilder();int c;
     while((c=in.read())!=-1){headers.append((char)c);if(headers.toString().endsWith("\r\n\r\n"))break;}
     String body="{\"node_id\":\"test\",\"session_token\":\"secret\",\"orchestrator\":\"Neural\",\"update_channel\":\"/v1/updates/channel.json?token=secret\"}";
     byte[] data=body.getBytes(StandardCharsets.UTF_8);
     socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "+data.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
     socket.getOutputStream().write(data);socket.getOutputStream().flush();
    } catch(Exception e) {throw new RuntimeException(e);}
   });reply.start();
   String base="http://127.0.0.1:"+server.getLocalPort();CoordinatorClient client=new CoordinatorClient(base);
   client.connect("test","Test device");assertEquals(base+"/v1/updates/channel.json?token=secret",client.updateChannel());
   reply.join(3000);
  }
 }
}
