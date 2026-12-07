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
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.ResultReceiver;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import android.util.SparseArray;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 달리는 동안 화면이 꺼지거나 다른 앱으로 가도 위치를 계속 받는 앞 단계 서비스(foreground service, 위치 종류).
 * 받은 점은 메모리와 기기 안 파일(no_backup/track/current.jsonl)에 이어 쓴다. 앱·서비스 프로세스가 죽었다 다시 살아나면(START_STICKY)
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
    static final String EXTRA_START_RESULT = "startResult";
    static final String EXTRA_KM_VIBRATE = "kmVibrate";
    private static final String PREF_KM_RUN = "kmRun";
    private static final String PREF_LAST_KM = "lastKm";
    static final long WAIT_MS = 3000L;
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
    private static long lastResumeTs = 0;   // 파일에서 읽은 마지막 재개 시각(정지 표시 없이 꺼진 기록을 이을 때 쓴다)
    private static double distanceM = 0;
    private static int lastKm;
    private boolean kmVibrate = true;
    private static double[] lastAccepted = null;
    private static double[] distanceAnchor = null;

    // 위치 방식(2026-11-24 GPS 2차): auto = 안드로이드 12+ 퓨즈드(GPS·와이파이·기지국·센서 합침, 첫 신호가 빠르고 도심에서 덜 튐), 없으면 GPS. gps = GPS만(같은 코스 비교용 시험 스위치)
    static final String PREFS = "runee_track";
    static final String PREF_MODE = "mode";
    private static final long SCREEN_OFF_BATCH_MS = 10000L;   // 화면이 꺼지면 점을 최대 10초까지 묶어 받는다(점 간격은 1초 그대로)
    private static volatile String providerName = "gps";
    private static RuneeTrackService instance;
    private boolean screenOff = false;
    private boolean batching = false;
    private String activeProvider = LocationManager.GPS_PROVIDER;
    private boolean receiverOn = false;
    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent == null ? null : intent.getAction();
            if (Intent.ACTION_SCREEN_OFF.equals(action)) { screenOff = true; reapplyBatching(); }
            else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                screenOff = false;
                flushNow(RuneeTrackService.this::reapplyBatching);
            }
        }
    };

    private LocationManager manager;
    private File file;
    private BufferedWriter writer;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SparseArray<Runnable> pendingFlushes = new SparseArray<>();
    private int nextFlushCode;
    private boolean pauseFlushing;
    private long stoppedAt;
    private final List<Runnable> afterBoundaryFlush = new ArrayList<>();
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

    private static void setMode(Context context, String mode) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PREF_MODE, "gps".equals(mode) ? "gps" : "auto").apply();
    }

    /** 점을 다 받은 뒤 플러그인 스레드를 깨운다. 메인 스레드에서는 기다리지 않는다. */
    static boolean flushAndWait(long timeoutMs) {
        if (Looper.myLooper() == Looper.getMainLooper()) return false;
        CountDownLatch done = new CountDownLatch(1);
        new Handler(Looper.getMainLooper()).post(() -> {
            RuneeTrackService service = instance;
            if (service == null) done.countDown();
            else service.flushNow(done::countDown);
        });
        return await(done, timeoutMs);
    }

    static boolean await(CountDownLatch done, long timeoutMs) {
        if (Looper.myLooper() == Looper.getMainLooper()) return false;
        try {
            return done.await(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    static boolean isRunning() { return running; }
    static boolean isPaused() { return paused; }
    static String lastError() { return error; }
    static String currentId() { return runId; }
    static String currentStartedAt() { return startedAt; }
    static synchronized double currentDistanceM() { return distanceM; }

    private static File legacyTrackFile(Context context) {
        return new File(context.getFilesDir(), "track/current.jsonl");
    }

    /** 옛 위치 원본을 백업과 기기 옮기기에서 빠지는 자리로 한 번 옮긴다. */
    private static synchronized File trackFile(Context context) throws IOException {
        File dir = new File(context.getNoBackupFilesDir(), "track");
        if (!dir.exists()) dir.mkdirs();
        File target = new File(dir, "current.jsonl");
        File old = legacyTrackFile(context);
        if (!old.exists() || (!target.exists() && old.renameTo(target))) return target;
        if (!target.exists()) {
            // 복사가 중간에 끊겨도 옛 원본이 남고, 덜 복사된 파일은 읽히지 않는다.
            File copy = new File(dir, "current.jsonl.moving");
            try {
                Files.copy(old.toPath(), copy.toPath(), StandardCopyOption.REPLACE_EXISTING);
                if (!copy.renameTo(target)) throw new IOException();
            } finally {
                copy.delete();
            }
        }
        old.delete();
        return target;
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

    /** 새 달리기 상태를 비운다. no_backup/track/current.jsonl은 서비스가 시작된 뒤에 지운다. */
    private static synchronized void reset(String id, String iso, long nowMs) {
        POINTS.clear();
        error = null;
        runId = id;
        startedAt = iso;
        startMs = nowMs;
        pausedAccumMs = 0;
        pausedSince = 0;
        paused = false;
        distanceM = 0;
        lastKm = 0;
        lastAccepted = null;
    }

    static void discard(Context context) throws IOException {
        synchronized (RuneeTrackService.class) {
            Files.deleteIfExists(legacyTrackFile(context).toPath());
            Files.deleteIfExists(trackFile(context).toPath());
            POINTS.clear();
            runId = null;
            startedAt = null;
            distanceM = 0;
            lastKm = 0;
            lastAccepted = null;
            context.getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(PREF_KM_RUN).remove(PREF_LAST_KM).apply();
        }
    }

    /** 파일에서 읽은 지난 달리기: { id, startedAt, state: running|paused|ended, points[], pauses[] } */
    static JSONObject readFile(Context context) {
        File f;
        try {
            f = trackFile(context);
        } catch (IOException e) {
            f = legacyTrackFile(context);   // 옮기기를 다시 할 수 있을 때까지 옛 파일에서 복구한다.
        }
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
        long now = System.currentTimeMillis();
        try {
            showForeground();
            file = trackFile(this);
        } catch (RuntimeException | IOException e) {
            return failStart(intent, "start-failed");
        }
        if (action == null) {
            // 시스템이 서비스를 다시 살렸다(START_STICKY): 같은 파일에 이어 쓴다. 이미 끝낸 달리기면 되살리지 않는다.
            JSONObject saved = readFile(this);
            if (saved == null || "ended".equals(saved.optString("state"))) {
                stopSelf();
                return START_NOT_STICKY;
            }
            kmVibrate = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(EXTRA_KM_VIBRATE, true);
            restoreFromFile();
            openWriter();
            if (!paused) {
                startUpdates();
                if ("denied".equals(error) || "start-failed".equals(error)) return failStart(intent, error);
            }
        } else if (ACTION_START.equals(action) || ACTION_CONTINUE.equals(action)) {
            if (pauseFlushing || stoppedAt > 0) {
                afterBoundaryFlush.add(() -> beginRun(intent, now));
            } else if (!beginRun(intent, now)) {
                return START_NOT_STICKY;
            }
        } else if (ACTION_PAUSE.equals(action)) {
            pause(now);
        } else if (ACTION_RESUME.equals(action) && paused) {
            if (pauseFlushing || stoppedAt > 0) afterBoundaryFlush.add(() -> resumeTracking(now));
            else resumeTracking(now);
        } else if (ACTION_STOP.equals(action)) {
            stop(now);
        }
        handler.removeCallbacks(ticker);
        handler.post(ticker);
        return START_STICKY;
    }

    private boolean beginRun(Intent intent, long now) {
        boolean fresh = ACTION_START.equals(intent.getAction());
        // 마지막 묶음을 기다리는 동안 이전 파일에 점이 더 들어왔을 수 있다.
        if (fresh && hasUnresolved(this)) {
            sendStartResult(intent, "unresolved");
            if (!running) stopSelf();
            return false;
        }
        setMode(this, intent.getStringExtra("provider"));
        kmVibrate = intent.getBooleanExtra(EXTRA_KM_VIBRATE, true);
        SharedPreferences.Editor vibrationPrefs = getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putBoolean(EXTRA_KM_VIBRATE, kmVibrate);
        if (fresh) vibrationPrefs.remove(PREF_KM_RUN).remove(PREF_LAST_KM);
        vibrationPrefs.apply();
        Log.i("RuneeTrack", "km enabled=" + kmVibrate + " fresh=" + fresh);
        if (!fresh && running && !paused) {
            // 이미 기록 중이면 화면만 다시 붙인다. 달리던 구간을 끊지 않는다.
            sendStartResult(intent, "started");
            return true;
        }
        error = null;
        if (fresh) reset(intent.getStringExtra("id"), intent.getStringExtra("startedAt"), intent.getLongExtra("requestedAt", now));
        else restoreFromFile();
        startUpdates();
        if ("denied".equals(error) || "start-failed".equals(error)) {
            failStart(intent, error);
            return false;
        }
        if (fresh) {
            closeWriter();
            try {
                Files.deleteIfExists(legacyTrackFile(this).toPath());
                Files.deleteIfExists(file.toPath());
            } catch (IOException e) {
                failStart(intent, "start-failed");
                return false;
            }
            writeLine("{\"type\":\"start\",\"id\":" + JSONObject.quote(runId == null ? "" : runId) + ",\"startedAt\":" + JSONObject.quote(startedAt == null ? "" : startedAt) + ",\"ts\":" + startMs + "}");
            if (writer == null || "failed".equals(error)) {
                failStart(intent, "start-failed");
                return false;
            }
        } else {
            openWriter();
            if (pausedSince == 0) {
                // 정지 표시 없이 앱이 꺼졌다면 마지막 점(재개 뒤 점이 없으면 마지막 재개 시각)부터 쉰 시간으로 남긴다.
                synchronized (RuneeTrackService.class) {
                    long lastPoint = POINTS.isEmpty() ? startMs : (long) POINTS.get(POINTS.size() - 1)[3];
                    pausedSince = Math.max(lastPoint, lastResumeTs);
                }
                writeLine("{\"type\":\"pause\",\"ts\":" + pausedSince + "}");
            }
            recordResume(now);
            if (writer == null || "failed".equals(error)) {   // 이어쓰기 줄을 못 썼다: 성공으로 보내지 않는다(모은 점은 파일에 그대로)
                failStart(intent, "start-failed");
                return false;
            }
            reapplyBatching();
        }
        sendStartResult(intent, "started");
        return true;
    }

    private int failStart(Intent intent, String reason) {
        stopUpdates();
        pauseFlushing = false;
        stoppedAt = 0;
        paused = false;
        afterBoundaryFlush.clear();
        error = reason;
        sendStartResult(intent, reason);
        stopSelf();
        return START_NOT_STICKY;
    }

    @SuppressWarnings("deprecation")   // API 26~32에서도 같은 방식으로 결과를 보낸다.
    private static void sendStartResult(Intent intent, String result) {
        if (intent == null) return;
        ResultReceiver receiver = intent.getParcelableExtra(EXTRA_START_RESULT);
        if (receiver == null) return;
        Bundle data = new Bundle();
        data.putString(EXTRA_START_RESULT, result);
        receiver.send(0, data);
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
        String text = (paused ? "일시 정지 · " : "") + clock(activeMs()) + " · " + String.format(Locale.US, "%.2f km", currentDistanceM() / 1000.0);
        return builder.setContentTitle("runee 달리기 기록").setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_runee).setColor(0xFFFF6A1A).setContentIntent(pending).setOngoing(true)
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

    private long activeMs() {
        if (startMs == 0) return 0;
        long now = stoppedAt > 0 ? stoppedAt : System.currentTimeMillis();
        long paused = pausedAccumMs + (pausedSince > 0 ? now - pausedSince : 0);
        return Math.max(0, now - startMs - paused);
    }

    private void restoreFromFile() {
        JSONObject saved = readFile(this);
        synchronized (RuneeTrackService.class) {
            POINTS.clear();
            distanceM = 0;
            lastKm = 0;
            lastAccepted = null;
            pausedAccumMs = 0;
            pausedSince = 0;
            lastResumeTs = 0;
            paused = false;
            if (saved == null) return;
            runId = saved.optString("id");
            startedAt = saved.optString("startedAt");
            startMs = saved.optLong("startTs");
            try {
                org.json.JSONArray events = saved.getJSONArray("events");
                List<Long> pauseStarts = new ArrayList<>();
                long from = 0;
                for (int i = 0; i < events.length(); i++) {
                    JSONObject e = events.getJSONObject(i);
                    String type = e.optString("type");
                    if (type.equals("pause") || type.equals("end")) {
                        if (from == 0) from = e.optLong("ts");
                    } else if (type.equals("resume")) {
                        lastResumeTs = Math.max(lastResumeTs, e.optLong("ts"));
                        if (from == 0) continue;
                        pauseStarts.add(from);
                        pausedAccumMs += e.optLong("ts") - from;
                        from = 0;
                    }
                }
                if (from > 0) { paused = true; pausedSince = from; }
                org.json.JSONArray points = saved.getJSONArray("points");
                int pauseIndex = 0;
                for (int i = 0; i < points.length(); i++) {
                    JSONObject p = points.getJSONObject(i);
                    double[] row = { p.getDouble("lat"), p.getDouble("lon"), p.optDouble("acc", 999), p.optLong("t"), p.has("ele") ? p.getDouble("ele") : Double.NaN };
                    POINTS.add(row);
                    while (pauseIndex < pauseStarts.size() && row[3] > pauseStarts.get(pauseIndex)) {
                        lastAccepted = null;
                        pauseIndex++;
                    }
                    countDistance(row, false);
                }
                if (pauseIndex < pauseStarts.size()) lastAccepted = null;
            } catch (JSONException ignored) { }
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            // 이전에 울린 경계와, 복구한 점으로 이미 지난 경계를 모두 건너뛴다.
            int remembered = prefs.getString(PREF_KM_RUN, "").equals(runId) ? prefs.getInt(PREF_LAST_KM, 0) : 0;
            lastKm = Math.max(remembered, (int) (distanceM / 1000));
            Log.i("RuneeTrack", "km restore m=" + (int) distanceM + " lastKm=" + lastKm + " enabled=" + kmVibrate);
        }
    }

    private void openWriter() {
        closeWriter();
        try {
            writer = new BufferedWriter(new FileWriter(file, true));
        } catch (IOException e) {
            error = "failed";
        }
    }

    private void closeWriter() {
        try { if (writer != null) writer.close(); } catch (IOException ignored) { }
        writer = null;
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
        if ("gps".equals(mode) || manager == null) return false;
        try { return manager.getAllProviders().contains(LocationManager.FUSED_PROVIDER) && manager.isProviderEnabled(LocationManager.FUSED_PROVIDER); }
        catch (SecurityException e) { throw e; }
        catch (RuntimeException e) { return false; }
    }

    /** 위치 요청을 (다시) 건다. 퓨즈드가 되면 퓨즈드(화면이 꺼졌으면 묶음 전달), 아니면 GPS */
    private void requestUpdates() {
        try { manager.removeUpdates(this); } catch (RuntimeException ignored) { }
        if (Build.VERSION.SDK_INT >= 31 && fusedWanted()) {
            try {
                LocationRequest request = new LocationRequest.Builder(1000L)
                    .setQuality(LocationRequest.QUALITY_HIGH_ACCURACY)
                    .setMinUpdateIntervalMillis(1000L)
                    .setMaxUpdateDelayMillis(screenOff ? SCREEN_OFF_BATCH_MS : 0L)
                    .build();
                manager.requestLocationUpdates(LocationManager.FUSED_PROVIDER, request, getMainExecutor(), this);
                activeProvider = LocationManager.FUSED_PROVIDER;
                providerName = "fused";
                batching = screenOff;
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
        batching = false;
    }

    private void reapplyBatching() {
        if (instance != this || !running || paused || stoppedAt > 0 || manager == null || !LocationManager.FUSED_PROVIDER.equals(activeProvider)
            || batching == screenOff || pendingFlushes.size() > 0) return;
        try { requestUpdates(); } catch (RuntimeException ignored) { }
    }

    /** 요청, 묶음 수신, 완료 처리는 모두 메인 스레드에서 한다. */
    private boolean flushNow(Runnable done) {
        if (!running || manager == null || Build.VERSION.SDK_INT < 31 || !LocationManager.FUSED_PROVIDER.equals(activeProvider)) {
            handler.post(done);
            return false;
        }
        int code = ++nextFlushCode;
        pendingFlushes.put(code, done);
        try {
            manager.requestFlush(LocationManager.FUSED_PROVIDER, this, code);
        } catch (RuntimeException e) {
            pendingFlushes.remove(code);
            handler.post(done);
            return false;
        }
        handler.postDelayed(() -> finishFlush(code), WAIT_MS);
        return true;
    }

    @Override
    public void onFlushComplete(int requestCode) {
        finishFlush(requestCode);
    }

    private void finishFlush(int requestCode) {
        Runnable done = pendingFlushes.get(requestCode);
        if (done == null) return;
        pendingFlushes.remove(requestCode);
        done.run();
        // 같이 요청한 묶음도 다 받은 뒤에만 화면 상태에 맞춰 등록을 바꾼다.
        reapplyBatching();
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
        try {
            manager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            instance = this;
            registerScreen();
            if (manager == null || !manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                error = "gps-off";
            } else if ("gps-off".equals(error) || "denied".equals(error) || "start-failed".equals(error)) {
                error = null;
            }
            if (manager != null) {
                requestUpdates();
                running = true;
            }
        } catch (SecurityException e) {
            error = "denied";
        } catch (RuntimeException e) {
            error = "start-failed";
        }
    }

    private void stopUpdates() {
        if (manager != null) {
            try { manager.removeUpdates(this); } catch (RuntimeException ignored) { }
        }
        running = false;
    }

    private void pause(long now) {
        if (paused || stoppedAt > 0) return;
        paused = true;
        pausedSince = now;
        writeLine("{\"type\":\"pause\",\"ts\":" + pausedSince + "}");
        pauseFlushing = true;
        flushNow(() -> {
            if (!pauseFlushing || pausedSince != now) return;
            pauseFlushing = false;
            if (stoppedAt == 0) finishBoundary(false);
        });
        updateNotification();
    }

    private void stop(long now) {
        // 웹에서 이미 멈춘 요청이다. 대기 중인 이어서·재개는 실패 응답 없이 버린다.
        afterBoundaryFlush.clear();
        if (stoppedAt > 0) return;
        stoppedAt = now;
        // 종료를 먼저 남긴다. 이후에는 종료 시각까지의 점만 받는다.
        // readFile은 종료 줄 뒤에서도 점을 모으고, 웹 복구는 줄 순서 대신 사건 시각을 쓴다.
        writeLine("{\"type\":\"end\",\"ts\":" + now + "}");
        flushNow(() -> {
            if (stoppedAt != now) return;
            pauseFlushing = false;
            stoppedAt = 0;
            finishBoundary(true);
        });
    }

    private void finishBoundary(boolean stopping) {
        // 이어서 요청이 먼저 왔다면 마지막 묶음을 다 쓴 뒤 이어간다.
        if (stopping || afterBoundaryFlush.isEmpty()) stopUpdates();
        if (stopping && afterBoundaryFlush.isEmpty()) {
            paused = false;
            stopSelf();
        }
        List<Runnable> next = new ArrayList<>(afterBoundaryFlush);
        afterBoundaryFlush.clear();
        for (Runnable action : next) action.run();
    }

    private void resumeTracking(long now) {
        if (!paused) return;
        recordResume(now);
        startUpdates();
        reapplyBatching();
        updateNotification();
    }

    private void recordResume(long now) {
        if (pausedSince > 0) pausedAccumMs += now - pausedSince;
        pausedSince = 0;
        paused = false;
        synchronized (RuneeTrackService.class) {
            lastAccepted = null;   // 정지 동안 움직인 거리는 세지 않는다.
        }
        writeLine("{\"type\":\"resume\",\"ts\":" + now + "}");
    }

    private void countDistance(double[] p, boolean live) {
        if (p[2] > 50) return;
        int previousQuarter = (int) (distanceM / 250);
        if (lastAccepted != null) {
            double dt = (p[3] - lastAccepted[3]) / 1000.0;
            if (dt < 0.5) return;
            double move = haversine(lastAccepted[0], lastAccepted[1], p[0], p[1]);
            if (dt <= 30 && move / dt > MAX_SPEED_MS) return;   // 튄 점
            double fromAnchor = haversine(distanceAnchor[0], distanceAnchor[1], p[0], p[1]);
            if (fromAnchor >= 8.0) {   // 제자리 떠돎은 덜 세고 달리기(초당 2~4m)는 2~4초마다 센다. 정확도 값에 묶지 않는다(정확도가 크면 거리가 0이 되던 문제)
                distanceM += fromAnchor;
                distanceAnchor = p;
            }
        } else {
            distanceAnchor = p;
        }
        lastAccepted = p;
        int km = (int) (distanceM / 1000);
        if (live && (int) (distanceM / 250) > previousQuarter) {
            Log.i("RuneeTrack", "km progress m=" + (int) distanceM + " lastKm=" + lastKm + " provider=" + activeProvider);
        }
        if (live && km > lastKm) {
            Log.i("RuneeTrack", "km crossed=" + km + " m=" + (int) distanceM);
            lastKm = km;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(PREF_KM_RUN, runId).putInt(PREF_LAST_KM, lastKm).apply();
            if (kmVibrate && !paused && stoppedAt == 0) vibrateKm(this);
            else Log.i("RuneeTrack", "km skipped: enabled=" + kmVibrate + " paused=" + paused + " stopping=" + (stoppedAt > 0));
        }
    }

    @SuppressWarnings("deprecation")
    static boolean vibrateKm(Context context) {
        try {
            NotificationManager notifications = context.getSystemService(NotificationManager.class);
            int filter = notifications.getCurrentInterruptionFilter();
            if (filter != NotificationManager.INTERRUPTION_FILTER_ALL && filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN) {
                Log.i("RuneeTrack", "km skipped: do not disturb");
                return false;
            }
            Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator == null || !vibrator.hasVibrator()) {
                Log.i("RuneeTrack", "km skipped: no vibrator");
                return false;
            }
            long[] timings = {0, 150, 120, 150};
            Log.i("RuneeTrack", "km vibrate: media");
            if (Build.VERSION.SDK_INT >= 33) {
                vibrator.vibrate(VibrationEffect.createWaveform(timings, -1), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA));
            } else {
                AudioAttributes usage = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build();
                vibrator.vibrate(VibrationEffect.createWaveform(timings, -1), usage);
            }
            return true;
        } catch (RuntimeException e) {
            Log.i("RuneeTrack", "km skipped: " + e.getClass().getSimpleName());
            return false;
        }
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
        long time = location.getTime();
        if (instance != this || !running || (paused && time > pausedSince) || (stoppedAt > 0 && time > stoppedAt)) return;
        double ele = location.hasAltitude() ? location.getAltitude() : Double.NaN;
        double[] row = { location.getLatitude(), location.getLongitude(), location.hasAccuracy() ? location.getAccuracy() : 999, time, ele };
        int index;
        synchronized (RuneeTrackService.class) {
            index = POINTS.size();
            POINTS.add(row);
            countDistance(row, true);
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
        if (running && provider != null && provider.equals(activeProvider)) error = "gps-off";
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(ticker);
        pauseFlushing = false;
        stoppedAt = 0;
        afterBoundaryFlush.clear();
        stopUpdates();
        if (receiverOn) { try { unregisterReceiver(screenReceiver); } catch (RuntimeException ignored) { } receiverOn = false; }
        if (instance == this) instance = null;
        closeWriter();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
