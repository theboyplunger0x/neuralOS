package org.neuralos.vision;

import android.content.Context;
import java.io.*;
import java.net.*;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.*;
import java.util.function.BooleanSupplier;

final class CodeModels {
    interface Progress { void update(long received, long total); }
    static final String SMALL="qwen-coder-0.5b", LARGE="qwen-coder-1.5b";
    private final Context context;
    CodeModels(Context c){context=c;}
    static boolean contains(String id){return SMALL.equals(id)||LARGE.equals(id);}
    String selected(){return context.getSharedPreferences("neural_models",0).getString("code","");}
    void select(String id){if(!installed(id))throw new IllegalArgumentException("Download the model first.");context.getSharedPreferences("neural_models",0).edit().putString("code",id).apply();}
    File file(String id){if(!contains(id))throw new IllegalArgumentException("Unknown model.");return new File(context.getFilesDir(),"models/"+id+".gguf");}
    long size(String id){return SMALL.equals(id)?491400064L:1117320768L;}
    boolean installed(String id){return contains(id)&&file(id).isFile()&&file(id).length()==size(id)&&new File(file(id)+".verified").isFile();}
    void download(String id,BooleanSupplier stopped,Progress progress)throws Exception{
        File target=file(id);target.getParentFile().mkdirs();long expected=size(id);if(target.getParentFile().getUsableSpace()<expected+16000000)throw new IOException("Not enough storage.");
        boolean small=SMALL.equals(id);String scale=small?"0.5":"1.5",commit=small?"ebb2015119c907b064c512bf053e945850b5875f":"f86cb2c1fa58255f8052cc32aeede1b7482d4361";
        String sha=small?"1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32":"cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046";
        String url="https://huggingface.co/Qwen/Qwen2.5-Coder-"+scale+"B-Instruct-GGUF/resolve/"+commit+"/qwen2.5-coder-"+scale+"b-instruct-q4_k_m.gguf";
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();c.setConnectTimeout(15000);c.setReadTimeout(30000);c.setRequestProperty("Accept-Encoding","identity");File part=new File(target+".part");
        try{if(c.getResponseCode()!=200)throw new IOException("Download failed: HTTP "+c.getResponseCode());long received=0,last=0;MessageDigest digest=MessageDigest.getInstance("SHA-256");
            try(InputStream in=c.getInputStream();OutputStream out=Files.newOutputStream(part.toPath())){byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1){if(stopped.getAsBoolean())throw new IOException("Download interrupted.");received+=n;if(received>expected)throw new IOException("Invalid model size.");digest.update(buffer,0,n);out.write(buffer,0,n);long now=android.os.SystemClock.elapsedRealtime();if(now-last>250){progress.update(received,expected);last=now;}}}
            StringBuilder hex=new StringBuilder();for(byte b:digest.digest())hex.append(String.format(Locale.US,"%02x",b&255));if(received!=expected||!sha.equals(hex.toString()))throw new IOException("Model verification failed.");
            Files.deleteIfExists(new File(target+".verified").toPath());Files.move(part.toPath(),target.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);Files.write(new File(target+".verified").toPath(),sha.getBytes(java.nio.charset.StandardCharsets.UTF_8));progress.update(expected,expected);
        }finally{c.disconnect();part.delete();}
    }
}
