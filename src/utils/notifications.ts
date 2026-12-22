import { Alert, NativeModules, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

// Bump channel IDs to v5 so Android recreates fresh channels with sound + vibration + lockscreen visibility
const REST_COMPLETE_CHANNEL_ID = 'ironpulse-rest-alarm-v5';
const REST_ONGOING_CHANNEL_ID = 'ironpulse-rest-ongoing-v5';
export const COMPLETE_NOTIF_ID = 'ironpulse-rest-complete-notif';
export const ONGOING_NOTIF_ID = 'ironpulse-rest-ongoing-notif';

type NotifeeModule = typeof import('@notifee/react-native');

export interface NotificationDiagnostics {
  engine: 'notifee' | 'expo' | 'web';
  permissionGranted: boolean;
  exactAlarmAllowed: boolean | null;
}

let notifeeModCache: NotifeeModule | null | undefined;
let notifeeInitialized = false;
let expoInitialized = false;
let promptedExactAlarm = false;
let foregroundUnsubscribe: (() => void) | null = null;

// Serializes all async OS notification operations and discards stale schedules
let notifQueue: Promise<void> = Promise.resolve();
let scheduleGeneration = 0;
let lastOngoingEndTimeMs: number | null = null;

function enqueueNotifOp(task: () => Promise<void>): Promise<void> {
  const run = notifQueue.then(task, task);
  notifQueue = run.catch(() => {
    // Keep queue alive on individual errors
  });
  return run;
}

export function getNotifee(): NotifeeModule | null {
  if (Platform.OS === 'web') return null;
  if (notifeeModCache !== undefined) return notifeeModCache;

  try {
    const hasLegacyNative = Boolean(NativeModules.NotifeeApiModule);
    const hasTurboProxy = Boolean(
      (globalThis as { __turboModuleProxy?: unknown }).__turboModuleProxy
    );
    if (!hasLegacyNative && !hasTurboProxy) {
      notifeeModCache = null;
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@notifee/react-native') as NotifeeModule;
    if (mod?.default && typeof mod.default.displayNotification === 'function') {
      // In Expo Go without native Notifee linked, getNotificationSettings throws or NativeModules is absent
      if (!hasLegacyNative) {
        notifeeModCache = null;
        return null;
      }
      notifeeModCache = mod;
      return notifeeModCache;
    }
    notifeeModCache = null;
    return null;
  } catch {
    notifeeModCache = null;
    return null;
  }
}

export function registerBackgroundNotificationHandler(): void {
  if (Platform.OS === 'web') return;
  const mod = getNotifee();
  if (!mod) return;

  try {
    mod.default.onBackgroundEvent(async ({ type, detail }) => {
      if (
        type === mod.EventType.DELIVERED &&
        detail.notification?.id === COMPLETE_NOTIF_ID
      ) {
        lastOngoingEndTimeMs = null;
        try {
          await mod.default.cancelDisplayedNotification(ONGOING_NOTIF_ID);
        } catch {
          // Ignore
        }
      }
    });
  } catch {
    // Ignore if unsupported
  }
}

export function registerForegroundNotificationHandler(): () => void {
  if (Platform.OS === 'web') return () => {};
  const mod = getNotifee();
  if (!mod) return () => {};

  if (foregroundUnsubscribe) {
    return foregroundUnsubscribe;
  }

  try {
    foregroundUnsubscribe = mod.default.onForegroundEvent(({ type, detail }) => {
      if (
        type === mod.EventType.DELIVERED &&
        detail.notification?.id === COMPLETE_NOTIF_ID
      ) {
        lastOngoingEndTimeMs = null;
        void mod.default.cancelDisplayedNotification(ONGOING_NOTIF_ID).catch(() => {});
      }
    });
    return () => {
      foregroundUnsubscribe?.();
      foregroundUnsubscribe = null;
    };
  } catch {
    return () => {};
  }
}

function formatClockTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function ensureNotifeeReady(mod: NotifeeModule): Promise<boolean> {
  const notifee = mod.default;
  try {
    if (!notifeeInitialized) {
      if (Platform.OS === 'android') {
        await notifee.createChannel({
          id: REST_ONGOING_CHANNEL_ID,
          name: 'Timer de Descanso (Ao Vivo)',
          importance: mod.AndroidImportance.LOW,
          vibration: false,
          badge: false,
          visibility: mod.AndroidVisibility.PUBLIC,
        });

        await notifee.createChannel({
          id: REST_COMPLETE_CHANNEL_ID,
          name: 'Alarme de Fim de Descanso',
          importance: mod.AndroidImportance.HIGH,
          sound: 'default',
          vibration: true,
          // Notifee Android requires an even number of strictly positive integers
          vibrationPattern: [300, 150, 300, 150, 500, 200],
          bypassDnd: true,
          lights: true,
          visibility: mod.AndroidVisibility.PUBLIC,
        });
      }
      notifeeInitialized = true;
    }

    const settings = await notifee.requestPermission();
    const authorized =
      settings.authorizationStatus >= mod.AuthorizationStatus.AUTHORIZED;

    if (
      authorized &&
      Platform.OS === 'android' &&
      !promptedExactAlarm &&
      settings.android.alarm === mod.AndroidNotificationSetting.DISABLED
    ) {
      promptedExactAlarm = true;
      Alert.alert(
        'Ativar Alarme Exato de Descanso',
        'Para o celular vibrar e notificar no segundo exato mesmo com a tela bloqueada ou fora do app, ative a permissão "Alarmes e lembretes" para o IronPulse.',
        [
          { text: 'Depois', style: 'cancel' },
          {
            text: 'Ativar Agora',
            onPress: () => {
              void notifee.openAlarmPermissionSettings();
            },
          },
        ]
      );
    }

    return authorized;
  } catch {
    return false;
  }
}

async function ensureExpoNotificationsReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (!expoInitialized) {
      Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
          const isOngoing = notification.request.identifier === ONGOING_NOTIF_ID;
          return {
            shouldShowBanner: !isOngoing,
            shouldShowList: true,
            shouldPlaySound: !isOngoing,
            shouldSetBadge: false,
          };
        },
      });

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(REST_ONGOING_CHANNEL_ID, {
          name: 'Timer de Descanso (Ao Vivo)',
          importance: Notifications.AndroidImportance.LOW,
          sound: null,
          enableVibrate: false,
          showBadge: false,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });

        await Notifications.setNotificationChannelAsync(REST_COMPLETE_CHANNEL_ID, {
          name: 'Alarme de Fim de Descanso',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          vibrationPattern: [0, 300, 150, 300, 150, 500],
          enableVibrate: true,
          bypassDnd: true,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
      }

      expoInitialized = true;
    }

    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function ensureNotificationsReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const mod = getNotifee();
  if (mod) {
    const ok = await ensureNotifeeReady(mod);
    if (ok) return true;
  }
  return ensureExpoNotificationsReady();
}

export async function getNotificationDiagnostics(): Promise<NotificationDiagnostics> {
  if (Platform.OS === 'web') {
    return { engine: 'web', permissionGranted: false, exactAlarmAllowed: null };
  }
  const mod = getNotifee();
  if (mod) {
    try {
      const settings = await mod.default.getNotificationSettings();
      const granted =
        settings.authorizationStatus >= mod.AuthorizationStatus.AUTHORIZED;
      const exactAlarmAllowed =
        Platform.OS === 'android'
          ? settings.android.alarm === mod.AndroidNotificationSetting.ENABLED
          : null;
      return { engine: 'notifee', permissionGranted: granted, exactAlarmAllowed };
    } catch {
      // Fall through to expo-notifications check
    }
  }
  try {
    const perm = await Notifications.getPermissionsAsync();
    return {
      engine: 'expo',
      permissionGranted: perm.status === 'granted',
      exactAlarmAllowed: null,
    };
  } catch {
    return { engine: 'expo', permissionGranted: false, exactAlarmAllowed: null };
  }
}

async function displayOngoingNotificationInternal(
  remainingSeconds: number,
  endTimeMs: number,
  exerciseName: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  const safeSeconds = Math.max(1, Math.round(remainingSeconds));
  const remainingMs = Math.max(1000, endTimeMs - Date.now());

  const mod = getNotifee();
  if (mod) {
    const granted = await ensureNotifeeReady(mod);
    if (granted) {
      try {
        await mod.default.displayNotification({
          id: ONGOING_NOTIF_ID,
          title: '⏱ Descanso em andamento',
          body: exerciseName
            ? `${exerciseName} • Fim às ${formatClockTime(endTimeMs)}`
            : `Fim às ${formatClockTime(endTimeMs)} • Toque para voltar`,
          android: {
            channelId: REST_ONGOING_CHANNEL_ID,
            ongoing: true,
            autoCancel: false,
            onlyAlertOnce: true,
            showChronometer: true,
            chronometerDirection: 'down',
            timestamp: endTimeMs,
            timeoutAfter: remainingMs,
            color: '#F97316',
            category: mod.AndroidCategory.PROGRESS,
            visibility: mod.AndroidVisibility.PUBLIC,
            pressAction: { id: 'default' },
          },
        });
        lastOngoingEndTimeMs = endTimeMs;
        return;
      } catch {
        // Fall through to expo-notifications fallback
      }
    }
  }

  const granted = await ensureExpoNotificationsReady();
  if (!granted) return;

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: ONGOING_NOTIF_ID,
      content: {
        title: `⏱ Descanso: ${formatCountdown(safeSeconds)} • Fim às ${formatClockTime(endTimeMs)}`,
        body: exerciseName
          ? `${exerciseName} • Toque para voltar ao treino`
          : 'Toque para voltar ao treino',
        sticky: true,
        autoDismiss: false,
        sound: false,
        priority: Notifications.AndroidNotificationPriority.LOW,
      },
      // Immediate delivery: trigger=null is valid on both Android and iOS
      trigger: null,
    });
    lastOngoingEndTimeMs = endTimeMs;
  } catch {
    // Ignore errors
  }
}

export async function showOngoingRestNotification(
  remainingSeconds: number,
  endTimeMs: number,
  exerciseName: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  // Avoid redundant re-posting on inactive -> background transitions if already showing the same endTime
  if (
    lastOngoingEndTimeMs !== null &&
    Math.abs(lastOngoingEndTimeMs - endTimeMs) < 900
  ) {
    return;
  }
  const gen = scheduleGeneration;
  return enqueueNotifOp(async () => {
    if (gen !== scheduleGeneration) return;
    await displayOngoingNotificationInternal(remainingSeconds, endTimeMs, exerciseName);
  });
}

async function dismissOngoingInternal(): Promise<void> {
  lastOngoingEndTimeMs = null;
  const mod = getNotifee();
  if (mod) {
    try {
      await mod.default.cancelDisplayedNotification(ONGOING_NOTIF_ID);
    } catch {
      // Ignore
    }
    try {
      await mod.default.cancelNotification(ONGOING_NOTIF_ID);
    } catch {
      // Ignore
    }
  }
  try {
    await Notifications.dismissNotificationAsync(ONGOING_NOTIF_ID);
  } catch {
    // Ignore
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(ONGOING_NOTIF_ID);
  } catch {
    // Ignore
  }
}

export async function dismissOngoingRestNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  return enqueueNotifOp(dismissOngoingInternal);
}

export async function cancelRestTimerNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  scheduleGeneration += 1;
  return enqueueNotifOp(async () => {
    await dismissOngoingInternal();
    const mod = getNotifee();
    if (mod) {
      try {
        await mod.default.cancelTriggerNotification(COMPLETE_NOTIF_ID);
        await mod.default.cancelDisplayedNotification(COMPLETE_NOTIF_ID);
        await mod.default.cancelNotification(COMPLETE_NOTIF_ID);
      } catch {
        // Ignore
      }
    }
    try {
      await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
      await Notifications.dismissNotificationAsync(COMPLETE_NOTIF_ID);
    } catch {
      // Ignore
    }
  });
}

export async function scheduleRestTimerNotification(
  seconds: number,
  exerciseName: string,
  endTimeMs?: number
): Promise<void> {
  if (Platform.OS === 'web') return;
  scheduleGeneration += 1;
  const myGen = scheduleGeneration;
  const safeSeconds = Math.max(1, Math.round(seconds));
  const targetMs = Math.max(
    Date.now() + 1000,
    endTimeMs ?? Date.now() + safeSeconds * 1000
  );

  return enqueueNotifOp(async () => {
    if (myGen !== scheduleGeneration) return;

    const mod = getNotifee();
    if (mod) {
      try {
        await mod.default.cancelTriggerNotification(COMPLETE_NOTIF_ID);
        await mod.default.cancelDisplayedNotification(COMPLETE_NOTIF_ID);
      } catch {
        // Ignore
      }

      if (myGen !== scheduleGeneration) return;

      const granted = await ensureNotifeeReady(mod);
      if (granted) {
        if (myGen !== scheduleGeneration) return;

        // 1. Live native Android countdown chronometer in notification shade
        await displayOngoingNotificationInternal(safeSeconds, targetMs, exerciseName);

        if (myGen !== scheduleGeneration) return;

        // 2. High-priority alarm notification (sound + vibration + screen wake)
        const completeNotification = {
          id: COMPLETE_NOTIF_ID,
          title: 'Descanso finalizado! 💪',
          body: exerciseName
            ? `Hora da próxima série — ${exerciseName}`
            : 'Hora da próxima série!',
          android: {
            channelId: REST_COMPLETE_CHANNEL_ID,
            importance: mod.AndroidImportance.HIGH,
            sound: 'default',
            vibrationPattern: [300, 150, 300, 150, 500, 200],
            lightUpScreen: true,
            visibility: mod.AndroidVisibility.PUBLIC,
            color: '#84CC16',
            category: mod.AndroidCategory.ALARM,
            pressAction: { id: 'default' },
          },
          ios: {
            sound: 'default',
          },
        };

        // Attempt 1: Exact AlarmClock (pierces Doze when Alarms & Reminders is allowed)
        try {
          await mod.default.createTriggerNotification(completeNotification, {
            type: mod.TriggerType.TIMESTAMP,
            timestamp: targetMs,
            alarmManager: {
              type: mod.AlarmType.SET_ALARM_CLOCK,
            },
          });
          return;
        } catch {
          // Attempt 2: SET_EXACT_AND_ALLOW_WHILE_IDLE
          try {
            await mod.default.createTriggerNotification(completeNotification, {
              type: mod.TriggerType.TIMESTAMP,
              timestamp: targetMs,
              alarmManager: {
                type: mod.AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE,
              },
            });
            return;
          } catch {
            // Attempt 3: SET_AND_ALLOW_WHILE_IDLE (never needs exact-alarm permission)
            try {
              await mod.default.createTriggerNotification(completeNotification, {
                type: mod.TriggerType.TIMESTAMP,
                timestamp: targetMs,
                alarmManager: {
                  type: mod.AlarmType.SET_AND_ALLOW_WHILE_IDLE,
                },
              });
              return;
            } catch {
              // Fall through to expo-notifications
            }
          }
        }
      }
    }

    if (myGen !== scheduleGeneration) return;

    // Fallback for Expo Go / iOS without Notifee
    try {
      await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
    } catch {
      // Ignore
    }

    const granted = await ensureExpoNotificationsReady();
    if (!granted || myGen !== scheduleGeneration) return;

    await displayOngoingNotificationInternal(safeSeconds, targetMs, exerciseName);
    if (myGen !== scheduleGeneration) return;

    const completeContent: Notifications.NotificationContentInput = {
      title: 'Descanso finalizado! 💪',
      body: exerciseName
        ? `Hora da próxima série — ${exerciseName}`
        : 'Hora da próxima série!',
      sound: 'default',
      priority: Notifications.AndroidNotificationPriority.MAX,
      vibrate: [0, 300, 150, 300, 150, 500],
    };

    if (Platform.OS === 'ios') {
      try {
        await Notifications.scheduleNotificationAsync({
          identifier: COMPLETE_NOTIF_ID,
          content: completeContent,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: Math.max(1, Math.ceil((targetMs - Date.now()) / 1000)),
            repeats: false,
          },
        });
      } catch {
        // Ignore
      }
      return;
    }

    // Android expo-notifications fallback chain
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: COMPLETE_NOTIF_ID,
        content: completeContent,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(targetMs),
          channelId: REST_COMPLETE_CHANNEL_ID,
          delivery: 'alarmClock',
        },
      });
    } catch {
      try {
        await Notifications.scheduleNotificationAsync({
          identifier: COMPLETE_NOTIF_ID,
          content: completeContent,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(targetMs),
            channelId: REST_COMPLETE_CHANNEL_ID,
            delivery: 'bestEffort',
          },
        });
      } catch {
        // Ignore
      }
    }
  });
}

/**
 * Schedules a short 3-second test alarm so the user can verify sound, vibration,
 * and lockscreen delivery on their physical device from AccountScreen.
 */
export async function scheduleTestRestNotification(
  delaySeconds = 3
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const ready = await ensureNotificationsReady();
  if (!ready) return false;
  const targetMs = Date.now() + Math.max(2, delaySeconds) * 1000;
  await scheduleRestTimerNotification(
    Math.max(2, delaySeconds),
    'Teste de Alarme IronPulse',
    targetMs
  );
  return true;
}
