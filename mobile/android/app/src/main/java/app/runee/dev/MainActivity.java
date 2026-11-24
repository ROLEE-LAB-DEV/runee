package app.runee.dev;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RuneeMusicPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
