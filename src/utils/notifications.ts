import { NativeModules, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const REST_COMPLETE_CHANNEL_ID = 'ironpulse-rest-complete-v3';
const REST_ONGOING_CHANNEL_ID = 'ironpulse-rest-ongoing-v3';
const COMPLETE_NOTIF_ID = 'ironpulse-rest-complete-notif';
const ONGOING_NOTIF_ID = 'ironpulse-rest-ongoing-notif';

type NotifeeModule = typeof import('@notifee/react-native');

let notifeeModCache: NotifeeModule | null | undefined;
let notifeeInitialized = false;
let expoInitialized = false;

function getNotifee(): NotifeeModule | null {
  if (Platform.OS === 'web') return null;
  if (notifeeModCache !== undefined) return notifeeModCache;

  // In Expo Go the native Notifee module is not linked; guard before requiring.
  if (!NativeModules.NotifeeApiModule) {
    notifeeModCache = null;
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    notifeeModCache = require('@notifee/react-native') as NotifeeModule;
    return notifeeModCache;
  } catch {
    notifeeModCache = null;
    return null;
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
          sound: undefined,
          vibration: false,
          badge: false,
          visibility: mod.AndroidVisibility.PUBLIC,
        });

        await notifee.createChannel({
          id: REST_COMPLETE_CHANNEL_ID,
          name: 'Fim do Descanso',
          importance: mod.AndroidImportance.HIGH,
          sound: 'default',
          vibration: true,
          vibrationPattern: [300, 150, 300, 150, 400, 150],
          bypassDnd: true,
          visibility: mod.AndroidVisibility.PUBLIC,
        });
      }
      notifeeInitialized = true;
    }

    const settings = await notifee.requestPermission();
    return settings.authorizationStatus >= mod.AuthorizationStatus.AUTHORIZED;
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
          name: 'Fim do Descanso',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          vibrationPattern: [0, 300, 150, 300, 150, 400],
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
    return ensureNotifeeReady(mod);
  }
  return ensureExpoNotificationsReady();
}

export async function showOngoingRestNotification(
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
    if (!granted) return;

    try {
      await mod.default.displayNotification({
        id: ONGOING_NOTIF_ID,
        title: '⏱ Descanso em andamento',
        body: exerciseName
          ? `${exerciseName} • Toque para voltar ao treino`
          : 'Toque para voltar ao treino',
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
          pressAction: { id: 'default' },
        },
      });
      return;
    } catch {
      // Fall through to expo-notifications fallback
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
      trigger:
        Platform.OS === 'android'
          ? { channelId: REST_ONGOING_CHANNEL_ID }
          : null,
    });
  } catch {
    // Ignore errors
  }
}

export async function dismissOngoingRestNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  const mod = getNotifee();
  if (mod) {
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

export async function cancelRestTimerNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  await dismissOngoingRestNotification();
  const mod = getNotifee();
  if (mod) {
    try {
      await mod.default.cancelNotification(COMPLETE_NOTIF_ID);
    } catch {
      // Ignore
    }
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
  } catch {
    // Ignore
  }
}

export async function scheduleRestTimerNotification(
  seconds: number,
  exerciseName: string,
  endTimeMs?: number
): Promise<void> {
  if (Platform.OS === 'web') return;
  const safeSeconds = Math.max(1, Math.round(seconds));
  const targetMs = endTimeMs ?? Date.now() + safeSeconds * 1000;

  // Cancel any previous completion trigger
  const mod = getNotifee();
  if (mod) {
    try {
      await mod.default.cancelNotification(COMPLETE_NOTIF_ID);
    } catch {
      // Ignore
    }

    const granted = await ensureNotifeeReady(mod);
    if (!granted) return;

    // 1. Live native Android countdown chronometer in the notification shade!
    await showOngoingRestNotification(safeSeconds, targetMs, exerciseName);

    // 2. Exact-second completion alarm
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
        vibrationPattern: [300, 150, 300, 150, 400, 150],
        color: '#84CC16',
        category: mod.AndroidCategory.ALARM,
        pressAction: { id: 'default' },
      },
      ios: {
        sound: 'default',
      },
    };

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
      try {
        await mod.default.createTriggerNotification(completeNotification, {
          type: mod.TriggerType.TIMESTAMP,
          timestamp: targetMs,
          alarmManager: {
            allowWhileIdle: true,
          },
        });
        return;
      } catch {
        // Fall through to expo-notifications
      }
    }
  }

  // Fallback for Expo Go (where Notifee native module is not linked)
  try {
    await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
  } catch {
    // Ignore
  }

  const granted = await ensureExpoNotificationsReady();
  if (!granted) return;

  await showOngoingRestNotification(safeSeconds, targetMs, exerciseName);

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: COMPLETE_NOTIF_ID,
      content: {
        title: 'Descanso finalizado! 💪',
        body: exerciseName
          ? `Hora da próxima série — ${exerciseName}`
          : 'Hora da próxima série!',
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        vibrate: [0, 300, 150, 300, 150, 400],
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(targetMs),
        channelId: Platform.OS === 'android' ? REST_COMPLETE_CHANNEL_ID : undefined,
        delivery: Platform.OS === 'android' ? 'bestEffort' : undefined,
      },
    });
  } catch {
    // Ignore
  }
}
