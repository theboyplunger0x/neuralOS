package org.neuralos.vision;

import java.nio.charset.StandardCharsets;

final class CodeEngine implements AutoCloseable {
    static {System.loadLibrary("pocket_engine");}
    private long handle;
    private boolean canceled;
    void load(String path){long loaded=loadModel(path.getBytes(StandardCharsets.UTF_8));synchronized(this){handle=loaded;if(canceled&&handle!=0)cancelModel(handle);}if(loaded==0)throw new IllegalStateException("Could not load code model.");}
    String generate(String prompt,int limit){long h;synchronized(this){if(canceled)throw new IllegalStateException("Task stopped.");h=handle;}return new String(generateCode(h,prompt.getBytes(StandardCharsets.UTF_8),limit),StandardCharsets.UTF_8).trim();}
    synchronized void cancel(){canceled=true;if(handle!=0)cancelModel(handle);}
    @Override public synchronized void close(){if(handle!=0){freeModel(handle);handle=0;}}
    private static native long loadModel(byte[] path);
    private static native void freeModel(long handle);
    private static native void cancelModel(long handle);
    private static native byte[] generateCode(long handle,byte[] prompt,int limit);
}
