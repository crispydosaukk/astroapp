import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { API_ENDPOINTS } from '@/config/api';
import { useAuthStore } from '@/features/auth/authStore';

export type NotificationCategory = string;

export interface DynamicNotificationCategoryMeta {
  id: string;
  label: string;
  emoji: string;
  color: string;
  description?: string;
  active?: boolean;
  defaultEnabled?: boolean;
}

export interface AppNotificationSettingsScreenConfig {
  inboxScreenTitle: string;
  settingsScreenTitle: string;
  statusActiveTitle: string;
  statusActiveSubtitle: string;
  statusGrantedFallbackSubtitle: string;
  statusOffTitle: string;
  statusOffSubtitle: string;
  masterSectionHeading: string;
  masterToggleTitle: string;
  masterToggleSubtitle: string;
  categoriesSectionHeading: string;
  deliverySectionHeading: string;
  soundTitle: string;
  soundSubtitle: string;
  defaultSoundEnabled: boolean;
  vibrationTitle: string;
  vibrationSubtitle: string;
  defaultVibrationEnabled: boolean;
  quietHoursTitle: string;
  quietHoursSubtitle: string;
  defaultQuietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  showTestButtons: boolean;
  instantTestButtonLabel: string;
  lockScreenTestButtonLabel: string;
  enablePushBannerTitle: string;
  enablePushBannerSubtitle: string;
  emptyAllTitle: string;
  emptyAllSubtitle: string;
  emptyUnreadTitle: string;
  emptyUnreadSubtitle: string;
}

export const DEFAULT_NOTIFICATION_SETTINGS_SCREEN: AppNotificationSettingsScreenConfig = {
  inboxScreenTitle: 'Notifications',
  settingsScreenTitle: 'Notification Settings',
  statusActiveTitle: 'Push Notifications Active',
  statusActiveSubtitle: 'Device registered for live AstroParihar push & in-app alerts.',
  statusGrantedFallbackSubtitle: 'Permission granted. Alerts will appear live on this device.',
  statusOffTitle: 'Push Notifications Off',
  statusOffSubtitle: 'Allow notifications to receive auspicious timings & astrologer alerts.',
  masterSectionHeading: 'Master Control',
  masterToggleTitle: 'All Notifications',
  masterToggleSubtitle: 'Pause or resume all AstroParihar alerts',
  categoriesSectionHeading: 'Astrological Alerts & Categories',
  deliverySectionHeading: 'Delivery Preferences',
  soundTitle: 'Notification Sound',
  soundSubtitle: 'Play alert tone when notifications arrive',
  defaultSoundEnabled: true,
  vibrationTitle: 'Vibration',
  vibrationSubtitle: 'Vibrate device on incoming alerts',
  defaultVibrationEnabled: true,
  quietHoursTitle: 'Quiet Hours (10:00 PM – 7:00 AM)',
  quietHoursSubtitle: 'Silence non-urgent alerts during night rest',
  defaultQuietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  showTestButtons: true,
  instantTestButtonLabel: 'Send Instant Test Banner',
  lockScreenTestButtonLabel: 'Test Lock-Screen Push (Arrives in 5s — Lock Phone)',
  enablePushBannerTitle: 'Enable Live Push Alerts',
  enablePushBannerSubtitle:
    'Receive daily horoscope, auspicious Muhurat & live consultation reminders.',
  emptyAllTitle: 'No Notifications Yet',
  emptyAllSubtitle:
    'Daily horoscopes, Panchang timings, consultation alerts, and special offers from AstroParihar will appear here.',
  emptyUnreadTitle: 'You are all caught up!',
  emptyUnreadSubtitle: 'All your cosmic updates and reminders have been read.',
};

export const DEFAULT_NOTIFICATION_CATEGORIES: DynamicNotificationCategoryMeta[] = [
  {
    id: 'horoscope',
    label: 'Daily Horoscope',
    emoji: '✨',
    color: '#9370DB',
    description: 'Morning Rashi forecasts & planetary transits',
    active: true,
    defaultEnabled: true,
  },
  {
    id: 'panchang',
    label: 'Panchang & Muhurat',
    emoji: '🪔',
    color: '#E69F00',
    description: 'Daily Tithi, Abhijit Muhurat & Rahu Kaal',
    active: true,
    defaultEnabled: true,
  },
  {
    id: 'consultation',
    label: 'Consultations & Chat',
    emoji: '📞',
    color: '#4FC3F7',
    description: 'Astrologer availability, call & chat reminders',
    active: true,
    defaultEnabled: true,
  },
  {
    id: 'offers',
    label: 'Offers & Wallet Updates',
    emoji: '🎁',
    color: '#2D9E6B',
    description: 'Recharge bonuses, festive discounts & receipts',
    active: true,
    defaultEnabled: true,
  },
  {
    id: 'remedies',
    label: 'Vedic Remedies & Reports',
    emoji: '🕉️',
    color: '#E86A58',
    description: 'Ashta Parihar reminders & Kundli PDF updates',
    active: true,
    defaultEnabled: true,
  },
  {
    id: 'system',
    label: 'Account & Security Alerts',
    emoji: '🔔',
    color: '#C9A84C',
    description: 'Important platform & account notices',
    active: true,
    defaultEnabled: true,
  },
];

export interface AppNotificationItem {
  id: string;
  title: string;
  subtitle?: string;
  body: string;
  ctaText?: string;
  deliveryMode?: 'push_and_inapp' | 'push_only' | 'inapp_only';
  category: NotificationCategory;
  audience: 'all' | 'specific';
  imageUrl?: string;
  actionRoute?: string;
  priority: 'normal' | 'high';
  createdAt: string;
  createdAtMs: number;
}

export interface UserNotificationPreferences {
  enabled: boolean;
  horoscope: boolean;
  panchang: boolean;
  consultation: boolean;
  offers: boolean;
  remedies: boolean;
  system: boolean;
  sound: boolean;
  vibration: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  [key: string]: boolean | string | undefined;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
  enabled: true,
  horoscope: true,
  panchang: true,
  consultation: true,
  offers: true,
  remedies: true,
  system: true,
  sound: true,
  vibration: true,
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
};

const STORAGE_NOTIFS_KEY = 'astroparihar_notifications_cache_v1';
const STORAGE_READ_KEY = 'astroparihar_notifications_read_ids_v1';
const STORAGE_DEL_KEY = 'astroparihar_notifications_deleted_ids_v1';
const STORAGE_PREFS_KEY = 'astroparihar_notifications_prefs_v1';
const STORAGE_TOKEN_KEY = 'astroparihar_push_token_v1';
const STORAGE_CATS_KEY = 'astroparihar_notifications_categories_v1';
const STORAGE_SETTINGS_UI_KEY = 'astroparihar_notifications_settings_ui_v1';

let handlerConfigured = false;
let hasAstrologerSessionCached = false;

AsyncStorage.getItem('astro_verified_session')
  .then((raw) => {
    if (raw) {
      const parsed = JSON.parse(raw);
      hasAstrologerSessionCached = Boolean(parsed && (parsed.id || parsed.phone));
    }
  })
  .catch(() => {});

function isUserSignedIn(): boolean {
  const st = useAuthStore.getState();
  return Boolean((st.isAuthenticated && st.user && (st.user.uid || st.user.phone)) || hasAstrologerSessionCached);
}

export function setAstrologerPushSessionActive(active: boolean) {
  hasAstrologerSessionCached = active;
}

export async function isAstrologerSessionActive(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem('astro_verified_session');
    if (!raw) {
      hasAstrologerSessionCached = false;
      return false;
    }
    const parsed = JSON.parse(raw);
    const active = Boolean(parsed && (parsed.id || parsed.phone));
    hasAstrologerSessionCached = active;
    return active;
  } catch {
    return hasAstrologerSessionCached;
  }
}

export function isAstrologerCallNotificationData(data: Record<string, any> | undefined): boolean {
  if (!data || typeof data !== 'object') return false;
  const targetRole = String(data.targetRole || '').toLowerCase();
  const category = String(data.category || '').toLowerCase();
  const actionRoute = String(data.actionRoute || '').toLowerCase();
  return (
    targetRole === 'astrologer' ||
    category === 'consultation' ||
    actionRoute.includes('/astrologer-dashboard-screen')
  );
}

/**
 * Unregisters/deactivates push tokens for a specific portal (e.g. 'astrologer' on Astrologer Sign Out
 * or 'customer' on Customer Logout) so notifications stop immediately for that logged-out account.
 */
export async function unregisterPushTokensForPortal(params: {
  portal: 'astrologer' | 'customer' | 'all';
  uid?: string;
  phone?: string;
}): Promise<void> {
  if (params.portal === 'astrologer' || params.portal === 'all') {
    hasAstrologerSessionCached = false;
  }
  if (Platform.OS === 'web') return;

  try {
    if (params.portal === 'astrologer' || params.portal === 'all') {
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
    }

    const storedExpo = (await AsyncStorage.getItem(STORAGE_TOKEN_KEY).catch(() => '')) || '';
    let finalExpo = useNotificationStore.getState().expoPushToken || storedExpo || '';
    let finalNative = useNotificationStore.getState().nativePushToken || '';

    if (Device.isDevice && (!finalExpo || !finalNative)) {
      try {
        const { status } = await Notifications.getPermissionsAsync();
        if (status === 'granted') {
          if (!finalExpo) {
            const projectId =
              (Constants.expoConfig?.extra as any)?.eas?.projectId ||
              (Constants as any)?.easConfig?.projectId;
            const tokenResp = projectId
              ? await Notifications.getExpoPushTokenAsync({ projectId })
              : await Notifications.getExpoPushTokenAsync();
            finalExpo = tokenResp?.data || finalExpo;
          }
          if (!finalNative) {
            const devToken = await Notifications.getDevicePushTokenAsync();
            if (typeof devToken?.data === 'string') finalNative = devToken.data;
          }
        }
      } catch {}
    }

    if (!params.uid && !params.phone && !finalExpo && !finalNative) return;

    await fetch(API_ENDPOINTS.registerPushToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'unregister',
        portal: params.portal,
        uid: params.uid || undefined,
        phone: params.phone || undefined,
        expoPushToken: finalExpo || undefined,
        nativeToken: finalNative || undefined,
      }),
    }).catch(() => {});
  } catch {}
}

/**
 * Schedules a high-priority local notification banner & sound for incoming
 * customer consultation requests on both Android and iOS.
 */
export async function scheduleIncomingConsultationAlert(params: {
  consultationId: string;
  roomID?: string;
  customerName?: string;
  callType?: string;
  durationMins?: number;
  rateLabel?: string;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const astroActive = await isAstrologerSessionActive();
    if (!astroActive) return;

    configureForegroundNotificationHandler();
    await ensureAndroidChannel();
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;

    const callKind = String(params.callType || '').toLowerCase() === 'video' ? 'Video' : 'Audio';
    const caller = params.customerName || 'Customer';
    const mins = params.durationMins || 5;
    const rateSuffix = params.rateLabel ? ` • ${params.rateLabel}` : '';
    const actionRoute = `/astrologer-dashboard-screen?consultationId=${encodeURIComponent(
      params.consultationId
    )}&roomID=${encodeURIComponent(params.roomID || '')}`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `📞 Incoming ${callKind} Consultation`,
        body: `${caller} is calling now (${mins} mins${rateSuffix}). Tap to accept and join.`,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: {
          consultationId: params.consultationId,
          roomID: params.roomID || '',
          actionRoute,
          category: 'consultation',
          targetRole: 'astrologer',
        },
        ...(Platform.OS === 'ios' ? { interruptionLevel: 'timeSensitive' as any } : {}),
      },
      trigger: Platform.OS === 'android'
        ? ({ channelId: 'astroparihar_default' } as any)
        : null,
    });
  } catch {
    // Non-fatal if OS permissions denied or simulator notification suppressed
  }
}

/**
 * Registers the device push token (Expo + FCM/APNs) for a signed-in Astrologer
 * so incoming customer consultation bookings ring/alert on their phone even in background.
 */
export async function registerAstrologerPushToken(
  astroId: string,
  phone: string,
  name: string
): Promise<boolean> {
  if (!astroId && !phone) return false;
  hasAstrologerSessionCached = true;
  if (Platform.OS === 'web') return false;

  configureForegroundNotificationHandler();
  await ensureAndroidChannel();

  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      status = asked.status;
    }
    if (status !== 'granted') return false;

    let expoPushToken = '';
    let nativeToken = '';
    if (Device.isDevice) {
      try {
        const projectId =
          (Constants.expoConfig?.extra as any)?.eas?.projectId ||
          (Constants as any)?.easConfig?.projectId;
        const tokenResp = projectId
          ? await Notifications.getExpoPushTokenAsync({ projectId })
          : await Notifications.getExpoPushTokenAsync();
        expoPushToken = tokenResp?.data || '';
      } catch {}

      try {
        const devToken = await Notifications.getDevicePushTokenAsync();
        if (typeof devToken?.data === 'string') nativeToken = devToken.data;
      } catch {}
    }

    const finalExpo = expoPushToken || useNotificationStore.getState().expoPushToken || '';
    const finalNative = nativeToken || useNotificationStore.getState().nativePushToken || '';
    if (!finalExpo && !finalNative) return false;

    await fetch(API_ENDPOINTS.registerPushToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: astroId,
        phone: phone || undefined,
        name: name || 'Astrologer',
        portal: 'astrologer',
        expoPushToken: finalExpo || undefined,
        nativeToken: finalNative || undefined,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        deviceName: Device.modelName || Device.deviceName || Platform.OS,
      }),
    }).catch(() => {});

    return true;
  } catch {
    return false;
  }
}

export function configureForegroundNotificationHandler() {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        if (!isUserSignedIn()) {
          return {
            shouldShowAlert: false,
            shouldShowBanner: false,
            shouldShowList: false,
            shouldPlaySound: false,
            shouldSetBadge: false,
          };
        }

        const notifData = notification?.request?.content?.data as Record<string, any> | undefined;
        if (isAstrologerCallNotificationData(notifData)) {
          const astroActive = await isAstrologerSessionActive();
          if (!astroActive) {
            return {
              shouldShowAlert: false,
              shouldShowBanner: false,
              shouldShowList: false,
              shouldPlaySound: false,
              shouldSetBadge: false,
            };
          }
        }

        const prefs = useNotificationStore.getState().preferences;
        return {
          shouldShowAlert: prefs.enabled,
          shouldShowBanner: prefs.enabled,
          shouldShowList: prefs.enabled,
          shouldPlaySound: prefs.enabled && prefs.sound,
          shouldSetBadge: prefs.enabled,
        };
      },
    });
  } catch (err) {
    console.warn('[notifications] Failed setting notification handler:', err);
  }
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('astroparihar_default', {
      name: 'AstroParihar Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#C9A84C',
      sound: 'default',
      enableVibrate: true,
      enableLights: true,
      showBadge: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch (err) {
    console.warn('[notifications] Android channel setup failed:', err);
  }
}

function syncAppBadge(count: number) {
  if (Platform.OS === 'web') return;
  Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => {});
}

interface NotificationStoreState {
  notifications: AppNotificationItem[];
  categories: DynamicNotificationCategoryMeta[];
  settingsScreen: AppNotificationSettingsScreenConfig;
  readIds: string[];
  deletedIds: string[];
  unreadCount: number;
  preferences: UserNotificationPreferences;
  permissionStatus: 'granted' | 'denied' | 'undetermined' | 'unsupported';
  expoPushToken: string | null;
  nativePushToken: string | null;
  loading: boolean;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  resetForGuest: () => Promise<void>;
  checkPermission: () => Promise<'granted' | 'denied' | 'undetermined' | 'unsupported'>;
  requestAndRegisterPushToken: (interactive?: boolean) => Promise<boolean>;
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  updatePreference: (key: string, value: boolean | string) => Promise<void>;
  sendTestLocalNotification: (delaySeconds?: number) => Promise<boolean>;
}

function computeUnread(items: AppNotificationItem[], readIds: string[]): number {
  const readSet = new Set(readIds);
  return items.reduce((acc, item) => (readSet.has(item.id) ? acc : acc + 1), 0);
}

export const useNotificationStore = create<NotificationStoreState>((set, get) => ({
  notifications: [],
  categories: DEFAULT_NOTIFICATION_CATEGORIES,
  settingsScreen: DEFAULT_NOTIFICATION_SETTINGS_SCREEN,
  readIds: [],
  deletedIds: [],
  unreadCount: 0,
  preferences: DEFAULT_NOTIFICATION_PREFERENCES,
  permissionStatus: Platform.OS === 'web' ? 'unsupported' : 'undetermined',
  expoPushToken: null,
  nativePushToken: null,
  loading: false,
  hydrated: false,

  resetForGuest: async () => {
    set({
      notifications: [],
      readIds: [],
      deletedIds: [],
      unreadCount: 0,
      loading: false,
    });
    syncAppBadge(0);
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_NOTIFS_KEY),
      AsyncStorage.removeItem(STORAGE_READ_KEY),
      AsyncStorage.removeItem(STORAGE_DEL_KEY),
    ]).catch(() => {});
  },

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const signedIn = isUserSignedIn();
      const [rawNotifs, rawRead, rawDel, rawPrefs, rawToken, rawCats, rawSettingsUi] =
        await Promise.all([
          signedIn ? AsyncStorage.getItem(STORAGE_NOTIFS_KEY) : Promise.resolve(null),
          signedIn ? AsyncStorage.getItem(STORAGE_READ_KEY) : Promise.resolve(null),
          signedIn ? AsyncStorage.getItem(STORAGE_DEL_KEY) : Promise.resolve(null),
          AsyncStorage.getItem(STORAGE_PREFS_KEY),
          signedIn ? AsyncStorage.getItem(STORAGE_TOKEN_KEY) : Promise.resolve(null),
          AsyncStorage.getItem(STORAGE_CATS_KEY),
          AsyncStorage.getItem(STORAGE_SETTINGS_UI_KEY),
        ]);

      const readIds: string[] = signedIn && rawRead ? JSON.parse(rawRead) : [];
      const deletedIds: string[] = signedIn && rawDel ? JSON.parse(rawDel) : [];
      const delSet = new Set(deletedIds);
      const cachedNotifs: AppNotificationItem[] =
        signedIn && rawNotifs
          ? (JSON.parse(rawNotifs) as AppNotificationItem[]).filter((n) => !delSet.has(n.id))
          : [];
      const prefs: UserNotificationPreferences = rawPrefs
        ? { ...DEFAULT_NOTIFICATION_PREFERENCES, ...JSON.parse(rawPrefs) }
        : DEFAULT_NOTIFICATION_PREFERENCES;
      const parsedCats: DynamicNotificationCategoryMeta[] = rawCats
        ? JSON.parse(rawCats)
        : DEFAULT_NOTIFICATION_CATEGORIES;
      const parsedSettingsUi: AppNotificationSettingsScreenConfig = rawSettingsUi
        ? { ...DEFAULT_NOTIFICATION_SETTINGS_SCREEN, ...JSON.parse(rawSettingsUi) }
        : DEFAULT_NOTIFICATION_SETTINGS_SCREEN;

      const unreadCount = signedIn ? computeUnread(cachedNotifs, readIds) : 0;
      set({
        notifications: cachedNotifs,
        categories:
          Array.isArray(parsedCats) && parsedCats.length > 0
            ? parsedCats
            : DEFAULT_NOTIFICATION_CATEGORIES,
        settingsScreen: parsedSettingsUi,
        readIds,
        deletedIds,
        unreadCount,
        preferences: prefs,
        expoPushToken: signedIn ? rawToken || null : null,
        hydrated: true,
      });
      syncAppBadge(unreadCount);
    } catch {
      set({ hydrated: true });
    }
  },

  checkPermission: async () => {
    if (Platform.OS === 'web') {
      set({ permissionStatus: 'unsupported' });
      return 'unsupported';
    }
    try {
      const { status } = await Notifications.getPermissionsAsync();
      const mapped =
        status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
      set({ permissionStatus: mapped });
      return mapped;
    } catch {
      return get().permissionStatus;
    }
  },

  requestAndRegisterPushToken: async (interactive = true) => {
    if (!isUserSignedIn()) {
      return false;
    }
    if (Platform.OS === 'web') {
      set({ permissionStatus: 'unsupported' });
      return false;
    }

    configureForegroundNotificationHandler();
    await ensureAndroidChannel();

    try {
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted' && interactive) {
        const asked = await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowBadge: true,
            allowSound: true,
          },
        });
        status = asked.status;
      }

      const mapped =
        status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
      set({ permissionStatus: mapped });

      if (status !== 'granted') return false;

      let expoPushToken = '';
      let nativeToken = '';

      if (Device.isDevice) {
        // 1. Obtain Expo Push Token (works with Expo Push Service -> APNs & FCM)
        try {
          const projectId =
            (Constants.expoConfig?.extra as any)?.eas?.projectId ||
            (Constants as any)?.easConfig?.projectId;
          const tokenResp = projectId
            ? await Notifications.getExpoPushTokenAsync({ projectId })
            : await Notifications.getExpoPushTokenAsync();
          expoPushToken = tokenResp?.data || '';
        } catch (err) {
          console.warn('[notifications] getExpoPushTokenAsync unavailable:', err);
        }

        // 2. Obtain Native Device Push Token (FCM on Android, APNs on iOS)
        try {
          const devToken = await Notifications.getDevicePushTokenAsync();
          if (typeof devToken?.data === 'string') {
            nativeToken = devToken.data;
          }
        } catch (err) {
          console.warn('[notifications] getDevicePushTokenAsync unavailable:', err);
        }
      }

      if (expoPushToken) {
        await AsyncStorage.setItem(STORAGE_TOKEN_KEY, expoPushToken).catch(() => {});
      }
      set({
        expoPushToken: expoPushToken || get().expoPushToken,
        nativePushToken: nativeToken || get().nativePushToken,
      });

      // Register with backend if we got any token
      const finalExpo = expoPushToken || get().expoPushToken || '';
      const finalNative = nativeToken || get().nativePushToken || '';
      if (finalExpo || finalNative) {
        const authUser = useAuthStore.getState().user;
        if (authUser?.uid || authUser?.phone) {
          fetch(API_ENDPOINTS.registerPushToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              uid: authUser?.uid || undefined,
              phone: authUser?.phone || undefined,
              name: authUser?.name || undefined,
              portal: 'customer',
              hasActiveAstrologerSession: await isAstrologerSessionActive(),
              expoPushToken: finalExpo || undefined,
              nativeToken: finalNative || undefined,
              platform: Platform.OS === 'android' ? 'android' : 'ios',
              deviceName: Device.modelName || Device.deviceName || Platform.OS,
            }),
          }).catch(() => {});
        }
      }

      return true;
    } catch (err) {
      console.warn('[notifications] Push registration error:', err);
      return false;
    }
  },

  fetchNotifications: async () => {
    await get().hydrate();
    if (!isUserSignedIn()) {
      await get().resetForGuest();
      return;
    }
    set({ loading: true });

    try {
      const authUser = useAuthStore.getState().user;
      const params = new URLSearchParams();
      if (authUser?.uid) params.set('uid', authUser.uid);
      if (authUser?.phone) params.set('phone', authUser.phone);
      const url = params.toString()
        ? `${API_ENDPOINTS.notifications}?${params.toString()}`
        : API_ENDPOINTS.notifications;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.notifications)) {
          const mergedRead = Array.from(
            new Set([...get().readIds, ...(Array.isArray(data.readIds) ? data.readIds : [])])
          );
          const mergedDel = Array.from(
            new Set([...get().deletedIds, ...(Array.isArray(data.deletedIds) ? data.deletedIds : [])])
          );
          const delSet = new Set(mergedDel);

          const liveItems = (data.notifications as AppNotificationItem[]).filter(
            (n) => !delSet.has(n.id)
          );
          const unreadCount = computeUnread(liveItems, mergedRead);

          const nextPrefs =
            data.preferences && typeof data.preferences === 'object'
              ? { ...get().preferences, ...data.preferences }
              : get().preferences;

          const nextCategories: DynamicNotificationCategoryMeta[] =
            Array.isArray(data.categories) && data.categories.length > 0
              ? data.categories
                  .filter((c: any) => c && typeof c.id === 'string' && typeof c.label === 'string')
                  .map((c: any) => ({
                    id: String(c.id),
                    label: String(c.label),
                    emoji: String(c.emoji || '🔔'),
                    color: String(c.color || '#C9A84C'),
                    description: typeof c.description === 'string' ? c.description : '',
                    active: c.active !== false,
                    defaultEnabled: c.defaultEnabled !== false,
                  }))
              : get().categories;

          const nextSettingsScreen: AppNotificationSettingsScreenConfig =
            data.settingsScreen && typeof data.settingsScreen === 'object'
              ? { ...DEFAULT_NOTIFICATION_SETTINGS_SCREEN, ...data.settingsScreen }
              : get().settingsScreen;

          set({
            notifications: liveItems,
            categories: nextCategories,
            settingsScreen: nextSettingsScreen,
            readIds: mergedRead,
            deletedIds: mergedDel,
            unreadCount,
            preferences: nextPrefs,
            loading: false,
          });
          syncAppBadge(unreadCount);

          await Promise.all([
            AsyncStorage.setItem(STORAGE_NOTIFS_KEY, JSON.stringify(liveItems)),
            AsyncStorage.setItem(STORAGE_CATS_KEY, JSON.stringify(nextCategories)),
            AsyncStorage.setItem(STORAGE_SETTINGS_UI_KEY, JSON.stringify(nextSettingsScreen)),
            AsyncStorage.setItem(STORAGE_READ_KEY, JSON.stringify(mergedRead)),
            AsyncStorage.setItem(STORAGE_DEL_KEY, JSON.stringify(mergedDel)),
            AsyncStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(nextPrefs)),
          ]).catch(() => {});
          return;
        }
      }
    } catch {
      // Keep offline cached list seamlessly
    } finally {
      set({ loading: false });
    }
  },

  markAsRead: async (id: string) => {
    const prevRead = get().readIds;
    if (prevRead.includes(id)) return;
    const nextRead = [...prevRead, id];
    const unreadCount = computeUnread(get().notifications, nextRead);
    set({ readIds: nextRead, unreadCount });
    syncAppBadge(unreadCount);
    await AsyncStorage.setItem(STORAGE_READ_KEY, JSON.stringify(nextRead)).catch(() => {});

    const uid = useAuthStore.getState().user?.uid;
    if (uid) {
      fetch(API_ENDPOINTS.notifications, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, action: 'markRead', notificationId: id }),
      }).catch(() => {});
    }
  },

  markAllAsRead: async () => {
    const allIds = get().notifications.map((n) => n.id);
    const nextRead = Array.from(new Set([...get().readIds, ...allIds]));
    set({ readIds: nextRead, unreadCount: 0 });
    syncAppBadge(0);
    await AsyncStorage.setItem(STORAGE_READ_KEY, JSON.stringify(nextRead)).catch(() => {});

    const uid = useAuthStore.getState().user?.uid;
    if (uid && allIds.length > 0) {
      fetch(API_ENDPOINTS.notifications, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, action: 'markAllRead', notificationIds: allIds }),
      }).catch(() => {});
    }
  },

  deleteNotification: async (id: string) => {
    const nextItems = get().notifications.filter((n) => n.id !== id);
    const nextDel = Array.from(new Set([...get().deletedIds, id]));
    const nextRead = Array.from(new Set([...get().readIds, id]));
    const unreadCount = computeUnread(nextItems, nextRead);

    set({ notifications: nextItems, deletedIds: nextDel, readIds: nextRead, unreadCount });
    syncAppBadge(unreadCount);

    await Promise.all([
      AsyncStorage.setItem(STORAGE_NOTIFS_KEY, JSON.stringify(nextItems)),
      AsyncStorage.setItem(STORAGE_DEL_KEY, JSON.stringify(nextDel)),
      AsyncStorage.setItem(STORAGE_READ_KEY, JSON.stringify(nextRead)),
    ]).catch(() => {});

    const uid = useAuthStore.getState().user?.uid;
    if (uid) {
      fetch(API_ENDPOINTS.notifications, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, action: 'delete', notificationId: id }),
      }).catch(() => {});
    }
  },

  clearAll: async () => {
    const allIds = get().notifications.map((n) => n.id);
    const nextDel = Array.from(new Set([...get().deletedIds, ...allIds]));
    const nextRead = Array.from(new Set([...get().readIds, ...allIds]));
    set({ notifications: [], deletedIds: nextDel, readIds: nextRead, unreadCount: 0 });
    syncAppBadge(0);

    await Promise.all([
      AsyncStorage.setItem(STORAGE_NOTIFS_KEY, JSON.stringify([])),
      AsyncStorage.setItem(STORAGE_DEL_KEY, JSON.stringify(nextDel)),
      AsyncStorage.setItem(STORAGE_READ_KEY, JSON.stringify(nextRead)),
    ]).catch(() => {});

    const uid = useAuthStore.getState().user?.uid;
    if (uid && allIds.length > 0) {
      fetch(API_ENDPOINTS.notifications, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, action: 'clearAll', notificationIds: allIds }),
      }).catch(() => {});
    }
  },

  updatePreference: async (key, value) => {
    const nextPrefs = { ...get().preferences, [key]: value };
    set({ preferences: nextPrefs });
    await AsyncStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(nextPrefs)).catch(() => {});

    const uid = useAuthStore.getState().user?.uid;
    if (uid) {
      fetch(API_ENDPOINTS.notificationPreferences, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, preferences: nextPrefs }),
      }).catch(() => {});
    }
  },

  sendTestLocalNotification: async (delaySeconds = 0) => {
    if (Platform.OS === 'web') return false;
    const granted = await get().requestAndRegisterPushToken(true);
    if (!granted) return false;

    try {
      await ensureAndroidChannel();
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '✨ AstroParihar Lock-Screen Alert',
          subtitle: 'Live Vedic Push Notifications Active',
          body: 'Your daily horoscope, auspicious Muhurat & AstroParihar offers will appear right here!',
          sound: get().preferences.sound ? 'default' : undefined,
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { actionRoute: '/notifications-screen' },
        },
        trigger:
          delaySeconds > 0
            ? {
                type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: delaySeconds,
                channelId: 'astroparihar_default',
              }
            : null,
      });
      return true;
    } catch (err) {
      console.warn('[notifications] scheduleNotificationAsync failed:', err);
      return false;
    }
  },
}));
