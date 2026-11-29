package app.runee.game;

import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.media.MediaPlayer;
import android.media.SoundPool;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import org.json.JSONException;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "RuneeMusic")
public class RuneeMusicPlugin extends Plugin {
    private static final String EFFECT_PATH = "public/app/assets/sfx";
    private static final int OVERLAP_MS = 1500;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable update = this::refresh;
    private String[] tracks = new String[0];
    private MediaPlayer[] players = new MediaPlayer[0];
    private boolean[] ready = new boolean[0];
    private boolean[] playing = new boolean[0];
    private final AudioManager.AudioPlaybackCallback playback = new AudioManager.AudioPlaybackCallback() {
        @Override
        public void onPlaybackConfigChanged(List<AudioPlaybackConfiguration> configs) {
            refresh();
        }
    };
    private AudioManager audio;
    private SoundPool effects;
    private final Map<String, Integer> effectIds = new HashMap<>();
    private final Set<Integer> loadedEffects = new HashSet<>();
    private boolean requested;
    private boolean foreground = true;
    private boolean disposed;
    private int current;
    private boolean overlapping;
    private long duckUntil;
    private float volume;

    @Override
    public void load() {
        audio = getContext().getSystemService(AudioManager.class);
        audio.registerAudioPlaybackCallback(playback, main);
        main.post(this::loadEffects);
    }

    private void loadEffects() {
        if (disposed) return;
        // GAME keeps effects on the app's media volume without entering the MEDIA check.
        effects = new SoundPool.Builder()
            .setMaxStreams(4)
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
            .build();
        effects.setOnLoadCompleteListener((pool, id, status) -> {
            if (!disposed && status == 0) loadedEffects.add(id);
        });
        try {
            for (String name : getContext().getAssets().list(EFFECT_PATH)) {
                if (!name.endsWith(".wav")) continue;
                try (AssetFileDescriptor file = getContext().getAssets().openFd(EFFECT_PATH + "/" + name)) {
                    effectIds.put(name.substring(0, name.length() - 4), effects.load(file, 1));
                } catch (IOException error) {
                    Log.w("RuneeMusic", "Could not load effect " + name, error);
                }
            }
        } catch (IOException error) {
            Log.w("RuneeMusic", "Could not list effects", error);
        }
    }

    @PluginMethod
    public void playEffect(PluginCall call) {
        main.post(() -> {
            Integer id = effectIds.get(call.getString("kind"));
            if (!disposed && foreground && id != null && loadedEffects.contains(id)) {
                boolean duckMusic = Boolean.TRUE.equals(call.getBoolean("duckMusic"));
                int stream = effects.play(id, 1f, 1f, duckMusic ? 2 : 1, 0, 1f);
                if (stream != 0 && duckMusic && requested) duckMusic();
            }
            call.resolve();
        });
    }

    private boolean externalMedia() {
        // Android's public list already contains only active players.
        for (AudioPlaybackConfiguration config : audio.getActivePlaybackConfigurations()) {
            AudioAttributes attributes = config.getAudioAttributes();
            int usage = attributes.getUsage();
            int content = attributes.getContentType();
            // GAME is our soundtrack and effects. Ignore short, low-latency streams when the
            // platform exposes that flag. Android masks the identity of other audio players.
            if (usage == AudioAttributes.USAGE_MEDIA
                && content != AudioAttributes.CONTENT_TYPE_SONIFICATION
                && (attributes.getFlags() & AudioAttributes.FLAG_LOW_LATENCY) == 0) return true;
        }
        return false;
    }

    @PluginMethod
    public void otherMusicActive(PluginCall call) {
        JSObject result = new JSObject();
        result.put("active", externalMedia());
        call.resolve(result);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        main.post(() -> {
            if (tracks.length == 0) {
                JSArray list = call.getArray("tracks");
                if (list == null || list.length() < 2) { call.reject("Missing music tracks"); return; }
                try {
                    tracks = new String[list.length()];
                    for (int i = 0; i < tracks.length; i++) tracks[i] = list.getString(i);
                } catch (JSONException error) { tracks = new String[0]; call.reject("Invalid music tracks", error); return; }
                players = new MediaPlayer[tracks.length];
                ready = new boolean[tracks.length];
                playing = new boolean[tracks.length];
            }
            requested = Boolean.TRUE.equals(call.getBoolean("active"));
            volume = Math.max(0f, Math.min(1f, call.getFloat("volume", 0f)));
            refresh();
            call.resolve();
        });
    }

    @PluginMethod
    public void duck(PluginCall call) {
        main.post(() -> {
            duckMusic();
            call.resolve();
        });
    }

    private void duckMusic() {
        duckUntil = SystemClock.uptimeMillis() + 500;
        refresh();
    }

    private void prepare(int index) throws IOException {
        MediaPlayer player = new MediaPlayer();
        players[index] = player;
        // MediaPlayer mixes with other playback. The plugin never requests Android audio focus.
        player.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build());
        player.setOnPreparedListener(prepared -> {
            ready[index] = true;
            refresh();
        });
        player.setOnCompletionListener(completed -> {
            playing[index] = false;
            completed.seekTo(0, MediaPlayer.SEEK_CLOSEST);
            if (index == current) {
                current = (current + 1) % tracks.length;
                overlapping = false;
            }
            refresh();
        });
        player.setOnErrorListener((failed, what, extra) -> {
            fail("MediaPlayer: " + what + "/" + extra, null);
            return true;
        });
        try (AssetFileDescriptor file = getContext().getAssets().openFd("public/app/assets/bgm/" + tracks[index])) {
            player.setDataSource(file.getFileDescriptor(), file.getStartOffset(), file.getLength());
        }
        player.prepareAsync();
    }

    private void refresh() {
        main.removeCallbacks(update);
        if (disposed) return;
        try {
            if (!requested || !foreground || externalMedia()) {
                for (int i = 0; i < players.length; i++) {
                    if (playing[i] && players[i].isPlaying()) {
                        players[i].pause();
                        playing[i] = false;
                    }
                }
                return;
            }
            int next = (current + 1) % tracks.length;
            if (players[current] == null) prepare(current);
            if (players[next] == null) prepare(next);
            if (!ready[current] || !ready[next]) return;

            long now = SystemClock.uptimeMillis();
            long duckLeft = duckUntil - now;
            float gain = volume * (duckLeft > 0 ? 0.35f : 1f);
            for (MediaPlayer player : players) if (player != null) player.setVolume(gain, gain);

            MediaPlayer lead = players[current];
            startPlayer(current);
            int untilOverlap = lead.getDuration() - lead.getCurrentPosition() - OVERLAP_MS;
            overlapping |= untilOverlap <= 0;
            if (overlapping) startPlayer(next);

            long delay = overlapping ? Long.MAX_VALUE : Math.max(20, untilOverlap);
            if (duckLeft > 0) delay = Math.min(delay, duckLeft);
            if (delay != Long.MAX_VALUE) main.postDelayed(update, delay);
        } catch (IOException | RuntimeException error) {
            fail("Could not play background music", error);
        }
    }

    private void startPlayer(int index) {
        if (playing[index]) return;
        players[index].start();
        playing[index] = true;
    }

    private void fail(String message, Throwable error) {
        Log.w("RuneeMusic", message, error);
        requested = false;
        releasePlayers();
    }

    private void releasePlayers() {
        main.removeCallbacks(update);
        for (int i = 0; i < players.length; i++) {
            if (players[i] != null) players[i].release();
            players[i] = null;
            ready[i] = false;
            playing[i] = false;
        }
        current = 0;
        overlapping = false;
    }

    @Override
    protected void handleOnPause() {
        foreground = false;
        refresh();
    }

    @Override
    protected void handleOnResume() {
        foreground = true;
        refresh();
    }

    @Override
    protected void handleOnDestroy() {
        disposed = true;
        audio.unregisterAudioPlaybackCallback(playback);
        releasePlayers();
        if (effects != null) effects.release();
    }
}
