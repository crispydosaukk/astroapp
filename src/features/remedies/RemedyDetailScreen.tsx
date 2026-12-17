/**
 * Remedy Detail Screen
 * - 100% Dynamic from live production backend (/api/app-dynamic/remedies and /api/app-dynamic/services).
 * - Live Mantras, Homams, 8-Directional Vastu Science, Ishta Deities, Gemstones, Rudrakshas,
 *   Planetary Charities, and the 48-Day Sacred Mandala Parihar Protocol.
 * - High-contrast, executive Vedic design with crystal clear typography.
 * - Graceful fallback to rich offline presets when offline.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useNavigation } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar, BoxBackButton } from '@/components/AppBar';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton, OutlinedButton } from '@/components/common';
import { Text } from '@/components/Text';
import { API_ENDPOINTS } from '@/config/api';
import {
  CHARITIES,
  DEITIES,
  GEMS,
  getRemedyData,
  HOMAS,
  MANTRAS,
  MUKHIS,
  REMEDIES,
  Remedy,
  VASTU_DIRECTIONS,
  YANTRAS,
} from '@/data/remedies';
import { AppRoutes, push, useExtra } from '@/navigation/routes';
import { useAuthStore } from '@/features/auth/authStore';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { useBirthProfileStore } from '@/services/birthProfileStore';
import { speakAstrologerText, stopAstrologerSpeech } from '@/services/speechService';
import { withAlpha } from '@/theme/colors';
import { useLanguageStore } from '@/theme/languageStore';
import { useThemeColors } from '@/theme/themeStore';

const STORAGE_REMEDY_PAYLOAD_CACHE = 'astroparihar_dynamic_remedies_payload';

function Chip({ label, color }: { label: React.ReactNode; color?: string }) {
  const colors = useThemeColors();
  const baseColor = color || colors.goldAccent;
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        flexShrink: 1,
        paddingHorizontal: 9,
        paddingVertical: 3.5,
        borderRadius: 8,
        backgroundColor: withAlpha(baseColor, colors.isLight ? 15 : 22),
        borderWidth: 1,
        borderColor: withAlpha(baseColor, colors.isLight ? 45 : 65),
      }}
    >
      <Text style={{ color: colors.textPrimary, fontSize: 11, fontWeight: '700', lineHeight: 15 }}>
        {label}
      </Text>
    </View>
  );
}

const Card = ({
  children,
  mb = 8,
  padding = 14,
  style,
}: {
  children: React.ReactNode;
  mb?: number;
  padding?: number;
  style?: object;
}) => {
  const colors = useThemeColors();
  return (
    <View
      style={[
        {
          marginBottom: mb,
          padding,
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderWidth: 1.2,
          borderColor: colors.cardBorder,
          shadowColor: '#000',
          shadowOpacity: colors.isLight ? 0.03 : 0.15,
          shadowRadius: 6,
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

const Heading = ({ text, icon = '✦' }: { text: string; icon?: string }) => {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, marginTop: 4 }}>
      <Text style={{ color: colors.goldAccent, fontSize: 13, marginRight: 6 }}>{icon}</Text>
      <Text style={{ color: colors.textPrimary, fontSize: 15.5, fontWeight: '700' }}>{text}</Text>
    </View>
  );
};

function SectionCard({
  title,
  content,
  icon = 'auto_awesome',
}: {
  title: string;
  content: string;
  icon?: string;
}) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        padding: 16,
        borderRadius: 18,
        backgroundColor: colors.surface,
        borderWidth: 1.2,
        borderColor: colors.cardBorder,
        shadowColor: '#000',
        shadowOpacity: colors.isLight ? 0.03 : 0.15,
        shadowRadius: 6,
        elevation: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 16 : 24),
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 8,
          }}
        >
          <AppIcon name={icon} color={colors.goldAccent} size={15} />
        </View>
        <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '700' }}>
          {title}
        </Text>
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
        {content}
      </Text>
    </View>
  );
}

/**
 * Renders dynamic specific content for each of the 8 remedies
 * using live data from the backend when available.
 */
function SpecificContent({
  name,
  dynamicData,
  speakingId,
  onToggleSpeak,
}: {
  name: string;
  dynamicData?: any;
  speakingId: string | null;
  onToggleSpeak: (id: string, text: string) => void;
}) {
  const [gridW, setGridW] = useState(0);
  const colors = useThemeColors();
  const headers = useAppScreensCmsStore((s) => s.config.remedies.detailHeaders);

  const lower = (name || '').toLowerCase();
  let targetCase = name;
  if (lower.includes('mantra')) targetCase = 'Mantra';
  else if (lower.includes('yantra')) targetCase = 'Yantra';
  else if (lower.includes('homa')) targetCase = 'Homa';
  else if (lower.includes('devata') || lower.includes('ishta') || lower.includes('upasana')) targetCase = 'Devata';
  else if (lower.includes('gem') || lower.includes('ratna')) targetCase = 'Gemstones';
  else if (lower.includes('rudra')) targetCase = 'Rudraksha';
  else if (lower.includes('vastu') || lower.includes('vāstu')) targetCase = 'Vastu';
  else if (lower.includes('dāna') || lower.includes('dana') || lower.includes('charity') || lower.includes('seva')) targetCase = 'Dāna & Seva';

  switch (targetCase) {
    case 'Mantra': {
      const liveMantras: any[] = dynamicData?.mantras ? Object.values(dynamicData.mantras) : [];
      const navagrahaList: any[] =
        Array.isArray(dynamicData?.navagrahaMantras) && dynamicData.navagrahaMantras.length > 0
          ? dynamicData.navagrahaMantras
          : MANTRAS;
      return (
        <View>
          {liveMantras.length > 0 ? (
            <View style={{ marginBottom: 14 }}>
              <Heading text={headers.liveMantras} icon="🕉️" />
              {liveMantras.map((m: any, idx: number) => (
                <Card key={m.id || idx} padding={16} mb={10}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '800', lineHeight: 20 }}>
                    {m.title || m.name}
                  </Text>
                  {m.deity ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
                      <Chip label={m.deity} />
                    </View>
                  ) : null}

                  {m.sanskrit ? (
                    <View style={{ marginTop: 10 }}>
                      <Text
                        style={{
                          color: colors.goldAccent,
                          fontSize: 14,
                          fontWeight: '700',
                          lineHeight: 22,
                        }}
                      >
                        {m.sanskrit}
                      </Text>
                      <Pressable
                        testID={`remedyDetail.mantra.listen.${m.id || idx}`}
                        onPress={() => onToggleSpeak(`mantra_${m.id || idx}`, m.transliteration || m.sanskrit)}
                        style={({ pressed }) => ({
                          alignSelf: 'flex-start',
                          marginTop: 8,
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 100,
                          backgroundColor: speakingId === `mantra_${m.id || idx}` ? '#713B32' : withAlpha(colors.goldAccent, 18),
                          borderWidth: 1,
                          borderColor: speakingId === `mantra_${m.id || idx}` ? '#713B32' : colors.goldAccent,
                          opacity: pressed ? 0.8 : 1,
                        })}
                      >
                        <AppIcon
                          name={speakingId === `mantra_${m.id || idx}` ? 'stop_circle_outlined' : 'volume_up_rounded'}
                          size={14}
                          color={speakingId === `mantra_${m.id || idx}` ? '#FFFFFF' : colors.goldAccent}
                        />
                        <Text style={{ marginLeft: 5, fontSize: 11, fontWeight: '700', color: speakingId === `mantra_${m.id || idx}` ? '#FFFFFF' : colors.textPrimary }}>
                          {speakingId === `mantra_${m.id || idx}` ? 'Stop Audio' : 'Listen Mantra'}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {m.transliteration ? (
                    <Text
                      style={{
                        marginTop: 6,
                        color: colors.textSecondary,
                        fontSize: 12,
                        fontStyle: 'italic',
                        lineHeight: 18,
                      }}
                    >
                      {m.transliteration}
                    </Text>
                  ) : null}

                  {m.meaning ? (
                    <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 11.5, lineHeight: 17 }}>
                      {'Meaning'}{': '}{m.meaning}
                    </Text>
                  ) : null}

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    {m.japaCount && <Chip label={<>{'📿 '}{m.japaCount}</>} />}
                    {m.bestTime && <Chip label={<>{'⏰ '}{m.bestTime}</>} />}
                    {m.mala && <Chip label={<>{'✨ '}{m.mala}</>} />}
                  </View>

                  {m.benefits ? (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.cardBorder }}>
                      <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700' }}>
                        {'Benefits'}{': '}{m.benefits}
                      </Text>
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          ) : null}

          <Heading text={headers.navagrahaMantras} icon="✨" />
          {navagrahaList.map((m: any, idx: number) => (
            <Card key={m.planet || idx}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {m.planet}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Chip label={<>{String(m.count)}{' '}{'times'}</>} />
                  <Chip label={m.time} />
                </View>
              </View>
              <Text
                style={{
                  marginTop: 8,
                  color: colors.goldAccent,
                  fontSize: 13,
                  fontWeight: '600',
                  fontStyle: 'italic',
                }}
              >
                {m.mantra}
              </Text>
            </Card>
          ))}
        </View>
      );
    }

    case 'Yantra': {
      const yantrasList: any[] =
        Array.isArray(dynamicData?.yantras) && dynamicData.yantras.length > 0
          ? dynamicData.yantras
          : YANTRAS;
      return (
        <View>
          <Heading text={headers.yantras} icon="⬡" />
          {yantrasList.map((y: any, idx: number) => (
            <Card key={y.name || idx} padding={14} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 18 : 26),
                  borderWidth: 1,
                  borderColor: withAlpha(colors.goldAccent, colors.isLight ? 40 : 60),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>⬡</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, marginLeft: 12, marginRight: 8 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {y.name}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {y.purpose}
                </Text>
              </View>
              <View style={{ flexShrink: 1, maxWidth: '38%' }}>
                <Chip label={y.planet} />
              </View>
            </Card>
          ))}
        </View>
      );
    }

    case 'Homa': {
      const liveHomams: any[] = dynamicData?.homams ? Object.values(dynamicData.homams) : [];
      const rawClassical: any[] =
        Array.isArray(dynamicData?.classicalHomams) && dynamicData.classicalHomams.length > 0
          ? dynamicData.classicalHomams
          : HOMAS;
      const liveNamesLower = liveHomams.map((h: any) => String(h.name || '').toLowerCase());
      const classicalList = liveHomams.length > 0
        ? rawClassical.filter((ch: any) => {
            const cFirst = String(ch.name || '').toLowerCase().split(/\s+/)[0];
            return !liveNamesLower.some((ln) => cFirst && ln.includes(cFirst));
          })
        : rawClassical;
      const chartMeta = dynamicData?.personalizedChart;
      return (
        <View>
          {chartMeta ? (
            <Card padding={14} mb={12} style={{ borderColor: colors.goldAccent, backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 12 : 18) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <AppIcon name="auto_awesome" size={15} color={colors.goldAccent} style={{ marginRight: 6 }} />
                <Text style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '800', flex: 1 }}>
                  {'Tailored for'}{' '}{chartMeta.name || 'Your Chart'}
                </Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
                {chartMeta.lagna}{' '}{'Lagna'}{' · '}{chartMeta.moonSign}{' '}{'Rashi'}{' ('}{chartMeta.nakshatra}{') · '}{chartMeta.dasha}{chartMeta.sadeSatiActive ? <>{' · '}{'Shani Sade Sati Active'}</> : null}
              </Text>
            </Card>
          ) : null}

          {liveHomams.length > 0 ? (
            <View style={{ marginBottom: 14 }}>
              <Heading text={headers.liveHomams} icon="🔥" />
              {liveHomams.map((h: any, idx: number) => {
                const audioKey = `homa_${h.id || idx}`;
                const isThisPlaying = speakingId === audioKey;
                const speakText = h.mantraTransliteration || h.ahutiMantra || `${h.name}. ${h.purpose || ''}`;
                return (
                <Card key={h.id || idx} padding={16} mb={12} style={h.isPrescribed ? { borderColor: colors.goldAccent, borderWidth: 1.5 } : undefined}>
                  {h.isPrescribed ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
                      <Chip
                        label={h.prescriptionTier === 'primary' ? <>{'✨ '}{'Primary Chart Prescription'}</> : <>{'⭐ '}{'Supporting Planetary Homam'}</>}
                        color={colors.goldAccent}
                      />
                    </View>
                  ) : null}

                  <Text style={{ color: colors.textPrimary, fontSize: 15.5, fontWeight: '800', lineHeight: 22 }}>
                    {h.name}
                  </Text>

                  {h.sanskritName ? (
                    <Text style={{ marginTop: 3, color: colors.goldAccent, fontSize: 13, fontWeight: '700', lineHeight: 19 }}>
                      {h.sanskritName}
                    </Text>
                  ) : null}

                  {h.deity ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                      <Chip label={h.deity} />
                    </View>
                  ) : null}

                  {h.prescribedReason ? (
                    <Text style={{ marginTop: 6, color: colors.goldAccent, fontSize: 11.5, fontWeight: '700', lineHeight: 17 }}>
                      {h.prescribedReason}
                    </Text>
                  ) : null}

                  {h.purpose ? (
                    <Text style={{ marginTop: 8, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                      {h.purpose}
                    </Text>
                  ) : null}

                  {h.ahutiMantra ? (
                    <View style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.goldAccent, 14), borderWidth: 1, borderColor: withAlpha(colors.goldAccent, 35) }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={{ color: colors.goldAccent, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' }}>
                          Ahuti Mantra
                        </Text>
                        <Pressable
                          testID={`remedyDetail.homa.listen.${h.id || idx}`}
                          onPress={() => onToggleSpeak(audioKey, speakText)}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 9,
                            paddingVertical: 4,
                            borderRadius: 100,
                            backgroundColor: isThisPlaying ? '#713B32' : withAlpha(colors.goldAccent, 22),
                            borderWidth: 1,
                            borderColor: isThisPlaying ? '#713B32' : colors.goldAccent,
                            opacity: pressed ? 0.8 : 1,
                          })}
                        >
                          <AppIcon
                            name={isThisPlaying ? 'stop_circle_outlined' : 'volume_up_rounded'}
                            size={13}
                            color={isThisPlaying ? '#FFFFFF' : colors.goldAccent}
                          />
                          <Text style={{ marginLeft: 4, fontSize: 10.5, fontWeight: '700', color: isThisPlaying ? '#FFFFFF' : colors.textPrimary }}>
                            {isThisPlaying ? 'Stop' : 'Listen Mantra'}
                          </Text>
                        </Pressable>
                      </View>
                      <Text style={{ marginTop: 6, color: colors.textPrimary, fontSize: 13, fontWeight: '700', lineHeight: 20 }}>
                        {h.ahutiMantra}
                      </Text>
                      {h.mantraTransliteration ? (
                        <Text style={{ marginTop: 4, color: colors.textMuted, fontSize: 11, fontStyle: 'italic' }}>
                          {h.mantraTransliteration}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    {h.day && <Chip label={`📅 ${h.day}`} />}
                    {h.duration && <Chip label={`⏳ ${h.duration}`} />}
                    {h.japaCount && <Chip label={`📿 ${h.japaCount}`} />}
                  </View>

                  {h.materials ? (
                    <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
                      {'Materials'}{': '}{h.materials}
                    </Text>
                  ) : null}

                  {h.benefits ? (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.cardBorder }}>
                      <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '700', lineHeight: 16 }}>
                        {'Benefits'}{': '}{h.benefits}
                      </Text>
                    </View>
                  ) : null}
                </Card>
                );
              })}
            </View>
          ) : null}

          {classicalList.length > 0 ? (
            <>
              <Heading text={headers.classicalHomams} icon="🔥" />
              {classicalList.map((h: any, idx: number) => (
            <Card key={h.name || idx} padding={14} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 18 : 26),
                  borderWidth: 1,
                  borderColor: withAlpha(colors.goldAccent, colors.isLight ? 40 : 60),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>🔥</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, marginLeft: 12, marginRight: 8 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {h.name}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {h.purpose}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', flexShrink: 1, maxWidth: '40%', gap: 4 }}>
                <Chip label={h.day} />
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>{h.duration}</Text>
              </View>
            </Card>
          ))}
            </>
          ) : null}
        </View>
      );
    }

    case 'Devata': {
      const cw = gridW > 0 ? (gridW - 10) / 2 : 0;
      const deitiesList: any[] =
        Array.isArray(dynamicData?.deities) && dynamicData.deities.length > 0
          ? dynamicData.deities
          : DEITIES;
      return (
        <View>
          <Heading text={headers.ishtaDeities} icon="🪔" />
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
            onLayout={(e) => setGridW(e.nativeEvent.layout.width)}
          >
            {cw > 0 &&
              deitiesList.map((d: any, idx: number) => (
                <View
                  key={d.name || idx}
                  style={{
                    width: cw,
                    height: 110,
                    padding: 12,
                    borderRadius: 16,
                    backgroundColor: colors.surface,
                    borderWidth: 1.2,
                    borderColor: colors.cardBorder,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 28 }}>{d.emoji}</Text>
                  <Text
                    style={{
                      marginTop: 6,
                      color: colors.textPrimary,
                      fontSize: 13,
                      fontWeight: '700',
                      textAlign: 'center',
                    }}
                  >
                    {d.name}
                  </Text>
                  <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '600' }}>
                    {d.quality}
                  </Text>
                </View>
              ))}
          </View>
        </View>
      );
    }

    case 'Gemstones': {
      const gemsList: any[] =
        Array.isArray(dynamicData?.gems) && dynamicData.gems.length > 0
          ? dynamicData.gems
          : GEMS;
      return (
        <View>
          <Heading text={headers.gemstones} icon="💎" />
          <View
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 12 : 20),
              borderWidth: 1,
              borderColor: withAlpha(colors.goldAccent, colors.isLight ? 40 : 60),
              marginBottom: 10,
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 11.5, lineHeight: 16, fontWeight: '500' }}>
              {headers.gemstoneWarning}
            </Text>
          </View>
          {gemsList.map((g: any, idx: number) => (
            <Card key={g.planet || idx} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 18 : 26),
                  borderWidth: 1,
                  borderColor: withAlpha(colors.goldAccent, colors.isLight ? 40 : 60),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>💎</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, marginLeft: 12, marginRight: 8 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {g.gem}{' ('}{g.planet}{')'}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {'Metal'}{': '}{g.metal}{' • '}{'Finger'}{': '}{g.finger}
                </Text>
              </View>
              <View style={{ flexShrink: 1, maxWidth: '38%' }}>
                <Chip label={g.day} />
              </View>
            </Card>
          ))}
        </View>
      );
    }

    case 'Rudraksha': {
      const mukhisList: any[] =
        Array.isArray(dynamicData?.mukhis) && dynamicData.mukhis.length > 0
          ? dynamicData.mukhis
          : MUKHIS;
      return (
        <View>
          <Heading text={headers.rudraksha} icon="📿" />
          {mukhisList.map((m: any, idx: number) => (
            <Card key={m.mukhi || idx}>
              <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '800' }}>
                {`${m.mukhi} Mukhi Rudraksha`}
              </Text>
              {m.deity ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
                  <Chip label={m.deity} />
                </View>
              ) : null}
              <Text
                style={{
                  marginTop: 6,
                  color: colors.goldAccent,
                  fontSize: 12.5,
                  fontWeight: '600',
                }}
              >
                {m.benefit}
              </Text>
            </Card>
          ))}
        </View>
      );
    }

    case 'Vastu': {
      const liveDirections: any[] =
        Array.isArray(dynamicData?.ashtaDirections) && dynamicData.ashtaDirections.length > 0
          ? dynamicData.ashtaDirections
          : Array.isArray(dynamicData?.vastuDirections) && dynamicData.vastuDirections.length > 0
          ? dynamicData.vastuDirections
          : [];
      return (
        <View>
          <Heading text={headers.vastu} icon="🏛️" />
          {(liveDirections.length > 0 ? liveDirections : VASTU_DIRECTIONS).map((d: any, idx: number) => {
            const dirLabel = d.direction || d.dir || `Direction ${idx + 1}`;
            const deityLabel = d.deity || '';
            const planetLabel = d.planet || '';
            const elementLabel = d.element || '';
            const remedyAction = d.remedy || d.area || '';
            const purposeLabel = d.purpose || '';

            return (
              <Card key={dirLabel} padding={14} mb={10}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 160 }}>
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 20 : 30),
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 10,
                      }}
                    >
                      <Text style={{ color: colors.goldAccent, fontSize: 16, fontWeight: '800' }}>
                        {dirLabel.substring(0, 1)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                        {dirLabel}
                      </Text>
                      {elementLabel || planetLabel ? (
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {elementLabel}{planetLabel ? <>{' • '}{'Graha'}{': '}{planetLabel}</> : null}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  {deityLabel ? <Chip label={deityLabel} /> : null}
                </View>

                {remedyAction ? (
                  <View style={{ marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.goldAccent, 10) }}>
                    <Text style={{ color: colors.goldAccent, fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase' }}>
                      {headers.prescribedParihar}
                    </Text>
                    <Text style={{ color: colors.textPrimary, fontSize: 12, marginTop: 2, fontWeight: '600' }}>
                      {remedyAction}
                    </Text>
                  </View>
                ) : null}

                {purposeLabel ? (
                  <Text style={{ marginTop: 6, color: colors.textSecondary, fontSize: 11.5 }}>
                    {'Purpose'}{': '}{purposeLabel}
                  </Text>
                ) : null}
              </Card>
            );
          })}
        </View>
      );
    }

    case 'Dāna & Seva': {
      const charitiesList: any[] =
        Array.isArray(dynamicData?.charities) && dynamicData.charities.length > 0
          ? dynamicData.charities
          : CHARITIES;
      return (
        <View>
          <Heading text={headers.charity} icon="🤲" />
          {charitiesList.map((c: any, idx: number) => (
            <Card key={c.planet || idx}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {c.planet}
                </Text>
                <Chip label={c.day} />
              </View>
              <Text style={{ marginTop: 6, color: colors.textSecondary, fontSize: 12.5 }}>
                {'Donate'}{': '}{c.donation}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                {'To'}{': '}{c.recipient}
              </Text>
            </Card>
          ))}
        </View>
      );
    }

    default:
      return null;
  }
}

/**
 * 48-Day Sacred Mandala Parihar Protocol Component
 * Dynamically loaded from backend API.
 */
function MandalaProtocolCard({ protocol }: { protocol: any }) {
  const colors = useThemeColors();
  const headers = useAppScreensCmsStore((s) => s.config.remedies.detailHeaders);
  if (!protocol) return null;

  return (
    <LinearGradient
      colors={
        colors.isLight
          ? ['#FFFDF9', '#FAF3E8']
          : [withAlpha(colors.goldAccent, 25), colors.surfaceVariant]
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        marginTop: 14,
        padding: 18,
        borderRadius: 20,
        borderWidth: 1.5,
        borderColor: colors.goldAccent,
        shadowColor: colors.goldAccent,
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 3,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 20, marginRight: 8 }}>📜</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '800', flex: 1, lineHeight: 20 }}>
            {protocol.title || headers.mandalaDefaultTitle}
          </Text>
        </View>
        <Chip label={<>{String(protocol.totalDays || 48)}{' '}{'Days'}</>} />
      </View>

      {protocol.mandalaPurpose ? (
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 4 }}>
          {protocol.mandalaPurpose}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 10 }}>
        {protocol.presidingDeity && <Chip label={<>{'🪔 '}{'Deity'}{': '}{protocol.presidingDeity}</>} />}
        {protocol.dailyMantra && <Chip label={<>{'🕉️ '}{protocol.dailyMantra}</>} />}
        {protocol.dailyJapaCount && <Chip label={<>{'📿 '}{protocol.dailyJapaCount}</>} />}
        {protocol.lampOffering && <Chip label={<>{'🪔 '}{protocol.lampOffering}</>} />}
      </View>

      {/* Protocol Milestones */}
      {protocol.initiationDay1 ? (
        <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.goldAccent, 12) }}>
          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '800' }}>
            {protocol.initiationDay1.title || 'Day 1: Prathama Sankalpa'}
          </Text>
          <Text style={{ color: colors.textPrimary, fontSize: 12, marginTop: 3, lineHeight: 17 }}>
            {protocol.initiationDay1.action}
          </Text>
        </View>
      ) : null}

      {protocol.midMandalaMilestoneDay24 ? (
        <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.goldAccent, 12) }}>
          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '800' }}>
            {protocol.midMandalaMilestoneDay24.title || 'Day 24: Madhyama Shanti'}
          </Text>
          <Text style={{ color: colors.textPrimary, fontSize: 12, marginTop: 3, lineHeight: 17 }}>
            {protocol.midMandalaMilestoneDay24.action}
          </Text>
        </View>
      ) : null}

      {protocol.culminationDay48 ? (
        <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.goldAccent, 12) }}>
          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '800' }}>
            {protocol.culminationDay48.title || 'Day 48: Purnahuti Completion'}
          </Text>
          <Text style={{ color: colors.textPrimary, fontSize: 12, marginTop: 3, lineHeight: 17 }}>
            {protocol.culminationDay48.action}
          </Text>
        </View>
      ) : null}
    </LinearGradient>
  );
}

export default function RemedyDetailScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const mountedRef = useRef(true);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const audioSeqRef = useRef(0);
  const [speakingAudioId, setSpeakingAudioId] = useState<string | null>(null);

  const rawRemedy = useExtra<Remedy>();
  const remedy = rawRemedy || REMEDIES[0];
  const { name } = remedy;

  const authUser = useAuthStore((s) => s.user);
  const activeProfile = useBirthProfileStore((s) => s.activeProfile);
  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);

  const [dynamicPayload, setDynamicPayload] = useState<any>(null);

  const stopRemedyAudio = useCallback(() => {
    audioSeqRef.current += 1;
    stopAstrologerSpeech();
    if (mountedRef.current) setSpeakingAudioId(null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        stopRemedyAudio();
      };
    }, [stopRemedyAudio])
  );

  useEffect(() => {
    const unsubBeforeRemove = navigation.addListener('beforeRemove', () => {
      isFocusedRef.current = false;
      stopRemedyAudio();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stopRemedyAudio();
    });
    return () => {
      unsubBeforeRemove();
      appSub.remove();
      mountedRef.current = false;
      isFocusedRef.current = false;
      stopRemedyAudio();
    };
  }, [navigation, stopRemedyAudio]);

  const handleToggleSpeakRemedyAudio = useCallback(
    async (id: string, textToSpeak: string) => {
      const seq = ++audioSeqRef.current;
      if (speakingAudioId === id) {
        await stopAstrologerSpeech();
        if (mountedRef.current && seq === audioSeqRef.current) setSpeakingAudioId(null);
        return;
      }
      await stopAstrologerSpeech();
      if (!mountedRef.current || !isFocusedRef.current || seq !== audioSeqRef.current) return;
      setSpeakingAudioId(id);
      speakAstrologerText(textToSpeak, {
        language: selectedLanguage,
        astrologerName: 'Acharya Devavrat Shastri',
        astrologerId: 'acharya-devavrat',
        gender: 'male',
        onStart: () => {
          if (mountedRef.current && isFocusedRef.current && seq === audioSeqRef.current) setSpeakingAudioId(id);
        },
        onDone: () => {
          if (mountedRef.current && seq === audioSeqRef.current) setSpeakingAudioId(null);
        },
        onError: () => {
          if (mountedRef.current && seq === audioSeqRef.current) setSpeakingAudioId(null);
        },
      });
    },
    [speakingAudioId, selectedLanguage]
  );

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const profileDob = activeProfile?.dob || authUser?.dob || '';
    const profileTob = activeProfile?.time || authUser?.tob || '12:00 PM';
    const profilePob = activeProfile?.place || authUser?.pob || 'New Delhi, India';
    const profileName = activeProfile?.name || authUser?.name || '';
    const profileGender = activeProfile?.gender || authUser?.gender || 'Male';
    const domainHint =
      name.toLowerCase().includes('homa')
        ? 'Career, Prosperity & Planetary Peace Homam'
        : `${name} Vedic Remedy`;
    const cacheTag = `${name}_${profileDob}_${profilePob}`.replace(/[^a-zA-Z0-9]/g, '').slice(0, 48) || 'default';
    const scopedCacheKey = `${STORAGE_REMEDY_PAYLOAD_CACHE}_${cacheTag}`;

    // 1. Load cached payload instantly
    AsyncStorage.getItem(scopedCacheKey)
      .then((cached) => {
        if (cached && isMounted) {
          try {
            setDynamicPayload(JSON.parse(cached));
          } catch {}
        }
      })
      .catch(() => {});

    // 2. Fetch live chart-personalized data from backend remedies & services APIs
    async function loadLiveData() {
      try {
        const timer = setTimeout(() => controller.abort(), 7000);
        const remQuery = new URLSearchParams();
        remQuery.set('domain', domainHint);
        remQuery.set('language', selectedLanguage || 'English');
        if (profileDob) {
          remQuery.set('dob', profileDob);
          remQuery.set('tob', profileTob);
          remQuery.set('pob', profilePob);
          if (profileName) remQuery.set('name', profileName);
          if (profileGender) remQuery.set('gender', profileGender);
        }

        const [remRes, servRes] = await Promise.all([
          fetch(`${API_ENDPOINTS.remedies}?${remQuery.toString()}`, { signal: controller.signal }).catch(() => null),
          fetch(API_ENDPOINTS.services, { signal: controller.signal }).catch(() => null),
        ]);
        clearTimeout(timer);
        if (!isMounted || controller.signal.aborted) return;

        let combined: any = {};
        if (remRes && remRes.ok) {
          const rJson = await remRes.json();
          if (rJson && rJson.success) combined = { ...combined, ...rJson };
        }
        if (servRes && servRes.ok) {
          const sJson = await servRes.json();
          if (sJson && sJson.success && Array.isArray(sJson.categories)) {
            const remCat = sJson.categories.find(
              (c: any) => c.id === 'cat-remedies' || c.category === 'remedies'
            );
            if (remCat) combined.categoryRemedies = remCat;
          }
        }

        if (isMounted && Object.keys(combined).length > 0) {
          setDynamicPayload(combined);
          AsyncStorage.setItem(scopedCacheKey, JSON.stringify(combined)).catch(() => {});
        }
      } catch {}
    }

    loadLiveData();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [name, activeProfile?.dob, activeProfile?.time, activeProfile?.place, activeProfile?.name, activeProfile?.gender, authUser?.dob, authUser?.tob, authUser?.pob, authUser?.name, authUser?.gender, selectedLanguage]);

  // Match live remedy metadata from backend remedyProfiles (supports array or Record map) or cat-remedies items
  const headers = useAppScreensCmsStore((s) => s.config.remedies.detailHeaders);
  const remedyProfilesList: any[] = Array.isArray(dynamicPayload?.remedyProfiles)
    ? dynamicPayload.remedyProfiles
    : (dynamicPayload?.remedyProfiles && typeof dynamicPayload.remedyProfiles === 'object'
        ? Object.entries(dynamicPayload.remedyProfiles).map(([key, val]: [string, any]) => ({
            key,
            ...(val || {}),
          }))
        : []);
  const liveProfile = remedyProfilesList.find(
    (rp: any) =>
      rp.name?.toLowerCase().includes(name.toLowerCase().split(' ')[0]) ||
      rp.key?.toLowerCase().includes(name.toLowerCase().split(' ')[0]) ||
      (remedy.direction && rp.direction?.toLowerCase() === remedy.direction.toLowerCase())
  ) || null;
  const liveRemedyItem = dynamicPayload?.categoryRemedies?.items?.find(
    (it: any) =>
      it.name?.toLowerCase().includes(name.toLowerCase().split(' ')[0]) ||
      it.id?.toLowerCase().includes(name.toLowerCase().split(' ')[0]) ||
      it.direction?.toLowerCase() === remedy.direction?.toLowerCase()
  );

  const displayName = liveProfile?.name || liveRemedyItem?.name || name;
  const displaySanskrit = liveProfile?.sanskrit || liveRemedyItem?.sanskrit || remedy.sanskrit;
  const displayDesc = liveProfile?.desc || liveRemedyItem?.desc || remedy.desc;
  const displayMantra = liveProfile?.mantra || liveRemedyItem?.mantra || remedy.mantra;
  const displayDirection = liveProfile?.direction || liveRemedyItem?.direction || remedy.direction;
  const displayDirectionHindi = liveProfile?.directionHindi || liveRemedyItem?.directionHindi || remedy.directionHindi;

  const baseData = getRemedyData(name);
  const data = {
    shortDesc: liveProfile?.shortDesc || baseData.shortDesc,
    whyHelp: liveProfile?.whyHelp || baseData.whyHelp,
    benefits: Array.isArray(liveProfile?.benefits) && liveProfile.benefits.length > 0 ? liveProfile.benefits : baseData.benefits,
    howItWorks: liveProfile?.howItWorks || baseData.howItWorks,
    suitableFor: liveProfile?.suitableFor || baseData.suitableFor,
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="remedyDetail.screen">
      <AppBar
        title={displayName}
        backgroundColor={colors.background}
        backColor={colors.textPrimary}
        leading={<BoxBackButton testID="remedyDetail.back" onPress={() => router.back()} />}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(32, insets.bottom + 24) }}
      >
        {/* Top Hero Banner */}
        <LinearGradient
          colors={
            colors.isLight
              ? ['#FFFDF9', '#F7F1E7']
              : [withAlpha(colors.goldAccent, 28), colors.surfaceVariant]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            marginHorizontal: 20,
            marginTop: 8,
            marginBottom: 16,
            padding: 24,
            borderRadius: 24,
            borderWidth: 1.2,
            borderColor: colors.cardBorder,
            alignItems: 'center',
            shadowColor: '#000',
            shadowOpacity: colors.isLight ? 0.04 : 0.2,
            shadowRadius: 8,
            elevation: 2,
          }}
        >
          <Text style={{ fontSize: 52 }}>{remedy.emoji}</Text>
          <Text
            style={{
              marginTop: 12,
              color: colors.textPrimary,
              fontSize: 23,
              fontWeight: '800',
              textAlign: 'center',
            }}
          >
            {displayName}
          </Text>
          {displaySanskrit ? (
            <Text
              style={{
                marginTop: 2,
                color: colors.goldAccent,
                fontSize: 16,
                fontWeight: '700',
                textAlign: 'center',
              }}
            >
              {displaySanskrit}
            </Text>
          ) : null}

          {displayDirection && (
            <View
              style={{
                marginTop: 10,
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 100,
                backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 18 : 28),
                borderWidth: 1,
                borderColor: withAlpha(colors.goldAccent, colors.isLight ? 45 : 70),
              }}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 11.5, fontWeight: '700' }}>
                {`🧭 ${displayDirection}${selectedLanguage === 'Hindi' && displayDirectionHindi ? ` (${displayDirectionHindi})` : ''}`}
              </Text>
            </View>
          )}

          {displayMantra ? (
            <View
              style={{
                marginTop: 12,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: withAlpha(colors.goldAccent, 14),
                borderWidth: 1,
                borderColor: withAlpha(colors.goldAccent, 40),
              }}
            >
              <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
                {displayMantra}
              </Text>
            </View>
          ) : null}

          <Text
            style={{
              marginTop: 12,
              color: colors.textSecondary,
              textAlign: 'center',
              fontSize: 13,
              lineHeight: 19,
            }}
          >
            {displayDesc || data.shortDesc}
          </Text>
        </LinearGradient>

        {/* Informational Cards Section */}
        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          <SectionCard
            title={headers.whyHelp}
            content={data.whyHelp}
            icon="psychology"
          />

          {/* Benefits Card */}
          <View
            style={{
              padding: 16,
              borderRadius: 18,
              backgroundColor: colors.surface,
              borderWidth: 1.2,
              borderColor: colors.cardBorder,
              shadowColor: '#000',
              shadowOpacity: colors.isLight ? 0.03 : 0.15,
              shadowRadius: 6,
              elevation: 2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 16 : 24),
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 8,
                }}
              >
                <AppIcon name="verified" color={colors.goldAccent} size={15} />
              </View>
              <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '700' }}>
                {headers.coreBenefits}
              </Text>
            </View>

            {data.benefits.map((b: string, i: number) => (
              <View
                key={i}
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  marginBottom: i < data.benefits.length - 1 ? 8 : 0,
                }}
              >
                <Text style={{ color: colors.goldAccent, marginRight: 8, fontSize: 14 }}>✦</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1, lineHeight: 18 }}>
                  {b}
                </Text>
              </View>
            ))}
          </View>

          <SectionCard
            title={headers.howItWorks}
            content={data.howItWorks}
            icon="science"
          />

          <SectionCard
            title={headers.suitableFor}
            content={data.suitableFor}
            icon="group"
          />

          {/* Specific Content for this Remedy (Mantras, Homams, Vastu Directions, etc.) */}
          <SpecificContent
            name={name}
            dynamicData={dynamicPayload}
            speakingId={speakingAudioId}
            onToggleSpeak={handleToggleSpeakRemedyAudio}
          />

          {/* 48-Day Sacred Mandala Parihar Protocol */}
          <MandalaProtocolCard protocol={dynamicPayload?.protocol} />
        </View>

        {/* Action Buttons */}
        <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 }}>
          <ElevatedButton
            testID="remedyDetail.askAi"
            label={headers.askAiButton}
            onPress={() =>
              push(AppRoutes.aiChatScreen, {
                astrologerId: 'vedika',
                initialPrompt: `Namaste, please guide me on how to perform the Vedic remedy '${displayName}' (${displaySanskrit}) for my planetary benefits.`,
              })
            }
            radius={100}
            paddingV={14}
            fontSize={14}
            fontWeight="700"
            bg="#713B32"
            fg="#FFFFFF"
          />
          <View style={{ marginTop: 10 }}>
            <OutlinedButton
              testID="remedyDetail.astrologer"
              label={headers.consultAstrologerButton}
              onPress={() => push(AppRoutes.liveAstrologersScreen)}
              radius={100}
              paddingV={13}
              fontSize={13}
              color={colors.textPrimary}
              borderColor={colors.cardBorder}
            />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
