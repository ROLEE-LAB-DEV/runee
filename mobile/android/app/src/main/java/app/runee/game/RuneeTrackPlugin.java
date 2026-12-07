package app.runee.game;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.ResultReceiver;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

/**
 * 웹 화면이 달리기 위치 기록 서비스를 다루는 다리.
 *   start({ id, startedAt }) 새 달리기 · continue() 남은 달리기에 이어서 · pause() · resume() · stop() 끝내기(파일은 남음)
 *   discard() 파일 지우기(저장을 마친 뒤, 또는 버리기) · recover() 남은 달리기 읽기 · drain({ from }) 모인 점 가져오기
 *   batteryStatus() 배터리 최적화 예외 여부 · openBatterySettings() 설정 화면 열기(강제하지 않는다)
 *   notificationStatus() 알림 허용 여부(읽기만)
 */
@CapacitorPlugin(name = "RuneeTrack")
public class RuneeTrackPlugin extends Plugin {
    private static final long START_WAIT_MS = 8000L;   // 이전 종료에서 밀린 점을 다 받은 뒤 시작할 수 있다.

    private boolean locationGranted() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void askNotificationsOnce() {
        // 알림을 보이게 하는 권한(안드로이드 13+): 안 줘도 기록은 되지만 알림(잠금 화면 시간·거리)이 가려진다. 처음에만 묻는다.
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7002);
        }
    }

    private boolean send(String action, PluginCall call) {
        return send(new Intent(getContext(), RuneeTrackService.class).setAction(action), call);
    }

    private boolean send(Intent intent, PluginCall call) {
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            return true;
        } catch (RuntimeException e) {
            if (call != null) call.reject("failed");
            return false;
        }
    }

    private void sendStart(String action, PluginCall call) {
        // Capacitor의 Bridge는 플러그인 메서드를 CapacitorPlugins 스레드에서 실행한다.
        // 메인 스레드에서 호출되면 기다리지 않는다. 서비스와 완료 응답이 메인에서 실행된다.
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        ResultReceiver receiver = new ResultReceiver(new Handler(Looper.getMainLooper())) {
            @Override
            protected void onReceiveResult(int code, Bundle data) {
                result.set(data.getString(RuneeTrackService.EXTRA_START_RESULT));
                done.countDown();
            }
        };
        Intent intent = new Intent(getContext(), RuneeTrackService.class).setAction(action)
            .putExtra(RuneeTrackService.EXTRA_START_RESULT, receiver)
            .putExtra("id", call.getString("id", ""))
            .putExtra("startedAt", call.getString("startedAt", ""))
            .putExtra("requestedAt", System.currentTimeMillis())
            .putExtra("provider", call.getString("provider", "auto"))
            .putExtra(RuneeTrackService.EXTRA_KM_VIBRATE, Boolean.TRUE.equals(call.getBoolean("kmVibrate", true)));
        if (!send(intent, call)) return;
        String status = RuneeTrackService.await(done, START_WAIT_MS) ? result.get() : null;
        if ("start-failed".equals(status) || "denied".equals(status) || "unresolved".equals(status)) call.reject(status);
        else call.resolve();   // 응답이 늦으면 점을 읽을 때 오류를 받는다.
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!locationGranted()) { call.reject("denied"); return; }
        askNotificationsOnce();
        // 확인하지 않은 남은 기록(점이 든 파일)이 있으면 새 시작을 받지 않는다: 화면이 복구·저장·버리기를 정한 뒤에만 시작한다(2026-11-25 코드 검수 2)
        if (RuneeTrackService.hasUnresolved(getContext())) { call.reject("unresolved"); return; }
        sendStart(RuneeTrackService.ACTION_START, call);
    }

    @PluginMethod
    public void continueRun(PluginCall call) {
        if (!locationGranted()) { call.reject("denied"); return; }
        askNotificationsOnce();
        sendStart(RuneeTrackService.ACTION_CONTINUE, call);
    }

    @PluginMethod
    public void testKmVibrate(PluginCall call) {
        JSObject result = new JSObject();
        result.put("requested", RuneeTrackService.vibrateKm(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (send(RuneeTrackService.ACTION_PAUSE, call)) call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        if (send(RuneeTrackService.ACTION_RESUME, call)) call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (RuneeTrackService.isRunning() || RuneeTrackService.isPaused()) {
            if (send(RuneeTrackService.ACTION_STOP, call)) call.resolve();
        } else {
            getContext().stopService(new Intent(getContext(), RuneeTrackService.class));
            call.resolve();
        }
    }

    @PluginMethod
    public void discard(PluginCall call) {
        // id 를 주면 그 달리기의 파일일 때만 지운다(다른 기록을 지우지 않게)
        String wanted = call.getString("id", "");
        if (wanted != null && !wanted.isEmpty() && !RuneeTrackService.fileIdMatches(getContext(), wanted)) { call.resolve(); return; }
        getContext().stopService(new Intent(getContext(), RuneeTrackService.class));
        try {
            RuneeTrackService.discard(getContext());
        } catch (IOException e) {
            call.reject("failed");
            return;
        }
        call.resolve();
    }

    /** 남은 달리기: { exists, id, startedAt, state: running|paused|ended, points[{lat,lon,acc,t,ele}], events[{type,ts}], serviceRunning } */
    @PluginMethod
    public void recover(PluginCall call) {
        JSONObject saved = RuneeTrackService.readFile(getContext());
        JSObject result = new JSObject();
        if (saved == null) {
            result.put("exists", false);
            call.resolve(result);
            return;
        }
        try {
            result.put("exists", true);
            result.put("id", saved.optString("id"));
            result.put("startedAt", saved.optString("startedAt"));
            result.put("startTs", saved.optLong("startTs"));
            result.put("state", saved.optString("state"));
            result.put("points", new JSArray(saved.getJSONArray("points").toString()));
            result.put("events", new JSArray(saved.getJSONArray("events").toString()));
            result.put("serviceRunning", RuneeTrackService.isRunning() || RuneeTrackService.isPaused());
        } catch (Exception e) {
            call.reject("failed");
            return;
        }
        call.resolve(result);
    }

    /** from 번째 이후의 점들: { points: [{ lat, lon, acc, t, ele }], next, running, paused, distanceM, error } */
    @PluginMethod
    public void drain(PluginCall call) {
        int from = call.getInt("from", 0);
        if (Boolean.TRUE.equals(call.getBoolean("flush", false))) {
            RuneeTrackService.flushAndWait(RuneeTrackService.WAIT_MS);
        }
        List<double[]> list = RuneeTrackService.since(from);
        JSArray points = new JSArray();
        for (double[] p : list) {
            JSObject o = new JSObject();
            o.put("lat", p[0]);
            o.put("lon", p[1]);
            o.put("acc", p[2]);
            o.put("t", (long) p[3]);
            if (!Double.isNaN(p[4])) o.put("ele", p[4]);
            points.put(o);
        }
        JSObject result = new JSObject();
        result.put("points", points);
        result.put("next", from + list.size());
        result.put("running", RuneeTrackService.isRunning());
        result.put("paused", RuneeTrackService.isPaused());
        result.put("distanceM", RuneeTrackService.currentDistanceM());
        result.put("provider", RuneeTrackService.currentProvider());
        String error = RuneeTrackService.lastError();
        if (error != null) result.put("error", error);
        call.resolve(result);
    }

    @PluginMethod
    public void batteryStatus(PluginCall call) {
        JSObject result = new JSObject();
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= 23) {
            PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        result.put("ignoring", ignoring);
        result.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase());
        call.resolve(result);
    }

    /** 알림이 보이게 허용돼 있는지(설정 화면의 "권한 안내"가 실제 상태를 보여 주려고 읽는다. 묻거나 바꾸지 않는다) */
    @PluginMethod
    public void notificationStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    /** 배터리 최적화 설정 화면을 연다(예외 목록 화면. 허용을 강제로 요청하지 않는다). 못 열면 앱 정보 화면 */
    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (RuntimeException e) {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (RuntimeException ignored) { }
        }
        call.resolve();
    }
}
