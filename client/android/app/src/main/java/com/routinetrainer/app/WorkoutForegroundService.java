package com.routinetrainer.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

public class WorkoutForegroundService extends Service {
    public static final String CHANNEL_ID = "jsctrainer_workout_channel";
    public static final int NOTIFICATION_ID = 2001;
    public static final String ACTION_START_OR_UPDATE = "com.routinetrainer.app.ACTION_UPDATE";
    public static final String ACTION_STOP = "com.routinetrainer.app.ACTION_STOP";
    public static final String ACTION_TOGGLE_PAUSE = "com.routinetrainer.app.ACTION_TOGGLE_PAUSE";
    public static final String ACTION_NEXT = "com.routinetrainer.app.ACTION_NEXT";
    public static final String BROADCAST_WORKOUT_ACTION = "com.routinetrainer.app.WORKOUT_ACTION";

    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JSCTrainer::WorkoutWakeLock");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            releaseWakeLock();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_TOGGLE_PAUSE.equals(action) || ACTION_NEXT.equals(action)) {
            Intent broadcast = new Intent(BROADCAST_WORKOUT_ACTION);
            broadcast.setPackage(getPackageName());
            broadcast.putExtra("action", ACTION_TOGGLE_PAUSE.equals(action) ? "toggle_pause" : "next");
            sendBroadcast(broadcast);
            return START_STICKY;
        }

        String routineName = intent.getStringExtra("routineName");
        String exerciseName = intent.getStringExtra("exerciseName");
        String remainingText = intent.getStringExtra("remainingText");
        boolean isPaused = intent.getBooleanExtra("isPaused", false);

        if (!isPaused && wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire(4 * 60 * 60 * 1000L);
        } else if (isPaused) {
            releaseWakeLock();
        }

        Notification notification = buildNotification(
            routineName != null ? routineName : "JSCTrainer",
            exerciseName != null ? exerciseName : "Workout Active",
            remainingText != null ? remainingText : "",
            isPaused
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        return START_STICKY;
    }

    private Notification buildNotification(String routineName, String exerciseName, String remainingText, boolean isPaused) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPending = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent pauseIntent = new Intent(this, WorkoutForegroundService.class);
        pauseIntent.setAction(ACTION_TOGGLE_PAUSE);
        PendingIntent pausePending = PendingIntent.getService(
            this, 1, pauseIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent nextIntent = new Intent(this, WorkoutForegroundService.class);
        nextIntent.setAction(ACTION_NEXT);
        PendingIntent nextPending = PendingIntent.getService(
            this, 2, nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String content = remainingText.isEmpty() ? exerciseName : (remainingText + " · " + exerciseName);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(routineName)
            .setContentText(content)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(contentPending)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(0, isPaused ? "Resume" : "Pause", pausePending)
            .addAction(0, "Next", nextPending)
            .build();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Active Workout Timer",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps your interval workout timer active while screen is locked.");
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

