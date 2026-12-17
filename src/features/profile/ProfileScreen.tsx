/**
 * Devotee Profile Screen
 * - 100% Dynamic Engine connected to Admin Dashboard (API: /api/app-dynamic/profile).
 * - Every single bit (devotee badge, quick stats, VIP banner, astrology menus, account options,
 *   preferences, support helpline, app version & Sanskrit tagline) is completely dynamic.
 * - Instant offline caching via AsyncStorage with seamless live sync on screen mount and pull-to-refresh.
 * - Unified professional Vedic theme with high-contrast text and zero visual clutter.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Keyboard,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { AppBar } from '@/components/AppBar';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton } from '@/components/common';
import { BottomSheet, PortalOverlay, showConfirmDialog, showSnackBar } from '@/components/overlays';
import { FamilyProfileSwitcherModal } from '@/components/FamilyProfileSwitcherModal';
import { LocationSearchInput } from '@/components/LocationSearchInput';
import { formatDobToDDMMYYYY, formatTimeOfDay, parseDobToDate, parseTimeToDate, pickDate, pickTime } from '@/components/pickers';
import { Text, TextInput } from '@/components/Text';
import { API_ENDPOINTS } from '@/config/api';
import { useAuthStore } from '@/features/auth/authStore';
import { AppRoutes, go, push } from '@/navigation/routes';
import { fetchCalculatedKundli } from '@/services/astrologyService';
import { useBirthProfileStore } from '@/services/birthProfileStore';
import { requestPermanentAccountDeletion } from '@/services/accountDeletionService';
import packageJson from '../../../package.json';
import { useCurrencyStore } from '@/services/currencyStore';
import { useNotificationStore } from '@/services/notificationStore';
import { useSupportLegalStore } from '@/services/supportLegalStore';
import { getWalletBalance, subscribeWallet } from '@/services/walletService';
import { AppColors, withAlpha } from '@/theme/colors';
import { AppLanguage, useLanguageStore, useTranslation } from '@/theme/languageStore';
import { useThemeColors, useThemeStore } from '@/theme/themeStore';

export const APP_VERSION =
  packageJson?.version ||
  Constants.expoConfig?.version ||
  Constants.nativeAppVersion ||
  '2.4.2';

const STORAGE_PROFILE_CONFIG_KEY = 'astroparihar_app_profile_config_v3';

const APP_LANGUAGES: { name: AppLanguage; nativeName: string }[] = [
  { name: 'Telugu', nativeName: 'తెలుగు' },
  { name: 'Hindi', nativeName: 'हिन्दी' },
  { name: 'Tamil', nativeName: 'தமிழ்' },
  { name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { name: 'Malayalam', nativeName: 'മലയാളം' },
  { name: 'English', nativeName: 'English' },
];


export interface DynamicProfileMenuItem {
  id: string;
  order: number;
  labelKey?: string;
  defaultLabel: string;
  subtitle?: string;
  icon: string;
  route: string;
  action?: string;
  badge?: string;
  badgeColor?: string;
  active: boolean;
  value?: string;
}

export interface DynamicProfileSection {
  id: string;
  order: number;
  title: string;
  labelKey?: string;
  active: boolean;
  items: DynamicProfileMenuItem[];
}

export interface DynamicProfileConfig {
  headerTitle: string;
  welcomeGuestText: string;
  guestSubtitle: string;
  guestSignInButtonText?: string;
  defaultMemberBadge: string;

  // Quick Stats
  showWalletStat: boolean;
  walletStatLabel?: string;
  showConsultationStat: boolean;
  consultationStatLabel?: string;
  showReportsStat: boolean;
  reportsStatLabel?: string;

  // Astrological Signs Trio
  showAstroTrio?: boolean;
  zodiacStatLabel?: string;
  defaultZodiac: string;
  moonSignStatLabel?: string;
  defaultMoonSign: string;
  nakshatraStatLabel?: string;
  defaultNakshatra: string;

  // VIP Gold Promo Banner
  vipEnabled: boolean;
  vipBadge: string;
  vipTitle: string;
  vipSubtitle: string;
  vipCtaText: string;
  vipCtaRoute: string;
  vipEmoji?: string;

  // Support Care Card
  showSupportCard?: boolean;
  supportCardTitle?: string;
  supportPhone: string;
  supportPhoneLabel?: string;
  supportEmail: string;
  helplineHoursPrefix?: string;
  helplineHours: string;

  // Sign In / Out & Delete Account
  signOutButtonText?: string;
  signOutConfirmTitle?: string;
  signOutConfirmMessage?: string;
  cancelButtonText?: string;
  deleteAccountButtonText?: string;
  deleteAccountConfirmTitle?: string;
  deleteAccountConfirmMessage?: string;
  deleteAccountSuccessTitle?: string;
  deleteAccountSuccessMessage?: string;

  // Birth Details & Guest Card Labels
  birthDetailsCardTitle?: string;
  birthDetailsCardSubtitle?: string;
  editButtonLabel?: string;
  switchProfileSuffix?: string;
  guestCardTitle?: string;
  guestCardSubtitle?: string;
  guestCardNotice?: string;
  guestCardFeatures?: string[];
  selectLanguageTitle?: string;

  // Edit Profile Sheet
  editProfileTitle?: string;
  editProfileSubtitle?: string;
  editNameLabel?: string;
  editPhoneOrEmailLabel?: string;
  editDobLabel?: string;
  editTobLabel?: string;
  editPobLabel?: string;
  editSaveButtonText?: string;

  // Footer & Sanskrit
  appVersionText: string;
  sanskritTagline: string;

  // Menu Sections & Items
  sections: DynamicProfileSection[];
  updatedAt?: string;
}

export const DEFAULT_PROFILE_CONFIG: DynamicProfileConfig = {
  headerTitle: 'Profile',
  welcomeGuestText: 'Guest Explorer • Tap to Sign In',
  guestSubtitle: 'Sign in to sync your profile, birth charts & consultations',
  guestSignInButtonText: 'Sign In / Register',
  defaultMemberBadge: 'AstroParihar Member',

  showWalletStat: true,
  walletStatLabel: 'Wallet',
  showConsultationStat: true,
  consultationStatLabel: 'Consultations',
  showReportsStat: true,
  reportsStatLabel: 'Reports',

  showAstroTrio: true,
  zodiacStatLabel: 'Zodiac',
  defaultZodiac: 'Scorpio',
  moonSignStatLabel: 'Moon Sign',
  defaultMoonSign: 'Cancer',
  nakshatraStatLabel: 'Nakshatra',
  defaultNakshatra: 'Pushya',

  vipEnabled: true,
  vipBadge: 'ASTROPARIHAR GOLD',
  vipTitle: 'Unlock Sacred Kundli & Infinite Wisdom',
  vipSubtitle: 'Unlimited Kundli matching, detailed Mahadasha PDF reports, and 24/7 AI consultations.',
  vipCtaText: 'Upgrade to Gold Seeker',
  vipCtaRoute: '/wallet-screen',
  vipEmoji: '👑',

  showSupportCard: false,
  supportCardTitle: 'Spiritual Care & Help Desk',
  supportPhone: '+91 98765 43210',
  supportPhoneLabel: 'Helpline',
  supportEmail: 'admin@astroparihar.com',
  helplineHoursPrefix: 'Helpline: ',
  helplineHours: 'Mon - Sun: 8:00 AM – 11:00 PM IST',

  signOutButtonText: 'Sign Out',
  signOutConfirmTitle: 'Sign Out',
  signOutConfirmMessage: 'Are you sure you want to sign out? Your astrological charts will remain securely saved.',
  cancelButtonText: 'Cancel',

  editProfileTitle: 'Edit Profile Details',
  editNameLabel: 'Full Name',
  editPhoneOrEmailLabel: 'Phone / Email',
  editDobLabel: 'Date of Birth (DD/MM/YYYY)',
  editTobLabel: 'Time of Birth (e.g. 10:30 AM)',
  editPobLabel: 'Place of Birth (City, State)',
  editSaveButtonText: 'Save Profile Details',

  appVersionText: `AstroParihar v${APP_VERSION} • Sacred Vedic Wisdom`,
  sanskritTagline: '॥ लोकाः समस्ताः सुखिनो भवन्तु ॥',

  sections: [
    {
      id: 'my-astrology',
      order: 1,
      title: 'MY ASTROLOGY',
      labelKey: 'profile.myAstrology',
      active: true,
      items: [
        { id: 'myKundli', order: 1, labelKey: 'profile.myKundli', defaultLabel: 'My Kundli', subtitle: 'Your detailed birth chart & planetary positions', icon: 'auto_stories', route: AppRoutes.myKundliScreen, active: true },
        { id: 'myRemedies', order: 2, labelKey: 'profile.myRemedies', defaultLabel: 'My Remedies', subtitle: 'अष्ट परिहार – Personalised 8-directional remedial remedies', icon: 'auto_awesome', route: AppRoutes.remediesScreen, badge: '8 in 1', active: true },
        { id: 'birthProfiles', order: 3, labelKey: 'profile.birthProfiles', defaultLabel: 'Birth Profiles', subtitle: 'Family, partner & seeker kundli profiles', icon: 'person_outline_rounded', route: AppRoutes.birthProfilesScreen, active: true },
        { id: 'kundliReports', order: 4, labelKey: 'profile.kundliReports', defaultLabel: 'Reports & Guides', subtitle: 'Vedic consultation summaries, Parihara & PDF guides', icon: 'description_outlined', route: AppRoutes.kundliReportsScreen, active: true },
        { id: 'matchReports', order: 5, labelKey: 'profile.matchReports', defaultLabel: 'Match Reports', subtitle: '36 Guna Ashtakoot matrimonial reports', icon: 'favorite_border', route: AppRoutes.matchReportsScreen, active: true },
        { id: 'panchangReports', order: 6, labelKey: 'profile.panchangReports', defaultLabel: 'Panchang & Muhurat', subtitle: 'Daily Vedic almanac, tithi & auspicious timings', icon: 'calendar_today_outlined', route: AppRoutes.panchangScreen, active: true },
        { id: 'savedAstrologers', order: 7, labelKey: 'profile.savedAstrologers', defaultLabel: 'Saved Astrologers', subtitle: 'Your favorite verified Vedic consultants', icon: 'star_outline', route: AppRoutes.savedAstrologersScreen, active: true },
        { id: 'consultationHistory', order: 8, labelKey: 'profile.consultationHistory', defaultLabel: 'Consultation History', subtitle: 'Past audio, video & AI chat recordings', icon: 'history', route: AppRoutes.consultationHistoryScreen, active: true },
      ],
    },
    {
      id: 'my-account',
      order: 2,
      title: 'MY ACCOUNT & BILLING',
      labelKey: 'profile.myAccount',
      active: true,
      items: [
        { id: 'wallet', order: 1, labelKey: 'profile.wallet', defaultLabel: 'Wallet', subtitle: 'View balance, add funds & recharge offers', icon: 'account_balance_wallet_outlined', route: AppRoutes.walletScreen, active: true },
        { id: 'transactions', order: 2, labelKey: 'profile.transactions', defaultLabel: 'Transactions', subtitle: 'Detailed billing history & payment receipts', icon: 'receipt_long_outlined', route: AppRoutes.walletScreen, active: true },
        { id: 'paymentMethods', order: 3, labelKey: 'profile.paymentMethods', defaultLabel: 'Payment Methods', subtitle: 'UPI, Cards, Netbanking & Saved options', icon: 'credit_card_outlined', route: AppRoutes.walletScreen, active: true },
        { id: 'notifications', order: 4, labelKey: 'profile.notifications', defaultLabel: 'Notifications', subtitle: 'Daily horoscopes, muhurat & chat alerts', icon: 'notifications_outlined', route: AppRoutes.notificationsScreen, active: true },
      ],
    },
    {
      id: 'preferences',
      order: 3,
      title: 'PREFERENCES',
      labelKey: 'profile.preferences',
      active: true,
      items: [
        { id: 'language', order: 1, labelKey: 'profile.language', defaultLabel: 'Language', subtitle: 'Choose Telugu, Hindi, English, Tamil, etc.', icon: 'translate', route: AppRoutes.languageScreen, action: 'languageModal', active: true },
        { id: 'theme', order: 2, labelKey: 'profile.theme', defaultLabel: 'Theme', subtitle: 'Switch between Light Vedic and Dark Cosmic', icon: 'palette_outlined', route: AppRoutes.themeScreen, action: 'themeToggle', active: true },
        { id: 'currency', order: 3, labelKey: 'profile.currency', defaultLabel: 'Currency', subtitle: 'Switch between ₹ INR (India) and $ USD (Abroad)', icon: 'currency_exchange', route: AppRoutes.walletScreen, action: 'currencyToggle', active: true },
        { id: 'notificationSettings', order: 4, labelKey: 'profile.notificationSettings', defaultLabel: 'Notification Settings', subtitle: 'Manage reminders, panchang & astro alerts', icon: 'tune_outlined', route: AppRoutes.notificationSettingsScreen, active: true },
        { id: 'privacy', order: 5, labelKey: 'profile.privacy', defaultLabel: 'Privacy', subtitle: 'Manage your birth chart & account privacy', icon: 'lock_outline_rounded', route: AppRoutes.privacyScreen, active: true },
      ],
    },
    {
      id: 'support',
      order: 4,
      title: 'LEGAL & POLICIES',
      labelKey: 'profile.support',
      active: true,
      items: [
        { id: 'terms', order: 1, labelKey: 'profile.terms', defaultLabel: 'Terms of Service', subtitle: 'Platform usage rules and spiritual disclaimers', icon: 'gavel_outlined', route: AppRoutes.termsScreen, active: true },
        { id: 'privacyPolicy', order: 2, labelKey: 'profile.privacyPolicy', defaultLabel: 'Privacy Policy', subtitle: 'Birth data privacy and security measures', icon: 'policy_outlined', route: AppRoutes.privacyPolicyScreen, active: true },
        { id: 'faqs', order: 3, labelKey: 'profile.faqs', defaultLabel: 'FAQs', subtitle: 'Frequently asked astrological questions', icon: 'quiz_outlined', route: AppRoutes.helpCentreScreen, active: true },
      ],
    },
  ],
};

function formatDisplayDob(dobString: string): string {
  if (!dobString || dobString === 'Not specified' || dobString === 'Sign in to view') return dobString || 'Not specified';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = dobString.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const monthName = months[parseInt(dmy[2], 10) - 1] || dmy[2];
    return `${parseInt(dmy[1], 10)} ${monthName} ${dmy[3]}`;
  }
  // YYYY-MM-DD
  const ymd = dobString.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const monthName = months[parseInt(ymd[2], 10) - 1] || ymd[2];
    return `${parseInt(ymd[3], 10)} ${monthName} ${ymd[1]}`;
  }
  return dobString;
}

function getZodiacSymbol(signName: string): string {
  const map: Record<string, string> = {
    Aries: '♈', Mesha: '♈',
    Taurus: '♉', Vrishabha: '♉',
    Gemini: '♊', Mithuna: '♊',
    Cancer: '♋', Karka: '♋',
    Leo: '♌', Simha: '♌',
    Virgo: '♍', Kanya: '♍',
    Libra: '♎', Tula: '♎',
    Scorpio: '♏', Vrischika: '♏',
    Sagittarius: '♐', Dhanu: '♐',
    Capricorn: '♑', Makara: '♑',
    Aquarius: '♒', Kumbha: '♒',
    Pisces: '♓', Meena: '♓',
  };
  return map[signName] || '✨';
}

function ProfileStat({ label, value, colors }: { label: string; value: string; colors: any }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 1 }}>{label}</Text>
    </View>
  );
}

function AstroStat({
  symbol,
  value,
  label,
  colors,
}: {
  symbol: string;
  value: string;
  label: string;
  colors: any;
}) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: colors.isLight ? '#FAF5E8' : 'rgba(201,168,76,0.12)',
          borderWidth: 1,
          borderColor: colors.isLight ? 'rgba(201,168,76,0.3)' : 'rgba(201,168,76,0.35)',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 8,
        }}
      >
        <Text style={{ fontSize: 22, textAlign: 'center' }}>{symbol}</Text>
      </View>
      <Text
        numberOfLines={2}
        style={{
          color: colors.textPrimary,
          fontSize: 13,
          fontWeight: '700',
          textAlign: 'center',
          lineHeight: 18,
          minHeight: 36,
          paddingHorizontal: 2,
        }}
      >
        {value}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          color: colors.textMuted,
          fontSize: 11,
          fontWeight: '600',
          textAlign: 'center',
          marginTop: 4,
          letterSpacing: 0.3,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export default function ProfileScreen() {
  const colors = useThemeColors();
  const selectedTheme = useThemeStore((s) => s.selectedTheme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const insets = useSafeAreaInsets();
  const { t, selectedLanguage } = useTranslation();
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  const authUser = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const updateUserProfile = useAuthStore((s) => s.updateUserProfile);

  const activeProfile = useBirthProfileStore((s) => s.activeProfile);
  const loadProfiles = useBirthProfileStore((s) => s.loadProfiles);
  const updateProfile = useBirthProfileStore((s) => s.updateProfile);
  const [familyModalOpen, setFamilyModalOpen] = useState(false);

  const { currencyCode, formatPrice, toggleCurrency } = useCurrencyStore();

  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));
  const currentUserName =
    isAuth && (activeProfile?.name?.trim() || authUser?.name?.trim())
      ? (activeProfile?.name?.trim() || authUser?.name?.trim() || 'Devotee')
      : isAuth && authUser?.phone ? authUser.phone : 'Guest';

  // Dynamic configuration from Admin Dashboard
  const [config, setConfig] = useState<DynamicProfileConfig>(DEFAULT_PROFILE_CONFIG);
  const [refreshing, setRefreshing] = useState(false);

  // User state
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [reportCount, setReportCount] = useState(0);
  const [consultationCount, setConsultationCount] = useState(0);

  const [profileData, setProfileData] = useState({
    name: currentUserName,
    email: isAuth
      ? authUser?.phone
        ? `${authUser.phone}`
        : authUser?.email || 'Registered User'
      : 'Sign in to sync your profile',
    dob: authUser?.dob || (isAuth ? 'Not specified' : 'Sign in to view'),
    tob: authUser?.tob || (isAuth ? 'Not specified' : 'Sign in to view'),
    pob: authUser?.pob || (isAuth ? 'Not specified' : 'Sign in to view'),
    zodiac: authUser?.zodiac || config.defaultZodiac,
    zodiacSymbol: getZodiacSymbol(authUser?.zodiac || config.defaultZodiac),
    moonSign: authUser?.moonSign || config.defaultMoonSign,
    moonSymbol: getZodiacSymbol(authUser?.moonSign || config.defaultMoonSign),
    nakshatra: authUser?.nakshatra || config.defaultNakshatra,
  });

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editTob, setEditTob] = useState('');
  const [editPob, setEditPob] = useState('');
  const editScrollRef = useRef<ScrollView>(null);

  const ensureNotificationItems = (sections: DynamicProfileSection[]): DynamicProfileSection[] => {
    const hasNotif = sections.some((s) =>
      (s.items || []).some((it) => it.id === 'notifications' || it.route === AppRoutes.notificationsScreen)
    );
    const hasNotifSettings = sections.some((s) =>
      (s.items || []).some(
        (it) => it.id === 'notificationSettings' || it.route === AppRoutes.notificationSettingsScreen
      )
    );

    return sections.map((sec) => {
      let items = (sec.items || []).map((it) => {
        if (it.id === 'notifications' || it.route === AppRoutes.notificationsScreen) {
          return { ...it, route: AppRoutes.notificationsScreen };
        }
        if (it.id === 'notificationSettings' || it.route === AppRoutes.notificationSettingsScreen) {
          return { ...it, route: AppRoutes.notificationSettingsScreen };
        }
        return it;
      });

      if (!hasNotif && sec.id === 'my-account') {
        items = [
          ...items,
          {
            id: 'notifications',
            order: items.length + 1,
            labelKey: 'profile.notifications',
            defaultLabel: 'Notifications',
            subtitle: 'Daily horoscopes, muhurat & chat alerts',
            icon: 'notifications_outlined',
            route: AppRoutes.notificationsScreen,
            active: true,
          },
        ];
      }

      if (!hasNotifSettings && sec.id === 'preferences') {
        items = [
          ...items,
          {
            id: 'notificationSettings',
            order: items.length + 1,
            labelKey: 'profile.notificationSettings',
            defaultLabel: 'Notification Settings',
            subtitle: 'Manage reminders, panchang & astro alerts',
            icon: 'tune_outlined',
            route: AppRoutes.notificationSettingsScreen,
            active: true,
          },
        ];
      }

      return { ...sec, items };
    });
  };

  const rawUnreadNotificationsCount = useNotificationStore((s) => s.unreadCount);
  const unreadNotificationsCount = isAuth ? rawUnreadNotificationsCount : 0;

  // 1. Fetch live dynamic profile configuration from Admin Dashboard API
  const fetchDynamicProfileConfig = useCallback(async (skipCacheHydrate = false) => {
    try {
      // First load from local storage only on initial mount
      if (!skipCacheHydrate) {
        const cached = await AsyncStorage.getItem(STORAGE_PROFILE_CONFIG_KEY);
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed && Array.isArray(parsed.sections)) {
              setConfig((prev) => ({
                ...prev,
                ...parsed,
                sections: ensureNotificationItems(parsed.sections),
              }));
            }
          } catch {}
        }
      }

      // Fetch live from server with strict cache-busting so Admin edits always appear immediately
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(`${API_ENDPOINTS.profile}?_t=${Date.now()}`, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.config) {
          const normalized = {
            ...DEFAULT_PROFILE_CONFIG,
            ...data.config,
            sections: Array.isArray(data.config.sections)
              ? ensureNotificationItems(data.config.sections)
              : DEFAULT_PROFILE_CONFIG.sections,
          };
          setConfig(normalized);
          await AsyncStorage.setItem(STORAGE_PROFILE_CONFIG_KEY, JSON.stringify(normalized));
        }
      }
    } catch {
      // Offline fallback already loaded from cache or default
    }
  }, []);

  const loadUserData = async () => {
    try {
      const isUserLoggedIn = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));
      if (!isUserLoggedIn) {
        setProfileData({
          name: config.welcomeGuestText.split('•')[0].trim() || 'Guest',
          email: config.guestSubtitle,
          dob: 'Sign in to view',
          tob: 'Sign in to view',
          pob: 'Sign in to view',
          zodiac: config.defaultZodiac,
          zodiacSymbol: getZodiacSymbol(config.defaultZodiac),
          moonSign: config.defaultMoonSign,
          moonSymbol: getZodiacSymbol(config.defaultMoonSign),
          nakshatra: config.defaultNakshatra,
        });
        return;
      }

      const cleanPhone = authUser?.phone ? authUser.phone.replace(/\D/g, '') : null;
      const userKey = authUser?.uid ? `astroparihar_user_birth_details_${authUser.uid}` : null;
      const phoneKey = cleanPhone ? `astroparihar_user_birth_details_${cleanPhone}` : null;
      let storedDetails: any = null;

      if (userKey) {
        const raw = await AsyncStorage.getItem(userKey);
        if (raw) storedDetails = JSON.parse(raw);
      }
      if (!storedDetails && phoneKey) {
        const raw = await AsyncStorage.getItem(phoneKey);
        if (raw) storedDetails = JSON.parse(raw);
      }
      if (!storedDetails) {
        const raw = await AsyncStorage.getItem('astroparihar_user_birth_details');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (!parsed.uid || parsed.uid === authUser?.uid || (parsed.phone && parsed.phone === authUser?.phone)) {
            storedDetails = parsed;
          }
        }
      }

      const active = useBirthProfileStore.getState().activeProfile;
      const baseName = active?.name?.trim() || authUser?.name?.trim() || storedDetails?.name?.trim() || authUser?.phone || 'Seeker';
      const baseEmail = authUser?.phone || authUser?.email || storedDetails?.email || 'Registered User';
      const baseDob = active?.dob || authUser?.dob || storedDetails?.dob || '';
      const baseTob = active?.time || authUser?.tob || storedDetails?.tob || '';
      const basePob = active?.place || authUser?.pob || storedDetails?.pob || '';
      const baseGender = active?.gender || authUser?.gender || storedDetails?.gender || 'Male';

      let zodiac = active?.zodiac || authUser?.zodiac || storedDetails?.zodiac || config.defaultZodiac;
      let zodiacSymbol = getZodiacSymbol(zodiac);
      let moonSign = active?.moonSign || authUser?.moonSign || storedDetails?.moonSign || config.defaultMoonSign;
      let moonSymbol = getZodiacSymbol(moonSign);
      let nakshatra = active?.nakshatra || authUser?.nakshatra || storedDetails?.nakshatra || config.defaultNakshatra;

      if (baseDob) {
        try {
          const chart = await fetchCalculatedKundli({
            dob: baseDob,
            tob: baseTob || '12:00 PM',
            pob: basePob || 'Delhi, India',
            name: baseName,
            gender: baseGender,
          });
          if (chart) {
            if (chart.ascendant?.sign) {
              zodiac = chart.ascendant.sign;
              zodiacSymbol = getZodiacSymbol(chart.ascendant.sign);
            }
            if (chart.moonSign) {
              moonSign = chart.moonSign;
              moonSymbol = getZodiacSymbol(chart.moonSign);
            }
            if (chart.nakshatra) {
              nakshatra = chart.nakshatra;
            }
          }
        } catch {}
      }

      setProfileData({
        name: baseName,
        email: baseEmail,
        dob: baseDob || 'Not specified',
        tob: baseTob || 'Not specified',
        pob: basePob || 'Not specified',
        zodiac,
        zodiacSymbol,
        moonSign,
        moonSymbol,
        nakshatra,
      });

      // Load dynamic report & consultation counts
      try {
        const storedReports = await AsyncStorage.getItem('astroparihar_kundli_reports');
        if (storedReports) {
          const parsed = JSON.parse(storedReports);
          if (Array.isArray(parsed)) setReportCount(parsed.length);
        }
      } catch {}

      try {
        const storedHist = await AsyncStorage.getItem('astroparihar_consultation_history');
        if (storedHist) {
          const parsed = JSON.parse(storedHist);
          if (Array.isArray(parsed)) setConsultationCount(parsed.length);
        }
      } catch {}
    } catch {}
  };

  useEffect(() => {
    fetchDynamicProfileConfig(false);
    useSupportLegalStore.getState().fetchContent();
    if (isAuth) {
      useNotificationStore.getState().fetchNotifications();
    } else {
      useNotificationStore.getState().resetForGuest();
    }
  }, [isAuth, fetchDynamicProfileConfig]);

  useFocusEffect(
    useCallback(() => {
      fetchDynamicProfileConfig(true);
      loadUserData();
    }, [fetchDynamicProfileConfig, isAuth, activeProfile?.id, activeProfile?.dob, authUser?.dob])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        fetchDynamicProfileConfig(true);
      }
    });
    return () => sub.remove();
  }, [fetchDynamicProfileConfig]);

  // Load cloud birth profiles only on mount / account switch (never re-fetch over in-flight profile edits)
  useEffect(() => {
    if (isAuthenticated) {
      loadProfiles().then(() => loadUserData()).catch(() => loadUserData());
    } else {
      loadUserData();
    }
    getWalletBalance().then(setWalletBalance);
    const unsub = subscribeWallet(setWalletBalance);
    return () => unsub();
  }, [authUser?.uid, authUser?.phone, isAuthenticated]);

  // Recompute displayed profile card + signs whenever active profile or authUser details update
  useEffect(() => {
    loadUserData();
  }, [
    authUser?.uid,
    authUser?.phone,
    authUser?.dob,
    authUser?.tob,
    authUser?.pob,
    authUser?.name,
    authUser?.email,
    isAuthenticated,
    activeProfile?.id,
    activeProfile?.name,
    activeProfile?.dob,
    activeProfile?.time,
    activeProfile?.place,
    activeProfile?.zodiac,
    activeProfile?.moonSign,
    activeProfile?.nakshatra,
  ]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      fetchDynamicProfileConfig(true),
      isAuth
        ? useNotificationStore.getState().fetchNotifications()
        : useNotificationStore.getState().resetForGuest(),
      loadProfiles().then(() => loadUserData()).catch(() => loadUserData()),
      getWalletBalance().then(setWalletBalance),
    ]);
    setRefreshing(false);
  };

  const openEditModal = () => {
    setEditName(activeProfile?.name?.trim() || (profileData.name !== 'Guest' && profileData.name !== 'Seeker' ? profileData.name : authUser?.name || ''));
    setEditEmail(profileData.email !== 'Sign in to sync your profile' ? profileData.email : authUser?.phone || '');
    const rawDob = activeProfile?.dob || (profileData.dob !== 'Not specified' && profileData.dob !== 'Sign in to view' ? profileData.dob : authUser?.dob || '');
    setEditDob(formatDobToDDMMYYYY(rawDob));
    setEditTob(activeProfile?.time || (profileData.tob !== 'Not specified' && profileData.tob !== 'Sign in to view' ? profileData.tob : authUser?.tob || ''));
    setEditPob(activeProfile?.place || (profileData.pob !== 'Not specified' && profileData.pob !== 'Sign in to view' ? profileData.pob : authUser?.pob || ''));
    setEditSheetOpen(true);
  };

  const handlePickEditDob = async () => {
    try {
      const initialDate = parseDobToDate(editDob);
      const chosen = await pickDate({
        value: initialDate,
        minimumDate: new Date(1900, 0, 1),
        maximumDate: new Date(),
      });
      if (chosen) {
        setEditDob(formatDobToDDMMYYYY(chosen));
      }
    } catch {}
  };

  const handlePickEditTob = async () => {
    try {
      const chosen = await pickTime({
        value: parseTimeToDate(editTob),
      });
      if (chosen) {
        setEditTob(formatTimeOfDay(chosen));
      }
    } catch {}
  };

  const saveProfileEdits = async () => {
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      const formattedDob = formatDobToDDMMYYYY(editDob);
      const updated = {
        name: editName.trim() || profileData.name,
        email: editEmail.trim() || profileData.email,
        dob: formattedDob || (profileData.dob !== 'Not specified' ? profileData.dob : ''),
        tob: editTob.trim() || (profileData.tob !== 'Not specified' ? profileData.tob : ''),
        pob: editPob.trim() || (profileData.pob !== 'Not specified' ? profileData.pob : ''),
      };

      const currentActive = useBirthProfileStore.getState().activeProfile || activeProfile;
      if (currentActive?.id) {
        const savedBp = await updateProfile(currentActive.id, {
          name: updated.name,
          dob: updated.dob,
          time: updated.tob,
          place: updated.pob,
        });
        const isSelfProfile =
          !currentActive.type ||
          currentActive.type === 'Myself' ||
          currentActive.id === 'self_profile';
        if (!savedBp || !savedBp.active) {
          await updateUserProfile(updated);
        } else if (
          updated.email &&
          updated.email !== profileData.email &&
          (isSelfProfile || updated.email !== authUser?.email)
        ) {
          await updateUserProfile({ email: updated.email });
        }
      } else {
        await updateUserProfile(updated);
      }
      setProfileData((prev) => ({
        ...prev,
        ...updated,
      }));
      Keyboard.dismiss();
      setEditSheetOpen(false);
      showSnackBar('Profile details saved successfully!', colors.surfaceVariant);
      await loadUserData();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmSignOut = async () => {
    await logout();
    await useBirthProfileStore.getState().clearProfiles();
    setProfileData({
      name: 'Guest',
      email: config.guestSubtitle,
      dob: 'Sign in to view',
      tob: 'Sign in to view',
      pob: 'Sign in to view',
      zodiac: config.defaultZodiac,
      zodiacSymbol: getZodiacSymbol(config.defaultZodiac),
      moonSign: config.defaultMoonSign,
      moonSymbol: getZodiacSymbol(config.defaultMoonSign),
      nakshatra: config.defaultNakshatra,
    });
    showSnackBar('Signed out safely', colors.surfaceVariant);
    go(AppRoutes.signInScreen);
  };

  const handleSignOutPress = () => {
    showConfirmDialog({
      title: config.signOutConfirmTitle || t('profile.signOut', 'Sign Out'),
      message: config.signOutConfirmMessage || t('profile.signOutConfirm', 'Are you sure you want to sign out? Your astrological charts will remain securely saved.'),
      icon: 'logout_rounded',
      tone: 'danger',
      cancelable: true,
      buttons: [
        { text: config.cancelButtonText || t('profile.cancel', 'Cancel'), style: 'cancel' },
        { text: config.signOutButtonText || t('profile.signOut', 'Sign Out'), style: 'destructive', onPress: handleConfirmSignOut },
      ],
    });
  };

  const handleDeleteAccountPress = () => {
    showConfirmDialog({
      title: config.deleteAccountConfirmTitle || 'Delete Account Permanently?',
      message:
        config.deleteAccountConfirmMessage ||
        'Are you sure you want to permanently delete your AstroParihar account?\n\nAll your Janam Kundli charts, consultations, wallet balance, and birth profiles will be erased forever.\n\nOnce deleted, this phone number cannot be reused to log in.',
      icon: 'delete_forever_rounded',
      tone: 'danger',
      cancelable: true,
      buttons: [
        { text: config.cancelButtonText || 'Cancel', style: 'cancel' },
        {
          text: config.deleteAccountButtonText || 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            try {
              await requestPermanentAccountDeletion({
                phone: authUser?.phone,
                uid: authUser?.uid,
              });
              setProfileData({
                name: 'Guest',
                email: config.guestSubtitle,
                dob: 'Sign in to view',
                tob: 'Sign in to view',
                pob: 'Sign in to view',
                zodiac: config.defaultZodiac,
                zodiacSymbol: getZodiacSymbol(config.defaultZodiac),
                moonSign: config.defaultMoonSign,
                moonSymbol: getZodiacSymbol(config.defaultMoonSign),
                nakshatra: config.defaultNakshatra,
              });
              showConfirmDialog({
                title: config.deleteAccountSuccessTitle || 'Account Deleted',
                message:
                  config.deleteAccountSuccessMessage ||
                  'Your account has been deleted. You can no longer log in with this phone number.',
                icon: 'check_circle_outline_rounded',
                tone: 'info',
              });
              showSnackBar(config.deleteAccountSuccessTitle || 'Account deleted permanently', '#CF4444');
              go(AppRoutes.initial);
            } catch (err: any) {
              showSnackBar('Error deleting account: ' + err?.message, '#CF4444');
            }
          },
        },
      ],
    });
  };

  const handleMenuItemPress = (it: DynamicProfileMenuItem) => {
    if (it.action === 'languageModal') {
      setLanguageModalOpen(true);
      return;
    }
    if (it.action === 'themeToggle') {
      const nextTheme = selectedTheme === 'Light Vedic' ? 'Dark Cosmic' : 'Light Vedic';
      setTheme(nextTheme);
      showSnackBar(`Theme switched to ${nextTheme}`);
      return;
    }
    if (it.action === 'currencyToggle') {
      toggleCurrency();
      showSnackBar(`Currency switched to ${currencyCode === 'INR' ? '$ USD (Abroad)' : '₹ INR (India)'}`);
      return;
    }

    const AUTH_REQUIRED_ROUTES = new Set([
      AppRoutes.myKundliScreen,
      AppRoutes.kundliReportsScreen,
      AppRoutes.matchReportsScreen,
      AppRoutes.panchangScreen,
      AppRoutes.savedAstrologersScreen,
      AppRoutes.consultationHistoryScreen,
      AppRoutes.birthProfilesScreen,
      AppRoutes.remediesScreen,
      AppRoutes.walletScreen,
    ]);

    if (!isAuth && it.route && AUTH_REQUIRED_ROUTES.has(it.route as any)) {
      go(AppRoutes.signInScreen);
      return;
    }

    if (it.route) {
      push(it.route);
    }
  };

  // Resolve dynamic localized label
  const resolveLabel = (labelKey?: string, defaultLabel?: string) => {
    const key = labelKey || defaultLabel || '';
    if (!key) return '';
    return t(key, defaultLabel || key);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="profile.screen">
      <AppBar
        title={config.headerTitle || t('profile.title', 'Profile')}
        backgroundColor={colors.background}
        backColor={colors.textPrimary}
        actions={[
          <Pressable
            key="profile-bell"
            testID="profile.notificationsBell"
            onPress={() => push(AppRoutes.notificationsScreen)}
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.cardBorder,
              marginRight: 6,
            }}
            accessibilityRole="button"
            accessibilityLabel={`Notifications${unreadNotificationsCount > 0 ? `, ${unreadNotificationsCount} unread` : ''}`}
          >
            <AppIcon name="notifications_outlined" color={colors.goldAccent} size={19} />
            {unreadNotificationsCount > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  paddingHorizontal: 3.5,
                  backgroundColor: '#CF4444',
                  borderWidth: 1.5,
                  borderColor: colors.background,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '800' }}>
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </Text>
              </View>
            ) : null}
          </Pressable>,
          {
            icon: isAuth ? 'edit_note_rounded' : 'login_rounded',
            color: colors.goldAccent,
            onPress: isAuth ? openEditModal : () => go(AppRoutes.signInScreen),
            testID: isAuth ? 'profile.settings' : 'profile.appBarSignIn',
          },
        ]}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(160, insets.bottom + 110) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.goldAccent]}
            tintColor={colors.goldAccent}
          />
        }
      >
        {/* User Card - Dynamic Devotee Profile Header */}
        <View
          style={{
            marginHorizontal: 20,
            marginTop: 8,
            marginBottom: 16,
            padding: 20,
            borderRadius: 24,
            borderWidth: 1.2,
            borderColor: colors.cardBorder,
            backgroundColor: colors.surface,
            alignItems: 'center',
            shadowColor: '#000',
            shadowOpacity: colors.isLight ? 0.04 : 0.2,
            shadowRadius: 8,
            elevation: 2,
          }}
        >
          <Pressable onPress={isAuth ? openEditModal : () => go(AppRoutes.signInScreen)} style={{ position: 'relative' }}>
            <View
              style={{
                width: 82,
                height: 82,
                borderRadius: 41,
                borderWidth: 2,
                borderColor: colors.goldAccent,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 15 : 22),
              }}
            >
              <Text style={{ fontSize: isAuth ? 32 : 36, color: colors.goldAccent, fontWeight: '800' }}>
                {isAuth ? (profileData.name[0] || 'U').toUpperCase() : '👤'}
              </Text>
            </View>
            {isAuth && (
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: colors.goldAccent,
                  borderWidth: 2,
                  borderColor: colors.background,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="edit_rounded" color="#080D1A" size={14} />
              </View>
            )}
          </Pressable>

          <Pressable onPress={isAuth ? openEditModal : () => go(AppRoutes.signInScreen)}>
            <Text style={{ marginTop: 12, color: colors.textPrimary, fontSize: 21, fontWeight: '800' }}>
              {isAuth ? profileData.name : (config.welcomeGuestText || t('Guest Seeker', 'Guest Seeker'))}
            </Text>
          </Pressable>

          <Text style={{ marginTop: 2, color: colors.textMuted, fontSize: 13, textAlign: 'center' }}>
            {isAuth ? profileData.email : (config.guestSubtitle || t('Sign in to access your sacred astrology profile', 'Sign in to access your sacred astrology profile'))}
          </Text>

          {isAuth && (
            <Pressable
              onPress={() => setFamilyModalOpen(true)}
              style={{
                marginTop: 10,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 100,
                backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 22 : 32),
                borderWidth: 1,
                borderColor: withAlpha(colors.goldAccent, 85),
              }}
            >
              <Text style={{ fontSize: 13 }}>{activeProfile?.emoji || '🧘'}</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: colors.isLight ? AppColors.primary : colors.goldAccent,
                  marginLeft: 6,
                }}
              >
                {`${activeProfile?.type || 'Myself'} • ${config.switchProfileSuffix || 'Switch Profile'}`}
              </Text>
              <AppIcon name="arrow_drop_down" size={16} color={colors.goldAccent} />
            </Pressable>
          )}

          {!isAuth && (
            <Pressable
              onPress={() => go(AppRoutes.signInScreen)}
              style={{
                marginTop: 12,
                paddingHorizontal: 20,
                paddingVertical: 9,
                borderRadius: 22,
                backgroundColor: '#713B32',
                borderWidth: 1.2,
                borderColor: colors.goldAccent,
                flexDirection: 'row',
                alignItems: 'center',
                shadowColor: colors.goldAccent,
                shadowOpacity: 0.2,
                shadowRadius: 6,
                elevation: 3,
              }}
            >
              <AppIcon name="login_rounded" size={16} color="#FFFFFF" />
              <Text style={{ marginLeft: 8, color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' }}>
                {config.guestSignInButtonText || t('Sign In / Register', 'Sign In / Register')}
              </Text>
            </Pressable>
          )}

          {/* Quick Stats: Dynamic Visibility & Labels - ONLY when authenticated */}
          {isAuth && (config.showConsultationStat || config.showReportsStat || config.showWalletStat) && (
            <View style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center' }}>
              {config.showConsultationStat && (
                <Pressable onPress={() => push(AppRoutes.consultationHistoryScreen)}>
                  <ProfileStat
                    label={config.consultationStatLabel || t('profile.consultations', 'Consultations')}
                    value={String(consultationCount)}
                    colors={colors}
                  />
                </Pressable>
              )}

              {config.showConsultationStat && config.showReportsStat && (
                <View style={{ height: 30, width: 1, marginHorizontal: 20, backgroundColor: colors.divider }} />
              )}

              {config.showReportsStat && (
                <Pressable onPress={() => push(AppRoutes.kundliReportsScreen)}>
                  <ProfileStat
                    label={config.reportsStatLabel || t('profile.reports', 'Reports')}
                    value={String(reportCount)}
                    colors={colors}
                  />
                </Pressable>
              )}

              {config.showReportsStat && config.showWalletStat && (
                <View style={{ height: 30, width: 1, marginHorizontal: 20, backgroundColor: colors.divider }} />
              )}

              {config.showWalletStat && (
                <Pressable onPress={() => push(AppRoutes.walletScreen)}>
                  <ProfileStat
                    label={config.walletStatLabel || t('profile.wallet', 'Wallet')}
                    value={formatPrice(walletBalance)}
                    colors={colors}
                  />
                </Pressable>
              )}
            </View>
          )}

          {/* Account status badge */}
          {isAuth && (
            <Pressable
              testID="profile.premium"
              style={{
                marginTop: 18,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 20,
                backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 20 : 25),
                borderWidth: 1,
                borderColor: colors.cardBorder,
              }}
            >
              <Text style={{ fontSize: 14 }}>⭐</Text>
              <Text style={{ marginLeft: 6, color: colors.goldAccent, fontSize: 13, fontWeight: '700' }}>
                {config.defaultMemberBadge || t('profile.premium', 'AstroParihar Member')}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Dynamic Sacred Birth Details & Location Card - ONLY when authenticated */}
        {isAuth && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 16,
              padding: 18,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : 'rgba(201,168,76,0.25)',
              shadowColor: colors.isLight ? '#C9A84C' : '#000',
              shadowOpacity: colors.isLight ? 0.06 : 0.2,
              shadowRadius: 8,
              elevation: 2,
            }}
          >
            {/* Header row */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 18 : 25),
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: withAlpha(colors.goldAccent, 50),
                  }}
                >
                  <AppIcon name="cake_rounded" size={17} color={colors.goldAccent} />
                </View>
                <View style={{ marginLeft: 10, marginRight: 8, flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '800' }}>
                    {config.birthDetailsCardTitle || t('Birth Details & Location', 'Birth Details & Location')}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {config.birthDetailsCardSubtitle || t('Verified Vedic Kundli Baseline', 'Verified Vedic Kundli Baseline')}
                  </Text>
                </View>
              </View>

              <Pressable
                testID="profile.editBirthDetails"
                onPress={openEditModal}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 12,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 15 : 20),
                  borderWidth: 1,
                  borderColor: withAlpha(colors.goldAccent, 40),
                }}
              >
                <AppIcon name="edit_rounded" size={13} color={colors.goldAccent} />
                <Text style={{ marginLeft: 4, color: colors.goldAccent, fontSize: 11.5, fontWeight: '700' }}>
                  {config.editButtonLabel || t('Edit', 'Edit')}
                </Text>
              </Pressable>
            </View>

            {/* Grid of details */}
            <View style={{ gap: 10 }}>
              {/* Row 1: DOB and Birth Time */}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {/* DOB Tile */}
                <View
                  style={{
                    flex: 1,
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <AppIcon name="calendar_month_rounded" size={14} color={colors.goldAccent} />
                    <Text style={{ marginLeft: 6, color: colors.textMuted, fontSize: 10.5, fontWeight: '600', textTransform: 'uppercase' }}>
                      {t('Date of Birth', 'Date of Birth')}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {formatDisplayDob(profileData.dob)}
                  </Text>
                </View>

                {/* Birth Time Tile */}
                <View
                  style={{
                    flex: 1,
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <AppIcon name="access_time_rounded" size={14} color={colors.goldAccent} />
                    <Text style={{ marginLeft: 6, color: colors.textMuted, fontSize: 10.5, fontWeight: '600', textTransform: 'uppercase' }}>
                      {t('Birth Time', 'Birth Time')}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {profileData.tob || 'Not specified'}
                  </Text>
                </View>
              </View>

              {/* Row 2: Birth Location Tile */}
              <View
                style={{
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.surfaceVariant,
                  borderWidth: 1,
                  borderColor: colors.cardBorder,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                  <AppIcon name="location_on_rounded" size={14} color={colors.goldAccent} />
                  <Text style={{ marginLeft: 6, color: colors.textMuted, fontSize: 10.5, fontWeight: '600', textTransform: 'uppercase' }}>
                    {t('Birth Place / Location', 'Birth Place / Location')}
                  </Text>
                </View>
                <Text numberOfLines={2} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700', lineHeight: 18 }}>
                  {profileData.pob || 'Not specified'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Dynamic Astro Kundli Trio - ONLY when authenticated */}
        {isAuth && config.showAstroTrio !== false && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 16,
              paddingVertical: 18,
              paddingHorizontal: 12,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : 'rgba(201,168,76,0.22)',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              shadowColor: colors.isLight ? '#C9A84C' : '#000',
              shadowOpacity: colors.isLight ? 0.08 : 0.2,
              shadowRadius: 10,
              elevation: 2,
            }}
          >
            <AstroStat
              symbol={profileData.zodiacSymbol}
              value={profileData.zodiac}
              label={config.zodiacStatLabel || t('profile.zodiac', 'Zodiac')}
              colors={colors}
            />
            <View style={{ width: 1, height: 64, backgroundColor: colors.isLight ? 'rgba(201,168,76,0.3)' : 'rgba(201,168,76,0.2)', marginHorizontal: 2 }} />
            <AstroStat
              symbol={profileData.moonSymbol}
              value={profileData.moonSign}
              label={config.moonSignStatLabel || t('profile.moonSign', 'Moon Sign')}
              colors={colors}
            />
            <View style={{ width: 1, height: 64, backgroundColor: colors.isLight ? 'rgba(201,168,76,0.3)' : 'rgba(201,168,76,0.2)', marginHorizontal: 2 }} />
            <AstroStat
              symbol="⭐"
              value={profileData.nakshatra}
              label={config.nakshatraStatLabel || t('profile.nakshatra', 'Nakshatra')}
              colors={colors}
            />
          </View>
        )}

        {/* Dynamic VIP Gold Member Promo Banner - ONLY when authenticated */}
        {isAuth && config.vipEnabled && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 16,
              padding: 18,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.goldAccent,
              shadowColor: colors.goldAccent,
              shadowOpacity: 0.16,
              shadowRadius: 8,
              elevation: 3,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 8,
                  backgroundColor: withAlpha(colors.goldAccent, 25),
                  borderWidth: 1,
                  borderColor: withAlpha(colors.goldAccent, 70),
                }}
              >
                <Text style={{ color: colors.goldAccent, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 }}>
                  {config.vipBadge || 'ASTROPARIHAR GOLD'}
                </Text>
              </View>
              <Text style={{ fontSize: 18 }}>{config.vipEmoji || '👑'}</Text>
            </View>

            <Text style={{ marginTop: 8, color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
              {config.vipTitle || 'Unlock Sacred Kundli & Infinite Wisdom'}
            </Text>
            <Text style={{ marginTop: 4, color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
              {config.vipSubtitle ||
                'Unlimited Kundli matching, detailed Mahadasha PDF reports, and 24/7 AI consultations.'}
            </Text>

            <Pressable
              onPress={() => push(config.vipCtaRoute || AppRoutes.walletScreen)}
              style={{
                marginTop: 12,
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: '#713B32',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>
                {config.vipCtaText || 'Upgrade to Gold Seeker'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* If user is NOT authenticated, show a dedicated "Sign In to Access Your Astrology Profile" Card */}
        {!isAuth && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 18,
              padding: 20,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.goldAccent,
              shadowColor: colors.goldAccent,
              shadowOpacity: colors.isLight ? 0.08 : 0.2,
              shadowRadius: 8,
              elevation: 3,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 20 : 30),
                  borderWidth: 1.2,
                  borderColor: colors.goldAccent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="lock_outline_rounded" color={colors.goldAccent} size={22} />
              </View>
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                  {config.guestCardTitle || t('Sign In to AstroParihar', 'Sign In to AstroParihar')}
                </Text>
                <Text style={{ marginTop: 2, color: colors.textMuted, fontSize: 12 }}>
                  {config.guestCardSubtitle || t('Sign in to unlock your full spiritual profile', 'Sign in to unlock your full spiritual profile')}
                </Text>
              </View>
            </View>

            <Text style={{ marginTop: 12, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
              {config.guestCardNotice ||
                t(
                  'profile.guestSignInNotice',
                  'Sign in to access your personal Kundli, birth charts, detailed reports, daily Panchang, saved astrologers, wallet & transaction receipts.'
                )}
            </Text>

            <View style={{ marginTop: 14, gap: 8 }}>
              {(config.guestCardFeatures && config.guestCardFeatures.length > 0
                ? config.guestCardFeatures.map((text, idx) => ({
                    icon: ['auto_stories', 'description_outlined', 'calendar_today_outlined', 'star_outline', 'account_balance_wallet_outlined'][idx % 5],
                    text,
                  }))
                : [
                    { icon: 'auto_stories', text: 'My Kundli & Birth Chart' },
                    { icon: 'description_outlined', text: 'Kundli & Service Reports' },
                    { icon: 'calendar_today_outlined', text: 'Panchang & Auspicious Muhurat' },
                    { icon: 'star_outline', text: 'Saved Astrologers' },
                    { icon: 'account_balance_wallet_outlined', text: 'Wallet Balance & Transactions' },
                  ]
              ).map((item) => (
                <View key={item.text} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <AppIcon name={item.icon} size={15} color={colors.goldAccent} />
                  <Text style={{ marginLeft: 8, color: colors.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                    {t(item.text, item.text)}
                  </Text>
                </View>
              ))}
            </View>

            <Pressable
              testID="profile.guestSignInCta"
              onPress={() => go(AppRoutes.signInScreen)}
              style={{
                marginTop: 18,
                paddingVertical: 12,
                borderRadius: 14,
                backgroundColor: '#713B32',
                borderWidth: 1,
                borderColor: colors.goldAccent,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
              }}
            >
              <AppIcon name="login_rounded" color="#FFFFFF" size={17} />
              <Text style={{ marginLeft: 8, color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
                {config.guestSignInButtonText || t('Sign In / Register', 'Sign In / Register')}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Dynamic Menu Sections from Admin Dashboard: 100% Dynamic Engine */}
        {config.sections
          ?.filter((sec) => sec.active !== false)
          ?.sort((a, b) => (a.order || 0) - (b.order || 0))
          ?.map((section) => {
            const activeItems = section.items
              ?.filter((it) => it.active !== false)
              ?.sort((a, b) => (a.order || 0) - (b.order || 0));

            if (!activeItems || activeItems.length === 0) return null;

            return (
              <View key={section.id} style={{ marginHorizontal: 20, marginBottom: 16 }}>
                <Text
                  style={{
                    marginLeft: 4,
                    marginBottom: 10,
                    color: colors.textMuted,
                    fontSize: 11,
                    fontWeight: '700',
                    letterSpacing: 1.2,
                  }}
                >
                  {resolveLabel(section.labelKey, section.title)}
                </Text>

                <View
                  style={{
                    backgroundColor: colors.surface,
                    borderRadius: 20,
                    borderWidth: 1.2,
                    borderColor: colors.cardBorder,
                    overflow: 'hidden',
                    shadowColor: '#000',
                    shadowOpacity: colors.isLight ? 0.03 : 0.15,
                    shadowRadius: 6,
                    elevation: 2,
                  }}
                >
                  {activeItems.map((it, i) => {
                    let trailingValue: string | undefined = it.value;
                    if (it.action === 'languageModal') trailingValue = selectedLanguage;
                    if (it.action === 'themeToggle')
                      trailingValue = selectedTheme === 'Light Vedic' ? 'Light' : 'Dark';
                    if (it.action === 'currencyToggle')
                      trailingValue = currencyCode === 'INR' ? '₹ INR' : '$ USD';

                    const itemDisplayLabel = resolveLabel(it.labelKey, it.defaultLabel);
                    const dynamicBadge =
                      (it.id === 'notifications' || it.route === AppRoutes.notificationsScreen) &&
                      unreadNotificationsCount > 0
                        ? `${unreadNotificationsCount} New`
                        : it.badge;

                    return (
                      <View key={it.id}>
                        <Pressable
                          testID={`profile.menu.${it.id}`}
                          onPress={() => handleMenuItemPress(it)}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 16,
                            paddingVertical: 14,
                            backgroundColor: pressed ? withAlpha(colors.goldAccent, 10) : 'transparent',
                          })}
                        >
                          <View
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 12,
                              backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 16 : 24),
                              borderWidth: 1,
                              borderColor: withAlpha(colors.goldAccent, colors.isLight ? 35 : 55),
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <AppIcon name={it.icon} color={colors.goldAccent} size={19} />
                          </View>

                          <View style={{ marginLeft: 14, flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                                {itemDisplayLabel}
                              </Text>
                              {dynamicBadge && (
                                <View
                                  style={{
                                    marginLeft: 8,
                                    paddingHorizontal: 6,
                                    paddingVertical: 1.5,
                                    borderRadius: 6,
                                    backgroundColor: withAlpha(colors.goldAccent, 25),
                                    borderWidth: 1,
                                    borderColor: withAlpha(colors.goldAccent, 70),
                                  }}
                                >
                                  <Text style={{ color: colors.goldAccent, fontSize: 9.5, fontWeight: '700' }}>
                                    {dynamicBadge}
                                  </Text>
                                </View>
                              )}
                            </View>

                            {it.subtitle ? (
                              <Text numberOfLines={1} style={{ marginTop: 2, color: colors.textMuted, fontSize: 11 }}>
                                {it.subtitle}
                              </Text>
                            ) : null}
                          </View>

                          {trailingValue ? (
                            <Text
                              style={{
                                marginRight: 8,
                                color: colors.goldAccent,
                                fontSize: 12,
                                fontWeight: '700',
                              }}
                            >
                              {trailingValue}
                            </Text>
                          ) : null}

                          <AppIcon name="chevron_right_rounded" color={colors.textMuted} size={20} />
                        </Pressable>
                        {i < activeItems.length - 1 ? (
                          <View style={{ height: 1, marginLeft: 68, marginRight: 16, backgroundColor: colors.divider }} />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}

        {/* Account Actions: Sign Out & Delete Account (ONLY when authenticated) */}
        {isAuth && (
          <View style={{ marginHorizontal: 20, marginTop: 4, marginBottom: 16, gap: 10 }}>
            {/* Sign Out Button */}
            <Pressable
              testID="profile.signOut"
              onPress={handleSignOutPress}
              style={{
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: '#CF4444',
                backgroundColor: withAlpha('#CF4444', colors.isLight ? 12 : 20),
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <AppIcon name="logout_rounded" size={19} color="#CF4444" />
              <Text style={{ marginLeft: 8, color: '#CF4444', fontSize: 15, fontWeight: '700' }}>
                {config.signOutButtonText || t('profile.signOut', 'Sign Out')}
              </Text>
            </Pressable>

            {/* Delete Account Button */}
            <Pressable
              testID="profile.deleteAccount"
              onPress={handleDeleteAccountPress}
              style={{
                paddingVertical: 12,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: withAlpha('#CF4444', 35),
                backgroundColor: colors.isLight ? '#FFF5F5' : 'rgba(207,68,68,0.08)',
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <AppIcon name="delete_outline_rounded" size={18} color="#CF4444" />
              <Text style={{ marginLeft: 6, color: '#CF4444', fontSize: 13.5, fontWeight: '600' }}>
                {config.deleteAccountButtonText || 'Delete Account Permanently'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Dynamic App Version & Sanskrit Tagline Footer */}
        <View style={{ alignItems: 'center', marginTop: 8, marginBottom: 20 }}>
          <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700' }}>
            {config.sanskritTagline || '॥ लोकाः समस्ताः सुखिनो भवन्तु ॥'}
          </Text>
          <Text style={{ marginTop: 4, color: colors.textMuted, fontSize: 11.5 }}>
            {(config.appVersionText || `AstroParihar v${APP_VERSION} • Sacred Vedic Wisdom`)
              .replace(/v\d+(\.\d+)+/gi, `v${APP_VERSION}`)
              .replace('{version}', APP_VERSION)}
          </Text>
        </View>
      </ScrollView>

      {/* Language Selection Modal */}
      <PortalOverlay
        visible={languageModalOpen}
        onRequestClose={() => setLanguageModalOpen(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 20,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss language selector"
            onPress={() => setLanguageModalOpen(false)}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.65)' }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: 360,
              borderRadius: 24,
              backgroundColor: colors.isLight ? '#FFFDF9' : '#0D1B2A',
              borderWidth: 1.5,
              borderColor: colors.goldAccent,
              padding: 20,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                {config.selectLanguageTitle || 'Select Language'}
              </Text>
              <Pressable onPress={() => setLanguageModalOpen(false)} style={{ padding: 4 }}>
                <AppIcon name="close" color={colors.textSecondary} size={18} />
              </Pressable>
            </View>

            <View style={{ gap: 8 }}>
              {APP_LANGUAGES.map((lang) => {
                const isSelected = selectedLanguage === lang.name;
                return (
                  <Pressable
                    key={lang.name}
                    onPress={() => {
                      setLanguageModalOpen(false);
                      setLanguage(lang.name as AppLanguage);
                      showSnackBar(`Language updated to ${lang.nativeName}`);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: isSelected
                        ? withAlpha(colors.goldAccent, colors.isLight ? 20 : 30)
                        : colors.surfaceVariant,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.goldAccent : colors.cardBorder,
                    }}
                  >
                    <View>
                      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                        {lang.nativeName}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        {lang.name}
                      </Text>
                    </View>
                    {isSelected && <AppIcon name="check_circle" color={colors.goldAccent} size={18} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </PortalOverlay>

      {/* Edit Profile Sheet - 100% Dynamic Labels & Full Keyboard Scroll Support */}
      <BottomSheet
        visible={editSheetOpen}
        onClose={() => {
          Keyboard.dismiss();
          setEditSheetOpen(false);
        }}
        testID="profile.editSheet"
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            borderWidth: 1,
            borderColor: colors.cardBorder,
            height: '100%',
            maxHeight: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingHorizontal: 24,
              paddingTop: 18,
              paddingBottom: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.cardBorder,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: withAlpha(colors.goldAccent, 20),
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 10,
                }}
              >
                <AppIcon name="edit" size={18} color={colors.goldAccent} />
              </View>
              <View>
                <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
                  {config.editProfileTitle || t('profile.editProfile', 'Edit Profile Details')}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  {config.editProfileSubtitle || 'Manage personal Vedic information'}
                </Text>
              </View>
            </View>
            <Pressable onPress={() => setEditSheetOpen(false)} hitSlop={8} style={{ padding: 4 }}>
              <AppIcon name="close_rounded" color={colors.textMuted} size={22} />
            </Pressable>
          </View>

          {/* Scrollable Form Body with Clean Keyboard Handling */}
          <ScrollView
            ref={editScrollRef}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={true}
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: 24,
              paddingTop: 16,
              paddingBottom: 40,
            }}
          >
            {/* Full Name */}
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6 }}>
              {config.editNameLabel || 'Full Name'}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.surfaceVariant,
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: colors.cardBorder,
                paddingHorizontal: 12,
                minHeight: 50,
                marginBottom: 16,
              }}
            >
              <AppIcon name="person_outline" size={20} color={colors.goldAccent} style={{ marginRight: 8 }} />
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Full Name"
                placeholderTextColor={colors.textMuted}
                style={{
                  flex: 1,
                  fontSize: 14,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  paddingVertical: 12,
                }}
              />
            </View>

            {/* Phone / Email */}
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6 }}>
              {config.editPhoneOrEmailLabel || 'Phone / Email'}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.surfaceVariant,
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: colors.cardBorder,
                paddingHorizontal: 12,
                minHeight: 50,
                marginBottom: 16,
              }}
            >
              <AppIcon name="mail_outline" size={20} color={colors.goldAccent} style={{ marginRight: 8 }} />
              <TextInput
                value={editEmail}
                onChangeText={setEditEmail}
                placeholder="Phone or Email"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={{
                  flex: 1,
                  fontSize: 14,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  paddingVertical: 12,
                }}
              />
            </View>

            {/* Birth Date & Birth Time */}
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6 }}>
                  {config.editDobLabel || 'Date of Birth (DD/MM/YYYY)'}
                </Text>
                <Pressable
                  onPress={handlePickEditDob}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    minHeight: 50,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1.5,
                    borderColor: colors.cardBorder,
                  }}
                >
                  <AppIcon name="calendar_today" size={17} color={colors.goldAccent} style={{ marginRight: 8 }} />
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700', flex: 1 }}>
                    {editDob || 'DD/MM/YYYY'}
                  </Text>
                </Pressable>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6 }}>
                  {config.editTobLabel || 'Time of Birth'}
                </Text>
                <Pressable
                  onPress={handlePickEditTob}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    minHeight: 50,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1.5,
                    borderColor: colors.cardBorder,
                  }}
                >
                  <AppIcon name="schedule" size={17} color={colors.goldAccent} style={{ marginRight: 8 }} />
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700', flex: 1 }}>
                    {editTob || 'Select Time'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Birth Place Location Input */}
            <LocationSearchInput
              value={editPob}
              onChangeText={setEditPob}
              label={config.editPobLabel || 'Place of Birth (City, State, Country)'}
              placeholder="Enter birth place (e.g. Hyderabad, Guntur)"
            />
          </ScrollView>

          {/* Fixed Pinned Footer with Save Action Button - Always visible, never covered */}
          <View
            style={{
              paddingHorizontal: 24,
              paddingTop: 12,
              paddingBottom: Math.max(insets.bottom, 16),
              borderTopWidth: 1,
              borderTopColor: colors.cardBorder,
              backgroundColor: colors.surface,
            }}
          >
            <ElevatedButton
              label={savingProfile ? 'Saving Profile...' : (config.editSaveButtonText || 'Save Profile Details')}
              onPress={saveProfileEdits}
              disabled={savingProfile}
              loading={savingProfile}
              radius={14}
              paddingV={14}
              fontSize={14}
              fontWeight="800"
            />
          </View>
        </View>
      </BottomSheet>

      {/* Family Profile Switcher & Multi-profile Manager */}
      <FamilyProfileSwitcherModal
        visible={familyModalOpen}
        onClose={() => {
          setFamilyModalOpen(false);
          loadUserData();
        }}
        onProfileSelected={() => {
          loadUserData();
        }}
      />
    </View>
  );
}
