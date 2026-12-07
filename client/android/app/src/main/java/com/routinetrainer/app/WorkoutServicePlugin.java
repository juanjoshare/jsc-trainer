package com.routinetrainer.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

@CapacitorPlugin(
    name = "WorkoutService",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class WorkoutServicePlugin extends Plugin {
    private BroadcastReceiver actionReceiver;

    @Override
    public void load() {
        actionReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getStringExtra("action");
                if (action != null) {
                    JSObject ret = new JSObject();
                    ret.put("action", action);
                    notifyListeners("workoutAction", ret);
                }
            }
        };
        IntentFilter filter = new IntentFilter(WorkoutForegroundService.BROADCAST_WORKOUT_ACTION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(actionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(actionReceiver, filter);
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (actionReceiver != null) {
            try { getContext().unregisterReceiver(actionReceiver); } catch (Exception ignored) {}
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void startWorkout(PluginCall call) {
        sendServiceIntent(call, WorkoutForegroundService.ACTION_START_OR_UPDATE);
        call.resolve();
    }

    @PluginMethod
    public void updateWorkout(PluginCall call) {
        sendServiceIntent(call, WorkoutForegroundService.ACTION_START_OR_UPDATE);
        call.resolve();
    }

    @PluginMethod
    public void stopWorkout(PluginCall call) {
        Intent intent = new Intent(getContext(), WorkoutForegroundService.class);
        intent.setAction(WorkoutForegroundService.ACTION_STOP);
        getContext().startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissionForAlias("notifications", call, "notificationsCallback");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleLocalReminder(PluginCall call) {
        int id = call.getInt("id", 3001);
        String title = call.getString("title", "JSCTrainer");
        String body = call.getString("body", "Time for your workout!");
        Double triggerDbl = call.getDouble("triggerAtMs");
        long triggerAtMs = triggerDbl != null ? triggerDbl.longValue() : (System.currentTimeMillis() + 60000L);

        AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            Intent i = new Intent(getContext(), ReminderReceiver.class);
            i.putExtra("id", id);
            i.putExtra("title", title);
            i.putExtra("body", body);
            PendingIntent pi = PendingIntent.getBroadcast(
                getContext(), id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
        call.resolve();
    }

    private void sendServiceIntent(PluginCall call, String action) {
        Intent intent = new Intent(getContext(), WorkoutForegroundService.class);
        intent.setAction(action);
        intent.putExtra("routineName", call.getString("routineName", "JSCTrainer"));
        intent.putExtra("exerciseName", call.getString("exerciseName", "Workout"));
        intent.putExtra("remainingText", call.getString("remainingText", ""));
        intent.putExtra("isPaused", call.getBoolean("isPaused", false));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
    }
}
