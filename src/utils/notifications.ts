import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const REST_COMPLETE_CHANNEL_ID = 'ironpulse-rest-complete-v2';
const REST_ONGOING_CHANNEL_ID = 'ironpulse-rest-ongoing-v2';
const COMPLETE_NOTIF_ID = 'ironpulse-rest-complete-notif';
const ONGOING_NOTIF_ID = 'ironpulse-rest-ongoing-notif';

let initialized = false;
let receivedSub: Notifications.EventSubscription | null = null;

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

export async function ensureNotificationsReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  try {
    if (!initialized) {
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
          name: 'Descanso em Andamento',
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

      if (!receivedSub) {
        receivedSub = Notifications.addNotificationReceivedListener((notification) => {
          if (notification.request.identifier === COMPLETE_NOTIF_ID) {
            void dismissOngoingRestNotification();
          }
        });
      }

      initialized = true;
    }

    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') {
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function showOngoingRestNotification(
  remainingSeconds: number,
  endTimeMs: number,
  exerciseName: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  const granted = await ensureNotificationsReady();
  if (!granted) return;

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: ONGOING_NOTIF_ID,
      content: {
        title: `⏱ Descanso: ${formatCountdown(remainingSeconds)} • Fim às ${formatClockTime(endTimeMs)}`,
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
    // Ignore errors on unsupported environments
  }
}

export async function dismissOngoingRestNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.dismissNotificationAsync(ONGOING_NOTIF_ID);
  } catch {
    // Ignore if already dismissed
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
  try {
    await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
  } catch {
    // Ignore if already fired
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

  try {
    await Notifications.cancelScheduledNotificationAsync(COMPLETE_NOTIF_ID);
  } catch {
    // Ignore
  }

  const granted = await ensureNotificationsReady();
  if (!granted) return;

  // 1. Pin ongoing notification in the notification bar
  await showOngoingRestNotification(safeSeconds, targetMs, exerciseName);

  // 2. Schedule exact completion alert
  const content: Notifications.NotificationContentInput = {
    title: 'Descanso finalizado! 💪',
    body: exerciseName
      ? `Hora da próxima série — ${exerciseName}`
      : 'Hora da próxima série!',
    sound: 'default',
    priority: Notifications.AndroidNotificationPriority.MAX,
    vibrate: [0, 300, 150, 300, 150, 400],
  };

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: COMPLETE_NOTIF_ID,
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(targetMs),
        channelId: Platform.OS === 'android' ? REST_COMPLETE_CHANNEL_ID : undefined,
        delivery: Platform.OS === 'android' ? 'alarmClock' : undefined,
      },
    });
  } catch {
    // Fallback to bestEffort DATE trigger if Android exact-alarm permission is not granted yet
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: COMPLETE_NOTIF_ID,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(targetMs),
          channelId: Platform.OS === 'android' ? REST_COMPLETE_CHANNEL_ID : undefined,
          delivery: Platform.OS === 'android' ? 'bestEffort' : undefined,
        },
      });
    } catch {
      // Ignore scheduling errors
    }
  }
}
