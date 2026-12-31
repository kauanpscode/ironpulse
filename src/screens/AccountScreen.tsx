import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, Chip } from '../components';
import { useAppContext, useAuth, useTheme } from '../context';
import { analyticsRepository, routineRepository } from '../repositories';
import {
  hasGeminiApiKeyConfigured,
  saveCustomGeminiApiKey,
} from '../services/nutritionAiService';
import { colors, radii, spacing, typography, createThemedStyles } from '../theme';
import { TRAINING_GOALS, type TrainingGoal } from '../types';
import {
  formatShortDate,
  getNotificationDiagnostics,
  scheduleTestRestNotification,
  type NotificationDiagnostics,
} from '../utils';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IP';
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? 'IP').toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

export function AccountScreen(): React.JSX.Element {
  const styles = getStyles();
  const { cloudSync, triggerCloudSync } = useAppContext();
  const { user, updateProfile, changePassword, logout } = useAuth();
  const { themeMode, setThemeMode } = useTheme();

  const [name, setName] = useState(user?.name ?? '');
  const [goal, setGoal] = useState<TrainingGoal>(user?.goal ?? 'Hipertrofia');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [notifDiag, setNotifDiag] = useState<NotificationDiagnostics | null>(null);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [geminiFeedback, setGeminiFeedback] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passFeedback, setPassFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const versionLabel = (() => {
    const rv = Updates.runtimeVersion ?? '1.1.0';
    if (Platform.OS === 'web') return `v${rv} • web`;
    if (__DEV__) return `v${rv} • dev`;
    if (Updates.updateId && !Updates.isEmbeddedLaunch) {
      const shortId = Updates.updateId.slice(0, 8);
      const created = Updates.createdAt
        ? ` (${Updates.createdAt.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
          })} ${Updates.createdAt.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })})`
        : '';
      return `v${rv} • OTA #${shortId}${created}`;
    }
    return `v${rv} • APK base`;
  })();

  const handleCheckUpdate = async (): Promise<void> => {
    if (checkingUpdate || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) {
      return;
    }
    setCheckingUpdate(true);
    setUpdateCheckStatus('Verificando...');
    try {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable) {
        setUpdateCheckStatus('Baixando atualização...');
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        setUpdateCheckStatus('App já está atualizado');
      }
    } catch {
      setUpdateCheckStatus('Sem conexão para verificar');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const [stats, setStats] = useState({
    totalWorkouts: 0,
    currentStreak: 0,
    routinesCount: 0,
  });

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setGoal(user.goal);
    void (async () => {
      const [streak, routines, diag, hasKey] = await Promise.all([
        analyticsRepository.getStreakSummary(),
        routineRepository.listWithDays(),
        getNotificationDiagnostics(),
        hasGeminiApiKeyConfigured(),
      ]);
      setStats({
        totalWorkouts: streak.totalWorkoutsAllTime,
        currentStreak: streak.currentStreak,
        routinesCount: routines.length,
      });
      setNotifDiag(diag);
      setGeminiConfigured(hasKey);
    })();
  }, [user]);

  const handleSaveGeminiKey = async (): Promise<void> => {
    if (geminiKeyInput.trim().length < 15) {
      Alert.alert(
        'Chave inválida',
        'Informe uma chave válida do Google AI Studio (AIza...).'
      );
      return;
    }
    await saveCustomGeminiApiKey(geminiKeyInput.trim());
    setGeminiKeyInput('');
    setGeminiConfigured(true);
    setGeminiFeedback('Chave Google Gemini salva localmente neste aparelho!');
  };

  const handleTestRestNotification = async (): Promise<void> => {
    setNotifFeedback('Agendando teste para 3 segundos...');
    const ok = await scheduleTestRestNotification(3);
    const diag = await getNotificationDiagnostics();
    setNotifDiag(diag);
    setNotifFeedback(
      ok
        ? 'Alarme agendado! Bloqueie a tela ou aguarde 3s para testar som e vibração.'
        : Platform.OS === 'web'
        ? 'Notificações nativas de alarme estão disponíveis no app Android/iOS.'
        : 'Permissão de notificação negada. Ative nas configurações do aparelho.'
    );
  };

  const handleSaveProfile = async (): Promise<void> => {
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      await updateProfile({ name, goal });
      setProfileFeedback('Perfil atualizado com sucesso!');
    } catch (err) {
      Alert.alert(
        'Erro ao atualizar',
        err instanceof Error ? err.message : 'Tente novamente.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (): Promise<void> => {
    setPassFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setPassFeedback({ type: 'err', text: 'As novas senhas não coincidem.' });
      return;
    }

    setSavingPass(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassFeedback({ type: 'ok', text: 'Senha alterada com sucesso!' });
    } catch (err) {
      setPassFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao alterar senha.',
      });
    } finally {
      setSavingPass(false);
    }
  };

  const handleLogout = (): void => {
    if (Platform.OS === 'web') {
      void logout();
      return;
    }
    Alert.alert(
      'Sair da conta',
      'Seus treinos continuam salvos com segurança nesta conta. Deseja sair agora?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: () => void logout(),
        },
      ]
    );
  };

  if (!user) return <View style={styles.safe} />;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.profileHero}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user.name)}</Text>
          </View>
          <Text style={styles.userName}>{user.name}</Text>
          <Text style={styles.userEmail}>{user.email}</Text>
          <View style={styles.badgesRow}>
            <Badge label={user.goal} tone="primary" />
          </View>
          <Text style={styles.sinceText}>
            Membro desde {formatShortDate(user.createdAt)}
          </Text>

          <View style={styles.statsStrip}>
            <View style={styles.statCol}>
              <Text style={styles.statVal}>{stats.totalWorkouts}</Text>
              <Text style={styles.statLbl}>Treinos</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statVal}>{stats.currentStreak}</Text>
              <Text style={styles.statLbl}>Sequência</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statVal}>{stats.routinesCount}</Text>
              <Text style={styles.statLbl}>Fichas</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Aparência</Text>
          <View style={styles.themeRow}>
            <Chip
              label="Modo Escuro"
              selected={themeMode === 'dark'}
              onPress={() => void setThemeMode('dark')}
            />
            <Chip
              label="Modo Claro"
              selected={themeMode === 'light'}
              onPress={() => void setThemeMode('light')}
            />
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.sectionTitle}>Nuvem Neon (PostgreSQL)</Text>
            <Badge
              label={
                cloudSync.state === 'syncing'
                  ? 'Sincronizando...'
                  : cloudSync.state === 'synced'
                  ? 'Sincronizado'
                  : cloudSync.state === 'error'
                  ? 'Erro'
                  : 'Offline'
              }
              tone={
                cloudSync.state === 'synced'
                  ? 'success'
                  : cloudSync.state === 'syncing'
                  ? 'primary'
                  : cloudSync.state === 'error'
                  ? 'danger'
                  : 'neutral'
              }
            />
          </View>
          <Text style={styles.label}>
            Modo Offline-First ativo: tudo funciona sem internet no SQLite local e sincroniza automaticamente com o Neon PostgreSQL quando online.
          </Text>
          <Text style={styles.sinceText}>
            Pendências locais: {cloudSync.pendingCount}
            {cloudSync.lastSyncedAt
              ? ` • Última sync: ${formatShortDate(cloudSync.lastSyncedAt)}`
              : ''}
          </Text>
          {cloudSync.lastError ? (
            <Text style={styles.errText}>{cloudSync.lastError}</Text>
          ) : null}
          <Button
            title="Sincronizar com Neon Agora"
            variant="secondary"
            size="md"
            fullWidth
            loading={cloudSync.state === 'syncing'}
            onPress={() => void triggerCloudSync()}
          />
        </Card>

        <Card style={styles.sectionCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.sectionTitle}>Alarme de Descanso</Text>
            <Badge
              label={
                notifDiag?.permissionGranted
                  ? `Ativo (${notifDiag.engine})`
                  : 'Verificar permissão'
              }
              tone={notifDiag?.permissionGranted ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.label}>
            {notifDiag?.exactAlarmAllowed === false
              ? 'Alarme exato desativado no Android: ative "Alarmes e lembretes" nas configurações do app para disparo no segundo exato.'
              : 'Timer sincronizado pelo relógio do sistema + persistência local + notificação de alta prioridade.'}
          </Text>
          {notifFeedback ? <Text style={styles.okText}>{notifFeedback}</Text> : null}
          <Button
            title="Testar Notificação de Descanso (3s)"
            variant="ghost"
            size="md"
            fullWidth
            onPress={() => void handleTestRestNotification()}
          />
        </Card>

        <Card style={styles.sectionCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.sectionTitle}>IA por Foto (Google Gemini)</Text>
            <Badge
              label={geminiConfigured ? 'Configurada' : 'Pendente'}
              tone={geminiConfigured ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.label}>
            Usada para calcular calorias e proteína pela foto do prato (Gemini Flash). Crie gratuitamente em aistudio.google.com — salva apenas localmente no aparelho.
          </Text>
          <TextInput
            value={geminiKeyInput}
            onChangeText={setGeminiKeyInput}
            placeholder={
              geminiConfigured
                ? 'Cole uma nova chave para substituir...'
                : 'AIzaSy...'
            }
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.input}
          />
          {geminiFeedback ? <Text style={styles.okText}>{geminiFeedback}</Text> : null}
          <Button
            title={geminiConfigured ? 'Atualizar Chave Gemini' : 'Salvar Chave Gemini'}
            variant="secondary"
            size="md"
            fullWidth
            onPress={() => void handleSaveGeminiKey()}
          />
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Editar Perfil</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Nome</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Seu nome"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Objetivo</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {TRAINING_GOALS.map((g) => (
                <Chip
                  key={g}
                  label={g}
                  selected={goal === g}
                  onPress={() => setGoal(g)}
                />
              ))}
            </ScrollView>
          </View>

          {profileFeedback ? (
            <Text style={styles.okText}>{profileFeedback}</Text>
          ) : null}

          <Button
            title="Salvar Alterações"
            size="md"
            fullWidth
            loading={savingProfile}
            onPress={() => void handleSaveProfile()}
          />
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Segurança & Senha</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Senha Atual</Text>
            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Digite sua senha atual"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Nova Senha</Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Mínimo 6 caracteres"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Confirmar Nova Senha</Text>
            <TextInput
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
              placeholder="Repita a nova senha"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          {passFeedback ? (
            <Text
              style={passFeedback.type === 'ok' ? styles.okText : styles.errText}
            >
              {passFeedback.text}
            </Text>
          ) : null}

          <Button
            title="Alterar Senha"
            variant="ghost"
            size="md"
            fullWidth
            loading={savingPass}
            onPress={() => void handleChangePassword()}
          />
        </Card>

        <Button
          title="Sair da Conta"
          variant="danger"
          size="lg"
          fullWidth
          onPress={handleLogout}
          icon={<Ionicons name="log-out-outline" size={20} color={colors.danger} />}
        />

        <Pressable
          onPress={() => void handleCheckUpdate()}
          style={styles.versionFooter}
        >
          <Text style={styles.versionText}>IronPulse {versionLabel}</Text>
          {updateCheckStatus ? (
            <Text style={styles.versionSub}>{updateCheckStatus}</Text>
          ) : null}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const getStyles = createThemedStyles(() => ({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  profileHero: {
    alignItems: 'center',
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryMuted,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.primary,
  },
  userName: {
    ...typography.title,
    fontSize: 21,
  },
  userEmail: {
    ...typography.caption,
    marginTop: 2,
  },
  badgesRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  sinceText: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: spacing.sm,
  },
  statsStrip: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLbl: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    backgroundColor: colors.border,
  },
  sectionCard: {
    gap: spacing.md,
  },
  sectionTitle: {
    ...typography.subtitle,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 15,
  },
  okText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.secondary,
  },
  errText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  versionFooter: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    opacity: 0.55,
  },
  versionText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  versionSub: {
    color: colors.textMuted,
    fontSize: 10,
    marginTop: 2,
  },
  themeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
}));
