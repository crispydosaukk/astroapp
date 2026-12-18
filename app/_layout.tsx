/**
 * Root layout — port of lib/main.dart + top-level GoRouter routes.
 *  - portrait lock (SystemChrome.setPreferredOrientations)
 *  - theme/accent rehydration (ThemeProvider._loadPreferences)
 *  - global error boundary (ErrorWidget.builder → CustomErrorWidget)
 *  - text scaling disabled inside <Text/> (TextScaler.linear(1.0))
 *  - route transitions: splash fade 280 ms; onboarding/birth-profile fade 320 ms; push routes slide 300 ms
 */
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppErrorBoundary } from '@/components/ErrorBoundary';
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { NeuralAudioHost } from '@/components/NeuralAudioHost';
import { stopAstrologerSpeech } from '@/services/speechService';
import { OverlayHost, SnackbarHost } from '@/components/overlays';
import { PickerHost } from '@/components/pickers';
import { useAuthStore } from '@/features/auth/authStore';
import { push } from '@/navigation/routes';
import {
  configureForegroundNotificationHandler,
  isAstrologerCallNotificationData,
  registerAstrologerPushToken,
  setAstrologerPushSessionActive,
  unregisterPushTokensForPortal,
  useNotificationStore,
} from '@/services/notificationStore';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { fontAssets } from '@/theme/fonts';
import { useLanguageStore } from '@/theme/languageStore';
import { useThemeColors, useThemeStore } from '@/theme/themeStore';

SplashScreen.preventAutoHideAsync().catch(() => {});

const PUSH = { animation: 'slide_from_right' as const, animationDuration: 300 };
const PUSH_ROUTES = [
  'my-kundli-screen', 'match-kundli-screen', 'panchang-screen', 'remedies-screen', 'remedy-detail-screen',
  'horoscope-screen', 'astrologer-detail-screen', 'birth-profiles-screen', 'kundli-reports-screen',
  'match-reports-screen', 'saved-astrologers-screen', 'consultation-history-screen', 'wallet-screen',
  'notifications-screen', 'notification-settings-screen', 'language-screen', 'theme-screen', 'privacy-screen',
  'security-screen', 'help-centre-screen', 'contact-support-screen', 'terms-screen', 'privacy-policy-screen',
  'consultation-screen', 'career-astrology-screen', 'marriage-astrology-screen', 'business-astrology-screen',
  'finance-astrology-screen', 'tarot-screen', 'numerology-screen', 'muhurat-screen', 'spiritual-guidance-screen',
  'astrology-reports-screen', 'astrologer-login-screen', 'astrologer-apply-screen', 'astrologer-dashboard-screen',
];

export default function RootLayout() {
  const [fontsLoaded] = useFonts(fontAssets);
  const hydrated = useThemeStore((s) => s.hydrated);
  const authHydrated = useAuthStore((s) => s.hydrated);
  const loadTheme = useThemeStore((s) => s.load);
  const loadLanguage = useLanguageStore((s) => s.load);
  const loadAuth = useAuthStore((s) => s.load);
  const authUid = useAuthStore((s) => s.user?.uid);
  const authPhone = useAuthStore((s) => s.user?.phone);
  const colors = useThemeColors();

  useEffect(() => {
    stopAstrologerSpeech().catch(() => {});
    loadTheme();
    loadLanguage();
    loadAuth();
    configureForegroundNotificationHandler();
    useNotificationStore.getState().hydrate();
    useAppScreensCmsStore.getState().hydrate();
    useAppScreensCmsStore.getState().fetchConfig();
    if (Platform.OS !== 'web') {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, [loadTheme, loadLanguage, loadAuth]);

  // Register push token & refresh inbox ONLY when signed in; clear everything for Guests
  useEffect(() => {
    const store = useNotificationStore.getState();
    const signedIn = Boolean(authUid || authPhone);
    if (!signedIn) {
      AsyncStorage.getItem('astro_verified_session')
        .then((raw) => {
          let hasAstro = false;
          if (raw) {
            try {
              const p = JSON.parse(raw);
              hasAstro = Boolean(p && (p.id || p.phone));
            } catch {}
          }
          if (!hasAstro) {
            setAstrologerPushSessionActive(false);
            if (Platform.OS !== 'web') {
              unregisterPushTokensForPortal({ portal: 'astrologer' }).catch(() => {});
            }
            store.resetForGuest();
          } else {
            setAstrologerPushSessionActive(true);
            store.fetchNotifications();
          }
        })
        .catch(() => store.resetForGuest());
      return;
    }
    store.fetchNotifications();
    if (Platform.OS !== 'web') {
      store.requestAndRegisterPushToken(true);
    }
    import('@/services/sessionService')
      .then(({ registerOrHeartbeatSession }) => registerOrHeartbeatSession())
      .catch(() => {});
  }, [authUid, authPhone]);

  useEffect(() => {
    const syncAnySessionPushToken = async () => {
      try {
        const astroRaw = await AsyncStorage.getItem('astro_verified_session');
        if (astroRaw) {
          const astro = JSON.parse(astroRaw);
          if (astro && (astro.id || astro.phone)) {
            setAstrologerPushSessionActive(true);
            await registerAstrologerPushToken(
              String(astro.id || `astro_${String(astro.phone || '').replace(/\D/g, '')}`),
              String(astro.phone || ''),
              String(astro.name || 'Astrologer')
            );
            return;
          }
        }
        setAstrologerPushSessionActive(false);
        if (Platform.OS !== 'web') {
          await unregisterPushTokensForPortal({ portal: 'astrologer' });
        }
      } catch {}
    };

    const isSignedInNow = () => {
      const st = useAuthStore.getState();
      return Boolean(st.isAuthenticated && st.user && (st.user.uid || st.user.phone));
    };

    const hasAstroSessionNow = async () => {
      try {
        const raw = await AsyncStorage.getItem('astro_verified_session');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(parsed && (parsed.id || parsed.phone));
      } catch {
        return false;
      }
    };

    syncAnySessionPushToken();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncAnySessionPushToken();
        if (isSignedInNow()) {
          useNotificationStore.getState().fetchNotifications();
          if (Platform.OS !== 'web') {
            useNotificationStore.getState().requestAndRegisterPushToken(false);
          }
          import('@/services/sessionService')
            .then(({ registerOrHeartbeatSession }) => registerOrHeartbeatSession())
            .catch(() => {});
        } else {
          hasAstroSessionNow().then((hasAstro) => {
            if (!hasAstro) useNotificationStore.getState().resetForGuest();
            else useNotificationStore.getState().fetchNotifications();
          });
        }
        useAppScreensCmsStore.getState().fetchConfig(true);
      }
    });

    if (Platform.OS === 'web') {
      return () => appStateSub.remove();
    }

    const handleResponse = async (response: Notifications.NotificationResponse | null | undefined) => {
      if (!useAuthStore.getState().hydrated) {
        await useAuthStore.getState().load();
      }
      const data = response?.notification?.request?.content?.data as Record<string, any> | undefined;
      const notifId = typeof data?.notificationId === 'string' ? data.notificationId : '';
      const actionRoute = typeof data?.actionRoute === 'string' ? data.actionRoute : '';

      let hasAstro = false;
      try {
        const astroRaw = await AsyncStorage.getItem('astro_verified_session');
        if (astroRaw) {
          const parsed = JSON.parse(astroRaw);
          hasAstro = Boolean(parsed && (parsed.id || parsed.phone));
        }
      } catch {}

      if (!isSignedInNow() && !hasAstro) {
        setTimeout(() => push('/sign-in-screen'), 180);
        return;
      }
      if (isAstrologerCallNotificationData(data) && !hasAstro) {
        unregisterPushTokensForPortal({ portal: 'astrologer' }).catch(() => {});
        setTimeout(() => push('/astrologer-login-screen'), 180);
        return;
      }
      if (notifId) {
        useNotificationStore.getState().markAsRead(notifId);
      }
      if (actionRoute && actionRoute.startsWith('/')) {
        const cleanRoute = actionRoute.split('?')[0];
        const queryPart = actionRoute.split('?')[1] || '';
        const paramsMap = new URLSearchParams(queryPart);
        const consultationIdParam = paramsMap.get('consultationId') || (typeof data?.consultationId === 'string' ? data.consultationId : '');
        setTimeout(
          () =>
            push(
              cleanRoute,
              consultationIdParam ? { consultationId: consultationIdParam, tab: 'consultations' } : undefined
            ),
          180
        );
      } else if (hasAstro) {
        setTimeout(() => push('/astrologer-dashboard-screen', { tab: 'consultations' }), 180);
      }
    };

    // Handle cold-start launch when user taps a lock-screen push notification
    Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) handleResponse(last);
      })
      .catch(() => {});

    const recvSub = Notifications.addNotificationReceivedListener(async (notification) => {
      const data = notification?.request?.content?.data as Record<string, any> | undefined;
      const hasAstro = await hasAstroSessionNow();
      if (isAstrologerCallNotificationData(data) && !hasAstro) {
        unregisterPushTokensForPortal({ portal: 'astrologer' }).catch(() => {});
        return;
      }
      if (isSignedInNow() || hasAstro) {
        useNotificationStore.getState().fetchNotifications();
      }
    });

    const respSub = Notifications.addNotificationResponseReceivedListener(handleResponse);

    return () => {
      appStateSub.remove();
      recvSub.remove();
      respSub.remove();
    };
  }, []);

  useEffect(() => {
    if (fontsLoaded && hydrated && authHydrated) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, hydrated, authHydrated]);

  if (!fontsLoaded || !hydrated || !authHydrated) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <StatusBar style={colors.isLight ? 'dark' : 'light'} />
        <AppErrorBoundary>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, ...PUSH }}>
            <Stack.Screen name="index" options={{ animation: 'fade', animationDuration: 280, contentStyle: { backgroundColor: colors.background } }} />
            <Stack.Screen name="splash-screen" options={{ animation: 'fade', animationDuration: 280, contentStyle: { backgroundColor: colors.background } }} />
            <Stack.Screen name="sign-in-screen" options={{ animation: 'fade', animationDuration: 280, contentStyle: { backgroundColor: colors.background } }} />
            <Stack.Screen name="onboarding-screen" options={{ animation: 'fade', animationDuration: 320, contentStyle: { backgroundColor: colors.background } }} />
            <Stack.Screen name="birth-profile-setup-screen" options={{ animation: 'fade', animationDuration: 320, contentStyle: { backgroundColor: colors.background } }} />
            <Stack.Screen name="(tabs)" options={{ animation: 'fade', contentStyle: { backgroundColor: colors.background } }} />
            {PUSH_ROUTES.map((r) => (
              <Stack.Screen
                key={r}
                name={r}
                options={
                  r === 'consultation-screen'
                    ? { ...PUSH, contentStyle: { backgroundColor: '#080D1A' } }
                    : r === 'astrologer-dashboard-screen'
                    ? { ...PUSH, gestureEnabled: false }
                    : PUSH
                }
              />
            ))}
          </Stack>
        </AppErrorBoundary>
        <OverlayHost />
        <AppUpdateModal />
        <PickerHost />
        <SnackbarHost />
        <NeuralAudioHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
