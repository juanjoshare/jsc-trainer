import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  createNativeWebViewController,
  shouldUseNativeEmbeddedWebView
} from './nativeWebViewBridge';

const WorkoutService = registerPlugin('WorkoutService');
const EmbeddedWebView = registerPlugin('EmbeddedWebView');

export function isNativeAndroid() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

const nativeWebViewCtrl = createNativeWebViewController({
  isAndroidNative: isNativeAndroid,
  plugin: EmbeddedWebView
});

export { shouldUseNativeEmbeddedWebView };

export function openNativeEmbeddedWebView(options) {
  return nativeWebViewCtrl.open(options);
}

export function updateNativeEmbeddedWebViewHeader(options) {
  return nativeWebViewCtrl.updateWorkoutHeader(options);
}

export function closeNativeEmbeddedWebView() {
  return nativeWebViewCtrl.close();
}

export function addNativeWebViewActionListener(callback) {
  return nativeWebViewCtrl.addActionListener(callback);
}

export async function startNativeWorkoutService({ routineName, exerciseName, remainingText, isPaused = false }) {
  if (!isNativeAndroid()) return false;
  try {
    await WorkoutService.startWorkout({ routineName, exerciseName, remainingText, isPaused });
    return true;
  } catch {
    return false;
  }
}

export async function updateNativeWorkoutService({ routineName, exerciseName, remainingText, isPaused = false }) {
  if (!isNativeAndroid()) return false;
  try {
    await WorkoutService.updateWorkout({ routineName, exerciseName, remainingText, isPaused });
    return true;
  } catch {
    return false;
  }
}

export async function stopNativeWorkoutService() {
  if (!isNativeAndroid()) return false;
  try {
    await WorkoutService.stopWorkout();
    return true;
  } catch {
    return false;
  }
}

export async function addNativeWorkoutActionListener(callback) {
  if (!isNativeAndroid()) return () => {};
  try {
    const handle = await WorkoutService.addListener('workoutAction', (data) => {
      if (data?.action) callback(data.action);
    });
    return () => handle.remove();
  } catch {
    return () => {};
  }
}

export async function requestNativeNotificationPermission() {
  if (!isNativeAndroid()) return;
  try {
    await WorkoutService.requestNotificationPermission();
  } catch {
    // ignore
  }
}

export async function scheduleNativeReminder({ id, title, body, triggerAtMs }) {
  if (!isNativeAndroid()) return false;
  try {
    await WorkoutService.scheduleLocalReminder({ id, title, body, triggerAtMs });
    return true;
  } catch {
    return false;
  }
}

