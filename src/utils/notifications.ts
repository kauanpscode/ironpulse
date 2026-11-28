import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const REST_CHANNEL_ID = 'ironpulse-rest-timer';

let scheduledNotificationId: string | null = null;
let initialized = false;

async function ensureNotificationsReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  try {
    if (!initialized) {
      Notifications.setNotificationHandler({
        handleNotification: async () => {
          const inForeground = AppState.currentState === 'active';
          return {
            shouldShowBanner: !inForeground,
            shouldShowList: !inForeground,
            shouldPlaySound: !inForeground,
            shouldSetBadge: false,
          };
        },
      });

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
          name: 'Timer de Descanso',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          vibrationPattern: [0, 250, 150, 250],
          enableVibrate: true,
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

export async function cancelRestTimerNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  const idToCancel = scheduledNotificationId;
  scheduledNotificationId = null;
  if (!idToCancel) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(idToCancel);
  } catch {
    // Ignore cancellation errors if notification already fired
  }
}

export async function scheduleRestTimerNotification(
  seconds: number,
  exerciseName: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  const safeSeconds = Math.max(1, Math.round(seconds));

  await cancelRestTimerNotification();

  const granted = await ensureNotificationsReady();
  if (!granted) return;

  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Descanso finalizado! 💪',
        body: exerciseName
          ? `Hora da próxima série — ${exerciseName}`
          : 'Hora da próxima série!',
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: safeSeconds,
        channelId: Platform.OS === 'android' ? REST_CHANNEL_ID : undefined,
      },
    });
    scheduledNotificationId = id;
  } catch {
    // Ignore scheduling errors on unsupported environments
  }
}
