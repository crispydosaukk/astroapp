import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import { AppIcon } from '@/components/AppIcon';
import { Text } from '@/components/Text';
import type {
  PersonalAstrologyProfile,
  TimelineMilestone,
  YearComparisonOutlook,
} from '@/services/aiChatInsightsService';

export type AiChatTabId = 'chat' | 'profile' | 'compare' | 'timeline';

function BotTabIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 8V4H8" />
      <Rect width="16" height="12" x="4" y="8" rx="2" />
      <Path d="M2 14h2" />
      <Path d="M20 14h2" />
      <Path d="M15 13v2" />
      <Path d="M9 13v2" />
    </Svg>
  );
}

function SparklesTabIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
      <Path d="M5 3v4" />
      <Path d="M19 17v4" />
      <Path d="M3 5h4" />
      <Path d="M17 19h4" />
    </Svg>
  );
}

function CalendarTabIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M8 2v4" />
      <Path d="M16 2v4" />
      <Rect width="18" height="18" x="3" y="4" rx="2" />
      <Path d="M3 10h18" />
    </Svg>
  );
}

function CompassTabIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="10" />
      <Polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </Svg>
  );
}

function getTabLabel(id: AiChatTabId, language: string): string {
  const map: Record<AiChatTabId, Record<string, string>> = {
    chat: {
      Telugu: 'చాట్',
      Hindi: 'चैट',
      Tamil: 'அரட்டை',
      Kannada: 'ಚಾಟ್',
      Malayalam: 'ചാറ്റ്',
      English: 'Chat',
    },
    profile: {
      Telugu: 'ప్రొఫైల్',
      Hindi: 'प्रोफ़ाइल',
      Tamil: 'சுயவிவரம்',
      Kannada: 'ಪ್ರೊಫೈಲ್',
      Malayalam: 'പ്രൊഫൈൽ',
      English: 'Profile',
    },
    compare: {
      Telugu: 'పోలిక',
      Hindi: 'तुलना',
      Tamil: 'ஒப்பீடு',
      Kannada: 'ಹೋಲಿಕೆ',
      Malayalam: 'താരതമ്യം',
      English: 'Compare',
    },
    timeline: {
      Telugu: 'టైమ్‌లైన్',
      Hindi: 'समयरेखा',
      Tamil: 'காலவரிசை',
      Kannada: 'ಟೈಮ್‌ಲೈನ್',
      Malayalam: 'ടൈംലൈൻ',
      English: 'Timeline',
    },
  };
  return map[id][language] || map[id].English;
}

export function AiChatModeTabBar({
  activeTab,
  onSelectTab,
  language,
}: {
  activeTab: AiChatTabId;
  onSelectTab: (tab: AiChatTabId) => void;
  language: string;
}) {
  const tabs: AiChatTabId[] = ['chat', 'profile', 'compare', 'timeline'];

  return (
    <View
      style={{
        backgroundColor: '#FDFBF7',
        borderBottomWidth: 1,
        borderBottomColor: '#E5D9C8',
        paddingHorizontal: 8,
        paddingVertical: 6,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
      }}
    >
      {tabs.map((tabId) => {
        const isActive = activeTab === tabId;
        const iconColor = isActive ? '#FFFFFF' : '#6B5E55';
        const label = getTabLabel(tabId, language);

        return (
          <Pressable
            key={tabId}
            testID={`aiChat.tab.${tabId}`}
            onPress={() => onSelectTab(tabId)}
            style={({ pressed }) => ({
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 7,
              paddingHorizontal: 4,
              borderRadius: 14,
              gap: 5,
              backgroundColor: isActive ? '#713B32' : pressed ? '#EFE7DC' : 'transparent',
            })}
          >
            {tabId === 'chat' && <BotTabIcon color={iconColor} size={14} />}
            {tabId === 'profile' && <SparklesTabIcon color={iconColor} size={14} />}
            {tabId === 'compare' && <CalendarTabIcon color={iconColor} size={14} />}
            {tabId === 'timeline' && <CompassTabIcon color={iconColor} size={14} />}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11.5,
                fontWeight: isActive ? '800' : '600',
                color: isActive ? '#FFFFFF' : '#6B5E55',
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AiChatProfileView({
  profile,
  userName,
  loading,
  bottomInset,
  onAskQuestion,
  onGoToChat,
}: {
  profile: PersonalAstrologyProfile | null;
  userName: string;
  loading?: boolean;
  bottomInset: number;
  onAskQuestion: (question: string) => void;
  onGoToChat: () => void;
}) {
  const currentYear = new Date().getFullYear();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#FDFBF7' }}
      contentContainerStyle={{ padding: 14, paddingBottom: Math.max(bottomInset, 20) + 16, gap: 12 }}
      showsVerticalScrollIndicator={false}
    >
      {loading && !profile ? (
        <View style={{ padding: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <ActivityIndicator size="small" color="#713B32" />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#713B32' }}>
            Preparing Your Personal Astrology Profile...
          </Text>
        </View>
      ) : profile ? (
        <View style={{ gap: 12 }}>
          {/* Identity Card */}
          <LinearGradient
            colors={['#713B32', '#8E4C41']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 18, padding: 14, gap: 10, elevation: 3, shadowColor: '#713B32', shadowOpacity: 0.2, shadowRadius: 6 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <SparklesTabIcon color="#FFEBB3" size={16} />
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFEBB3', flexShrink: 1 }} numberOfLines={1}>
                  {userName || 'Devotee'}
                </Text>
              </View>
              <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.2)' }}>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#FFFFFF' }}>
                  {'Lagna'}{': '}{profile.personality.ascendant}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.22)', padding: 10, borderRadius: 12 }}>
                <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 9.5, fontWeight: '700', textTransform: 'uppercase' }}>
                  Chandra Rashi
                </Text>
                <Text style={{ color: '#FFEBB3', fontSize: 12.5, fontWeight: '800', marginTop: 2 }}>
                  {profile.personality.moonSign}
                </Text>
              </View>
              <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.22)', padding: 10, borderRadius: 12 }}>
                <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 9.5, fontWeight: '700', textTransform: 'uppercase' }}>
                  Nakshatra
                </Text>
                <Text style={{ color: '#FFEBB3', fontSize: 12.5, fontWeight: '800', marginTop: 2 }}>
                  {profile.personality.moonNakshatra}
                </Text>
              </View>
            </View>

            {profile.spirituality ? (
              <View style={{ backgroundColor: 'rgba(0,0,0,0.32)', padding: 10, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 9.5 }}>
                    Verified Ishta Devata:
                  </Text>
                  <Text style={{ color: '#6EE7B7', fontSize: 12, fontWeight: '800', marginTop: 1 }}>
                    {profile.spirituality.ishtaDevataName}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onAskQuestion('Who is my Ishta Devata and what is my sacred mantra?')}
                  style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#C9952B' }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                    Ask Deity
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </LinearGradient>

          {/* 10th House: Career & Karma */}
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <AppIcon name="work_outline" size={15} color="#C9952B" />
                <Text style={{ fontWeight: '800', color: '#713B32', fontSize: 12.5, flexShrink: 1 }}>
                  10th House: Career & Karma Sthana
                </Text>
              </View>
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#F8F3EA' }}>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#713B32' }}>
                  {'Lord'}{': '}{profile.career.tenthHouseLord}
                </Text>
              </View>
            </View>
            <Text style={{ color: '#292522', fontSize: 11.5, lineHeight: 17 }}>
              {profile.career.professionalPotential}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 2 }}>
              {(profile.career.careerYogas || []).map((yoga, i) => (
                <View key={i} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(237,228,213,0.75)' }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#713B32' }}>{yoga}</Text>
                </View>
              ))}
            </View>
            <Pressable
              onPress={() => onAskQuestion('What are the key career milestones and promotion timing indicated by my 10th house?')}
              style={{ marginTop: 4, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F8F3EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Text style={{ color: '#713B32', fontWeight: '800', fontSize: 11.5 }}>
                Ask About My Career
              </Text>
              <AppIcon name="arrow_forward" size={13} color="#713B32" />
            </Pressable>
          </View>

          {/* 2nd & 11th House: Wealth & Gains */}
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <AppIcon name="trending_up" size={15} color="#C9952B" />
                <Text style={{ fontWeight: '800', color: '#713B32', fontSize: 12.5, flexShrink: 1 }}>
                  2nd & 11th House: Wealth & Gains
                </Text>
              </View>
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' }}>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#065F46' }}>Dhana Bhavas</Text>
              </View>
            </View>
            <Text style={{ color: '#292522', fontSize: 11.5, lineHeight: 17 }}>
              {profile.finance.dhanaStrength}
            </Text>
            <Pressable
              onPress={() => onAskQuestion('What does my birth chart say about wealth accumulation, investments, and debt clearance?')}
              style={{ marginTop: 4, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F8F3EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Text style={{ color: '#713B32', fontWeight: '800', fontSize: 11.5 }}>
                Ask About My Finances
              </Text>
              <AppIcon name="arrow_forward" size={13} color="#713B32" />
            </Pressable>
          </View>

          {/* 7th House & D9: Marriage & Partnerships */}
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <AppIcon name="favorite_outline" size={15} color="#F43F5E" />
                <Text style={{ fontWeight: '800', color: '#713B32', fontSize: 12.5, flexShrink: 1 }}>
                  7th House & D9 Navamsha: Marriage
                </Text>
              </View>
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#FFF1F2', borderWidth: 1, borderColor: '#FECDD3' }}>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#9F1239' }}>Kalatra Sthana</Text>
              </View>
            </View>
            <Text style={{ color: '#292522', fontSize: 11.5, lineHeight: 17 }}>
              {profile.marriage.maritalDisposition}
            </Text>
            <Pressable
              onPress={() => onAskQuestion('When is my favorable marriage timing window and partner compatibility alignment?')}
              style={{ marginTop: 4, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F8F3EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Text style={{ color: '#713B32', fontWeight: '800', fontSize: 11.5 }}>
                Ask About Marriage
              </Text>
              <AppIcon name="arrow_forward" size={13} color="#713B32" />
            </Pressable>
          </View>

          {/* 6th House: Health & Vitality */}
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <AppIcon name="favorite" size={15} color="#059669" />
                <Text style={{ fontWeight: '800', color: '#713B32', fontSize: 12.5, flexShrink: 1 }}>
                  6th House: Health & Immunity
                </Text>
              </View>
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' }}>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#065F46' }}>Roga Sthana</Text>
              </View>
            </View>
            <Text style={{ color: '#292522', fontSize: 11.5, lineHeight: 17 }}>
              {profile.health.vitalityLevel}
            </Text>
            <Pressable
              onPress={() => onAskQuestion(`What planetary remedies or Ayurvedic upayas are recommended for my health in ${currentYear}?`)}
              style={{ marginTop: 4, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F8F3EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Text style={{ color: '#713B32', fontWeight: '800', fontSize: 11.5 }}>
                Ask About Health
              </Text>
              <AppIcon name="arrow_forward" size={13} color="#713B32" />
            </Pressable>
          </View>

          {/* Active Vimshottari Dasha */}
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: 'rgba(237,228,213,0.45)', borderWidth: 1, borderColor: 'rgba(201,149,43,0.45)', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="schedule" size={15} color="#C9952B" />
              <Text style={{ fontWeight: '800', color: '#713B32', fontSize: 12.5 }}>
                Active Vimshottari Dasha Cycle
              </Text>
            </View>
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 11.5, color: '#6B5E55' }}>Mahadasha:</Text>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#713B32' }}>{profile.activeDasha.mahadasha}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 11.5, color: '#6B5E55' }}>Antardasha:</Text>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#C9952B' }}>{profile.activeDasha.antardasha}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 11.5, color: '#6B5E55' }}>Pratyantardasha:</Text>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#047857' }}>{profile.activeDasha.pratyantardasha}</Text>
              </View>
            </View>
            <Text style={{ fontSize: 10.5, color: '#6B5E55' }}>
              {'Active Window'}{': '}{profile.activeDasha.currentPeriod}
            </Text>
          </View>
        </View>
      ) : (
        <View style={{ padding: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <SparklesTabIcon color="#C9952B" size={28} />
          <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32', textAlign: 'center' }}>
            Complete Your Birth Details
          </Text>
          <Text style={{ fontSize: 12, color: '#6B5E55', textAlign: 'center', lineHeight: 18 }}>
            To generate your full personal astrology profile with 10th house career, wealth, and marriage timings, tell Acharya Parihar your birth date, time, and place in chat!
          </Text>
          <Pressable
            onPress={onGoToChat}
            style={{ marginTop: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: '#713B32' }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
              Go to Chat
            </Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

export function AiChatCompareView({
  yearComparison,
  selectedYear,
  onSelectYear,
  loading,
  bottomInset,
  onAskQuestion,
  onGoToChat,
}: {
  yearComparison: YearComparisonOutlook[];
  selectedYear: number;
  onSelectYear: (yr: number) => void;
  loading?: boolean;
  bottomInset: number;
  onAskQuestion: (question: string) => void;
  onGoToChat: () => void;
}) {
  const startYr = new Date().getFullYear();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#FDFBF7' }}
      contentContainerStyle={{ padding: 14, paddingBottom: Math.max(bottomInset, 20) + 16, gap: 12 }}
      showsVerticalScrollIndicator={false}
    >
      {loading && yearComparison.length === 0 ? (
        <View style={{ padding: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <ActivityIndicator size="small" color="#713B32" />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#713B32' }}>
            Computing Multi-Year Astrological Matrix...
          </Text>
        </View>
      ) : yearComparison.length > 0 ? (
        <View style={{ gap: 12 }}>
          {/* Header */}
          <View style={{ alignItems: 'center', gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="bar_chart" size={16} color="#C9952B" />
              <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32' }}>
                Multi-Year Astrological Matrix
              </Text>
            </View>
            <Text style={{ fontSize: 11.5, color: '#6B5E55', textAlign: 'center' }}>
              Year-by-year planetary ratings & Vimshottari Dasha trajectory
            </Text>
          </View>

          {/* Year Selector Tabs */}
          <View style={{ flexDirection: 'row', gap: 6, backgroundColor: 'rgba(237,228,213,0.65)', padding: 6, borderRadius: 16, borderWidth: 1, borderColor: '#E5D9C8' }}>
            {yearComparison.map((item) => {
              const isSelected = selectedYear === item.year;
              const avg = Math.round((item.careerScore + item.financeScore + item.relationshipScore + item.healthScore) / 4);
              return (
                <Pressable
                  key={item.year}
                  onPress={() => onSelectYear(item.year)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 12,
                    alignItems: 'center',
                    backgroundColor: isSelected ? '#713B32' : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: isSelected ? '800' : '700', color: isSelected ? '#FFFFFF' : '#6B5E55' }}>
                    {item.year}
                  </Text>
                  <Text style={{ fontSize: 10.5, fontWeight: '600', color: isSelected ? 'rgba(255,255,255,0.88)' : '#8A7B70', marginTop: 1 }}>
                    {`${avg}%`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Selected Year Card */}
          {(() => {
            const curr = yearComparison.find((y) => y.year === selectedYear) || yearComparison[0];
            const overall = Math.round((curr.careerScore + curr.financeScore + curr.relationshipScore + curr.healthScore) / 4);

            const domainRows = [
              {
                key: 'career',
                title: 'Career & Authority',
                icon: 'work_outline',
                iconColor: '#C9952B',
                titleColor: '#713B32',
                barColor: '#713B32',
                score: curr.careerScore,
                badgeText: `${curr.careerScore}/100 (${curr.careerOpportunity})`,
                summary: curr.careerSummary,
              },
              {
                key: 'finance',
                title: 'Wealth & Cash Flow',
                icon: 'trending_up',
                iconColor: '#059669',
                titleColor: '#065F46',
                barColor: '#059669',
                score: curr.financeScore,
                badgeText: `${curr.financeScore}/100 (${curr.financeTrend})`,
                summary: curr.financeSummary,
              },
              {
                key: 'relationship',
                title: 'Love & Marriage',
                icon: 'favorite_outline',
                iconColor: '#F43F5E',
                titleColor: '#9F1239',
                barColor: '#F43F5E',
                score: curr.relationshipScore,
                badgeText: `${curr.relationshipScore}/100 (${curr.relationshipStatus})`,
                summary: curr.relationshipSummary,
              },
              {
                key: 'health',
                title: 'Health & Vitality',
                icon: 'favorite',
                iconColor: '#059669',
                titleColor: '#6B5E55',
                barColor: '#0D9488',
                score: curr.healthScore,
                badgeText: `${curr.healthScore}/100 (${curr.healthStatus})`,
                summary: curr.healthSummary,
              },
            ];

            return (
              <View style={{ padding: 14, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5D9C8', gap: 12 }}>
                {/* Card Header */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E5D9C8', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32' }}>
                      {'Outlook for'}{' '}{String(curr.year)}
                    </Text>
                    <Text style={{ fontSize: 11, color: '#6B5E55', marginTop: 2 }}>
                      {'Dasha'}{': '}{curr.dashaCycle}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}>
                      {`${overall}/100 • ${curr.opportunity}`}
                    </Text>
                  </View>
                </View>

                {/* 4 Breakdown Cards */}
                <View style={{ gap: 10 }}>
                  {domainRows.map((row) => (
                    <View key={row.key} style={{ padding: 11, borderRadius: 12, backgroundColor: '#F8F3EA', borderWidth: 1, borderColor: 'rgba(229,217,200,0.8)', gap: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <AppIcon name={row.icon} size={13} color={row.iconColor} />
                          <Text style={{ fontWeight: '800', fontSize: 11.5, color: row.titleColor }}>{row.title}</Text>
                        </View>
                        <Text style={{ fontWeight: '800', fontSize: 11.5, color: row.titleColor }}>{row.badgeText}</Text>
                      </View>
                      <View style={{ width: '100%', height: 6, borderRadius: 99, backgroundColor: 'rgba(229,217,200,0.65)', overflow: 'hidden' }}>
                        <View style={{ width: `${Math.min(100, Math.max(0, row.score))}%`, height: '100%', borderRadius: 99, backgroundColor: row.barColor }} />
                      </View>
                      <Text style={{ fontSize: 11, color: '#292522', lineHeight: 15.5 }}>
                        {row.summary}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Astrological Reason & Focal Action */}
                <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E5D9C8', gap: 5 }}>
                  <Text style={{ fontSize: 11, color: '#6B5E55', lineHeight: 16 }}>
                    <Text style={{ fontWeight: '800', color: '#713B32' }}>{'Astrological Reason'}{': '}</Text>
                    {curr.whyThisYear}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#6B5E55', lineHeight: 16 }}>
                    <Text style={{ fontWeight: '800', color: '#C9952B' }}>{'Focal Action'}{': '}</Text>
                    {curr.focalRecommendation}
                  </Text>
                </View>

                {/* Ask CTA */}
                <Pressable
                  onPress={() => onAskQuestion(`What specific transits and dasha alignments will shape my life in ${curr.year}?`)}
                  style={{ marginTop: 2, paddingVertical: 11, borderRadius: 12, backgroundColor: '#713B32', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}
                >
                  <BotTabIcon color="#FFFFFF" size={14} />
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
                    {'Ask Acharya Parihar About'}{' '}{String(curr.year)}
                  </Text>
                </Pressable>
              </View>
            );
          })()}
        </View>
      ) : (
        <View style={{ padding: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <CalendarTabIcon color="#C9952B" size={28} />
          <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32', textAlign: 'center' }}>
            Multi-Year Outlook Ready
          </Text>
          <Text style={{ fontSize: 12, color: '#6B5E55', textAlign: 'center', lineHeight: 18 }}>
            {'Ask any question in chat with your birth details to generate the complete multi-year comparison matrix!'}{` (${startYr}–${startYr + 3})`}
          </Text>
          <Pressable
            onPress={onGoToChat}
            style={{ marginTop: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: '#713B32' }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
              Go to Chat
            </Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

export function AiChatTimelineView({
  milestones,
  loading,
  bottomInset,
  onAskQuestion,
  onGoToChat,
}: {
  milestones: TimelineMilestone[];
  loading?: boolean;
  bottomInset: number;
  onAskQuestion: (question: string) => void;
  onGoToChat: () => void;
}) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#FDFBF7' }}
      contentContainerStyle={{ padding: 14, paddingBottom: Math.max(bottomInset, 20) + 16, gap: 12 }}
      showsVerticalScrollIndicator={false}
    >
      {loading && milestones.length === 0 ? (
        <View style={{ padding: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <ActivityIndicator size="small" color="#713B32" />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#713B32' }}>
            Mapping Your Dasha & Transit Timeline...
          </Text>
        </View>
      ) : milestones.length > 0 ? (
        <View style={{ gap: 12 }}>
          {/* Header */}
          <View style={{ alignItems: 'center', gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CompassTabIcon color="#C9952B" size={16} />
              <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32' }}>
                Dasha & Transit Timeline
              </Text>
            </View>
            <Text style={{ fontSize: 11.5, color: '#6B5E55', textAlign: 'center' }}>
              Chronological milestones & upcoming planetary transitions
            </Text>
          </View>

          {/* Vertical Timeline */}
          <View style={{ position: 'relative', paddingLeft: 18, gap: 12 }}>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 6,
                top: 10,
                bottom: 10,
                width: 2,
                backgroundColor: 'rgba(201,149,43,0.4)',
                borderRadius: 2,
              }}
            />
            {milestones.map((m) => {
              const badgeStyle =
                m.nature === 'Auspicious'
                  ? { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0' }
                  : m.nature === 'Transformational'
                  ? { bg: '#F5F3FF', text: '#5B21B6', border: '#DDD6FE' }
                  : m.nature === 'Mixed'
                  ? { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A' }
                  : { bg: '#FFF1F2', text: '#9F1239', border: '#FECDD3' };

              return (
                <View
                  key={m.id}
                  style={{
                    position: 'relative',
                    padding: 13,
                    borderRadius: 16,
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#E5D9C8',
                    gap: 8,
                  }}
                >
                  {/* Gold Timeline Dot */}
                  <View
                    style={{
                      position: 'absolute',
                      left: -17,
                      top: 16,
                      width: 11,
                      height: 11,
                      borderRadius: 6,
                      backgroundColor: '#C9952B',
                      borderWidth: 2,
                      borderColor: '#FFFFFF',
                    }}
                  />

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={{ fontWeight: '800', fontSize: 12.5, color: '#713B32', flexShrink: 1 }}>
                      {m.periodName}
                    </Text>
                    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: badgeStyle.bg, borderWidth: 1, borderColor: badgeStyle.border }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: badgeStyle.text }}>
                        {`${m.nature} • ${m.category}`}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <CalendarTabIcon color="#C9952B" size={12} />
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#6B5E55' }}>
                        {`${m.startDate} – ${m.endDate}`}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#713B32' }}>
                      {'Lord'}{': '}{m.lord}
                    </Text>
                  </View>

                  <Text style={{ fontSize: 11.5, color: '#292522', lineHeight: 16.5 }}>
                    {m.astrologicalSignificance}
                  </Text>

                  <View style={{ padding: 9, borderRadius: 10, backgroundColor: '#F8F3EA', borderWidth: 1, borderColor: 'rgba(229,217,200,0.65)' }}>
                    <Text style={{ fontSize: 10.5, color: '#6B5E55', lineHeight: 15 }}>
                      <Text style={{ fontWeight: '800', color: '#713B32' }}>{'Recommended Upaya'}{': '}</Text>
                      {m.recommendedAction}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => onAskQuestion(m.suggestedQuestion)}
                    style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(237,228,213,0.65)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#713B32', flexShrink: 1, textAlign: 'center' }}>
                      {m.suggestedQuestion}
                    </Text>
                    <AppIcon name="arrow_forward" size={12} color="#713B32" />
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={{ padding: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E5D9C8', gap: 10 }}>
          <CompassTabIcon color="#C9952B" size={28} />
          <Text style={{ fontWeight: '800', fontSize: 15, color: '#713B32', textAlign: 'center' }}>
            Timeline Ready
          </Text>
          <Text style={{ fontSize: 12, color: '#6B5E55', textAlign: 'center', lineHeight: 18 }}>
            Start a conversation with your birth date to unlock your chronological Dasha timeline milestones!
          </Text>
          <Pressable
            onPress={onGoToChat}
            style={{ marginTop: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: '#713B32' }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
              Go to Chat
            </Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
