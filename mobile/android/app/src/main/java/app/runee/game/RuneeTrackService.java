package app.runee.game;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 달리는 동안 화면이 꺼지거나 다른 앱으로 가도 위치를 계속 받는 앞 단계 서비스(foreground service, 위치 종류).
 * 받은 점은 메모리와 기기 안 파일(files/track/current.jsonl)에 이어 쓴다. 앱·서비스 프로세스가 죽었다 다시 살아나면(START_STICKY)
 * 같은 파일에 이어 쓴다. 화면(웹뷰)은 drain 으로 점을 가져가고, 다시 열리면 recover 로 남은 달리기를 찾는다.
 * 잠금 화면 알림에는 시간·거리를 보인다(거리는 이 서비스가 스스로 센다). 서버로 보내는 것은 없다.
 *
 * 파일 줄 모양: {"type":"start","id","startedAt","ts"} · {"n":0,"lat","lon","acc","t","ele"} · {"type":"pause","ts"} · {"type":"resume","ts"} · {"type":"end","ts"}
 */
public class RuneeTrackService extends Service implements LocationListener {
    static final String ACTION_START = "app.runee.game.TRACK_START";
    static final String ACTION_CONTINUE = "app.runee.game.TRACK_CONTINUE";   // 같은 파일에 이어서(이어 달리기)
    static final String ACTION_PAUSE = "app.runee.game.TRACK_PAUSE";
    static final String ACTION_RESUME = "app.runee.game.TRACK_RESUME";
    static final String ACTION_STOP = "app.runee.game.TRACK_STOP";
    private static final String CHANNEL = "runee_track";
    private static final int NOTIFICATION_ID = 7001;
    private static final long NOTIFY_EVERY_MS = 5000L;
    private static final double MAX_SPEED_MS = 8.0;

    private static final List<double[]> POINTS = new ArrayList<>();   // [lat, lon, accuracy, timeMs, ele(NaN 가능)]
    private static volatile boolean running = false;
    private static volatile boolean paused = false;
    private static volatile String error = null;
    private static volatile String runId = null;
    private static volatile String startedAt = null;
    private static volatile long startMs = 0;
    private static long pausedAccumMs = 0;
    private static long pausedSince = 0;
    private static double distanceM = 0;
    private static double[] lastAccepted = null;
    private static File file;

    // 위치 방식(2026-11-24 GPS 2차): auto = 안드로이드 12+ 퓨즈드(GPS·와이파이·기지국·센서 합침, 첫 신호가 빠르고 도심에서 덜 튐), 없으면 GPS. gps = GPS만(같은 코스 비교용 시험 스위치)
    static final String PREFS = "runee_track";
    static final String PREF_MODE = "mode";
    private static final long SCREEN_OFF_BATCH_MS = 10000L;   // 화면이 꺼지면 점을 최대 10초까지 묶어 받는다(점 간격은 1초 그대로)
    private static volatile String providerName = "gps";
    private static RuneeTrackService instance;
    private boolean screenOff = false;
    private String activeProvider = LocationManager.GPS_PROVIDER;
    private boolean receiverOn = false;
    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent == null ? null : intent.getAction();
            if (Intent.ACTION_SCREEN_OFF.equals(action)) { screenOff = true; reapplyBatching(); }
            else if (Intent.ACTION_SCREEN_ON.equals(action)) { flushNow(); screenOff = false; reapplyBatching(); }
        }
    };

    private LocationManager manager;
    private BufferedWriter writer;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            updateNotification();
            handler.postDelayed(this, NOTIFY_EVERY_MS);
        }
    };

    // ───── 화면(플러그인)이 읽는 것 ─────
    static synchronized List<double[]> since(int from) {
        int start = Math.max(0, Math.min(from, POINTS.size()));
        return new ArrayList<>(POINTS.subList(start, POINTS.size()));
    }

    static String currentProvider() { return providerName; }

    static void setMode(Context context, String mode) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PREF_MODE, "gps".equals(mode) ? "gps" : "auto").apply();
    }

    /** 밀린 점을 지금 받는다(화면이 켜질 때·정지·종료 때). 묶음 전달이 없는 방식이면 할 일이 없다 */
    static boolean flush() {
        RuneeTrackService s = instance;
        return s != null && s.flushNow();
    }

    static boolean isRunning() { return running; }
    static boolean isPaused() { return paused; }
    static String lastError() { return error; }
    static String currentId() { return runId; }
    static String currentStartedAt() { return startedAt; }
    static double currentDistanceM() { return distanceM; }

    static File trackFile(Context context) {
        File dir = new File(context.getFilesDir(), "track");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "current.jsonl");
    }

    /** 점이 든 남은 기록 파일이 있는가(복구·저장·버리기를 기다리는 기록) */
    static boolean hasUnresolved(Context context) {
        JSONObject saved = readFile(context);
        if (saved == null) return false;
        org.json.JSONArray points = saved.optJSONArray("points");
        return points != null && points.length() > 0;
    }

    static boolean fileIdMatches(Context context, String id) {
        JSONObject saved = readFile(context);
        return saved == null || id.equals(saved.optString("id"));
    }

    /** 새 달리기 상태를 비운다. 이전 파일은 서비스가 실제로 시작된 뒤(ACTION_START)에 지운다(시작에 실패해도 남은 기록을 잃지 않게) */
    static synchronized void reset(Context context, String id, String iso, long nowMs) {
        POINTS.clear();
        error = null;
        runId = id;
        startedAt = iso;
        startMs = nowMs;
        pausedAccumMs = 0;
        pausedSince = 0;
        paused = false;
        distanceM = 0;
        lastAccepted = null;
    }

    static void discard(Context context) {
        File f = trackFile(context);
        if (f.exists()) f.delete();
        synchronized (RuneeTrackService.class) {
            POINTS.clear();
            runId = null;
            startedAt = null;
            distanceM = 0;
            lastAccepted = null;
        }
    }

    /** 파일에서 읽은 지난 달리기: { id, startedAt, state: running|paused|ended, points[], pauses[] } */
    static JSONObject readFile(Context context) {
        File f = trackFile(context);
        if (!f.exists() || f.length() == 0) return null;
        JSONObject result = new JSONObject();
        try (BufferedReader reader = new BufferedReader(new FileReader(f))) {
            org.json.JSONArray points = new org.json.JSONArray();
            org.json.JSONArray events = new org.json.JSONArray();
            String state = "running";
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                JSONObject o;
                try { o = new JSONObject(line); } catch (JSONException e) { continue; }   // 마지막 줄이 쓰다 끊겼으면 건너뛴다
                String type = o.optString("type", "");
                if (type.equals("start")) { result.put("id", o.optString("id")); result.put("startedAt", o.optString("startedAt")); result.put("startTs", o.optLong("ts")); }
                else if (type.equals("pause")) { state = "paused"; events.put(o); }
                else if (type.equals("resume")) { state = "running"; events.put(o); }
                else if (type.equals("end")) { state = "ended"; events.put(o); }
                else if (o.has("lat")) points.put(o);
            }
            if (!result.has("id")) return null;
            result.put("state", state);
            result.put("points", points);
            result.put("events", events);
            return result;
        } catch (IOException | JSONException e) {
            return null;
        }
    }

    // ───── 서비스 ─────
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        file = trackFile(this);
        showForeground();
        if (action == null) {
            // 시스템이 서비스를 다시 살렸다(START_STICKY): 같은 파일에 이어 쓴다. 이미 끝낸 달리기면 되살리지 않는다.
            JSONObject saved = readFile(this);
            if (saved == null || "ended".equals(saved.optString("state"))) {
                stopSelf();
                return START_NOT_STICKY;
            }
            restoreFromFile();
            openWriter();
            if (!paused) startUpdates();
        } else if (ACTION_CONTINUE.equals(action)) {
            restoreFromFile();
            long now = System.currentTimeMillis();
            if (paused || pausedSince > 0) { pausedAccumMs += pausedSince > 0 ? now - pausedSince : 0; }
            pausedSince = 0;
            paused = false;
            openWriter();
            writeLine("{\"type\":\"resume\",\"ts\":" + now + "}");
            startUpdates();
        } else if (ACTION_START.equals(action)) {
            File old = trackFile(this);
            if (old.exists()) old.delete();   // 서비스가 시작된 지금에야 이전(점 없는) 파일을 정리한다
            openWriter();
            long now = startMs > 0 ? startMs : System.currentTimeMillis();
            writeLine("{\"type\":\"start\",\"id\":" + JSONObject.quote(runId == null ? "" : runId) + ",\"startedAt\":" + JSONObject.quote(startedAt == null ? "" : startedAt) + ",\"ts\":" + now + "}");
            startUpdates();
        } else if (ACTION_PAUSE.equals(action)) {
            pause();
        } else if (ACTION_RESUME.equals(action)) {
            resumeTracking();
        } else if (ACTION_STOP.equals(action)) {
            writeLine("{\"type\":\"end\",\"ts\":" + System.currentTimeMillis() + "}");
            stopSelf();
        }
        handler.removeCallbacks(ticker);
        handler.post(ticker);
        return START_STICKY;
    }

    private void showForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "달리기 기록", NotificationManager.IMPORTANCE_LOW);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        String text = (paused ? "일시 정지 · " : "") + clock(activeMs()) + " · " + String.format(Locale.US, "%.2f km", distanceM / 1000.0);
        return builder.setContentTitle("runee 달리기 기록").setContentText(text)
            .setSmallIcon(getApplicationInfo().icon).setContentIntent(pending).setOngoing(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
    }

    private static String clock(long ms) {
        long total = Math.max(0, ms / 1000);
        long h = total / 3600, m = (total / 60) % 60, s = total % 60;
        return h > 0 ? String.format(Locale.US, "%d:%02d:%02d", h, m, s) : String.format(Locale.US, "%02d:%02d", m, s);
    }

    private static long activeMs() {
        if (startMs == 0) return 0;
        long now = System.currentTimeMillis();
        long paused = pausedAccumMs + (pausedSince > 0 ? now - pausedSince : 0);
        return Math.max(0, now - startMs - paused);
    }

    private void restoreFromFile() {
        JSONObject saved = readFile(this);
        synchronized (RuneeTrackService.class) {
            POINTS.clear();
            distanceM = 0;
            lastAccepted = null;
            pausedAccumMs = 0;
            pausedSince = 0;
            paused = false;
            if (saved == null) return;
            runId = saved.optString("id");
            startedAt = saved.optString("startedAt");
            startMs = saved.optLong("startTs");
            try {
                org.json.JSONArray events = saved.getJSONArray("events");
                long from = 0;
                for (int i = 0; i < events.length(); i++) {
                    JSONObject e = events.getJSONObject(i);
                    String type = e.optString("type");
                    if (type.equals("pause")) from = e.optLong("ts");
                    else if (type.equals("resume") && from > 0) { pausedAccumMs += e.optLong("ts") - from; from = 0; }
                }
                if (from > 0) { paused = true; pausedSince = from; }
                org.json.JSONArray points = saved.getJSONArray("points");
                for (int i = 0; i < points.length(); i++) {
                    JSONObject p = points.getJSONObject(i);
                    double[] row = { p.getDouble("lat"), p.getDouble("lon"), p.optDouble("acc", 999), p.optLong("t"), p.has("ele") ? p.getDouble("ele") : Double.NaN };
                    POINTS.add(row);
                    countDistance(row);
                }
            } catch (JSONException ignored) { }
        }
    }

    private void openWriter() {
        try {
            if (writer != null) writer.close();
            writer = new BufferedWriter(new FileWriter(trackFile(this), true));
        } catch (IOException e) {
            error = "failed";
        }
    }

    private void writeLine(String line) {
        try {
            if (writer == null) openWriter();
            if (writer != null) { writer.write(line); writer.newLine(); writer.flush(); }
        } catch (IOException e) {
            error = "failed";
        }
    }

    private boolean fusedWanted() {
        String mode = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(PREF_MODE, "auto");
        if ("gps".equals(mode) || Build.VERSION.SDK_INT < 31 || manager == null) return false;
        try { return manager.getAllProviders().contains(LocationManager.FUSED_PROVIDER) && manager.isProviderEnabled(LocationManager.FUSED_PROVIDER); }
        catch (RuntimeException e) { return false; }
    }

    /** 위치 요청을 (다시) 건다. 퓨즈드가 되면 퓨즈드(화면이 꺼졌으면 묶음 전달), 아니면 GPS */
    private void requestUpdates() {
        try { manager.removeUpdates(this); } catch (RuntimeException ignored) { }
        if (fusedWanted()) {
            try {
                LocationRequest request = new LocationRequest.Builder(1000L)
                    .setQuality(LocationRequest.QUALITY_HIGH_ACCURACY)
                    .setMinUpdateIntervalMillis(1000L)
                    .setMaxUpdateDelayMillis(screenOff ? SCREEN_OFF_BATCH_MS : 0L)
                    .build();
                manager.requestLocationUpdates(LocationManager.FUSED_PROVIDER, request, getMainExecutor(), this);
                activeProvider = LocationManager.FUSED_PROVIDER;
                providerName = "fused";
                return;
            } catch (SecurityException e) {
                throw e;
            } catch (RuntimeException e) {
                // 퓨즈드가 안 되는 폰은 GPS로 돌아간다
            }
        }
        manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper());
        activeProvider = LocationManager.GPS_PROVIDER;
        providerName = "gps";
    }

    private void reapplyBatching() {
        if (!running || paused || manager == null || !LocationManager.FUSED_PROVIDER.equals(activeProvider)) return;
        try { requestUpdates(); } catch (RuntimeException ignored) { }
    }

    boolean flushNow() {
        if (!running || manager == null || Build.VERSION.SDK_INT < 31 || !LocationManager.FUSED_PROVIDER.equals(activeProvider)) return false;
        try { manager.requestFlush(LocationManager.FUSED_PROVIDER, this, 0); return true; } catch (RuntimeException e) { return false; }
    }

    private void registerScreen() {
        if (receiverOn) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        try { registerReceiver(screenReceiver, filter); receiverOn = true; } catch (RuntimeException ignored) { }
    }

    private void startUpdates() {
        if (running) return;
        manager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        instance = this;
        registerScreen();
        try {
            if (manager == null || !manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                error = "gps-off";
            }
            if (manager != null) {
                requestUpdates();
                running = true;
            }
        } catch (SecurityException e) {
            error = "denied";
        } catch (RuntimeException e) {
            error = "failed";
        }
    }

    private void stopUpdates() {
        if (manager != null) {
            flushNow();
            try { manager.removeUpdates(this); } catch (RuntimeException ignored) { }
        }
        running = false;
    }

    private void pause() {
        if (paused) return;
        paused = true;
        pausedSince = System.currentTimeMillis();
        writeLine("{\"type\":\"pause\",\"ts\":" + pausedSince + "}");
        stopUpdates();
        updateNotification();
    }

    private void resumeTracking() {
        if (!paused) return;
        long now = System.currentTimeMillis();
        pausedAccumMs += now - pausedSince;
        pausedSince = 0;
        paused = false;
        lastAccepted = null;   // 정지 동안 움직인 거리는 세지 않는다
        writeLine("{\"type\":\"resume\",\"ts\":" + now + "}");
        startUpdates();
        updateNotification();
    }

    private static void countDistance(double[] p) {
        if (p[2] > 50) return;
        if (lastAccepted != null) {
            double dt = (p[3] - lastAccepted[3]) / 1000.0;
            if (dt < 0.5) return;
            double move = haversine(lastAccepted[0], lastAccepted[1], p[0], p[1]);
            if (dt <= 30 && move / dt > MAX_SPEED_MS) return;   // 튄 점
            if (move >= 3 && dt <= 30) distanceM += move;
            else if (move >= 3) distanceM += move;              // 긴 끊김은 화면 쪽 규칙이 최종이고, 알림용 거리만 이어 센다
        }
        lastAccepted = p;
    }

    private static double haversine(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371008.8, rad = Math.PI / 180;
        double dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    @Override
    public void onLocationChanged(List<Location> locations) {
        for (Location location : locations) onLocationChanged(location);
    }

    @Override
    public void onLocationChanged(Location location) {
        if (paused) return;
        double ele = location.hasAltitude() ? location.getAltitude() : Double.NaN;
        double[] row = { location.getLatitude(), location.getLongitude(), location.hasAccuracy() ? location.getAccuracy() : 999, location.getTime(), ele };
        int index;
        synchronized (RuneeTrackService.class) {
            index = POINTS.size();
            POINTS.add(row);
            countDistance(row);
        }
        StringBuilder line = new StringBuilder();
        line.append("{\"n\":").append(index).append(",\"lat\":").append(row[0]).append(",\"lon\":").append(row[1])
            .append(",\"acc\":").append(row[2]).append(",\"t\":").append((long) row[3]);
        if (!Double.isNaN(ele)) line.append(",\"ele\":").append(ele);
        line.append("}");
        writeLine(line.toString());
    }

    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {
        if ("gps-off".equals(error) && provider != null && provider.equals(activeProvider)) error = null;
    }

    @Override
    public void onProviderDisabled(String provider) {
        if (provider != null && provider.equals(activeProvider)) error = "gps-off";
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(ticker);
        stopUpdates();
        if (receiverOn) { try { unregisterReceiver(screenReceiver); } catch (RuntimeException ignored) { } receiverOn = false; }
        if (instance == this) instance = null;
        try { if (writer != null) writer.close(); } catch (IOException ignored) { }
        writer = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
