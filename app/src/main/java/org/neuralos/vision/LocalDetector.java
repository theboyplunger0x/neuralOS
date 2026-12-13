package org.neuralos.vision;

import android.graphics.Bitmap;
import android.graphics.RectF;
import android.os.Process;
import org.tensorflow.lite.DataType;
import org.tensorflow.lite.Interpreter;
import org.tensorflow.lite.support.image.TensorImage;
import org.tensorflow.lite.support.label.Category;
import org.tensorflow.lite.task.core.BaseOptions;
import org.tensorflow.lite.task.vision.detector.Detection;
import org.tensorflow.lite.task.vision.detector.ObjectDetector;
import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;


/** Preserve the Task path on 64-bit; avoid its JNI initialization on 32-bit. */
abstract class LocalDetector implements AutoCloseable {
    static String runtime() { return Process.is64Bit() ? "Task Vision 0.4.4" : "LiteRT 1.4.2 CPU compatibility (1 thread, no delegates)"; }
    static LocalDetector open(File file) throws Exception {
        return Process.is64Bit() ? new TaskDetector(file) : openCpu(file);
    }
    static LocalDetector openCpu(File file) throws Exception { return new CpuDetector(file); }
    abstract List<Detection> detect(Bitmap frame);
    @Override public abstract void close();

    private static final class TaskDetector extends LocalDetector {
        private final ObjectDetector detector;
        TaskDetector(File file) throws Exception {
            ObjectDetector.ObjectDetectorOptions options = ObjectDetector.ObjectDetectorOptions.builder()
                .setBaseOptions(BaseOptions.builder().setNumThreads(2).build()).setScoreThreshold(.45f).setMaxResults(6).build();
            detector = ObjectDetector.createFromFileAndOptions(file, options);
        }
        @Override List<Detection> detect(Bitmap frame) { return detector.detect(TensorImage.fromBitmap(frame)); }
        @Override public void close() { detector.close(); }
    }

    /** For the pinned EfficientDet Lite0 UINT8 model only, with verified output order. */
    private static final class CpuDetector extends LocalDetector {
        private final Interpreter interpreter;
        private final ByteBuffer model;
        private final ByteBuffer input;
        private final ByteBuffer[] output = new ByteBuffer[4];
        private final Map<Integer,Object> outputs = new HashMap<>();
        private final List<String> labels = new ArrayList<>();
        private final int width, height, capacity;
        private final int[] pixels;
        CpuDetector(File file) throws Exception {
            try (FileInputStream stream = new FileInputStream(file)) {
                model = stream.getChannel().map(FileChannel.MapMode.READ_ONLY, 0, stream.getChannel().size());
            }
            Interpreter.Options options = new Interpreter.Options().setNumThreads(1).setUseXNNPACK(false).setUseNNAPI(false);
            interpreter = new Interpreter(model, options);
            try {
                interpreter.allocateTensors();
                int[] shape = interpreter.getInputTensor(0).shape();
                if (shape.length != 4 || shape[0]!=1 || shape[3]!=3 || interpreter.getInputTensor(0).dataType()!=DataType.UINT8 || interpreter.getOutputTensorCount()!=4)
                    throw new IllegalArgumentException("Unsupported model input");
                height=shape[1];width=shape[2];
                if(width!=320 || height!=320)throw new IllegalArgumentException("Expected EfficientDet Lite0");
                pixels=new int[width*height];input=ByteBuffer.allocateDirect(width*height*3).order(ByteOrder.nativeOrder());
                for(int i=0;i<4;i++) {
                    if(interpreter.getOutputTensor(i).dataType()!=DataType.FLOAT32)throw new IllegalArgumentException("Unsupported output type");
                    output[i]=ByteBuffer.allocateDirect(interpreter.getOutputTensor(i).numBytes()).order(ByteOrder.nativeOrder());
                    outputs.put(i,output[i]);
                }
                capacity=output[0].capacity()/16;
                if(capacity<1 || output[1].capacity()<capacity*4 || output[2].capacity()<capacity*4 || output[3].capacity()<4)
                    throw new IllegalArgumentException("Unsupported detection outputs");
                Collections.addAll(labels, "person","bicycle","car","motorcycle","airplane","bus","train","truck","boat","traffic light","fire hydrant","???","stop sign","parking meter","bench","bird","cat","dog","horse","sheep","cow","elephant","bear","zebra","giraffe","???","backpack","umbrella","???","???","handbag","tie","suitcase","frisbee","skis","snowboard","sports ball","kite","baseball bat","baseball glove","skateboard","surfboard","tennis racket","bottle","???","wine glass","cup","fork","knife","spoon","bowl","banana","apple","sandwich","orange","broccoli","carrot","hot dog","pizza","donut","cake","chair","couch","potted plant","bed","???","dining table","???","???","toilet","???","tv","laptop","mouse","remote","keyboard","cell phone","microwave","oven","toaster","sink","refrigerator","???","book","clock","vase","scissors","teddy bear","hair drier","toothbrush");
            } catch(Exception | Error error) { interpreter.close();throw error; }
        }
        @Override List<Detection> detect(Bitmap frame) {
            Bitmap small=Bitmap.createScaledBitmap(frame,width,height,true);
            try { small.getPixels(pixels,0,width,0,0,width,height); }
            finally {if(small!=frame)small.recycle();}
            input.rewind();
            for(int pixel:pixels)input.put((byte)(pixel>>16)).put((byte)(pixel>>8)).put((byte)pixel);
            input.rewind();for(ByteBuffer buffer:output)buffer.rewind();
            interpreter.runForMultipleInputsOutputs(new Object[]{input},outputs);
            int count=Math.max(0,Math.min(capacity,(int)output[3].getFloat(0)));
            List<Detection> results=new ArrayList<>();
            for(int i=0;i<count && results.size()<6;i++) {
                float score=output[2].getFloat(i*4);int index=Math.round(output[1].getFloat(i*4));
                if(!Float.isFinite(score)||score<.45f||index<0||index>=labels.size())continue;
                float top=output[0].getFloat(i*16),left=output[0].getFloat(i*16+4),bottom=output[0].getFloat(i*16+8),right=output[0].getFloat(i*16+12);
                if(!Float.isFinite(top)||!Float.isFinite(left)||!Float.isFinite(bottom)||!Float.isFinite(right))continue;
                RectF box=new RectF(clamp(left)*frame.getWidth(),clamp(top)*frame.getHeight(),clamp(right)*frame.getWidth(),clamp(bottom)*frame.getHeight());
                if(box.width()<=0||box.height()<=0)continue;
                results.add(Detection.create(box,Collections.singletonList(Category.create(labels.get(index),"",score,index))));
            }
            return results;
        }
        private float clamp(float v) {return Math.max(0,Math.min(1,v));}
        @Override public void close() {interpreter.close();}
    }
}
