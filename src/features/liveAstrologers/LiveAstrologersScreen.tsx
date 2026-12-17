/**
 * Port of lib/presentation/live_astrologers_screen/ (screen + card, filter sheet, search header, category chips).
 * - search by name OR specialty (case-insensitive), category filter, online-only filter
 * - filter sheet: only "Show Online Only" is applied by the source; sort/price/gender/language chips
 *   hold local sheet state but are NOT applied (parity — recorded in docs/source-inert-controls.md)
 * - card entrance: 400 ms fade + 5 % slide-up, delay index*60 ms (max 400)
 * - search field is uncontrolled in source, so "Clear Filters" resets the query but not the visible text
 */
import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/AnimatedBox';
import { AppIcon } from '@/components/AppIcon';
import { AppImage } from '@/components/AppImage';
import { ElevatedButton, Switch } from '@/components/common';
import { BottomSheet } from '@/components/overlays';
import { Text, TextInput } from '@/components/Text';
import { AstrologerData } from '@/data/astrologers';
import { useAuthStore } from '@/features/auth/authStore';
import {
  fetchAiAstrologers,
  fetchRealAstrologers,
  STORAGE_REAL_ASTROLOGERS_KEY,
  subscribeRealAstrologerUpdates,
} from '@/services/homeDataService';
import { generateZegoRoomId } from '@/services/zegoService';
import { AppRoutes, push, useExtra } from '@/navigation/routes';
import { useCurrencyStore } from '@/services/currencyStore';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { argb, withAlpha } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';

/* ----------------------------------------------------- search header widget */
function SearchHeader({
  onlineCount,
  astrologerType,
  onSearchChanged,
  onFilterTap,
}: {
  onlineCount: number;
  astrologerType: 'real' | 'ai';
  onSearchChanged: (q: string) => void;
  onFilterTap: () => void;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const cms = useAppScreensCmsStore((s) => s.config.liveAstrologers);
  const isReal = astrologerType === 'real';

  return (
    <View
      style={{
        paddingHorizontal: 20,
        paddingTop: insets.top + 10,
        paddingBottom: 12,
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
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '800' }}>
            {isReal ? cms.realHeaderTitle : cms.aiHeaderTitle}
          </Text>
          <Text style={{ color: colors.isLight ? '#7C5205' : colors.goldAccent, fontSize: 11, fontWeight: '600', marginTop: 1 }}>
            {isReal ? cms.realHeaderSubtitle : cms.aiHeaderSubtitle}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 100, backgroundColor: colors.isLight ? '#DCFCE7' : argb('1A3DCB7A'), borderWidth: 1, borderColor: colors.isLight ? '#86EFAC' : argb('333DCB7A') }}>
          <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: colors.isLight ? '#16A34A' : '#3DCB7A' }} />
          <Text style={{ marginLeft: 5, color: colors.isLight ? '#15803D' : '#3DCB7A', fontSize: 12, fontWeight: '700' }}>{`${onlineCount} ${cms.onlineSuffix}`}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <View style={{ flex: 1, height: 46, borderRadius: 100, backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'), borderWidth: 1.5, borderColor: colors.isLight ? 'rgba(201,168,76,0.38)' : argb('1AC9A84C'), flexDirection: 'row', alignItems: 'center' }}>
          <AppIcon name="search_rounded" color={colors.isLight ? '#8E99A8' : '#6B7A99'} size={20} style={{ marginLeft: 14 }} />
          <TextInput
            testID="liveAstrologers.search"
            onChangeText={onSearchChanged}
            placeholder={isReal ? cms.realSearchPlaceholder : cms.aiSearchPlaceholder}
            placeholderTextColor={colors.isLight ? '#8E99A8' : '#6B7A99'}
            style={{ flex: 1, marginLeft: 10, color: colors.textPrimary, fontSize: 14 }}
          />
        </View>
        <Pressable
          testID="liveAstrologers.filter"
          onPress={onFilterTap}
          style={{ marginLeft: 10, width: 46, height: 46, borderRadius: 14, backgroundColor: colors.isLight ? '#FFFFFF' : argb('0FFFFFFF'), borderWidth: 1.5, borderColor: colors.isLight ? 'rgba(201,168,76,0.38)' : argb('1AC9A84C'), alignItems: 'center', justifyContent: 'center' }}
        >
          <AppIcon name="tune_rounded" color={colors.goldAccent} size={22} />
        </Pressable>
      </View>
    </View>
  );
}

const CATEGORIES = [
  { label: 'All', emoji: '✦' },
  { label: 'Remedies', emoji: '🪔' },
  { label: 'Love', emoji: '❤️' },
  { label: 'Marriage', emoji: '💍' },
  { label: 'Career', emoji: '💼' },
  { label: 'Vedic', emoji: '🕉️' },
  { label: 'Finance', emoji: '💰' },
  { label: 'Numerology', emoji: '🔢' },
  { label: 'Vastu', emoji: '🏛️' },
  { label: 'Spirituality', emoji: '🧘' },
  { label: 'Tarot', emoji: '🃏' },
  { label: 'KP', emoji: '📐' },
  { label: 'Nadi', emoji: '📜' },
  { label: 'Gemstones', emoji: '💎' },
  { label: 'Rudraksha', emoji: '📿' },
  { label: 'Yantra', emoji: '🔯' },
  { label: 'Mantra', emoji: '🔔' },
  { label: 'Homa', emoji: '🔥' },
  { label: 'Devata', emoji: '🪔' },
  { label: 'Dāna & Seva', emoji: '🤲' },
];
function CategoryChips({ selected, onSelect }: { selected: string; onSelect: (c: string) => void }) {
  const colors = useThemeColors();
  const cmsCategories = useAppScreensCmsStore((s) => s.config.liveAstrologers.categories);
  const categoriesList = cmsCategories && cmsCategories.length > 0 ? cmsCategories : CATEGORIES;
  return (
    <View style={{ height: 48 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6, alignItems: 'center' }}>
        {categoriesList.map((c) => {
          const sel = selected === c.label;
          return (
            <AnimatedPressable
              key={c.label}
              testID={`liveAstrologers.category.${c.label}`}
              onPress={() => onSelect(c.label)}
              duration={200}
              style={{
                marginRight: 8,
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: 100,
                borderWidth: 1,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: sel ? '#713B32' : (colors.isLight ? '#FFFFFF' : argb('0FFFFFFF')),
                borderColor: sel ? '#713B32' : (colors.isLight ? 'rgba(201,168,76,0.38)' : argb('1AC9A84C')),
              }}
            >
              <Text style={{ fontSize: 12 }}>{c.emoji}</Text>
              <Text style={{ marginLeft: 5, color: sel ? '#FFFFFF' : (colors.isLight ? '#4A5568' : '#7E8BA8'), fontSize: 12, fontWeight: sel ? '700' : '600' }}>{c.label}</Text>
            </AnimatedPressable>
          );
        })}
      </ScrollView>
    </View>
  );
}


export const AI_ASTROLOGERS_DATA: AstrologerData[] = [
  {
    id: 'acharya-devavrat',
    name: 'Acharya Devavrat (AI)',
    specialty: 'Parashara Vedic Astrology, Dasha Analysis & Remedies',
    title: 'Autonomous Vedic Ephemeris Grandmaster',
    experience: '32+ Yrs',
    rating: 4.99,
    reviews: '38,420',
    consultations: '38k+',
    price: 25,
    isOnline: true,
    languages: 'English, Hindi, Telugu, Tamil, Kannada',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/acharya-devavrat.png',
    semanticLabel: 'Revered Vedic Acharya with sacred saffron robes',
    category: 'Vedic',
    isAi: true,
    voiceGender: 'male',
    voiceId: 'ash',
    isFeatured: true,
    discount: 'Free 3 min trial',
  },
  {
    id: 'ai-acharya-joshi-remedies',
    name: 'Acharya Joshi Dosh Nivaran (AI)',
    specialty: 'Navagraha Shanti, Dosh Nivaran & Vedic Rituals',
    title: 'Grand Master of Navagraha Shanti & Vedic Anushthan',
    experience: '34+ Yrs',
    rating: 4.98,
    reviews: '25,200',
    consultations: '25k+',
    price: 25,
    isOnline: true,
    languages: 'Hindi, English, Marathi, Sanskrit',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/acharya-joshi.png',
    semanticLabel: 'Authority on Vedic Dosh Nivaran from Ujjain',
    category: 'Remedies',
    isAi: true,
    voiceGender: 'male',
    voiceId: 'onyx',
    isFeatured: true,
    discount: 'Instant <1s reply',
  },
  {
    id: 'ai-guru-brihaspati',
    name: 'Swami Shankarananda Giri (AI)',
    specialty: 'Higher Dharma, Dasha Transits & Spiritual Sadhana',
    title: 'Autonomous Celestial AI Mentor • Instant Voice',
    experience: '40+ Yrs',
    rating: 4.99,
    reviews: '52,100',
    consultations: '52k+',
    price: 25,
    isOnline: true,
    languages: 'Hindi, English, Telugu, Sanskrit',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/swami-ji.png',
    semanticLabel: 'Autonomous celestial AI sage',
    category: 'Spirituality',
    isAi: true,
    voiceGender: 'male',
    voiceId: 'onyx',
    isFeatured: false,
    discount: 'Top Spiritual AI Seer',
  },
  {
    id: 'astro-ananya',
    name: 'Astro Ananya (AI)',
    specialty: 'Love, Marriage Compatibility & Nadi Dosha Parihars',
    title: 'Nadi & Kundli Seer • Relationship Expert',
    experience: '18+ Yrs',
    rating: 4.97,
    reviews: '24,600',
    consultations: '24k+',
    price: 25,
    isOnline: true,
    languages: 'English, Hindi, Telugu, Tamil',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/astro-ananya.png',
    semanticLabel: 'Warm compassionate female Vedic astrologer',
    category: 'Marriage',
    isAi: true,
    voiceGender: 'female',
    voiceId: 'coral',
    isFeatured: false,
    discount: '98% Compatibility Accuracy',
  },
  {
    id: 'arjun-pandit',
    name: 'Arjun Pandit (AI)',
    specialty: 'Career Growth, Business Timing & Wealth Astrology',
    title: 'Vedic Kundli Prodigy & Financial Strategist',
    experience: '20+ Yrs',
    rating: 4.96,
    reviews: '18,900',
    consultations: '18k+',
    price: 25,
    isOnline: true,
    languages: 'English, Hindi, Gujarati, Marathi',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/arjun-pandit.png',
    semanticLabel: 'Sharp modern Vedic astrologer in traditional attire',
    category: 'Career',
    isAi: true,
    voiceGender: 'male',
    voiceId: 'echo',
    isFeatured: false,
    discount: 'Promotion & Job Timing',
  },
];

export function AstrologerCard({ data, index }: { data: AstrologerData; index: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(Math.min(300, index * 40), withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) }));
  }, [index, p]);
  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 16 }],
  }));
  const featured = !!data.isFeatured;
  const isAi = !!data.isAi;

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));

  const open = () => {
    if (isAi) {
      if (!isAuth) {
        push(AppRoutes.signInScreen);
        return;
      }
      push(AppRoutes.aiChatScreen, {
        astrologerId: data.id as string,
        astrologerName: data.name,
        avatarUrl: data.imageUrl,
        ...(data.voiceGender ? { voiceGender: data.voiceGender } : {}),
        ...(data.voiceId ? { voiceId: data.voiceId } : {}),
      });
    } else {
      push(AppRoutes.astrologerDetailScreen, data);
    }
  };

  const callAction = () => {
    if (!isAuth) {
      push(AppRoutes.signInScreen);
      return;
    }
    if (isAi) {
      const roomID = generateZegoRoomId('ai_call');
      push(AppRoutes.consultationScreen, {
        type: 'voice',
        astrologer: { ...data, price: aiVoicePrice },
        roomID,
      });
    } else {
      push(AppRoutes.astrologerDetailScreen, data);
    }
  };

  const id = `liveAstrologers.card.${index}`;
  const colors = useThemeColors();
  const cms = useAppScreensCmsStore((s) => s.config.liveAstrologers);
  const formatPrice = useCurrencyStore((s) => s.formatPrice);
  const formatRate = useCurrencyStore((s) => s.formatRate);
  const pricingSettings = useCurrencyStore((s) => s.pricingSettings);
  const defaultRate = pricingSettings.humanAstrologerDefaultRate || 25;
  const aiChatPrice = pricingSettings.aiChatPricePerMinute || 5;
  const aiChatPriceUSD = pricingSettings.aiChatPricePerMinuteUSD || 0.50;
  const aiVoicePrice = pricingSettings.aiVoicePricePerMinute || 10;
  const aiVoicePriceUSD = pricingSettings.aiVoicePricePerMinuteUSD || 0.75;
  const effectivePrice = isAi
    ? aiVoicePrice
    : (Number(data.price) > 0 ? Number(data.price) : defaultRate);
  const effectivePriceUSD = isAi ? aiVoicePriceUSD : undefined;

  return (
    <Animated.View style={[{ marginBottom: 12 }, anim]}>
      <Pressable testID={id} onPress={open}>
        <View
          style={{
            flexDirection: 'row',
            borderRadius: 18,
            padding: 12,
            backgroundColor: colors.surface,
            borderWidth: featured || isAi ? 1.5 : 1,
            borderColor: isAi ? '#713B32' : featured ? colors.goldAccent : colors.cardBorder,
            shadowColor: '#000',
            shadowOpacity: colors.isLight ? 0.05 : 0.2,
            shadowRadius: 6,
            elevation: 2,
          }}
        >
          {/* Left Column: Compact Avatar & Online Indicator */}
          <View style={{ alignItems: 'center', width: 72, marginRight: 12 }}>
            <View style={{ width: 68, height: 68, borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.goldAccent }}>
              <AppImage
                uri={data.imageUrl}
                width="100%"
                height="100%"
                fit="cover"
                semanticLabel={data.semanticLabel}
                errorWidget={
                  <View style={{ width: '100%', height: '100%', backgroundColor: '#1A2A3D', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#C9A84C', fontSize: 20, fontWeight: '800' }}>
                      {(data.name || 'A').replace(/^(Acharya|Swami|Pt\.|Pandit|Guru|Dr\.)\s+/i, '')[0] || 'A'}
                    </Text>
                  </View>
                }
              />
              {/* Online Indicator */}
              <View
                style={{
                  position: 'absolute',
                  top: 3,
                  right: 3,
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  borderWidth: 1.5,
                  borderColor: colors.surface,
                  backgroundColor: isAi || data.isOnline ? '#3DCB7A' : '#6B7A99',
                }}
              />
            </View>

            {/* Offline status tag for real astrologers only (Hidden for 24/7 AI) */}
            {!isAi && !data.isOnline && (
              <View
                style={{
                  marginTop: 5,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: colors.surfaceVariant,
                  borderWidth: 0.5,
                  borderColor: colors.cardBorder,
                }}
              >
                <Text
                  style={{
                    textAlign: 'center',
                    color: colors.textMuted,
                    fontSize: 8,
                    fontWeight: '800',
                  }}
                >
                  {cms.cardOfflineBadge}
                </Text>
              </View>
            )}
          </View>

          {/* Right Column: Detailed Info & Neatly Proportioned Actions */}
          <View style={{ flex: 1, justifyContent: 'space-between' }}>
            {/* Header: Name & Premium Price Pill */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: 8 }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '700', flexShrink: 1 }}>
                  {data.name}
                </Text>
                <AppIcon name={isAi ? 'auto_awesome_rounded' : 'verified_rounded'} color={colors.goldAccent} size={14} style={{ marginLeft: 4 }} />
              </View>
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2.5,
                  borderRadius: 8,
                  backgroundColor: colors.isLight ? '#FEF3C7' : argb('1FC9A84C'),
                  borderWidth: 1,
                  borderColor: colors.isLight ? 'rgba(201,168,76,0.35)' : argb('33C9A84C'),
                }}
              >
                <Text style={{ color: colors.isLight ? '#92400E' : colors.goldAccent, fontSize: 12.5, fontWeight: '800' }}>
                  {formatRate(effectivePrice, effectivePriceUSD)}
                </Text>
              </View>
            </View>

            {/* Specialty / Domain */}
            <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 2, fontWeight: '500' }}>
              {data.specialty || (data.title?.split('•')[0]?.trim()) || 'Vedic Astrology'}
            </Text>

            {/* Rating, Reviews & Experience */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
              <AppIcon name="star_rounded" color={colors.goldAccent} size={13} />
              <Text style={{ marginLeft: 3, color: colors.goldAccent, fontSize: 11.5, fontWeight: '700' }}>
                {String(data.rating || '4.9')}
              </Text>
              {data.reviews && data.reviews !== '0' ? (
                <Text style={{ marginLeft: 3, color: colors.textMuted, fontSize: 10.5 }}>
                  {`(${data.reviews})`}
                </Text>
              ) : null}
              {data.experience ? (
                <>
                  <Text style={{ marginHorizontal: 4, color: colors.textMuted, fontSize: 10 }}>•</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 10.5, fontWeight: '600' }}>
                    {data.experience}
                  </Text>
                </>
              ) : null}
            </View>

            {/* Languages */}
            {data.languages ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                <AppIcon name="language_rounded" color={colors.textMuted} size={11} />
                <Text numberOfLines={1} style={{ marginLeft: 4, flex: 1, color: colors.textMuted, fontSize: 10.5 }}>
                  {data.languages}
                </Text>
              </View>
            ) : null}

            {/* Bottom Row: Balanced Action CTAs */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginTop: 8,
                paddingTop: 8,
                borderTopWidth: 0.5,
                borderTopColor: colors.isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
              }}
            >
              {!isAi && !data.isOnline ? (
                <Pressable
                  testID={`${id}.offlineProfile`}
                  onPress={open}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingVertical: 7,
                    borderRadius: 100,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                    {cms.cardViewProfile}
                  </Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    testID={`${id}.chat`}
                    onPress={open}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 6.5,
                      borderRadius: 100,
                      backgroundColor: '#713B32',
                    }}
                  >
                    <AppIcon name={isAi ? 'auto_awesome_rounded' : 'chat_bubble_outline_rounded'} color="#FFFFFF" size={12} />
                    <Text numberOfLines={1} style={{ marginLeft: 4, color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                      {isAi ? `${cms.cardChatAi} · ${formatPrice(aiChatPrice, aiChatPriceUSD)}/m` : cms.cardChat}
                    </Text>
                  </Pressable>

                  <Pressable
                    testID={`${id}.call`}
                    onPress={callAction}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 6.5,
                      borderRadius: 100,
                      backgroundColor: colors.isLight ? '#FDF8F0' : argb('1AF0EAD6'),
                      borderWidth: 1,
                      borderColor: colors.isLight ? '#C9A84C' : argb('40C9A84C'),
                    }}
                  >
                    <AppIcon name={isAi ? 'headset_mic_rounded' : 'call_rounded'} color={colors.isLight ? '#8B5E0D' : colors.goldAccent} size={12} />
                    <Text numberOfLines={1} style={{ marginLeft: 4, color: colors.isLight ? '#8B5E0D' : colors.goldAccent, fontSize: 11, fontWeight: '700' }}>
                      {isAi ? `${cms.cardVoiceAi} · ${formatPrice(aiVoicePrice, aiVoicePriceUSD)}/m` : cms.cardCall}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/* ----------------------------------------------------- filter sheet widget */
function SectionLabel({ label }: { label: string }) {
  const colors = useThemeColors();
  return (
    <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 }}>
      {label.toUpperCase()}
    </Text>
  );
}

function ChipGroup({
  options,
  selected,
  onSelected,
  idPrefix,
}: {
  options: string[];
  selected: string;
  onSelected: (v: string) => void;
  idPrefix: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
      {options.map((o) => {
        const sel = selected === o;
        return (
          <AnimatedPressable
            key={o}
            testID={`${idPrefix}.${o}`}
            onPress={() => onSelected(o)}
            duration={180}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 100,
              borderWidth: 1.5,
              backgroundColor: sel ? colors.goldAccent : colors.surfaceVariant,
              borderColor: sel ? colors.goldAccent : colors.cardBorder,
              shadowColor: sel ? colors.goldAccent : 'transparent',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: sel ? 0.25 : 0,
              shadowRadius: 4,
              elevation: sel ? 2 : 0,
            }}
          >
            <Text
              style={{
                color: sel ? '#FFFFFF' : colors.textPrimary,
                fontSize: 13,
                fontWeight: sel ? '700' : '500',
              }}
            >
              {o}
            </Text>
          </AnimatedPressable>
        );
      })}
    </View>
  );
}

function FilterSheet({
  onlineOnly,
  astrologerType,
  onOnlineChanged,
  onClose,
}: {
  onlineOnly: boolean;
  astrologerType: 'real' | 'ai';
  onOnlineChanged: (v: boolean) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const fs = useAppScreensCmsStore((s) => s.config.liveAstrologers.filterSheet);
  const currencyCode = useCurrencyStore((s) => s.currencyCode);
  const defaultSort = fs.sortOptions?.[0] || 'Top Rated';
  const defaultPrice = (currencyCode === 'INR' ? fs.priceOptionsInr?.[0] : fs.priceOptionsUsd?.[0]) || 'All';
  const defaultGender = fs.genderOptions?.[0] || 'All';
  const defaultLang = fs.languageOptions?.[0] || 'All';
  const [online, setOnline] = useState(onlineOnly);
  const [sort, setSort] = useState(defaultSort);
  const [price, setPrice] = useState(defaultPrice);
  const [gender, setGender] = useState(defaultGender);
  const [language, setLanguage] = useState(defaultLang);

  const handleReset = () => {
    setOnline(false);
    setSort(defaultSort);
    setPrice(defaultPrice);
    setGender(defaultGender);
    setLanguage(defaultLang);
  };

  return (
    <View
      style={{
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.cardBorder,
        maxHeight: '90%',
      }}
    >
      {/* Header with Title and Close Button */}
      <View
        style={{
          paddingHorizontal: 24,
          paddingTop: 16,
          paddingBottom: 14,
          borderBottomWidth: 1,
          borderBottomColor: colors.cardBorder,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: withAlpha(colors.goldAccent, 20),
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 10,
            }}
          >
            <AppIcon name="tune" size={18} color={colors.goldAccent} />
          </View>
          <View>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
              {fs.title}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              {fs.subtitle}
            </Text>
          </View>
        </View>

        <Pressable onPress={onClose} hitSlop={8} style={{ padding: 4 }}>
          <AppIcon name="close_rounded" color={colors.textMuted} size={22} />
        </Pressable>
      </View>

      {/* Scrollable Filters Body */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 24,
          paddingTop: 16,
          paddingBottom: 16,
        }}
      >
        {/* Show Online Only Card */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: 16,
            backgroundColor: colors.surfaceVariant,
            borderWidth: 1.5,
            borderColor: online ? colors.goldAccent : colors.cardBorder,
          }}
        >
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: '#10B981',
              marginRight: 10,
            }}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
              {fs.onlineTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
              {fs.onlineSubtitle}
            </Text>
          </View>
          <Switch
            testID="liveAstrologers.filter.onlineOnly"
            value={online}
            onValueChange={setOnline}
          />
        </View>

        <View style={{ height: 18 }} />
        <SectionLabel label={fs.sortByLabel} />
        <ChipGroup
          idPrefix="liveAstrologers.filter.sort"
          options={fs.sortOptions}
          selected={sort}
          onSelected={setSort}
        />

        <View style={{ height: 18 }} />
        <SectionLabel label={fs.priceRangeLabel} />
        <ChipGroup
          idPrefix="liveAstrologers.filter.price"
          options={currencyCode === 'INR' ? fs.priceOptionsInr : fs.priceOptionsUsd}
          selected={price}
          onSelected={setPrice}
        />

        {astrologerType === 'real' && (
          <>
            <View style={{ height: 18 }} />
            <SectionLabel label={fs.genderLabel} />
            <ChipGroup
              idPrefix="liveAstrologers.filter.gender"
              options={fs.genderOptions}
              selected={gender}
              onSelected={setGender}
            />
          </>
        )}

        <View style={{ height: 18 }} />
        <SectionLabel label={fs.languageLabel} />
        <ChipGroup
          idPrefix="liveAstrologers.filter.language"
          options={fs.languageOptions}
          selected={language}
          onSelected={setLanguage}
        />
      </ScrollView>

      {/* Fixed Bottom Action Bar */}
      <View
        style={{
          paddingHorizontal: 24,
          paddingTop: 12,
          paddingBottom: insets.bottom + 12,
          borderTopWidth: 1,
          borderTopColor: colors.cardBorder,
          backgroundColor: colors.surface,
          flexDirection: 'row',
          gap: 12,
        }}
      >
        <Pressable
          onPress={handleReset}
          style={{
            flex: 1,
            paddingVertical: 14,
            borderRadius: 14,
            borderWidth: 1.5,
            borderColor: colors.cardBorder,
            backgroundColor: colors.surfaceVariant,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: '700' }}>
            {fs.resetLabel}
          </Text>
        </Pressable>

        <Pressable
          testID="liveAstrologers.filter.apply"
          onPress={() => {
            onOnlineChanged(online);
            onClose();
          }}
          style={{
            flex: 2,
            paddingVertical: 14,
            borderRadius: 14,
            backgroundColor: colors.goldAccent,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: colors.goldAccent,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 6,
            elevation: 3,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
            {fs.applyLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ helpers */
function getCategoryForAstrologer(specialty: string = '', fallbackCat: string = 'Vedic'): string {
  const s = specialty.toLowerCase();
  if (s.includes('love')) return 'Love';
  if (s.includes('marriage') || s.includes('milan')) return 'Marriage';
  if (s.includes('career') || s.includes('business') || s.includes('job')) return 'Career';
  if (s.includes('finance') || s.includes('wealth') || s.includes('money')) return 'Finance';
  if (s.includes('tarot') || s.includes('oracle')) return 'Tarot';
  if (s.includes('numerology') || s.includes('ank')) return 'Numerology';
  if (s.includes('vastu')) return 'Vastu';
  if (s.includes('kp')) return 'KP';
  if (s.includes('nadi')) return 'Nadi';
  if (s.includes('remed') || s.includes('lal kitab') || s.includes('gemstone') || s.includes('rudraksha') || s.includes('parihar')) return 'Remedies';
  if (s.includes('spiritual') || s.includes('sadhana') || s.includes('karmic')) return 'Spirituality';
  if (s.includes('homa') || s.includes('puja') || s.includes('yantra')) return 'Homa';
  return fallbackCat || 'Vedic';
}

function matchesCategoryFilter(a: AstrologerData, selectedCategory: string): boolean {
  if (selectedCategory === 'All') return true;
  const cat = selectedCategory.toLowerCase();
  const aCat = (a.category || '').toLowerCase();
  const aSpec = (a.specialty || '').toLowerCase();
  const aTitle = (a.title || '').toLowerCase();
  const aBio = ((a as any).bio || (a as any).about || '').toLowerCase();

  if (aCat === cat) return true;
  if (aSpec.includes(cat) || aTitle.includes(cat) || aBio.includes(cat)) return true;

  if (cat === 'remedies' || cat === 'gemstones' || cat === 'rudraksha' || cat === 'yantra' || cat === 'homa' || cat === 'mantra') {
    return (
      aSpec.includes('remed') ||
      aTitle.includes('remed') ||
      aBio.includes('remed') ||
      aSpec.includes('parihar') ||
      aTitle.includes('parihar') ||
      aBio.includes('parihar') ||
      aSpec.includes('lal kitab') ||
      aSpec.includes('gemstone') ||
      aSpec.includes('rudraksha') ||
      aSpec.includes('yantra') ||
      aSpec.includes('mantra') ||
      aSpec.includes('homa') ||
      aSpec.includes('puja') ||
      aSpec.includes('dosh') ||
      aSpec.includes('vastu') ||
      aCat === 'remedies'
    );
  }

  if (cat === 'love') {
    return aSpec.includes('love') || aSpec.includes('relationship') || aSpec.includes('harmony') || aCat === 'love';
  }
  if (cat === 'marriage') {
    return aSpec.includes('marriage') || aSpec.includes('milan') || aSpec.includes('vivah') || aSpec.includes('marital') || aCat === 'marriage';
  }
  if (cat === 'career') {
    return aSpec.includes('career') || aSpec.includes('business') || aSpec.includes('job') || aSpec.includes('work') || aCat === 'career';
  }
  if (cat === 'finance') {
    return aSpec.includes('finance') || aSpec.includes('wealth') || aSpec.includes('dhana') || aSpec.includes('money') || aCat === 'finance';
  }
  if (cat === 'vedic') {
    return aSpec.includes('vedic') || aSpec.includes('jyotish') || aSpec.includes('parashara') || aSpec.includes('dasha') || aCat === 'vedic';
  }
  if (cat === 'spirituality') {
    return aSpec.includes('spirit') || aSpec.includes('sadhana') || aSpec.includes('karmic') || aCat === 'spirituality';
  }
  if (cat === 'tarot') {
    return aSpec.includes('tarot') || aSpec.includes('oracle') || aCat === 'tarot';
  }
  if (cat === 'numerology') {
    return aSpec.includes('numerol') || aSpec.includes('ank') || aCat === 'numerology';
  }
  if (cat === 'vastu') {
    return aSpec.includes('vastu') || aCat === 'vastu';
  }
  if (cat === 'kp') {
    return aSpec.includes('kp') || aCat === 'kp';
  }
  if (cat === 'nadi') {
    return aSpec.includes('nadi') || aCat === 'nadi';
  }

  return false;
}

/* ------------------------------------------------------------------ screen */
export default function LiveAstrologersScreen() {
  const extra = useExtra<{ astrologerType?: 'real' | 'ai'; type?: 'real' | 'ai'; tab?: 'real' | 'ai' }>();
  const [astrologerType, setAstrologerType] = useState<'real' | 'ai'>(() => {
    const t = extra?.astrologerType || extra?.type || extra?.tab;
    return t === 'ai' ? 'ai' : 'real';
  });

  useEffect(() => {
    const t = extra?.astrologerType || extra?.type || extra?.tab;
    if (t === 'real' || t === 'ai') {
      setAstrologerType(t);
    }
  }, [extra]);
  const [realAstrologers, setRealAstrologers] = useState<AstrologerData[]>([]);
  const [aiAstrologers, setAiAstrologers] = useState<AstrologerData[]>(() =>
    AI_ASTROLOGERS_DATA.map((a) => ({ ...a, isAi: true, category: getCategoryForAstrologer(a.specialty, a.category) }))
  );
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const mapRealAstrologers = (realList: any[]): AstrologerData[] => {
    return realList.map((a) => ({
      id: a.id,
      name: a.name,
      specialty: a.specialty,
      title: [a.specialty, a.experience].filter(Boolean).join(' • '),
      experience: a.experience,
      rating: a.rating,
      reviews: a.reviews,
      consultations: a.consultations || a.reviews,
      price: a.price,
      isOnline: Boolean(a.isOnline),
      languages: a.languages,
      imageUrl: a.imageUrl,
      semanticLabel: a.semanticLabel || a.name,
      category: getCategoryForAstrologer(a.specialty),
      isAi: false,
      bio: a.bio || a.about,
      education: a.education,
      certifications: a.certifications,
      learningSource: a.learningSource,
      dailyHours: a.dailyHours,
      city: a.city,
      badge: a.badge,
      status: a.status,
    }));
  };

  const fetchAstrologers = async (forceFresh = false) => {
    try {
      const [realList, aiList] = await Promise.all([
        fetchRealAstrologers(forceFresh),
        fetchAiAstrologers(forceFresh),
        useCurrencyStore.getState().refreshPricingSettings(),
      ]);

      if (Array.isArray(realList)) {
        setRealAstrologers(mapRealAstrologers(realList));
      }

      if (aiList && aiList.length > 0) {
        const liveMappedAi: AstrologerData[] = aiList.map((a) => ({
          id: a.id,
          name: a.name,
          specialty: a.specialty,
          title: a.specialty || 'Vedic Astrology',
          experience: a.experience,
          rating: a.rating,
          reviews: a.reviews,
          consultations: `${a.reviews}+`,
          price: useCurrencyStore.getState().pricingSettings.aiVoicePricePerMinute || 10,
          isOnline: a.isOnline,
          languages: a.languages,
          imageUrl: a.imageUrl,
          semanticLabel: a.semanticLabel || a.name,
          category: getCategoryForAstrologer(a.specialty),
          isAi: true,
          voiceGender: a.voiceGender,
          voiceId: a.voiceId,
        }));

        setAiAstrologers(liveMappedAi);
      }
    } catch (err) {
      console.warn('Failed to fetch separated astrologers list:', err);
    }
  };

  const isFocusedRef = useRef(true);
  const fetchAstrologersRef = useRef(fetchAstrologers);
  fetchAstrologersRef.current = fetchAstrologers;

  useEffect(() => {
    let isMounted = true;

    // 1. Immediately read cached real astrologers from AsyncStorage for instant 0ms display
    AsyncStorage.getItem(STORAGE_REAL_ASTROLOGERS_KEY).then((cached) => {
      if (!isMounted || !cached) return;
      try {
        const list = JSON.parse(cached);
        if (Array.isArray(list) && list.length > 0) {
          setRealAstrologers(mapRealAstrologers(list));
          setLoading(false);
        }
      } catch {}
    });

    const unsubReal = subscribeRealAstrologerUpdates((updated) => {
      if (isMounted) setRealAstrologers(mapRealAstrologers(updated));
    });

    // 2. Fetch fresh live statuses immediately
    fetchAstrologersRef.current(true).finally(() => {
      if (isMounted) setLoading(false);
    });

    // 3. Fast 5s polling while focused & active + immediate foreground sync
    const pollInterval = setInterval(() => {
      if (isFocusedRef.current && AppState.currentState === 'active') {
        fetchAstrologersRef.current(true);
      }
    }, 5000);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isFocusedRef.current) {
        fetchAstrologersRef.current(true);
      }
    });
    return () => {
      isMounted = false;
      unsubReal();
      clearInterval(pollInterval);
      appStateSub.remove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      fetchAstrologersRef.current(true);
      return () => {
        isFocusedRef.current = false;
      };
    }, [])
  );

  const activePool = astrologerType === 'ai' ? aiAstrologers : realAstrologers;

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return activePool.filter((a) => {
      const matchesSearch =
        q.length === 0 ||
        a.name.toLowerCase().includes(q) ||
        a.specialty.toLowerCase().includes(q) ||
        (a.title && a.title.toLowerCase().includes(q)) ||
        (a.languages && a.languages.toLowerCase().includes(q));
      const matchesCategory = matchesCategoryFilter(a, selectedCategory);
      const matchesOnline = !onlineOnly || a.isOnline;
      return matchesSearch && matchesCategory && matchesOnline;
    });
  }, [activePool, searchQuery, selectedCategory, onlineOnly]);

  const onlineCount = activePool.filter((a) => a.isOnline).length;

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchAstrologers(true), new Promise((r) => setTimeout(r, 600))]);
    setRefreshing(false);
  };

  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const cms = useAppScreensCmsStore((s) => s.config.liveAstrologers);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="liveAstrologers.screen">
      <SearchHeader
        onlineCount={onlineCount}
        astrologerType={astrologerType}
        onSearchChanged={setSearchQuery}
        onFilterTap={() => setSheetOpen(true)}
      />

      {/* Sticky Tabs + Category Filter Strip */}
      <View style={{ backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.cardBorder, zIndex: 10 }}>
        {/* Two Prominent Top Tabs: Real Astrologers vs AI Astrologers */}
        <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 4 }}>
        <View
          style={{
            flexDirection: 'row',
            padding: 4,
            borderRadius: 16,
            backgroundColor: colors.isLight ? '#FFFFFF' : argb('14FFFFFF'),
            borderWidth: 1.5,
            borderColor: colors.isLight ? 'rgba(201,168,76,0.38)' : argb('26C9A84C'),
            shadowColor: colors.isLight ? '#C9A84C' : '#000',
            shadowOpacity: colors.isLight ? 0.08 : 0,
            shadowRadius: 6,
            elevation: colors.isLight ? 2 : 0,
          }}
        >
          <Pressable
            testID="liveAstrologers.tab.real"
            onPress={() => setAstrologerType('real')}
            style={{
              flex: 1,
              minWidth: 0,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 10,
              paddingHorizontal: 8,
              borderRadius: 12,
              backgroundColor: astrologerType === 'real' ? '#713B32' : 'transparent',
              borderWidth: astrologerType === 'real' ? 1 : 0,
              borderColor: '#C9A84C',
              overflow: 'hidden',
            }}
          >
            <Text style={{ fontSize: 13, flexShrink: 0 }}>🕉️</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
              style={{
                marginLeft: 5,
                color: astrologerType === 'real' ? '#FFFFFF' : (colors.isLight ? '#5A6A85' : '#A0A8C0'),
                fontSize: 12.5,
                fontWeight: '700',
                flexShrink: 1,
              }}
            >
              {cms.realTabLabel}
            </Text>
            <View style={{ marginLeft: 5, flexShrink: 0, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, backgroundColor: astrologerType === 'real' ? '#C9A84C' : (colors.isLight ? '#F0EBE0' : argb('26A0A8C0')) }}>
              <Text style={{ color: astrologerType === 'real' ? '#080D1A' : (colors.isLight ? '#5A6A85' : '#A0A8C0'), fontSize: 10, fontWeight: '800' }}>
                {realAstrologers.length}
              </Text>
            </View>
          </Pressable>

          <Pressable
            testID="liveAstrologers.tab.ai"
            onPress={() => setAstrologerType('ai')}
            style={{
              flex: 1,
              minWidth: 0,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 10,
              paddingHorizontal: 8,
              borderRadius: 12,
              backgroundColor: astrologerType === 'ai' ? '#713B32' : 'transparent',
              borderWidth: astrologerType === 'ai' ? 1 : 0,
              borderColor: '#C9A84C',
              overflow: 'hidden',
            }}
          >
            <Text style={{ fontSize: 13, flexShrink: 0 }}>🔮</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
              style={{
                marginLeft: 5,
                color: astrologerType === 'ai' ? '#FFFFFF' : (colors.isLight ? '#5A6A85' : '#A0A8C0'),
                fontSize: 12.5,
                fontWeight: '700',
                flexShrink: 1,
              }}
            >
              {cms.aiTabLabel}
            </Text>
            <View style={{ marginLeft: 5, flexShrink: 0, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, backgroundColor: astrologerType === 'ai' ? '#C9A84C' : (colors.isLight ? '#F0EBE0' : argb('26A0A8C0')) }}>
              <Text style={{ color: astrologerType === 'ai' ? '#080D1A' : (colors.isLight ? '#5A6A85' : '#A0A8C0'), fontSize: 10, fontWeight: '800' }}>
                {aiAstrologers.length}
              </Text>
            </View>
          </Pressable>
        </View>
        </View>

        <CategoryChips selected={selectedCategory} onSelect={setSelectedCategory} />
      </View>
      <View style={{ flex: 1 }}>
        {loading && filtered.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
            <ActivityIndicator size="large" color="#C9A84C" />
            <Text style={{ marginTop: 16, color: colors.goldAccent, fontSize: 15, fontWeight: '700' }}>
              {cms.loadingTitle}
            </Text>
            <Text style={{ marginTop: 6, color: colors.textMuted, fontSize: 13 }}>
              {cms.loadingSubtitle}
            </Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} testID="liveAstrologers.empty">
            <Text style={{ fontSize: 48 }}>🔍</Text>
            <Text style={{ marginTop: 16, color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>{cms.emptyTitle}</Text>
            <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 14 }}>{cms.emptySubtitle}</Text>
            <Pressable
              testID="liveAstrologers.clearFilters"
              onPress={() => { setSearchQuery(''); setSelectedCategory('All'); setOnlineOnly(false); }}
              style={{ marginTop: 24, paddingHorizontal: 12, paddingVertical: 8 }}
            >
              <Text style={{ color: colors.isLight ? '#713B32' : '#C9A84C', fontWeight: '700', fontSize: 14 }}>{cms.clearFiltersLabel}</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(a) => String(a.id || a.name)}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: Math.max(150, insets.bottom + 100) }}
            renderItem={({ item, index }) => <AstrologerCard data={item} index={index} />}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#C9A84C" colors={['#C9A84C']} progressBackgroundColor="#0D1B2A" />}
          />
        )}
      </View>
      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} testID="liveAstrologers.filterSheet">
        <FilterSheet
          onlineOnly={onlineOnly}
          astrologerType={astrologerType}
          onOnlineChanged={setOnlineOnly}
          onClose={() => setSheetOpen(false)}
        />
      </BottomSheet>
    </View>
  );
}
