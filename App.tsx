import React from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import {
  ActiveWorkoutProvider,
  AppProvider,
  AuthProvider,
  ThemeProvider,
  useAppContext,
  useAuth,
  useTheme,
} from './src/context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { colors, createThemedStyles, spacing, typography } from './src/theme';

function AuthGate(): React.JSX.Element {
  const styles = getStyles();
  const { isAuthLoading } = useAuth();
  const { themeMode } = useTheme();

  if (isAuthLoading) {
    return (
      <View style={styles.center}>
        <Text style={styles.brand}>IRONPULSE</Text>
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.spinner}
        />
        <Text style={styles.loadingText}>Verificando sessão...</Text>
      </View>
    );
  }

  return (
    <ActiveWorkoutProvider>
      <AppNavigator key={themeMode} />
    </ActiveWorkoutProvider>
  );
}

function RootContent(): React.JSX.Element {
  const styles = getStyles();
  const { isReady, initError } = useAppContext();
  const { isDark } = useTheme();

  if (initError) {
    return (
      <View style={styles.center}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Text style={styles.errorTitle}>Erro ao iniciar banco local</Text>
        <Text style={styles.errorSub}>{initError}</Text>
      </View>
    );
  }

  if (!isReady) {
    return (
      <View style={styles.center}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Image
          source={require('./assets/icon.png')}
          style={styles.bootIcon}
          resizeMode="cover"
        />
        <Text style={styles.brand}>IRONPULSE</Text>
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.spinner}
        />
        <Text style={styles.loadingText}>
          Preparando seus treinos offline...
        </Text>
      </View>
    );
  }

  return (
    <AuthProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AuthGate />
    </AuthProvider>
  );
}

export default function App(): React.JSX.Element {
  const styles = getStyles();
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    Ionicons: require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf'),
  });

  if (!fontsLoaded) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppProvider>
        <ThemeProvider>
          <RootContent />
        </ThemeProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const getStyles = createThemedStyles(() => ({
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  bootIcon: {
    width: 84,
    height: 84,
    borderRadius: 24,
    marginBottom: spacing.md,
  },
  brand: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
    color: colors.primary,
  },
  spinner: {
    marginVertical: spacing.lg,
  },
  loadingText: {
    ...typography.caption,
    textAlign: 'center',
  },
  errorTitle: {
    ...typography.title,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  errorSub: {
    ...typography.caption,
    textAlign: 'center',
  },
}));
