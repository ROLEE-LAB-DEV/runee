package app.runee.game;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "RuneeGallery")
public class RuneeGalleryPlugin extends Plugin {
    @PluginMethod
    public void saveToGallery(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            JSObject result = new JSObject();
            result.put("supported", false);
            call.resolve(result);
            return;
        }

        String data = call.getString("data");
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType");
        boolean image = "image/png".equals(mimeType) || "image/gif".equals(mimeType);
        boolean video = "video/mp4".equals(mimeType) || "video/webm".equals(mimeType);
        if (data == null || data.isEmpty() || fileName == null || fileName.trim().isEmpty() || !(image || video)) {
            call.reject("갤러리에 저장할 파일 정보가 올바르지 않아요.");
            return;
        }

        Uri collection = image ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        String folder = image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_MOVIES;
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, folder + "/runee");
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);

        ContentResolver resolver = getContext().getContentResolver();
        Uri uri = null;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (bytes.length == 0) throw new IOException("저장할 파일이 비어 있어요.");
            uri = resolver.insert(collection, values);
            if (uri == null) throw new IOException("갤러리에 파일 항목을 만들지 못했어요.");
            try (OutputStream output = resolver.openOutputStream(uri)) {
                if (output == null) throw new IOException("갤러리 파일을 열지 못했어요.");
                // 받은 바이트 그대로 써서 PNG 투명도를 보존한다.
                output.write(bytes);
            }
            ContentValues published = new ContentValues();
            published.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(uri, published, null, null) != 1) {
                throw new IOException("갤러리에 파일을 표시하지 못했어요.");
            }
        } catch (IOException | RuntimeException error) {
            if (uri != null) {
                try {
                    resolver.delete(uri, null, null);
                } catch (RuntimeException cleanupError) {
                    error.addSuppressed(cleanupError);
                }
            }
            call.reject("갤러리에 파일을 저장하지 못했어요.", error);
            return;
        }

        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("uri", uri.toString());
        call.resolve(result);
    }
}
