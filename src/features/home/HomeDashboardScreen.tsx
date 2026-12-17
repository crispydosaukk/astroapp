/**
 * Port of lib/presentation/home_dashboard_screen/ (screen + 7 widgets).
 * RefreshIndicator → RefreshControl (800 ms no-op refresh, same as source).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable, switcherEntering } from '@/components/AnimatedBox';
import { AppIcon } from '@/components/AppIcon';
import { AppImage } from '@/components/AppImage';
import { ProgressRing } from '@/components/common';
import { FamilyProfileSwitcherModal } from '@/components/FamilyProfileSwitcherModal';
import { PortalOverlay, showConfirmDialog } from '@/components/overlays';
import { lh, Text, TextInput } from '@/components/Text';
import { API_ENDPOINTS } from '@/config/api';
import { REMEDIES, Remedy } from '@/data/remedies';
import { useAuthStore } from '@/features/auth/authStore';
import { AppRoutes, push } from '@/navigation/routes';
import { fetchLiveHoroscopes } from '@/services/astrologyService';
import { fillCmsTemplate, useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { useBirthProfileStore } from '@/services/birthProfileStore';
import { AppLanguage, useLanguageStore } from '@/theme/languageStore';
import {
  CosmicInsight,
  DEFAULT_AI_ASTROLOGERS,
  DynamicPromotion,
  fetchAiAstrologers,
  fetchRealAstrologers,
  STORAGE_REAL_ASTROLOGERS_KEY,
  getDynamicCosmicInsights,
  getDynamicPromotions,
  LiveAstrologer,
  subscribeRealAstrologerUpdates,
} from '@/services/homeDataService';
import { useLocationStore } from '@/services/locationService';
import { useNotificationStore } from '@/services/notificationStore';
import { useCurrencyStore } from '@/services/currencyStore';
import { AppColors, argb, withAlpha } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';

function getGreeting(greetings: { morning: string; afternoon: string; evening: string }): string {
  const hour = new Date().getHours();
  if (hour < 12) return greetings.morning || 'Good Morning';
  if (hour < 17) return greetings.afternoon || 'Good Afternoon';
  return greetings.evening || 'Good Evening';
}

/* --------------------------------------------------------- HomeHeaderWidget */
const APP_HEADER_LANGUAGES: Array<{
  code: AppLanguage;
  nativeName: string;
  englishLabel: string;
  greetingSample: string;
  flagEmoji: string;
}> = [
    { code: 'Telugu', nativeName: 'తెలుగు', englishLabel: 'Telugu', greetingSample: 'నమస్కారం', flagEmoji: '☀️' },
    { code: 'Hindi', nativeName: 'हिन्दी', englishLabel: 'Hindi', greetingSample: 'नमस्ते', flagEmoji: '🕉️' },
    { code: 'English', nativeName: 'English', englishLabel: 'English', greetingSample: 'Namaste', flagEmoji: '✨' },
    { code: 'Tamil', nativeName: 'தமிழ்', englishLabel: 'Tamil', greetingSample: 'வணக்கம்', flagEmoji: '🪷' },
    { code: 'Kannada', nativeName: 'ಕನ್ನಡ', englishLabel: 'Kannada', greetingSample: 'ನಮಸ್ಕಾರ', flagEmoji: '🌿' },
    { code: 'Malayalam', nativeName: 'മലയാളം', englishLabel: 'Malayalam', greetingSample: 'നമസ്കാരം', flagEmoji: '🌙' },
  ];

function HomeHeader() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const homeCms = useAppScreensCmsStore((s) => s.config.home);
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuth = Boolean(isAuthenticated && user && (user.uid || user.phone));
  const activeProfile = useBirthProfileStore((s) => s.activeProfile);
  const loadProfiles = useBirthProfileStore((s) => s.loadProfiles);
  const rawUnreadCount = useNotificationStore((s) => s.unreadCount);
  const unreadNotificationsCount = isAuth ? rawUnreadCount : 0;
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      loadProfiles();
    }
  }, [isAuthenticated, user?.uid, user?.name]);

  const displayName = (isAuthenticated && (activeProfile?.name?.trim() || user?.name?.trim()))
    ? (activeProfile?.name?.trim() || user?.name?.trim() || 'User')
    : homeCms.guestName || 'Guest';
  const initial = (displayName[0] || 'G').toUpperCase();
  const greeting = getGreeting(homeCms.greetings);

  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const headerLanguages = (homeCms.languageModal?.languages?.length
    ? homeCms.languageModal.languages
    : APP_HEADER_LANGUAGES) as typeof APP_HEADER_LANGUAGES;
  const currentLang = headerLanguages.find((l) => l.code === selectedLanguage) || headerLanguages[0];

  const { location, isLoading, loadCached, detectLocation } = useLocationStore();

  useEffect(() => {
    loadCached().then(() => {
      detectLocation();
    });
  }, [loadCached, detectLocation]);

  const displayCity = location?.city || activeProfile?.place?.split(',')[0].trim() || user?.pob?.split(',')[0].trim() || homeCms.defaultCity || 'Mumbai';

  const handleLocationPress = () => {
    showConfirmDialog({
      title: homeCms.locationAlertTitle,
      message: location.formattedAddress
        ? `${location.formattedAddress}\n\n${homeCms.locationAlertSourceNote}`
        : `${displayCity}\n\n${homeCms.locationAlertSourceNote}`,
      icon: 'location_on_outlined',
      tone: 'gold',
      buttons: [
        { text: homeCms.locationAlertCancel, style: 'cancel' },
        { text: homeCms.locationAlertRefresh, onPress: () => { void detectLocation(true); } },
      ],
    });
  };

  return (
    <>
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 8,
          paddingBottom: 10,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: colors.cardBorder,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: colors.isLight ? 0.05 : 0.2,
          shadowRadius: 6,
          elevation: 3,
          zIndex: 20,
        }}
      >
        {/* User profile (Avatar + Name & Relationship pill + Greeting) */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flex: 1,
            marginRight: 6,
          }}
        >
          <Pressable
            testID="home.profile"
            onPress={() => push(AppRoutes.profileScreen)}
            accessibilityRole="button"
            accessibilityLabel={`Profile of ${displayName}`}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                borderWidth: 1.5,
                borderColor: colors.goldAccent,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 8,
              }}
            >
              <LinearGradient
                colors={['#713B32', '#552B24']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
              />
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>{initial}</Text>
            </View>
          </Pressable>

          <Pressable
            testID="home.profileSwitcher"
            onPress={() => {
              if (isAuthenticated) {
                setShowProfileSwitcher(true);
              } else {
                push(AppRoutes.profileScreen);
              }
            }}
            style={{ flex: 1, justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel={`Active profile: ${displayName}`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppIcon name="wb_sunny_rounded" color={colors.goldAccent} size={12} />
              <Text numberOfLines={1} ellipsizeMode="tail" style={{ marginLeft: 4, color: colors.isLight ? '#5A6A85' : '#8F9CAE', fontSize: 11, fontWeight: '600' }}>
                {greeting}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', flexShrink: 1 }}
              >
                {displayName}
              </Text>
              {isAuthenticated && (
                <AppIcon
                  name="keyboard_arrow_down_rounded"
                  size={18}
                  color={colors.goldAccent}
                  style={{ marginLeft: 3 }}
                />
              )}
            </View>
          </Pressable>
        </View>

        {/* Right Header Cluster: Language Selector + Location Badge + Notifications */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {/* Professional Language Selection Icon */}
          <Pressable
            testID="home.languagePill"
            onPress={() => setShowLanguageModal(true)}
            hitSlop={8}
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
              borderWidth: 1,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.32)' : argb('1AC9A84C'),
              marginRight: 6,
            }}
            accessibilityRole="button"
            accessibilityLabel={`Language: ${currentLang.nativeName}`}
          >
            <AppIcon name="translate" color={colors.goldAccent} size={18} />
          </Pressable>

          {/* Location Badge */}
          <Pressable
            testID="home.location"
            onPress={handleLocationPress}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              height: 36,
              paddingHorizontal: 8,
              borderRadius: 18,
              backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
              borderWidth: 1,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.32)' : argb('1AC9A84C'),
            }}
            accessibilityRole="button"
            accessibilityLabel={`Current Location: ${displayCity}`}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={colors.goldAccent} style={{ width: 12, height: 12 }} />
            ) : (
              <AppIcon name="location_on_rounded" color={colors.goldAccent} size={13} />
            )}
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={{ marginLeft: 3, color: colors.textPrimary, fontSize: 11, fontWeight: '600', maxWidth: 60 }}
            >
              {displayCity}
            </Text>
          </Pressable>

          {/* Notifications Bell with Live Unread Badge */}
          <Pressable
            testID="home.notifications"
            onPress={() => push(AppRoutes.notificationsScreen)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
              borderWidth: 1,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.32)' : argb('1AC9A84C'),
              marginLeft: 6,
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
                  borderColor: colors.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '800' }}>
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      {/* Professional Language Selection Modal */}
      <PortalOverlay
        visible={showLanguageModal}
        onRequestClose={() => setShowLanguageModal(false)}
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
            onPress={() => setShowLanguageModal(false)}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.65)' }}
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
              shadowColor: colors.goldAccent,
              shadowOpacity: 0.25,
              shadowRadius: 16,
              elevation: 8,
            }}
          >
            {/* Modal Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: colors.isLight ? '#FFF3E0' : 'rgba(201,168,76,0.18)',
                    borderWidth: 1,
                    borderColor: colors.goldAccent,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 9,
                  }}
                >
                  <AppIcon name="translate" color={colors.goldAccent} size={17} />
                </View>
                <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                  {homeCms.languageModal.title}
                </Text>
              </View>

              <Pressable
                testID="home.languageModal.close"
                onPress={() => setShowLanguageModal(false)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: colors.isLight ? '#F0EAD6' : 'rgba(255,255,255,0.08)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="close" color={colors.textSecondary} size={16} />
              </Pressable>
            </View>

            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 16, lineHeight: 17 }}>
              {homeCms.languageModal.subtitle}
            </Text>

            {/* Language Options List */}
            <View style={{ gap: 8 }}>
              {headerLanguages.map((lang) => {
                const isSelected = selectedLanguage === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    testID={`home.langOption.${lang.code.toLowerCase()}`}
                    onPress={() => {
                      setShowLanguageModal(false);
                      setLanguage(lang.code);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      backgroundColor: isSelected
                        ? (colors.isLight ? '#FFF7E6' : 'rgba(201,168,76,0.18)')
                        : (colors.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.04)'),
                      borderWidth: isSelected ? 1.5 : 1,
                      borderColor: isSelected
                        ? colors.goldAccent
                        : (colors.isLight ? 'rgba(201,168,76,0.22)' : 'rgba(255,255,255,0.08)'),
                      shadowColor: isSelected ? colors.goldAccent : '#000',
                      shadowOpacity: isSelected ? 0.08 : 0,
                      shadowRadius: 4,
                      elevation: isSelected ? 1 : 0,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ fontSize: 16, marginRight: 10 }}>{lang.flagEmoji}</Text>
                      <View>
                        <Text
                          style={{
                            color: isSelected ? (colors.isLight ? '#713B32' : '#FFD700') : colors.textPrimary,
                            fontSize: 15,
                            fontWeight: isSelected ? '800' : '600',
                          }}
                        >
                          {lang.nativeName}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 1 }}>
                          {`${lang.englishLabel} • ${lang.greetingSample}`}
                        </Text>
                      </View>
                    </View>

                    {isSelected ? (
                      <AppIcon name="check_circle_rounded" color={colors.goldAccent} size={20} />
                    ) : (
                      <View
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 9,
                          borderWidth: 1.5,
                          borderColor: colors.isLight ? '#D1C7B7' : '#4A5568',
                        }}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>

            {/* Micro reassurance badge */}
            <View
              style={{
                marginTop: 14,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: colors.isLight ? '#FAF5E8' : 'rgba(0,0,0,0.25)',
                borderWidth: 1,
                borderColor: colors.isLight ? 'rgba(201,168,76,0.25)' : 'rgba(201,168,76,0.15)',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 10.5, color: colors.goldAccent, fontWeight: '600', textAlign: 'center' }}>
                {homeCms.languageModal.footerNote}
              </Text>
            </View>
          </View>
        </View>
      </PortalOverlay>

      {/* Family Profile Switcher Modal */}
      <FamilyProfileSwitcherModal
        visible={showProfileSwitcher}
        onClose={() => setShowProfileSwitcher(false)}
      />
    </>
  );
}

/* ------------------------------------------------ CosmicInsightsCarousel */
function PlanetTag({ label, isLight }: { label: string; isLight: boolean }) {
  return (
    <View
      style={{
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 100,
        backgroundColor: isLight ? '#FFF8EE' : 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: isLight ? 'rgba(201,168,76,0.55)' : 'rgba(201,168,76,0.3)',
      }}
    >
      <Text style={{ color: isLight ? '#7C5205' : '#FFD700', fontSize: 10, fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}

function resolveInsightRoute(card: CosmicInsight, index: number): string {
  if (card.ctaAction && card.ctaAction.startsWith('/') && card.ctaAction !== AppRoutes.aiChatScreen) {
    return card.ctaAction;
  }
  const fullText = `${card.tag || ''} ${card.title || ''} ${card.description || ''} ${(card.planetTags || []).join(' ')}`.toLowerCase();

  if (fullText.includes('muhurat') || fullText.includes('panchang') || fullText.includes('abhijit') || fullText.includes('choghadiya')) {
    return AppRoutes.panchangScreen;
  }
  if (fullText.includes('rahu') || fullText.includes('ketu') || fullText.includes('remed') || fullText.includes('parihar') || fullText.includes('puja') || fullText.includes('gemstone') || fullText.includes('sadhana')) {
    return AppRoutes.remediesScreen;
  }
  if (fullText.includes('horoscope') || fullText.includes('moon') || fullText.includes('nakshatra') || fullText.includes('scorpio') || fullText.includes('rashi') || fullText.includes('zodiac')) {
    return AppRoutes.horoscopeScreen;
  }

  // Fallback by index so 3 cards each have distinct, specialized destinations
  if (index === 0) return AppRoutes.horoscopeScreen;
  if (index === 1) return AppRoutes.remediesScreen;
  if (index === 2) return AppRoutes.panchangScreen;

  return AppRoutes.horoscopeScreen;
}

function CosmicInsightsCarousel({ refreshKey }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const [insights, setInsights] = useState<CosmicInsight[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    getDynamicCosmicInsights().then((data) => {
      setInsights(Array.isArray(data) ? data : []);
    });
  }, [refreshKey]);

  if (insights.length === 0) return null;

  return (
    <View style={{ marginBottom: 20 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20 }}
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          const idx = Math.round(x / 324);
          if (idx !== activeIndex && idx >= 0 && idx < insights.length) {
            setActiveIndex(idx);
          }
        }}
        scrollEventThrottle={16}
      >
        {insights.map((card, i) => {
          const targetRoute = resolveInsightRoute(card, i);
          const ctaLabel = card.ctaText || (i === 0 ? "View Today's Horoscope" : i === 1 ? "Explore Remedies" : "Explore Panchang");

          return (
            <Pressable
              key={card.id || i}
              testID={`home.dailyInsight.card.${i}`}
              onPress={() => push(targetRoute)}
              style={({ pressed }) => ({
                width: 320,
                height: 205,
                borderRadius: 24,
                borderWidth: 1.5,
                borderColor: colors.isLight ? 'rgba(201,168,76,0.38)' : 'rgba(201,168,76,0.25)',
                backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A',
                overflow: 'hidden',
                marginRight: 14,
                shadowColor: colors.isLight ? '#C9A84C' : '#000',
                shadowOpacity: colors.isLight ? 0.08 : 0.25,
                shadowRadius: 8,
                elevation: 3,
                opacity: pressed ? 0.96 : 1,
              })}
            >
              <AppImage
                uri={card.imageUrl}
                width={190}
                height={205}
                fit="cover"
                semanticLabel={card.title}
                style={{ position: 'absolute', right: -15, top: 0 }}
              />
              <LinearGradient
                colors={
                  colors.isLight
                    ? ['#FFFFFF', '#FFFFFF', 'rgba(255,255,255,0.96)', 'rgba(255,255,255,0.35)']
                    : ['#0D1B2A', '#0D1B2A', 'rgba(13,27,42,0.96)', 'rgba(13,27,42,0.35)']
                }
                locations={[0, 0.60, 0.82, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
              />
              <View style={{ flex: 1, padding: 18, justifyContent: 'space-between' }}>
                <View style={{ maxWidth: 215 }}>
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: 9,
                      paddingVertical: 3.5,
                      borderRadius: 100,
                      backgroundColor: colors.isLight ? '#FFF8EE' : 'rgba(201,168,76,0.18)',
                      borderWidth: 1,
                      borderColor: colors.goldAccent,
                    }}
                  >
                    <Text style={{ fontSize: 10, color: colors.isLight ? '#713B32' : '#FFD700' }}>✦ </Text>
                    <Text style={{ color: colors.isLight ? '#713B32' : '#FFD700', fontSize: 11, fontWeight: '800' }}>
                      {card.tag.replace(/^✦\s*/, '')}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={2}
                    style={{
                      marginTop: 8,
                      color: colors.isLight ? '#1A1A2E' : '#FFFFFF',
                      fontWeight: '800',
                      fontSize: 16,
                      lineHeight: 22,
                    }}
                  >
                    {card.title}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{
                      marginTop: 5,
                      color: colors.isLight ? '#383852' : '#DCE5F2',
                      fontWeight: '600',
                      fontSize: 12,
                      lineHeight: 17,
                    }}
                  >
                    {card.description}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                  <Pressable
                    testID={`home.dailyInsight.guidance.${i}`}
                    onPress={(e: any) => {
                      e?.stopPropagation?.();
                      push(targetRoute);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 100,
                      backgroundColor: '#713B32',
                      shadowColor: '#713B32',
                      shadowOpacity: 0.25,
                      shadowRadius: 4,
                      elevation: 2,
                    }}
                  >
                    <AppIcon name="auto_awesome_rounded" color="#FFFFFF" size={13} />
                    <Text style={{ marginLeft: 5, color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                      {ctaLabel}
                    </Text>
                  </Pressable>

                  <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 4 }}>
                    {(card.planetTags || ['♃ Jupiter', '♏ Scorpio']).slice(0, 2).map((tag, tIdx) => (
                      <PlanetTag key={tIdx} label={tag} isLight={colors.isLight} />
                    ))}
                  </View>
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Pagination indicators */}
      {insights.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 10, gap: 5 }}>
          {insights.map((_, dotIdx) => (
            <View
              key={dotIdx}
              style={{
                height: 4,
                borderRadius: 2,
                width: activeIndex === dotIdx ? 18 : 6,
                backgroundColor: activeIndex === dotIdx ? colors.goldAccent : (colors.isLight ? '#D0C8B8' : '#2A3550'),
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/* ---------------------------------------------------- QuickActionsGridWidget */
const DEFAULT_QUICK_ACTIONS = [
  { emoji: '✋', label: 'Remedies', route: AppRoutes.remediesScreen, color: '#713B32', id: 'remedies', badge: '8 in 1' },
  { emoji: '🔮', label: 'AI Astrologer', route: AppRoutes.aiChatScreen, color: '#1A3D5C', id: 'aiAstrologer', badge: 'AI Guru' },
  { emoji: '👨‍🔮', label: 'Live Astrologers', route: AppRoutes.liveAstrologersScreen, color: '#1A3D1A', id: 'liveAstrologers', badge: 'Live' },
  { emoji: '📜', label: 'My Kundli', route: AppRoutes.myKundliScreen, color: '#3D1A2A', id: 'myKundli' },
  { emoji: '💫', label: 'Kundli Match', route: AppRoutes.matchKundliScreen, color: '#2A1A3D', id: 'matchKundli' },
  { emoji: '📅', label: 'Panchang', route: AppRoutes.panchangScreen, color: '#2A2A1A', id: 'panchang' },
];

function QuickActionsGrid({ refreshKey }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const homeCms = useAppScreensCmsStore((s) => s.config.home);
  const [w, setW] = useState(0);
  const cell = w > 0 ? Math.floor((w - 26) / 3) : 0;
  const baseActions = (homeCms.quickActions?.length ? homeCms.quickActions : DEFAULT_QUICK_ACTIONS) as typeof DEFAULT_QUICK_ACTIONS;
  const [remedyBadgeOverride, setRemedyBadgeOverride] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function loadDynamicActions() {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(`${API_ENDPOINTS.services}?_t=${Date.now()}`, {
          signal: controller.signal,
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.categories) && isMounted) {
            const remCat = data.categories.find(
              (c: any) => c.id === 'cat-remedies' || c.category === 'remedies'
            );
            if (remCat?.badge) {
              setRemedyBadgeOverride(remCat.badge);
            }
          }
        }
      } catch {}
    }
    loadDynamicActions();
    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  const actions = baseActions.map((a) =>
    a.id === 'remedies' && remedyBadgeOverride ? { ...a, badge: remedyBadgeOverride } : a
  );

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 }}>
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>{homeCms.quickActionsHeader}</Text>
        <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700' }}>{homeCms.quickActionsBadge}</Text>
      </View>
      <View style={{ marginTop: 14, paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {cell > 0 &&
            actions.map((a) => (
              <Pressable
                key={a.id}
                testID={`home.quickAction.${a.id}`}
                onPress={() => push(a.route)}
                style={{
                  width: cell,
                  height: cell / 1.1,
                  borderRadius: 20,
                  borderWidth: 1.5,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.isLight ? '#FFFFFF' : withAlpha(a.color, 77),
                  borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : withAlpha(a.color, 128),
                  shadowColor: colors.isLight ? '#C9A84C' : '#000',
                  shadowOpacity: colors.isLight ? 0.08 : 0.2,
                  shadowRadius: 6,
                  elevation: 2,
                }}
              >
                {a.badge ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      paddingHorizontal: 5,
                      paddingVertical: 1.5,
                      borderRadius: 6,
                      backgroundColor:
                        a.badge === 'AI Guru'
                          ? colors.isLight ? '#FEE2E2' : '#713B32'
                          : colors.isLight ? '#DCFCE7' : '#1A3D2A',
                      borderWidth: 0.5,
                      borderColor:
                        a.badge === 'AI Guru'
                          ? colors.isLight ? '#EF4444' : '#C9A84C'
                          : colors.isLight ? '#22C55E' : '#3DCB7A',
                    }}
                  >
                    <Text
                      style={{
                        color:
                          a.badge === 'AI Guru'
                            ? colors.isLight ? '#991B1B' : '#C9A84C'
                            : colors.isLight ? '#166534' : '#3DCB7A',
                        fontSize: 8,
                        fontWeight: '700',
                      }}
                    >
                      {a.badge}
                    </Text>
                  </View>
                ) : null}
                <Text style={{ fontSize: 28 }}>{a.emoji}</Text>
                <Text numberOfLines={2} style={{ marginTop: 6, textAlign: 'center', color: colors.isLight ? '#1A1A2E' : '#F0EAD6', fontWeight: '700', ...lh(11, 1.3) }}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
        </View>
      </View>
    </View>
  );
}

/* ---------------------------------------------------- AshtaPariharRemediesCard */
function AshtaPariharRemediesCard({ refreshKey }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const homeCms = useAppScreensCmsStore((s) => s.config.home);
  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);
  const [remedies, setRemedies] = useState<Remedy[]>(REMEDIES);

  useEffect(() => {
    let isMounted = true;
    AsyncStorage.getItem('astroparihar_dynamic_remedies_cache')
      .then((c) => {
        if (c && isMounted) {
          try {
            const parsed = JSON.parse(c);
            if (Array.isArray(parsed) && parsed.length > 0) setRemedies(parsed);
          } catch {}
        }
      })
      .catch(() => {});

    async function loadRemedies() {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const ts = Date.now();
        const noCacheOpts = {
          signal: controller.signal,
          cache: 'no-store' as const,
          headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
        };
        const [servRes, remRes] = await Promise.all([
          fetch(`${API_ENDPOINTS.services}?language=${encodeURIComponent(selectedLanguage)}&_t=${ts}`, noCacheOpts).catch(() => null),
          fetch(`${API_ENDPOINTS.remedies}?language=${encodeURIComponent(selectedLanguage)}&_t=${ts}`, noCacheOpts).catch(() => null),
        ]);
        clearTimeout(timer);

        let activeItems: any[] = [];
        let ashtaDirections: any[] = [];
        if (servRes && servRes.ok) {
          const sData = await servRes.json();
          if (sData.success && Array.isArray(sData.categories)) {
            const remCat = sData.categories.find(
              (c: any) => c.id === 'cat-remedies' || c.category === 'remedies'
            );
            if (remCat && Array.isArray(remCat.items)) activeItems = remCat.items;
          }
        }
        if (remRes && remRes.ok) {
          const rData = await remRes.json();
          if (rData && rData.success && Array.isArray(rData.ashtaDirections)) {
            ashtaDirections = rData.ashtaDirections;
          }
        }

        if (activeItems.length > 0 || ashtaDirections.length > 0) {
          const hydrated = REMEDIES.map((base) => {
            const match = activeItems.find(
              (ai: any) =>
                ai.id?.toLowerCase().includes(base.name.toLowerCase().split(' ')[0]) ||
                ai.name?.toLowerCase().includes(base.name.toLowerCase().split(' ')[0]) ||
                ai.direction?.toLowerCase() === base.direction.toLowerCase()
            );
            const dirMatch = ashtaDirections.find(
              (ad: any) => ad.direction?.toLowerCase().includes(base.direction.toLowerCase())
            );
            return {
              ...base,
              name: match?.name || base.name,
              sanskrit: match?.sanskrit || base.sanskrit,
              desc: match?.desc || dirMatch?.purpose || base.desc,
              mantra: match?.mantra || base.mantra,
              directionHindi: match?.directionHindi || base.directionHindi,
              color: match?.color || base.color,
            };
          });
          if (isMounted) {
            setRemedies(hydrated);
            AsyncStorage.setItem('astroparihar_dynamic_remedies_cache', JSON.stringify(hydrated)).catch(() => {});
          }
        }
      } catch {}
    }

    loadRemedies();
    return () => {
      isMounted = false;
    };
  }, [refreshKey, selectedLanguage]);

  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <View>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
            {homeCms.remediesTitle}
          </Text>
          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700', marginTop: 2 }}>
            {homeCms.remediesSubtitle}
          </Text>
        </View>
        <Pressable
          testID="home.viewAllRemedies"
          onPress={() => push(AppRoutes.remediesScreen)}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 100,
            borderWidth: 1,
            borderColor: withAlpha(colors.goldAccent, 60),
            backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 15 : 25),
          }}
        >
          <Text style={{ color: colors.goldAccent, fontSize: 11.5, fontWeight: '700' }}>
            {homeCms.remediesViewAll}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, gap: 10 }}
      >
        {remedies.map((r) => (
          <Pressable
            key={r.name}
            testID={`home.remedy.${r.name.replace(/[^A-Za-z]/g, '')}`}
            onPress={() => push(AppRoutes.remedyDetailScreen, r)}
            style={({ pressed }) => ({
              width: 144,
              padding: 14,
              borderRadius: 18,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: withAlpha(r.color || colors.goldAccent, colors.isLight ? 40 : 65),
              opacity: pressed ? 0.85 : 1,
              shadowColor: r.color || '#000',
              shadowOpacity: colors.isLight ? 0.06 : 0.25,
              shadowRadius: 6,
              elevation: 2,
            })}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 28 }}>{r.emoji}</Text>
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: withAlpha(r.color || colors.goldAccent, colors.isLight ? 18 : 28),
                }}
              >
                <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textPrimary }}>
                  {r.direction.split('-')[0]}
                </Text>
              </View>
            </View>

            <Text numberOfLines={1} style={{ marginTop: 10, color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
              {r.name.split(' (')[0]}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.goldAccent, fontSize: 10.5, fontWeight: '600', marginTop: 1 }}>
              {r.sanskrit}
            </Text>
            <Text numberOfLines={2} style={{ marginTop: 4, color: colors.textMuted, fontSize: 10, lineHeight: 14 }}>
              {r.desc}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------ HoroscopeCardsWidget */
const HOROSCOPE_CATEGORIES = [
  { emoji: '❤️', label: 'Love', score: 82, color: '#713B32', insight: 'Venus favours romantic connections today. Express your feelings openly — the stars support heartfelt conversations.', tip: 'Wear rose quartz for enhanced love energy' },
  { emoji: '💼', label: 'Career', score: 74, color: '#1A3D5C', insight: "Jupiter's transit through your 10th house brings career advancement. A senior may recognise your contributions.", tip: 'Tuesday is auspicious for new proposals' },
  { emoji: '💰', label: 'Money', score: 68, color: '#2A2A1A', insight: 'Avoid major financial decisions today. Saturn casts a cautionary aspect — wait until Thursday for investments.', tip: 'Recite Lakshmi Stotra in the morning' },
  { emoji: '🏥', label: 'Health', score: 88, color: '#1A3D1A', insight: 'Your vitality is strong. The Sun in your 6th house supports physical health. Morning exercise will be especially beneficial.', tip: 'Drink saffron milk at night for better sleep' },
  { emoji: '👨‍👩‍👧', label: 'Family', score: 77, color: '#2A1A3D', insight: "Mercury's influence brings harmonious family communication. A family gathering will bring joy and resolution.", tip: 'Light a ghee lamp at the family altar' },
];

function HoroscopeCards({ refreshKey }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const homeCms = useAppScreensCmsStore((s) => s.config.home);
  const [selected, setSelected] = useState(0);
  const [liveSignData, setLiveSignData] = useState<any>(null);

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const activeProfile = useBirthProfileStore((s) => s.activeProfile);
  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));

  const activeSign =
    activeProfile?.zodiac ||
    activeProfile?.sign ||
    authUser?.zodiac ||
    homeCms.horoscopeDefaultSign ||
    'Aries';

  useEffect(() => {
    let isMounted = true;
    fetchLiveHoroscopes()
      .then((all) => {
        if (!isMounted || !all || typeof all !== 'object') return;
        const matchedKey =
          Object.keys(all).find((k) => k.toLowerCase() === activeSign.toLowerCase()) ||
          Object.keys(all)[0];
        if (matchedKey && all[matchedKey]) {
          setLiveSignData(all[matchedKey]);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [activeSign, refreshKey]);

  const baseCategories = homeCms.horoscopeDefaultCategories?.length
    ? homeCms.horoscopeDefaultCategories
    : HOROSCOPE_CATEGORIES.map((c) => ({ ...c, key: c.label.toLowerCase() }));

  const liveCategories = baseCategories.map((c) => {
    const k = (c.key || c.label || '').toLowerCase();
    const liveCat = liveSignData?.[k];
    if (liveCat && typeof liveCat === 'object') {
      return {
        ...c,
        score: typeof liveCat.score === 'number' ? liveCat.score : c.score,
        insight: liveCat.text || c.insight,
        luckyColor: liveSignData?.lucky_color ? String(liveSignData.lucky_color) : '',
        luckyNumber: liveSignData?.lucky_number ? String(liveSignData.lucky_number) : '',
      };
    }
    return { ...c, luckyColor: '', luckyNumber: '' };
  });

  const cat = liveCategories[selected] || liveCategories[0];

  const handleAskAIAboutHoroscope = () => {
    if (!isAuth) {
      push(AppRoutes.signInScreen);
      return;
    }
    const effectiveName = activeProfile?.name?.trim() || authUser?.name?.trim();
    const effectiveDob = activeProfile?.dob || authUser?.dob;
    const effectiveTob = activeProfile?.time || authUser?.tob;
    const effectivePob = activeProfile?.place || authUser?.pob;
    const userDetailTag = [
      effectiveName ? `for ${effectiveName}` : '',
      effectiveDob ? `(Born: ${effectiveDob}${effectiveTob ? ` at ${effectiveTob}` : ''}${effectivePob ? ` in ${effectivePob}` : ''})` : '',
      activeSign ? `[Sign: ${activeSign}]` : '',
    ].filter(Boolean).join(' ');

    push(AppRoutes.aiChatScreen, {
      initialPrompt: `Namaste 🙏 Please analyze my ${cat.label} horoscope for today ${userDetailTag} based on my birth chart and current planetary transits. What guidance and parihar do you recommend?`,
    });
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 }}>
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
          {homeCms.horoscopeTitle}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100, backgroundColor: colors.isLight ? 'rgba(201,168,76,0.15)' : argb('1AC9A84C'), borderWidth: colors.isLight ? 1 : 0, borderColor: colors.goldAccent }}>
          <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 10, fontWeight: '700' }}>
            {homeCms.horoscopeAiBadge}
          </Text>
        </View>
      </View>
      <FlatList
        style={{ marginTop: 14, height: 36, flexGrow: 0 }}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20 }}
        data={liveCategories}
        keyExtractor={(c) => c.label}
        renderItem={({ item, index }) => {
          const sel = selected === index;
          return (
            <AnimatedPressable
              testID={`home.horoscope.category.${item.label.toLowerCase()}`}
              onPress={() => setSelected(index)}
              duration={200}
              style={{
                marginRight: 8,
                height: 36,
                paddingHorizontal: 16,
                borderRadius: 100,
                borderWidth: 1,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: sel ? '#713B32' : (colors.isLight ? '#FFFFFF' : argb('0FFFFFFF')),
                borderColor: sel ? '#713B32' : (colors.isLight ? 'rgba(201,168,76,0.35)' : argb('1AC9A84C')),
              }}
            >
              <Text style={{ fontSize: 13 }}>{item.emoji}</Text>
              <Text style={{ marginLeft: 6, color: sel ? '#FFFFFF' : (colors.isLight ? '#4A5568' : '#7E8BA8'), fontSize: 13, fontWeight: sel ? '700' : '600' }}>{item.label}</Text>
            </AnimatedPressable>
          );
        }}
      />
      <View style={{ marginTop: 14, paddingHorizontal: 20 }}>
        <Animated.View key={selected} entering={switcherEntering(10, 300)}>
          <View
            style={{
              padding: 20,
              borderRadius: 20,
              backgroundColor: colors.isLight ? '#FFFFFF' : withAlpha(cat.color, 51),
              borderWidth: 1.5,
              borderColor: colors.isLight ? withAlpha(cat.color, 90) : withAlpha(cat.color, 102),
              shadowColor: colors.isLight ? cat.color : '#000',
              shadowOpacity: colors.isLight ? 0.08 : 0.2,
              shadowRadius: 8,
              elevation: 3,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 24, flexShrink: 0 }}>{cat.emoji}</Text>
              <View style={{ marginLeft: 10, marginRight: 8, flex: 1, minWidth: 0 }}>
                <Text style={{ color: colors.isLight ? '#1A1A2E' : '#F0EAD6', fontSize: 16, fontWeight: '700' }}>
                  {cat.label} {'Horoscope'}
                </Text>
                <Text style={{ color: colors.isLight ? '#5A6A85' : '#7E8BA8', fontSize: 12, marginTop: 1 }}>
                  {activeSign} {homeCms.horoscopeTransitSuffix}
                </Text>
              </View>
              <View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <ProgressRing value={cat.score / 100} size={36} strokeWidth={4} color={cat.color} backgroundColor={withAlpha(cat.color, 51)} />
                <Text style={{ position: 'absolute', color: colors.isLight ? '#1A1A2E' : '#F0EAD6', fontSize: 13, fontWeight: '700' }}>{String(cat.score)}</Text>
              </View>
            </View>
            <Text style={{ marginTop: 14, color: colors.isLight ? '#2D3748' : '#DCE5F2', ...lh(14, 1.6) }}>{cat.insight}</Text>
            <View
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                backgroundColor: colors.isLight ? '#FFF9ED' : argb('0FC9A84C'),
                borderWidth: 1,
                borderColor: colors.isLight ? '#E2C26A' : argb('1AC9A84C'),
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 14, flexShrink: 0 }}>🕯️</Text>
              {(cat as any).luckyColor ? (
                <View style={{ marginLeft: 8, flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
                  <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '600' }}>
                    Lucky Colour
                  </Text>
                  <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '600' }}>
                    {': '}
                  </Text>
                  <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '700' }}>
                    {(cat as any).luckyColor}
                  </Text>
                  {(cat as any).luckyNumber ? (
                    <>
                      <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12 }}>{' • '}</Text>
                      <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '600' }}>
                        Lucky No
                      </Text>
                      <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '600' }}>
                        {`: ${(cat as any).luckyNumber}`}
                      </Text>
                    </>
                  ) : null}
                </View>
              ) : (
                <Text style={{ marginLeft: 8, flex: 1, color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 12, fontStyle: 'italic', fontWeight: '500' }}>{cat.tip}</Text>
              )}
            </View>

            {/* AI Astrologer Consultation Button for this Category */}
            <Pressable
              onPress={handleAskAIAboutHoroscope}
              style={{
                marginTop: 12,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: '#713B32',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon name="auto_awesome_rounded" color="#FFFFFF" size={13} />
              <Text style={{ marginLeft: 6, color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' }}>
                {fillCmsTemplate(homeCms.horoscopeAskAiTemplate, { category: cat.label })}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
      <Pressable
        testID="home.horoscope.viewFull"
        onPress={() => push(AppRoutes.horoscopeScreen)}
        style={{
          marginTop: 12,
          marginHorizontal: 20,
          paddingVertical: 12,
          borderRadius: 14,
          backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
          borderWidth: 1.5,
          borderColor: colors.goldAccent,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 14 }}>🔮</Text>
        <Text style={{ marginLeft: 8, color: colors.isLight ? '#713B32' : '#C9A84C', fontSize: 13, fontWeight: '700' }}>
          {homeCms.horoscopeViewFullButton}
        </Text>
        <AppIcon name="arrow_forward_ios_rounded" color={colors.isLight ? '#713B32' : '#C9A84C'} size={12} style={{ marginLeft: 6 }} />
      </Pressable>
    </View>
  );
}

/* -------------------------------------------------------- AiPromptCardWidget */
function AiPromptCard() {
  const colors = useThemeColors();
  const aiPromptCms = useAppScreensCmsStore((s) => s.config.home.aiPrompt);
  const [text, setText] = useState('');
  const handleAsk = (promptText?: string) => {
    const q = (promptText || text).trim();
    if (q) {
      push(AppRoutes.aiChatScreen, { initialPrompt: q });
      setText('');
    } else {
      push(AppRoutes.aiChatScreen);
    }
  };

  return (
    <View
      style={{
        marginHorizontal: 20,
        borderRadius: 24,
        borderWidth: 1.5,
        borderColor: colors.isLight ? 'rgba(201,168,76,0.38)' : 'rgba(201,168,76,0.25)',
        backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A',
        overflow: 'hidden',
        shadowColor: colors.isLight ? '#C9A84C' : '#000',
        shadowOpacity: colors.isLight ? 0.08 : 0.25,
        shadowRadius: 8,
        elevation: 3,
      }}
    >
      <LinearGradient
        colors={
          colors.isLight
            ? ['#FFFDF9', '#F9F5EC']
            : [withAlpha('#713B32', 38), withAlpha('#0D1B2A', 204)]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 20 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              padding: 9,
              borderRadius: 14,
              backgroundColor: colors.isLight ? '#FFF3E0' : argb('1A713B32'),
              borderWidth: 1,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.45)' : argb('33713B32'),
            }}
          >
            <Text style={{ fontSize: 22 }}>🔮</Text>
          </View>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: colors.isLight ? '#1A1A2E' : '#F0EAD6', fontSize: 17, fontWeight: '800' }}>
                {aiPromptCms.title}
              </Text>
              <View
                style={{
                  marginLeft: 8,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: 100,
                  backgroundColor: colors.isLight ? '#FEE2E2' : '#713B32',
                  borderWidth: 0.5,
                  borderColor: colors.isLight ? '#EF4444' : '#C9A84C',
                }}
              >
                <Text style={{ color: colors.isLight ? '#991B1B' : '#C9A84C', fontSize: 9, fontWeight: '800' }}>
                  {aiPromptCms.badge}
                </Text>
              </View>
            </View>
            <Text style={{ color: colors.isLight ? '#5A6A85' : '#8A99AD', fontSize: 12, marginTop: 2 }}>
              {aiPromptCms.subtitle}
            </Text>
          </View>
        </View>

        <Text style={{ marginTop: 14, color: colors.isLight ? '#2D3748' : '#DCE5F2', fontSize: 13.5, fontWeight: '600' }}>
          {aiPromptCms.questionPrompt}
        </Text>

        <View
          style={{
            marginTop: 10,
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: 100,
            backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
            borderWidth: 1.5,
            borderColor: colors.isLight ? 'rgba(201,168,76,0.45)' : argb('1AC9A84C'),
            shadowColor: colors.isLight ? 'rgba(201,168,76,0.15)' : '#000',
            shadowOpacity: colors.isLight ? 0.08 : 0,
            shadowRadius: 4,
            elevation: 1,
          }}
        >
          <TextInput
            testID="home.aiPrompt.input"
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => handleAsk()}
            placeholder={aiPromptCms.inputPlaceholder}
            placeholderTextColor={colors.isLight ? '#8E99A8' : '#6B7A99'}
            style={{ flex: 1, marginLeft: 16, paddingVertical: 12, fontSize: 13, color: colors.isLight ? '#1A1A2E' : '#F0EAD6' }}
          />
          <Pressable
            testID="home.aiPrompt.mic"
            onPress={() => handleAsk()}
            style={{
              width: 38,
              height: 38,
              marginRight: 4,
              borderRadius: 19,
              backgroundColor: '#713B32',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="arrow_forward_rounded" color="#FFFFFF" size={16} />
          </Pressable>
        </View>

        {/* Quick Question Pills */}
        <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(aiPromptCms.quickPills || []).map((pill, pIdx) => (
            <Pressable
              key={pIdx}
              onPress={() => handleAsk(pill)}
              style={{
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 100,
                backgroundColor: colors.isLight ? '#FFF8EE' : argb('1AC9A84C'),
                borderWidth: 1,
                borderColor: colors.isLight ? 'rgba(201,168,76,0.45)' : argb('33C9A84C'),
              }}
            >
              <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 11, fontWeight: '700' }}>
                {pill}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          testID="home.aiPrompt.ask"
          onPress={() => handleAsk()}
          style={{
            marginTop: 14,
            paddingVertical: 12,
            borderRadius: 14,
            backgroundColor: '#713B32',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#713B32',
            shadowOpacity: 0.25,
            shadowRadius: 5,
            elevation: 2,
          }}
        >
          <AppIcon name="auto_awesome_rounded" color="#FFFFFF" size={16} />
          <Text style={{ marginLeft: 6, color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' }}>
            {aiPromptCms.ctaButton}
          </Text>
        </Pressable>
      </LinearGradient>
    </View>
  );
}

/* --------------------------------------------------- PersonalisedRecsWidget */
function PersonalisedRecs({
  realAstrologers = [],
  aiAstrologers = [],
}: {
  realAstrologers?: LiveAstrologer[];
  aiAstrologers?: LiveAstrologer[];
}) {
  const colors = useThemeColors();
  const homeCms = useAppScreensCmsStore((s) => s.config.home);
  const formatRate = useCurrencyStore((s) => s.formatRate);
  const topAi = aiAstrologers[0] || DEFAULT_AI_ASTROLOGERS[0];
  const topReal = realAstrologers[0];

  const dynamicRecs = [
    {
      emoji: '🔮',
      title: `${homeCms.recommendedAiTitlePrefix} ${topAi.name}`,
      subtitle: `${topAi.specialty} • ${homeCms.recommendedAiSubtitleSuffix}`,
      tag: homeCms.recommendedAiTag,
      tagColor: '#C9A84C',
      tagBgLight: '#FFF8EE',
      tagBorderLight: 'rgba(201,168,76,0.5)',
      tagTextLight: '#7C5205',
      onPress: () =>
        push(AppRoutes.aiChatScreen, {
          astrologerId: topAi.id,
          astrologerName: topAi.name,
          avatarUrl: topAi.imageUrl,
          ...(topAi.voiceGender ? { voiceGender: topAi.voiceGender } : {}),
          ...(topAi.voiceId ? { voiceId: topAi.voiceId } : {}),
        }),
    },
    ...(topReal
      ? [
          {
            emoji: '👨‍🔮',
            title: `${homeCms.recommendedRealTitlePrefix} ${topReal.name}`,
            subtitle: `${topReal.specialty} • ${topReal.experience} • ${formatRate(topReal.price)}`,
            tag: topReal.isOnline ? homeCms.recommendedRealOnlineTag : homeCms.recommendedRealVerifiedTag,
            tagColor: '#2D9E6B',
            tagBgLight: '#ECFDF5',
            tagBorderLight: '#A7F3D0',
            tagTextLight: '#047857',
            onPress: () => push(AppRoutes.astrologerDetailScreen, topReal),
          },
        ]
      : []),
    ...(homeCms.recommendedStaticCards || []).map((card) => ({
      emoji: card.emoji,
      title: card.title,
      subtitle: card.subtitle,
      tag: card.tag,
      tagColor: card.tagColor || '#713B32',
      tagBgLight: withAlpha(card.tagColor || '#713B32', 18),
      tagBorderLight: withAlpha(card.tagColor || '#713B32', 55),
      tagTextLight: card.tagColor || '#713B32',
      onPress: () => push((card.route as any) || AppRoutes.remediesScreen),
    })),
  ];

  return (
    <View>
      <View style={{ paddingHorizontal: 20 }}>
        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
          {homeCms.recommendedTitle}
        </Text>
      </View>
      <View style={{ height: 14 }} />
      {dynamicRecs.map((r) => (
        <Pressable
          key={r.title}
          onPress={r.onPress}
          style={{
            marginHorizontal: 20,
            marginBottom: 10,
            padding: 16,
            borderRadius: 18,
            backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
            borderWidth: 1.5,
            borderColor: colors.isLight ? 'rgba(201,168,76,0.32)' : argb('1AC9A84C'),
            flexDirection: 'row',
            alignItems: 'center',
            shadowColor: colors.isLight ? '#C9A84C' : '#000',
            shadowOpacity: colors.isLight ? 0.06 : 0.2,
            shadowRadius: 6,
            elevation: 2,
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: colors.isLight ? r.tagBgLight : withAlpha(r.tagColor, 38),
              borderWidth: colors.isLight ? 1 : 0,
              borderColor: colors.isLight ? r.tagBorderLight : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 22 }}>{r.emoji}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <View
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 100,
                backgroundColor: colors.isLight ? r.tagBgLight : withAlpha(r.tagColor, 38),
                borderWidth: colors.isLight ? 1 : 0,
                borderColor: colors.isLight ? r.tagBorderLight : 'transparent',
              }}
            >
              <Text
                style={{
                  color: colors.isLight ? r.tagTextLight : r.tagColor,
                  fontSize: 10,
                  fontWeight: '700',
                }}
              >
                {r.tag}
              </Text>
            </View>
            <Text numberOfLines={1} style={{ marginTop: 4, color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
              {r.title}
            </Text>
            <Text numberOfLines={1} style={{ marginTop: 2, color: colors.isLight ? '#5A6A85' : '#8A99AD', fontSize: 12 }}>
              {r.subtitle}
            </Text>
          </View>
          <AppIcon name="chevron_right_rounded" color={colors.isLight ? '#713B32' : '#C9A84C'} size={20} style={{ marginLeft: 8 }} />
        </Pressable>
      ))}
    </View>
  );
}

/* -------------------------------------------- RealAstrologersCarouselWidget */
function RealAstrologersCarousel({ realAstrologers = [] }: { realAstrologers?: LiveAstrologer[] }) {
  const colors = useThemeColors();
  const realCms = useAppScreensCmsStore((s) => s.config.home.realAstrologers);
  const formatRate = useCurrencyStore((s) => s.formatRate);
  const displayList = realAstrologers || [];
  const onlineCount = displayList.filter((a) => a.isOnline).length;

  return (
    <View>
      <View style={{ paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text numberOfLines={2} style={{ flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
            {realCms.title}
          </Text>
          <Pressable
            testID="home.astrologers.viewAll"
            onPress={() => push(AppRoutes.liveAstrologersScreen)}
            style={{
              flexShrink: 0,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 10,
              backgroundColor: colors.isLight ? '#FAF5E8' : 'rgba(201,168,76,0.12)',
              borderWidth: 1,
              borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : 'rgba(201,168,76,0.25)',
            }}
          >
            <Text style={{ color: colors.isLight ? '#713B32' : '#C9A84C', fontSize: 12, fontWeight: '700' }}>{realCms.viewAllLabel}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 100, backgroundColor: colors.isLight ? '#DCFCE7' : argb('1A3DCB7A'), borderWidth: colors.isLight ? 1 : 0, borderColor: '#86EFAC' }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.isLight ? '#16A34A' : '#3DCB7A' }} />
            <Text style={{ marginLeft: 4, color: colors.isLight ? '#15803D' : '#3DCB7A', fontSize: 11, fontWeight: '700' }}>
              {`${onlineCount} ${realCms.onlineSuffix}`}
            </Text>
          </View>
          <Text style={{ color: colors.isLight ? '#7C5205' : colors.goldAccent, fontSize: 11, fontWeight: '600', flex: 1, minWidth: 160 }}>
            {realCms.subtitle}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginTop: 14 }}
        contentContainerStyle={{ paddingHorizontal: 20 }}
      >
        {displayList.length === 0 ? (
          <View style={{ flexDirection: 'row', gap: 14, paddingVertical: 4 }}>
            {[1, 2, 3].map((k) => (
              <View
                key={k}
                style={{
                  width: 280,
                  height: 124,
                  borderRadius: 20,
                  backgroundColor: colors.isLight ? '#FBF8F2' : 'rgba(201,168,76,0.06)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: colors.isLight ? 'rgba(201,168,76,0.25)' : 'rgba(201,168,76,0.15)',
                  flexDirection: 'row',
                  padding: 16,
                }}
              >
                <ActivityIndicator size="small" color="#C9A84C" />
                <View style={{ marginLeft: 14 }}>
                  <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700' }}>
                    {realCms.connectingTitle}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                    {realCms.connectingSubtitle}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          displayList.map((a) => {
          const formattedName = (a.name || 'Astrologer')
            .split(' ')
            .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
            .join(' ');

          return (
            <Pressable
              key={a.id || a.name}
              testID={`home.realAstrologer.${a.id || a.name}`}
              onPress={() => push(AppRoutes.astrologerDetailScreen, a)}
              style={{
                width: 312,
                minHeight: 128,
                marginRight: 14,
                borderRadius: 20,
                backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'),
                borderWidth: 1.5,
                borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : argb('1AC9A84C'),
                padding: 12,
                flexDirection: 'row',
                alignItems: 'center',
                overflow: 'hidden',
                shadowColor: colors.isLight ? '#C9A84C' : '#000',
                shadowOpacity: colors.isLight ? 0.08 : 0.2,
                shadowRadius: 6,
                elevation: 2,
              }}
            >
              {/* Left Side: Circular Image with Online & Verified Indicators */}
              <View style={{ width: 72, height: 70, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <View
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 30,
                    borderWidth: 2,
                    borderColor: colors.goldAccent,
                    overflow: 'hidden',
                    backgroundColor: colors.isLight ? '#FAF5E8' : '#0D1B2A',
                  }}
                >
                  <AppImage
                    uri={a.imageUrl}
                    width={60}
                    height={60}
                    fit="cover"
                    semanticLabel={a.semanticLabel || a.name}
                    errorWidget={
                      <View style={{ width: 60, height: 60, backgroundColor: colors.isLight ? '#F0E8D5' : '#1A2A3D', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 18, fontWeight: '800' }}>
                          {(a.name || 'A').replace(/^(Acharya|Swami|Pt\.|Pandit|Guru|Dr\.)\s+/i, '')[0] || 'A'}
                        </Text>
                      </View>
                    }
                  />
                </View>

                {/* Online indicator */}
                <View
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 4,
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    borderWidth: 2,
                    borderColor: colors.isLight ? '#FFFFFF' : '#080D1A',
                    backgroundColor: a.isOnline ? '#3DCB7A' : '#6B7A99',
                  }}
                />

                {/* Verified Real Astrologer badge */}
                <View
                  style={{
                    position: 'absolute',
                    bottom: -1,
                    maxWidth: 72,
                    paddingHorizontal: 5,
                    paddingVertical: 1.5,
                    borderRadius: 100,
                    backgroundColor: colors.isLight ? '#FEF3C7' : '#0D1B2A',
                    borderWidth: 1,
                    borderColor: colors.goldAccent,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <AppIcon name="verified_rounded" color={colors.isLight ? '#B45309' : '#C9A84C'} size={8} style={{ flexShrink: 0 }} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.62}
                    style={{ marginLeft: 2, color: colors.isLight ? '#B45309' : '#F0EAD6', fontSize: 7.5, fontWeight: '700', flexShrink: 1 }}
                  >
                    {realCms.verifiedBadge}
                  </Text>
                </View>
              </View>

              {/* Right Side: Related Content */}
              <View style={{ flex: 1, minWidth: 0, marginLeft: 10, justifyContent: 'center' }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '700' }}>
                  {formattedName}
                </Text>
                <Text numberOfLines={1} style={{ marginTop: 2, color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 11, fontWeight: '600' }}>
                  {a.specialty}
                </Text>

                <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                  <AppIcon name="star_rounded" color={colors.isLight ? '#D97706' : '#C9A84C'} size={12} style={{ flexShrink: 0 }} />
                  <Text style={{ marginLeft: 2, color: colors.isLight ? '#B45309' : '#C9A84C', fontSize: 11, fontWeight: '700' }}>
                    {String(a.rating)}
                  </Text>
                  <Text style={{ marginLeft: 3, color: colors.isLight ? '#6B7280' : '#6B7A99', fontSize: 10 }}>
                    {`(${a.reviews})`}
                  </Text>
                  <Text style={{ marginHorizontal: 4, color: colors.isLight ? '#9CA3AF' : '#6B7A99', fontSize: 10 }}>•</Text>
                  <Text numberOfLines={1} style={{ color: colors.isLight ? '#4B5563' : '#8F9CAE', fontSize: 10, fontWeight: '500', flexShrink: 1 }}>
                    {a.experience}
                  </Text>
                </View>

                <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={{ color: colors.textPrimary, fontSize: 11.5, fontWeight: '700', flexShrink: 0 }}
                  >
                    {formatRate(a.price || 25)}
                  </Text>
                  <View
                    style={{
                      flexShrink: 1,
                      maxWidth: '64%',
                      paddingHorizontal: 9,
                      paddingVertical: 5,
                      borderRadius: 100,
                      backgroundColor: '#713B32',
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    <AppIcon name="call_rounded" color="#FFFFFF" size={11} style={{ flexShrink: 0 }} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.68}
                      style={{ marginLeft: 4, color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.2, flexShrink: 1 }}
                    >
                      {realCms.consultButton}
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          );
        }))}
      </ScrollView>
    </View>
  );
}

/* ---------------------------------------------- AiAstrologersCarouselWidget */
function AiAstrologersCarousel({ aiAstrologers = [] }: { aiAstrologers?: LiveAstrologer[] }) {
  const colors = useThemeColors();
  const aiCms = useAppScreensCmsStore((s) => s.config.home.aiAstrologers);
  const formatRate = useCurrencyStore((s) => s.formatRate);
  const aiChatPrice = useCurrencyStore((s) => s.pricingSettings.aiChatPricePerMinute) || 25;
  const aiChatPriceUSD = useCurrencyStore((s) => s.pricingSettings.aiChatPricePerMinuteUSD) || 0.30;
  const displayList = aiAstrologers && aiAstrologers.length > 0 ? aiAstrologers : DEFAULT_AI_ASTROLOGERS;

  return (
    <View>
      <View style={{ paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text numberOfLines={2} style={{ flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
            {aiCms.title}
          </Text>
          <Pressable
            testID="home.aiAstrologers.viewAll"
            onPress={() => push(AppRoutes.liveAstrologersScreen, { astrologerType: 'ai' })}
            style={{
              flexShrink: 0,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 10,
              backgroundColor: '#713B32',
              borderWidth: 1,
              borderColor: '#C9A84C',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>{aiCms.viewAllLabel}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 5 }}>
          <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 100, backgroundColor: '#713B32', borderWidth: 0.5, borderColor: '#C9A84C' }}>
            <Text style={{ color: '#F0EAD6', fontSize: 10, fontWeight: '800' }}>{aiCms.instantBadge}</Text>
          </View>
          <Text style={{ color: colors.isLight ? '#7C5205' : colors.goldAccent, fontSize: 11, fontWeight: '600', flex: 1, minWidth: 160 }}>
            {aiCms.subtitle}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginTop: 14 }}
        contentContainerStyle={{ paddingHorizontal: 20 }}
      >
        {displayList.map((a) => (
          <Pressable
            key={a.id || a.name}
            testID={`home.aiAstrologer.${a.id || a.name}`}
            onPress={() => {
              push(AppRoutes.astrologerDetailScreen, a);
            }}
            style={{
              width: 300,
              height: 124,
              marginRight: 14,
              borderRadius: 20,
              backgroundColor: colors.isLight ? '#FFFDF8' : argb('14713B32'),
              borderWidth: 1.5,
              borderColor: '#713B32',
              padding: 12,
              flexDirection: 'row',
              alignItems: 'center',
              shadowColor: '#713B32',
              shadowOpacity: colors.isLight ? 0.08 : 0.25,
              shadowRadius: 6,
              elevation: 2,
            }}
          >
            {/* Left Side: Circular Image with AI badge */}
            <View style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}>
              <View
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  borderWidth: 2,
                  borderColor: '#C9A84C',
                  overflow: 'hidden',
                  backgroundColor: colors.isLight ? '#FAF5E8' : '#0D1B2A',
                }}
              >
                <AppImage
                  uri={a.imageUrl}
                  width={60}
                  height={60}
                  fit="cover"
                  semanticLabel={a.semanticLabel || a.name}
                  errorWidget={
                    <View style={{ width: 60, height: 60, backgroundColor: '#713B32', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#F0EAD6', fontSize: 18, fontWeight: '800' }}>
                        {(a.name || 'AI')[0]}
                      </Text>
                    </View>
                  }
                />
              </View>

              {/* Online indicator */}
              <View
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  borderWidth: 2,
                  borderColor: colors.isLight ? '#FFFFFF' : '#080D1A',
                  backgroundColor: '#3DCB7A',
                }}
              />
            </View>

            {/* Right Side: Related Content */}
            <View style={{ flex: 1, marginLeft: 12, justifyContent: 'center' }}>
              <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                {a.name}
              </Text>
              <Text numberOfLines={1} style={{ marginTop: 2, color: colors.isLight ? '#7C5205' : '#C9A84C', fontSize: 11, fontWeight: '600' }}>
                {a.specialty}
              </Text>

              <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="star_rounded" color={colors.goldAccent} size={12} />
                <Text style={{ marginLeft: 2, color: colors.goldAccent, fontSize: 11, fontWeight: '700' }}>
                  {String(a.rating)}
                </Text>
                <Text style={{ marginLeft: 3, color: colors.textMuted, fontSize: 10 }}>
                  {`(${a.reviews})`}
                </Text>
                <Text style={{ marginHorizontal: 4, color: colors.textMuted, fontSize: 10 }}>•</Text>
                <Text style={{ color: colors.isLight ? '#15803D' : '#3DCB7A', fontSize: 10, fontWeight: '700' }}>
                  {aiCms.replySpeedBadge}
                </Text>
              </View>

              <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {formatRate(aiChatPrice, aiChatPriceUSD)}
                </Text>
                <View
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 100,
                    backgroundColor: '#713B32',
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <AppIcon name="auto_awesome_rounded" color="#FFFFFF" size={11} />
                  <Text style={{ marginLeft: 4, color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }}>
                    {aiCms.chatButton}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function resolvePromoRoute(rawRoute?: string, btnLabel?: string, title?: string): any {
  const r = (rawRoute || '').trim().toLowerCase();
  const b = (btnLabel || '').trim().toLowerCase();
  const t = (title || '').trim().toLowerCase();

  // Match live astrologers / consultation booking
  if (
    r.includes('consultation-booking') ||
    r.includes('talk-to-astrologer') ||
    r.includes('live-astrologer') ||
    r.includes('consult') ||
    b.includes('astrologer') ||
    t.includes('consult') ||
    t.includes('astrologer live')
  ) {
    return AppRoutes.liveAstrologersScreen;
  }

  // Match AI chat
  if (
    r.includes('ai-astrologer') ||
    r.includes('talk-to-ai') ||
    r.includes('ai-chat') ||
    b.includes('chat') ||
    b.includes('ai') ||
    t.includes('ai')
  ) {
    return AppRoutes.aiChatScreen;
  }

  // Match Panchang & Muhurat
  if (r.includes('panchang') || b.includes('panchang') || t.includes('panchang') || t.includes('muhurat')) {
    return AppRoutes.panchangScreen;
  }

  // Match Remedies
  if (r.includes('remed') || b.includes('remed') || t.includes('remed')) {
    return AppRoutes.remediesScreen;
  }

  // Match Kundli Matching
  if (r.includes('match') || t.includes('match')) {
    return AppRoutes.matchKundliScreen;
  }

  // Match Janam Kundli
  if (r.includes('kundli') || t.includes('kundli')) {
    return AppRoutes.myKundliScreen;
  }

  // Match Horoscope
  if (r.includes('horoscope') || t.includes('horoscope')) {
    return AppRoutes.horoscopeScreen;
  }

  // Match Wallet / Offers
  if (r.includes('wallet') || b.includes('recharge') || t.includes('wallet')) {
    return AppRoutes.walletScreen;
  }

  // Match Services
  if (r.includes('service') || t.includes('service')) {
    return AppRoutes.servicesScreen;
  }

  const allRoutes = Object.values(AppRoutes) as string[];
  const normalized = rawRoute ? (rawRoute.startsWith('/') ? rawRoute : `/${rawRoute}`) : '';
  if (allRoutes.includes(normalized)) {
    return normalized;
  }

  return AppRoutes.liveAstrologersScreen;
}

/* ------------------------------------------- Promotions and Offers Section */
function PromotionsOffersSection({ refreshKey }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const promoCms = useAppScreensCmsStore((s) => s.config.home.promotions);
  const { currencyCode, formatPrice } = useCurrencyStore();
  const [promotions, setPromotions] = useState<DynamicPromotion[]>([]);
  const scrollRef = React.useRef<ScrollView>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    getDynamicPromotions().then((data) => {
      setPromotions(Array.isArray(data) ? data : []);
    });
  }, [refreshKey]);

  useEffect(() => {
    if (promotions.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % promotions.length;
        scrollRef.current?.scrollTo({ x: next * (290 + 14), animated: true });
        return next;
      });
    }, 3800);
    return () => clearInterval(timer);
  }, [promotions.length]);

  if (promotions.length === 0) return null;

  return (
    <View style={{ marginBottom: 20 }}>
      {/* Header */}
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginRight: 8 }}>
          <Text style={{ fontSize: 16 }}>{promoCms.emoji}</Text>
          <Text numberOfLines={1} ellipsizeMode="tail" style={{ marginLeft: 6, color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
            {promoCms.title}
          </Text>
        </View>
        <Pressable
          testID="home.promotions.viewAll"
          onPress={() => push(AppRoutes.walletScreen)}
          style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}
        >
          <Text style={{ color: colors.goldAccent, fontSize: 12, fontWeight: '700' }}>
            {promoCms.viewAllLabel}
          </Text>
          <AppIcon name="chevron_right_rounded" color={colors.goldAccent} size={16} />
        </Pressable>
      </View>

      {/* Horizontal Carousel */}
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
        snapToInterval={290 + 14}
        decelerationRate="fast"
        onMomentumScrollEnd={(e) => {
          const offsetX = e.nativeEvent.contentOffset.x;
          const idx = Math.round(offsetX / (290 + 14));
          setActiveIndex(Math.min(Math.max(0, idx), promotions.length - 1));
        }}
      >
        {promotions.map((promo) => {
          const targetRoute = resolvePromoRoute(promo.route, promo.btnLabel, promo.title);
          const showDiscount =
            promo.discount &&
            promo.discount.trim().toLowerCase() !== promo.badge.trim().toLowerCase();
          const formattedDiscount = promo.discount
            ? currencyCode === 'USD'
              ? promo.discount
                  .replace(/₹499/g, '$9.99')
                  .replace(/₹199/g, '$3.99')
                  .replace(/₹(\d+)/g, (_, n) => formatPrice(Number(n)))
              : promo.discount
            : '';

          return (
            <Pressable
              key={promo.id}
              testID={`home.promo.card.${promo.id}`}
              onPress={() => push(targetRoute)}
              style={({ pressed }) => ({
                width: 290,
                borderRadius: 20,
                overflow: 'hidden',
                borderWidth: 1.5,
                borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : promo.borderColor,
                backgroundColor: colors.isLight ? '#FFFFFF' : promo.gradientColors[0],
                shadowColor: promo.borderColor,
                shadowOpacity: 0.15,
                shadowRadius: 8,
                elevation: 3,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
              accessibilityRole="button"
              accessibilityLabel={`${promo.title}, ${promo.btnLabel}`}
            >
              <LinearGradient
                colors={colors.isLight ? ['#FFFDF9', '#F9F5EC'] : promo.gradientColors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ padding: 16 }}
              >
                {/* Badge & Discount (No Duplication) */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      backgroundColor: colors.isLight ? 'rgba(201,168,76,0.2)' : 'rgba(201,168,76,0.15)',
                      borderWidth: 1,
                      borderColor: colors.goldAccent,
                    }}
                  >
                    <Text style={{ color: colors.goldAccent, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 }}>
                      {promo.badge}
                    </Text>
                  </View>
                  {showDiscount ? (
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 100,
                        backgroundColor: '#713B32',
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                        {formattedDiscount}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Title & Subtitle */}
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '800' }}>
                  {promo.title}
                </Text>
                <Text numberOfLines={2} style={{ marginTop: 4, color: colors.textSecondary, fontSize: 11.5, lineHeight: 16 }}>
                  {promo.subtitle}
                </Text>

                {/* Coupon Code & Action Button */}
                <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderStyle: 'dashed',
                      borderColor: colors.goldAccent,
                      backgroundColor: colors.isLight ? '#FAF5E8' : 'rgba(0,0,0,0.3)',
                    }}
                  >
                    <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>
                      {promo.code}
                    </Text>
                  </View>

                  <Pressable
                    testID={`home.promo.claim.${promo.id}`}
                    onPress={(e: any) => {
                      e?.stopPropagation?.();
                      push(targetRoute);
                    }}
                    style={({ pressed }) => ({
                      paddingHorizontal: 14,
                      paddingVertical: 7,
                      borderRadius: 100,
                      backgroundColor: promo.btnBg,
                      flexDirection: 'row',
                      alignItems: 'center',
                      opacity: pressed ? 0.85 : 1,
                    })}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                      {promo.btnLabel}
                    </Text>
                    <AppIcon name="arrow_forward" color="#FFFFFF" size={12} style={{ marginLeft: 4 }} />
                  </Pressable>
                </View>
              </LinearGradient>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Pagination Dot Indicators */}
      {promotions.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 12, gap: 6 }}>
          {promotions.map((p, idx) => {
            const isDotActive = activeIndex === idx;
            return (
              <Pressable
                key={`dot-${p.id}`}
                onPress={() => {
                  setActiveIndex(idx);
                  scrollRef.current?.scrollTo({ x: idx * (290 + 14), animated: true });
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Go to banner ${idx + 1}`}
              >
                <View
                  style={{
                    width: isDotActive ? 22 : 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: isDotActive
                      ? colors.goldAccent
                      : (colors.isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.2)'),
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/* --------------------------------------------- Sticky Bottom Action Bar */
function StickyHomeCTAs() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const stickyCms = useAppScreensCmsStore((s) => s.config.home.stickyCtas);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: insets.bottom + 92, // Pinned with 12px breathing room above the 68px floating tab bar
        zIndex: 99,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          borderRadius: 18,
          padding: 6,
          backgroundColor: colors.isLight ? 'rgba(250, 249, 246, 0.96)' : 'rgba(13, 27, 42, 0.96)',
          borderWidth: 1.5,
          borderColor: colors.goldAccent,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.25,
          shadowRadius: 10,
          elevation: 6,
          gap: 8,
        }}
      >
        {/* Left: Chat with AI Astrologer */}
        <Pressable
          testID="home.sticky.chatAI"
          onPress={() => push(AppRoutes.aiChatScreen)}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 46,
            paddingVertical: 10,
            paddingHorizontal: 8,
            borderRadius: 13,
            backgroundColor: '#713B32',
            shadowColor: '#713B32',
            shadowOpacity: 0.3,
            shadowRadius: 4,
            elevation: 2,
          }}
        >
          <AppIcon name="auto_awesome_rounded" color="#FFFFFF" size={15} style={{ flexShrink: 0 }} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ marginLeft: 6, color: '#FFFFFF', fontSize: 11.5, fontWeight: '800', flexShrink: 1 }}
          >
            {stickyCms.chatAiLabel}
          </Text>
        </Pressable>

        {/* Right: Call Human Astrologer */}
        <Pressable
          testID="home.sticky.callHuman"
          onPress={() => push(AppRoutes.liveAstrologersScreen)}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 46,
            paddingVertical: 10,
            paddingHorizontal: 8,
            borderRadius: 13,
            backgroundColor: '#C9A84C',
            shadowColor: '#C9A84C',
            shadowOpacity: 0.3,
            shadowRadius: 4,
            elevation: 2,
          }}
        >
          <AppIcon name="call_rounded" color="#FFFFFF" size={15} style={{ flexShrink: 0 }} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ marginLeft: 6, color: '#FFFFFF', fontSize: 11.5, fontWeight: '800', flexShrink: 1 }}
          >
            {stickyCms.callHumanLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ screen */
export default function HomeDashboardScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [realAstrologers, setRealAstrologers] = useState<LiveAstrologer[]>([]);
  const [aiAstrologers, setAiAstrologers] = useState<LiveAstrologer[]>(DEFAULT_AI_ASTROLOGERS);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadData = async (forceFresh = false) => {
    try {
      const [realList, aiList] = await Promise.all([
        fetchRealAstrologers(forceFresh),
        fetchAiAstrologers(forceFresh),
        useCurrencyStore.getState().refreshPricingSettings(),
      ]);
      if (Array.isArray(realList)) setRealAstrologers(realList);
      if (aiList && aiList.length > 0) setAiAstrologers(aiList);
    } catch { }
  };

  const isHomeFocusedRef = useRef(true);

  useEffect(() => {
    // 1. Instantly load cached real astrologers from AsyncStorage for 0ms initial render
    AsyncStorage.getItem(STORAGE_REAL_ASTROLOGERS_KEY).then((cached) => {
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setRealAstrologers((prev) => (prev.length === 0 ? parsed : prev));
          }
        } catch {}
      }
    });

    const unsubReal = subscribeRealAstrologerUpdates((updated) => {
      setRealAstrologers(updated);
    });

    // 2. Fetch fresh live data and poll every 5s while screen is focused & app active
    loadData(true);
    const poll = setInterval(() => {
      if (isHomeFocusedRef.current && AppState.currentState === 'active') {
        loadData(true);
      }
    }, 5000);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isHomeFocusedRef.current) {
        setRefreshKey((k) => k + 1);
        loadData(true);
      }
    });
    return () => {
      unsubReal();
      clearInterval(poll);
      appStateSub.remove();
    };
  }, []);

  const hasMountedHomeRef = useRef(false);
  const lastHomeFocusRefreshRef = useRef(0);
  useFocusEffect(
    useCallback(() => {
      isHomeFocusedRef.current = true;
      if (!hasMountedHomeRef.current) {
        hasMountedHomeRef.current = true;
        lastHomeFocusRefreshRef.current = Date.now();
        return () => {
          isHomeFocusedRef.current = false;
        };
      }
      const now = Date.now();
      if (now - lastHomeFocusRefreshRef.current >= 1500) {
        lastHomeFocusRefreshRef.current = now;
        loadData(true);
        setRefreshKey((k) => k + 1);
        useAppScreensCmsStore.getState().fetchConfig(true);
      }
      return () => {
        isHomeFocusedRef.current = false;
      };
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await Promise.all([
      loadData(true),
      useAppScreensCmsStore.getState().fetchConfig(true),
      new Promise((r) => setTimeout(r, 600)),
    ]);
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="home.screen">
      <HomeHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.goldAccent} colors={[colors.goldAccent]} progressBackgroundColor={colors.surface} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <CosmicInsightsCarousel refreshKey={refreshKey} />
        <PromotionsOffersSection refreshKey={refreshKey} />
        <QuickActionsGrid refreshKey={refreshKey} />
        <AshtaPariharRemediesCard refreshKey={refreshKey} />
        <View style={{ height: 24 }} />
        <HoroscopeCards refreshKey={refreshKey} />
        <View style={{ height: 24 }} />
        <AiPromptCard />
        <View style={{ height: 24 }} />
        <PersonalisedRecs realAstrologers={realAstrologers} aiAstrologers={aiAstrologers} />
        <View style={{ height: 24 }} />
        <RealAstrologersCarousel realAstrologers={realAstrologers} />
        <View style={{ height: 24 }} />
        <AiAstrologersCarousel aiAstrologers={aiAstrologers} />
        {/* Generous bottom spacing so content never cuts off behind sticky CTAs & floating nav */}
        <View style={{ height: Math.max(220, insets.bottom + 170) }} />
      </ScrollView>

      {/* Sticky CTAs fixed at bottom above navigation */}
      <StickyHomeCTAs />
    </View>
  );
}
