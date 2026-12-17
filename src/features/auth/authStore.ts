import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { API_ENDPOINTS } from '@/config/api';

export interface UserProfile {
  uid: string;
  phone: string;
  name?: string;
  email?: string;
  gender?: string;
  dob?: string;
  tob?: string;
  pob?: string;
  profileType?: string;
  zodiac?: string;
  moonSign?: string;
  nakshatra?: string;
}

export interface PendingAuth {
  uid: string;
  phone: string;
  isNewUser: boolean;
  token?: string;
}

export interface PostLoginRedirect {
  route: string;
  extra?: any;
  popOnSuccess?: boolean;
}

const STORAGE_USER_KEY = 'astroparihar_auth_user';
const STORAGE_TOKEN_KEY = 'astroparihar_auth_token';
const STORAGE_ONBOARDING_KEY = 'astroparihar_onboarding_completed';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  hasCompletedOnboarding: boolean;
  pendingAuth: PendingAuth | null;
  postLoginRedirect: PostLoginRedirect | null;
  hydrated: boolean;
  load: () => Promise<void>;
  setUser: (user: UserProfile | null, token?: string | null) => Promise<void>;
  updateUserProfile: (partial: Partial<UserProfile>) => Promise<void>;
  setPendingAuth: (pending: PendingAuth | null) => void;
  setPostLoginRedirect: (redirect: PostLoginRedirect | null) => void;
  setOnboardingCompleted: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  hasCompletedOnboarding: false,
  pendingAuth: null,
  postLoginRedirect: null,
  hydrated: false,

  load: async () => {
    try {
      const [storedUser, storedToken, storedOnboarding] = await Promise.all([
        AsyncStorage.getItem(STORAGE_USER_KEY),
        AsyncStorage.getItem(STORAGE_TOKEN_KEY),
        AsyncStorage.getItem(STORAGE_ONBOARDING_KEY),
      ]);

      const parsedUser: UserProfile | null = storedUser ? JSON.parse(storedUser) : null;
      const isAuth = !!parsedUser && (!!storedToken || !!parsedUser.uid || !!parsedUser.phone);
      const completedOnboarding = storedOnboarding === 'true';

      set({
        user: parsedUser,
        token: storedToken || (parsedUser?.uid ? `session_${parsedUser.uid}` : null),
        isAuthenticated: isAuth,
        hasCompletedOnboarding: completedOnboarding,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  setUser: async (user, token = null) => {
    const effectiveToken = token || (user ? `session_${user.uid}_${Date.now()}` : null);
    set({
      user,
      token: effectiveToken,
      isAuthenticated: !!user,
      pendingAuth: null,
      hasCompletedOnboarding: true,
    });

    try {
      if (user) {
        await AsyncStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
        await AsyncStorage.setItem(STORAGE_ONBOARDING_KEY, 'true');
        await AsyncStorage.setItem('astroparihar_active_portal', 'customer');
        // Clear any prior Astrologer portal session when signing in as a Customer
        await AsyncStorage.removeItem('astro_verified_session').catch(() => {});
        try {
          const {
            setAstrologerPushSessionActive,
            unregisterPushTokensForPortal,
          } = await import('@/services/notificationStore');
          setAstrologerPushSessionActive(false);
          unregisterPushTokensForPortal({ portal: 'astrologer' }).catch(() => {});
        } catch {}
        if (effectiveToken) await AsyncStorage.setItem(STORAGE_TOKEN_KEY, effectiveToken);

        // Save user-scoped birth details so each user has their own isolated record
        const userKey = `astroparihar_user_birth_details_${user.uid}`;
        const phoneKey = user.phone ? `astroparihar_user_birth_details_${user.phone.replace(/\D/g, '')}` : null;
        const detailsToSave = {
          uid: user.uid,
          phone: user.phone,
          name: user.name || '',
          email: user.email || '',
          gender: user.gender || '',
          dob: user.dob || '',
          tob: user.tob || '',
          pob: user.pob || '',
          profileType: user.profileType || 'Myself',
          zodiac: user.zodiac,
          moonSign: user.moonSign,
          nakshatra: user.nakshatra,
        };
        await AsyncStorage.setItem(userKey, JSON.stringify(detailsToSave));
        if (phoneKey) await AsyncStorage.setItem(phoneKey, JSON.stringify(detailsToSave));
        await AsyncStorage.setItem('astroparihar_user_birth_details', JSON.stringify(detailsToSave));

        // Register real active device session in backend
        import('@/services/sessionService')
          .then(({ registerOrHeartbeatSession }) => registerOrHeartbeatSession())
          .catch(() => {});
      } else {
        await AsyncStorage.removeItem(STORAGE_USER_KEY);
        await AsyncStorage.removeItem(STORAGE_TOKEN_KEY);
      }
    } catch {}
  },

  updateUserProfile: async (partial: Partial<UserProfile>) => {
    const current = get().user;
    if (!current) return;
    const updated = { ...current, ...partial };
    set({ user: updated });
    try {
      const { clearKundliMemoryCache } = await import('@/services/astrologyService');
      clearKundliMemoryCache();
    } catch {}
    try {
      await AsyncStorage.setItem(STORAGE_USER_KEY, JSON.stringify(updated));
      const userKey = `astroparihar_user_birth_details_${updated.uid}`;
      const phoneKey = updated.phone ? `astroparihar_user_birth_details_${updated.phone.replace(/\D/g, '')}` : null;
      await AsyncStorage.setItem(userKey, JSON.stringify(updated));
      if (phoneKey) await AsyncStorage.setItem(phoneKey, JSON.stringify(updated));
      await AsyncStorage.setItem('astroparihar_user_birth_details', JSON.stringify(updated));
      // Invalidate active kundli cache so next view generates fresh calculations for updated details
      await AsyncStorage.removeItem('astroparihar_cached_kundli');
      await AsyncStorage.removeItem(`astroparihar_cached_kundli_${updated.uid}`);
    } catch {}
    // Sync updated Name/DOB/TOB/POB to Firestore backend so server-side AI Chat & Remedies immediately use new profile
    if (updated.uid) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        await fetch(API_ENDPOINTS.saveProfile, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: updated.uid,
            phone: updated.phone,
            email: updated.email,
            name: updated.name,
            gender: updated.gender,
            dob: updated.dob,
            tob: updated.tob,
            pob: updated.pob,
            profileType: updated.profileType || 'Myself',
            zodiac: updated.zodiac,
            moonSign: updated.moonSign,
            nakshatra: updated.nakshatra,
          }),
          signal: controller.signal,
        });
      } catch {
        // Offline / timeout fallback already saved in AsyncStorage
      } finally {
        clearTimeout(timeoutId);
      }
    }
  },

  setPendingAuth: (pending) => {
    set({ pendingAuth: pending });
  },

  setPostLoginRedirect: (redirect) => {
    set({ postLoginRedirect: redirect });
  },

  setOnboardingCompleted: async () => {
    set({ hasCompletedOnboarding: true });
    try {
      await AsyncStorage.setItem(STORAGE_ONBOARDING_KEY, 'true');
    } catch {}
  },

  logout: async () => {
    const prevUser = get().user;
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      pendingAuth: null,
    });
    try {
      try {
        const { markCurrentSessionLoggedOut } = await import('@/services/sessionService');
        await markCurrentSessionLoggedOut(prevUser?.uid, prevUser?.phone);
      } catch {}

      try {
        const { useBirthProfileStore } = await import('@/services/birthProfileStore');
        await useBirthProfileStore.getState().clearProfiles();
      } catch {}

      try {
        const {
          setAstrologerPushSessionActive,
          unregisterPushTokensForPortal,
          useNotificationStore,
        } = await import('@/services/notificationStore');
        await unregisterPushTokensForPortal({
          portal: 'customer',
          uid: prevUser?.uid || undefined,
          phone: prevUser?.phone || undefined,
        }).catch(() => {});
        setAstrologerPushSessionActive(false);
        await unregisterPushTokensForPortal({ portal: 'astrologer' }).catch(() => {});
        await useNotificationStore.getState().resetForGuest();
      } catch {}

      // Clear all active user & portal session keys so logging out never auto-enters Astrologer portal
      const allKeys = await AsyncStorage.getAllKeys();
      const keysToRemove = allKeys.filter((k) =>
        k.startsWith('astroparihar_chat_messages') ||
        k.startsWith('astroparihar_birth_profiles') ||
        k.startsWith('astroparihar_cached_kundli') ||
        k.startsWith('astroparihar_user_birth_details') ||
        k.startsWith('astroparihar_wallet_') ||
        k.startsWith('astroparihar_report_draft') ||
        k.startsWith('astroparihar_notifications_') ||
        k === 'astroparihar_push_token_v1' ||
        k === 'astroparihar_active_portal' ||
        k === 'astro_verified_session' ||
        k === STORAGE_USER_KEY ||
        k === STORAGE_TOKEN_KEY
      );
      if (keysToRemove.length > 0) {
        await AsyncStorage.multiRemove(keysToRemove);
      }
    } catch {}
  },
}));
