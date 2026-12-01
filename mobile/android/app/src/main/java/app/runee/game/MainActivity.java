package app.runee.game;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RuneeMusicPlugin.class);
        registerPlugin(RuneeTrackPlugin.class);
        registerPlugin(RuneeGalleryPlugin.class);
        super.onCreate(savedInstanceState);
        // 앱이 화면에 떠 있는 동안에는 화면이 저절로 꺼지거나 잠기지 않게 한다(2026-11-29 사용자 요청).
        // 다른 앱으로 가거나 전원 단추를 누르면 평소대로 꺼진다. 권한은 필요 없다.
        // 아이폰 쪽은 감쌀 때 같은 동작(UIApplication.isIdleTimerDisabled)을 맞춘다.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // 뒤로 가기: 앱 안에서 갈 앞 화면(탭 이동·아래 창)이 있으면 웹뷰가 먼저 뒤로 가고, 없을 때만 앱을 끝낸다.
        // (@capacitor/app 플러그인이 없어서 기본은 늘 앱이 끝났다. 2026-11-24 폰 점검)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }
}
