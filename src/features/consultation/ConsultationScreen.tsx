/**
 * Real-time Astrologer Consultation Screen
 * AstroParihar - Mobile & Web Parity
 *
 * Full integration with:
 * 1. Firebase Firestore 'consultations' booking & status polling
 * 2. Real-time Astrologer acceptance alert & ringtone synchronization
 * 3. ZegoCloud WebRTC 1-on-1 Audio/Video Call Rooms
 * 4. Live Server Billing APIs (/api/start-call-billing & /api/deduct-minute)
 */

import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Dimensions,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedBox } from '@/components/AnimatedBox';
import { AppIcon } from '@/components/AppIcon';
import { AppImage } from '@/components/AppImage';
import { Dialog, PortalOverlay, showSnackBar } from '@/components/overlays';
import { formatDobToDDMMYYYY } from '@/components/pickers';
import { Text, TextInput } from '@/components/Text';
import { MarkdownText } from '@/components/MarkdownText';
import { useAuthStore } from '@/features/auth/authStore';
import { useBirthProfileStore } from '@/services/birthProfileStore';
import { AppRoutes, go, push, useExtra } from '@/navigation/routes';
import { submitConsultationReview } from '@/services/reviewService';
import { fetchAiAstrologers } from '@/services/homeDataService';
import {
  deductWalletBalance,
  getUserTrialMinutesUsed,
  getWalletBalance,
  notifyBalance,
  subscribeWallet,
  updateUserTrialMinutesUsed,
} from '@/services/walletService';
import { generateZegoRoomId, shouldUseDirectWebRtc } from '@/services/zegoService';
import { buildWebRtcCallHtml, ZEGO_ERROR_DETECTOR_JS } from '@/services/webrtcCallHtml';
import {
  playCallConnectedCue,
  setCallKeepAlive,
  startOutgoingRingback,
  stopCallSounds,
} from '@/services/callKeepAlive';
import { useCurrencyStore } from '@/services/currencyStore';
import {
  createConsultationBooking,
  getCallRoomStatus,
  getConsultationStatus,
  cancelConsultationBooking,
  completeConsultationBooking,
  signalCallRoomEnded,
  startCallBilling,
} from '@/services/consultationService';
import { fetchCalculatedKundli, KundliChartData, sendLiveAIChatMessage } from '@/services/astrologyService';
import { VedicKundliChart } from '@/components/VedicKundliChart';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { generateConsultationSummaryReport } from '@/services/reportService';
import { isFemaleAstrologer, speakAstrologerText, stopAstrologerSpeech } from '@/services/speechService';
import { analyzeQueryClarification } from '@/features/aiChat/aiChatClarification';
import { AppColors, argb, withAlpha } from '@/theme/colors';
import { useLanguageStore } from '@/theme/languageStore';
import { useThemeColors } from '@/theme/themeStore';
import { useController } from '@/utils/anim';
import { LIVE_BASE_URL } from '@/config/api';
import { requestCallMediaPermissions } from '@/utils/mediaPermissions';

type Astro = { id?: string; name: string; title?: string; imageUrl: string; semanticLabel?: string; price?: number; isAi?: boolean;[k: string]: unknown };
type Msg = { text: string; isSystem: boolean; isUser?: boolean; time: string };

function normSpeechWord(w: string): string {
  return w
    .toLowerCase()
    .replace(/^[.,?!।|'"`~:;()\-]+|[.,?!।|'"`~:;()\-]+$/g, '')
    .trim();
}

function deduplicateTranscript(text: string): string {
  if (!text) return '';
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return text.trim();

  // Step 1: Clean progressive hypothesis restarts (when speech recognizer restarts sentence with more words)
  for (let minWords = 5; minWords >= 2; minWords--) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < words.length - minWords; i++) {
        const needle = words.slice(i, i + minWords).map(normSpeechWord).join(' ');
        if (!needle) continue;
        for (let j = i + minWords; j <= words.length - minWords; j++) {
          const candidate = words.slice(j, j + minWords).map(normSpeechWord).join(' ');
          if (needle === candidate) {
            let matchLen = 0;
            while (
              i + matchLen < j &&
              j + matchLen < words.length &&
              normSpeechWord(words[i + matchLen]) === normSpeechWord(words[j + matchLen])
            ) {
              matchLen++;
            }
            if (matchLen >= minWords) {
              words.splice(i, j - i);
              changed = true;
              break;
            }
          }
        }
        if (changed) break;
      }
    }
  }

  // Step 2: Clean consecutive duplicate phrase blocks and repeated single words (ignoring punctuation differences)
  const out: string[] = [];
  let i = 0;
  while (i < words.length) {
    let matchedLen = 0;
    const maxLen = Math.min(20, Math.floor((words.length - i) / 2));
    for (let len = maxLen; len >= 1; len--) {
      if (i + 2 * len <= words.length) {
        const p1 = words.slice(i, i + len).map(normSpeechWord).join(' ');
        const p2 = words.slice(i + len, i + 2 * len).map(normSpeechWord).join(' ');
        if (p1 && p1 === p2) {
          matchedLen = len;
          break;
        }
      }
    }
    if (matchedLen > 0) {
      for (let k = 0; k < matchedLen; k++) {
        out.push(words[i + k]);
      }
      i += 2 * matchedLen;
      // Consume any additional contiguous repeats (e.g. "Hello Hello Hello")
      while (i + matchedLen <= words.length) {
        const prevBlock = out.slice(out.length - matchedLen).map(normSpeechWord).join(' ');
        const nextBlock = words.slice(i, i + matchedLen).map(normSpeechWord).join(' ');
        if (prevBlock && prevBlock === nextBlock) {
          i += matchedLen;
        } else {
          break;
        }
      }
    } else {
      let isTrailingDup = false;
      const checkMax = Math.min(20, out.length);
      for (let tLen = checkMax; tLen >= 1; tLen--) {
        if (i + tLen <= words.length) {
          const prevTail = out.slice(out.length - tLen).map(normSpeechWord).join(' ');
          const currHead = words.slice(i, i + tLen).map(normSpeechWord).join(' ');
          if (prevTail && prevTail === currHead) {
            isTrailingDup = true;
            i += tLen;
            break;
          }
        }
      }
      if (!isTrailingDup) {
        out.push(words[i]);
        i += 1;
      }
    }
  }
  return out.join(' ');
}

const SPEECH_RECOGNITION_HTML = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body>
<script>
  var rec = null;
  var recSessionSeq = 0;
  var lastPostedText = '';

  function normWord(w) {
    return String(w || '')
      .toLowerCase()
      .replace(/^[.,?!।|'"\`~:;()\\-]+|[.,?!।|'"\`~:;()\\-]+$/g, '')
      .trim();
  }

  function normSentence(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[.,?!।|'"\`~:;()\\-]+/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function cleanDedup(text) {
    if (!text) return '';
    var words = text.trim().split(/\\s+/).filter(Boolean);
    if (words.length <= 1) return text.trim();

    // Step 1: Clean progressive hypothesis restarts
    for (var minWords = 5; minWords >= 2; minWords--) {
      var changed = true;
      while (changed) {
        changed = false;
        for (var i = 0; i < words.length - minWords; i++) {
          var needle = words.slice(i, i + minWords).map(normWord).join(' ');
          if (!needle) continue;
          for (var j = i + minWords; j <= words.length - minWords; j++) {
            var candidate = words.slice(j, j + minWords).map(normWord).join(' ');
            if (needle === candidate) {
              var matchLen = 0;
              while (
                i + matchLen < j &&
                j + matchLen < words.length &&
                normWord(words[i + matchLen]) === normWord(words[j + matchLen])
              ) {
                matchLen++;
              }
              if (matchLen >= minWords) {
                words.splice(i, j - i);
                changed = true;
                break;
              }
            }
          }
          if (changed) break;
        }
      }
    }

    // Step 2: Clean consecutive duplicate phrase blocks and repeated words (even 3x repeats)
    var out = [];
    var k = 0;
    while (k < words.length) {
      var matchedLen = 0;
      var maxLen = Math.min(20, Math.floor((words.length - k) / 2));
      for (var len = maxLen; len >= 1; len--) {
        if (k + 2 * len <= words.length) {
          var p1 = words.slice(k, k + len).map(normWord).join(' ');
          var p2 = words.slice(k + len, k + 2 * len).map(normWord).join(' ');
          if (p1 && p1 === p2) {
            matchedLen = len;
            break;
          }
        }
      }
      if (matchedLen > 0) {
        for (var m = 0; m < matchedLen; m++) {
          out.push(words[k + m]);
        }
        k += 2 * matchedLen;
        while (k + matchedLen <= words.length) {
          var prevBlock = out.slice(out.length - matchedLen).map(normWord).join(' ');
          var nextBlock = words.slice(k, k + matchedLen).map(normWord).join(' ');
          if (prevBlock && prevBlock === nextBlock) {
            k += matchedLen;
          } else {
            break;
          }
        }
      } else {
        var isTrailingDup = false;
        var checkMax = Math.min(20, out.length);
        for (var tLen = checkMax; tLen >= 1; tLen--) {
          if (k + tLen <= words.length) {
            var prevTail = out.slice(out.length - tLen).map(normWord).join(' ');
            var currHead = words.slice(k, k + tLen).map(normWord).join(' ');
            if (prevTail && prevTail === currHead) {
              isTrailingDup = true;
              k += tLen;
              break;
            }
          }
        }
        if (!isTrailingDup) {
          out.push(words[k]);
          k += 1;
        }
      }
    }
    return out.join(' ');
  }

  function mergeCleanSegment(baseText, nextText) {
    var baseTrim = String(baseText || '').trim();
    var nextTrim = String(nextText || '').trim();
    if (!nextTrim) return baseTrim;
    if (!baseTrim) return nextTrim;
    var normB = normSentence(baseTrim);
    var normN = normSentence(nextTrim);
    if (!normN || normB === normN || normB.indexOf(normN) !== -1) {
      return baseTrim;
    }
    if (normN.indexOf(normB) === 0 || normN.indexOf(normB) !== -1) {
      return nextTrim;
    }
    var bWords = baseTrim.split(/\\s+/);
    var nWords = nextTrim.split(/\\s+/);
    var maxOv = Math.min(bWords.length, nWords.length);
    var ovCount = 0;
    for (var ov = maxOv; ov > 0; ov--) {
      var bEnd = bWords.slice(bWords.length - ov).map(normWord).join(' ');
      var nStart = nWords.slice(0, ov).map(normWord).join(' ');
      if (bEnd && bEnd === nStart) {
        ovCount = ov;
        break;
      }
    }
    if (ovCount > 0) {
      var remainder = nWords.slice(ovCount).join(' ').trim();
      return remainder ? baseTrim + ' ' + remainder : baseTrim;
    }
    return baseTrim + ' ' + nextTrim;
  }

  function detachRec(instance) {
    if (!instance) return;
    try {
      instance.onstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      instance.abort();
    } catch (e) {}
  }

  function startListening(lang) {
    try {
      var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'UNSUPPORTED' }));
        return;
      }
      detachRec(rec);
      rec = null;
      var mySeq = ++recSessionSeq;
      lastPostedText = '';

      rec = new SpeechRec();
      rec.lang = lang || 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = function() {
        if (mySeq !== recSessionSeq) return;
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'STARTED' }));
      };

      rec.onresult = function(event) {
        if (mySeq !== recSessionSeq) return;
        var finals = [];
        var seenFinals = {};
        var latestInterim = '';

        for (var i = 0; i < event.results.length; ++i) {
          var item = event.results[i];
          if (!item || !item[0] || !item[0].transcript) continue;
          var t = item[0].transcript.trim();
          if (!t) continue;

          if (item.isFinal) {
            var nt = normSentence(t);
            if (!nt || seenFinals[nt]) continue;
            seenFinals[nt] = true;
            finals.push(t);
          } else {
            latestInterim = t;
          }
        }

        var finalCombined = '';
        for (var f = 0; f < finals.length; f++) {
          finalCombined = mergeCleanSegment(finalCombined, finals[f]);
        }

        var combined = mergeCleanSegment(finalCombined, latestInterim);
        var cleaned = cleanDedup(combined);

        if (cleaned && cleaned !== lastPostedText) {
          lastPostedText = cleaned;
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'RESULT',
            transcript: cleaned,
            isFinal: event.results.length > 0 ? Boolean(event.results[event.results.length - 1].isFinal) : false
          }));
        }
      };

      rec.onerror = function(event) {
        if (mySeq !== recSessionSeq) return;
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', error: event.error }));
      };
      rec.onend = function() {
        if (mySeq !== recSessionSeq) return;
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ENDED' }));
      };
      rec.start();
    } catch(err) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', error: String(err) }));
    }
  }

  function stopListening() {
    recSessionSeq++;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch(e){}
    }
  }

  window.startListening = startListening;
  window.stopListening = stopListening;
</script>
</body>
</html>
`;

const DEFAULT_ASTRO: Astro = {
  name: 'Swami Shankarananda Giri',
  title: 'Vedic Astrologer & Dasha Expert',
  imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/swami-ji.png',
  semanticLabel: 'Elderly Indian sage with white beard and traditional orange robes',
  isOnline: true,
  price: 25,
  rating: 4.99,
};

const REPLIES = [
  'I can see the planetary positions clearly. Let me analyse this for you.',
  'Your question is very important. The stars indicate a significant period ahead.',
  'Based on your birth chart, I see strong Jupiter influence here.',
  'This is a favourable time for the matter you are asking about.',
];

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function Avatar({ uri, size, border = 0 }: { uri: string; size: number; border?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border, borderColor: AppColors.goldAccent, overflow: 'hidden' }}>
      <AppImage uri={uri} width="100%" height="100%" fit="cover" />
    </View>
  );
}

function ControlButton({ icon, label, isActive, activeColor, onTap, testID }: { icon: string; label: string; isActive: boolean; activeColor: string; onTap: () => void; testID: string }) {
  return (
    <Pressable testID={testID} onPress={onTap} style={{ alignItems: 'center' }}>
      <AnimatedBox duration={200} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: isActive ? withAlpha(activeColor, 40) : '#1E293B', borderColor: isActive ? activeColor : 'rgba(201, 168, 76, 0.35)' }}>
        <AppIcon name={icon} color={isActive ? activeColor : '#E2E8F0'} size={22} />
      </AnimatedBox>
      <Text style={{ marginTop: 4, color: isActive ? activeColor : '#E2E8F0', fontSize: 10, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const DEFAULT_KUNDLI_PLANETS = [
  { name: 'Sun', symbol: '☉', sign: 'Aries', house: 1, degree: "12°34'", color: '#FFB347' },
  { name: 'Moon', symbol: '☽', sign: 'Cancer', house: 4, degree: "8°22'", color: '#E0E0E0' },
  { name: 'Mars', symbol: '♂', sign: 'Scorpio', house: 8, degree: "24°11'", color: '#FF6B6B' },
  { name: 'Mercury', symbol: '☿', sign: 'Taurus', house: 2, degree: "3°45'", color: '#90EE90' },
  { name: 'Jupiter', symbol: '♃', sign: 'Sagittarius', house: 9, degree: "17°58'", color: '#FFD700' },
  { name: 'Venus', symbol: '♀', sign: 'Pisces', house: 12, degree: "29°03'", color: '#FFB6C1' },
  { name: 'Saturn', symbol: '♄', sign: 'Capricorn', house: 10, degree: "6°17'", color: '#9370DB' },
  { name: 'Rahu', symbol: '☊', sign: 'Gemini', house: 3, degree: "14°29'", color: '#A0A8C0' },
  { name: 'Ketu', symbol: '☋', sign: 'Sagittarius', house: 9, degree: "14°29'", color: '#CD853F' },
];

const ConsultationTranscriptItem = React.memo(function ConsultationTranscriptItem({
  m,
  msgIdx,
  isMsgSpeaking,
  astroName,
  selectedLanguage,
  stopLabel,
  listenLabel,
  onToggleSpeak,
}: {
  m: Msg;
  msgIdx: number;
  isMsgSpeaking: boolean;
  astroName: string;
  selectedLanguage: string;
  stopLabel: string;
  listenLabel: string;
  onToggleSpeak: (m: Msg, msgIdx: number, currentlySpeaking: boolean) => void;
}) {
  return (
    <View
      style={{
        marginBottom: 8,
        alignSelf: m.isUser ? 'flex-end' : 'flex-start',
        maxWidth: '90%',
      }}
    >
      <View
        style={{
          paddingHorizontal: 11,
          paddingVertical: 7,
          borderRadius: 14,
          backgroundColor: m.isUser ? '#C9A84C' : 'rgba(255, 255, 255, 0.08)',
          borderWidth: m.isUser ? 0 : 1,
          borderColor: 'rgba(201, 168, 76, 0.3)',
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
          <Text style={{ color: m.isUser ? '#0A0E1A' : '#FFD700', fontSize: 9.5, fontWeight: '800', flex: 1 }}>
            {m.isUser ? 'You' : astroName} • {m.time}
          </Text>
          {!m.isUser ? (
            <Pressable
              onPress={() => onToggleSpeak(m, msgIdx, isMsgSpeaking)}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8 }}
            >
              <AppIcon name={isMsgSpeaking ? 'stop_circle_outlined' : 'volume_up_rounded'} size={12} color="#FFD700" />
              <Text style={{ color: '#FFD700', fontSize: 9, fontWeight: '700', marginLeft: 2 }}>
                {isMsgSpeaking ? stopLabel : listenLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {m.isUser ? (
          <Text style={{ color: '#0A0E1A', fontSize: 12, lineHeight: 17, fontWeight: '700' }}>
            {m.text}
          </Text>
        ) : (
          <MarkdownText
            content={m.text}
            baseStyle={{ color: '#F8FAFC', fontSize: 12, lineHeight: 17, fontWeight: '500' }}
            boldColor="#FFEBB3"
            headingColor="#FFD700"
            bulletColor="#FFD700"
          />
        )}

        {!m.isUser ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 5, paddingTop: 4, borderTopWidth: 0.6, borderTopColor: 'rgba(201, 168, 76, 0.25)' }}>
            <Text style={{ color: '#FFD700', fontSize: 9.5, fontWeight: '700' }}>
              {selectedLanguage === 'Telugu'
                ? '✨ వేద జ్యోతిష నివారణ • మళ్ళీ వినడానికి పైనున్న "వినండి" నొక్కండి'
                : selectedLanguage === 'Hindi'
                  ? '✨ वैदिक समाधान • पुनः सुनने के लिए "Listen" दबाएं'
                  : '✨ Vedic Astrological Remedy • Tap "Listen" to replay voice'}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
});

const ConsultationComposer = React.memo(function ConsultationComposer({
  selectedLanguage,
  isChatKeypadOpen,
  onSend,
  onFocusScroll,
  onKeyboardGone,
}: {
  selectedLanguage: string;
  isChatKeypadOpen: boolean;
  onSend: (text: string) => void;
  onFocusScroll: () => void;
  onKeyboardGone: () => void;
}) {
  const [input, setInput] = useState('');

  const submit = () => {
    const t = input.trim();
    if (!t) return;
    setInput('');
    onSend(t);
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, paddingBottom: 2 }}>
      <TextInput
        value={input}
        onChangeText={setInput}
        onFocus={onFocusScroll}
        onBlur={() => {
          if (!Keyboard.isVisible()) {
            onKeyboardGone();
          }
        }}
        onSubmitEditing={submit}
        placeholder={
          selectedLanguage === 'Telugu'
            ? 'తెలుగులో ప్రశ్న అడగండి... (Ask in Telugu)'
            : selectedLanguage === 'Hindi'
              ? 'वैदिक प्रश्न यहाँ पूछें... (Ask in Hindi)'
              : 'Ask your question...'
        }
        placeholderTextColor="#94A3B8"
        style={{
          flex: 1,
          height: 44,
          borderRadius: 22,
          backgroundColor: 'rgba(255, 255, 255, 0.1)',
          borderWidth: 1.5,
          borderColor: isChatKeypadOpen ? '#FFD700' : 'rgba(201, 168, 76, 0.4)',
          paddingHorizontal: 16,
          color: '#FFFFFF',
          fontSize: 13,
        }}
      />
      <Pressable
        onPress={submit}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: '#C9A84C',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 8,
        }}
      >
        <AppIcon name="send_rounded" size={18} color="#0A0E1A" />
      </Pressable>
    </View>
  );
});

export default function ConsultationScreen() {
  const colors = useThemeColors();
  const cms = useAppScreensCmsStore((s) => s.config.consultation);
  const extra = useExtra<{
    type?: string;
    astrologer?: Astro;
    roomID?: string;
    duration?: number;
    fromProfile?: boolean;
    id?: string;
    name?: string;
    astrologerId?: string;
    avatar?: string;
    rate?: number;
  }>();
  const astro: Astro = useMemo(() => {
    if (extra?.astrologer) return extra.astrologer;
    if (extra?.name || extra?.id || extra?.astrologerId) {
      return {
        ...DEFAULT_ASTRO,
        id: String(extra.id || extra.astrologerId || DEFAULT_ASTRO.id),
        name: String(extra.name || DEFAULT_ASTRO.name),
        price: Number(extra.rate) > 0 ? Number(extra.rate) : DEFAULT_ASTRO.price,
        imageUrl: extra.avatar || DEFAULT_ASTRO.imageUrl,
      } as Astro;
    }
    return DEFAULT_ASTRO;
  }, [extra]);
  const requestedDurationMins = useMemo(() => {
    const raw = Number(extra?.duration);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 5;
  }, [extra?.duration]);
  const [bookedDurationMins, setBookedDurationMins] = useState<number>(requestedDurationMins);
  const bookedDurationRef = useRef<number>(requestedDurationMins);
  bookedDurationRef.current = bookedDurationMins;
  const [useWebRtcFallback, setUseWebRtcFallback] = useState<boolean>(false);
  const isVideo = extra?.type !== 'voice';
  const isAi = Boolean(
    (astro as any)?.isAi === true ||
    /\(ai\)/i.test(String(astro.name || '')) ||
    /\bai\b/i.test(String(astro.title || ''))
  );
  // Unified dynamic pricing for all AI astrologers (admin controlled)
  const dynamicAiVoiceRate = useCurrencyStore((s) => s.pricingSettings.aiVoicePricePerMinute) || 10;
  const dynamicAiVoiceRateUSD = useCurrencyStore((s) => s.pricingSettings.aiVoicePricePerMinuteUSD) || 0.75;
  const currencyCodeNow = useCurrencyStore((s) => s.currencyCode);
  const exchangeRateINRtoUSD = useCurrencyStore((s) => s.pricingSettings.exchangeRateINRtoUSD) || 0.012;
  const aiBillingInrEquivalent =
    currencyCodeNow === 'USD'
      ? Math.max(1, Math.round(dynamicAiVoiceRateUSD / exchangeRateINRtoUSD))
      : dynamicAiVoiceRate;
  const ratePerMin = isAi ? aiBillingInrEquivalent : Number(astro.price ?? 25);
  const ratePerMinUSD = isAi ? dynamicAiVoiceRateUSD : undefined;
  const ratePerMinRef = useRef<number>(ratePerMin);
  ratePerMinRef.current = ratePerMin;
  const ratePerMinUsdRef = useRef<number | undefined>(ratePerMinUSD);
  ratePerMinUsdRef.current = ratePerMinUSD;

  useEffect(() => {
    void useCurrencyStore.getState().refreshPricingSettings();
  }, []);
  const initialAstroGender: 'male' | 'female' =
    (astro as any)?.voiceGender === 'female' || (astro as any)?.gender === 'female'
      ? 'female'
      : (astro as any)?.voiceGender === 'male' || (astro as any)?.gender === 'male'
        ? 'male'
        : isFemaleAstrologer(astro.name)
          ? 'female'
          : 'male';
  const [resolvedVoiceGender, setResolvedVoiceGender] = useState<'male' | 'female'>(initialAstroGender);
  const [resolvedVoiceId, setResolvedVoiceId] = useState<string | undefined>(
    (astro as any)?.voiceId || (initialAstroGender === 'female' ? 'coral' : 'ash')
  );
  const astroGenderRef = useRef<'male' | 'female'>(initialAstroGender);
  const astroVoiceIdRef = useRef<string | undefined>(
    (astro as any)?.voiceId || (initialAstroGender === 'female' ? 'coral' : 'ash')
  );
  const astroGender = resolvedVoiceGender;
  const astroIdStr = String((astro as any)?.id || '');

  useEffect(() => {
    astroGenderRef.current = resolvedVoiceGender;
    astroVoiceIdRef.current = resolvedVoiceId;
  }, [resolvedVoiceGender, resolvedVoiceId]);

  // Silently sync live Male/Female voice profile from Admin Dashboard / Firestore (never shown in UI)
  useEffect(() => {
    if (!isAi) return;
    let cancelled = false;
    fetchAiAstrologers()
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        const match = list.find(
          (a) =>
            (astroIdStr && a.id === astroIdStr) ||
            a.name.toLowerCase() === (astro.name || '').toLowerCase()
        );
        if (match) {
          if (match.voiceGender) {
            setResolvedVoiceGender(match.voiceGender);
            astroGenderRef.current = match.voiceGender;
          }
          if (match.voiceId) {
            setResolvedVoiceId(match.voiceId);
            astroVoiceIdRef.current = match.voiceId;
          }
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [isAi, astroIdStr, astro.name]);
  const { formatPrice, formatRate } = useCurrencyStore();

  // Authentication check
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));
  const activeProfile = useBirthProfileStore((s) => s.activeProfile);

  const [chartData, setChartData] = useState<KundliChartData | null>(null);
  const [callTab, setCallTab] = useState<'stream' | 'chart'>('stream');
  const [inCallChartFormat, setInCallChartFormat] = useState<'north' | 'south'>('south');

  // Load Devotee Birth Chart for the Call Screen
  useEffect(() => {
    if (!isAuth) {
      setChartData(null);
      return;
    }
    const name = activeProfile?.name?.trim() || authUser?.name?.trim() || 'Devotee';
    const dob = activeProfile?.dob || authUser?.dob || '15/10/1995';
    const tob = activeProfile?.time || authUser?.tob || '12:00 PM';
    const pob = activeProfile?.place || authUser?.pob || 'New Delhi, India';

    fetchCalculatedKundli({ name, dob, tob, pob })
      .then((data) => {
        if (data) setChartData(data);
      })
      .catch(() => { });
  }, [isAuth, activeProfile, authUser]);

  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [lowBalanceVisible, setLowBalanceVisible] = useState(false);
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const roomID = useRef(extra?.roomID || generateZegoRoomId()).current;

  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    useLanguageStore.getState().selectedLanguage || 'English'
  );
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [confirmEndCallVisible, setConfirmEndCallVisible] = useState(false);
  const [callEndedReason, setCallEndedReason] = useState<string | null>(null);
  const callEndedRef = useRef(false);

  const astroDisplayName = selectedLanguage === 'Telugu'
    ? (astro.name.includes('Devavrat') ? 'ఆచార్య దేవవ్రత్ శాస్త్రి' : astro.name.includes('Dhananjay') ? 'ఆచార్య ధనంజయ్ శాస్త్రి' : 'వైదిక జ్యోతిష నిపుణుడిని')
    : selectedLanguage === 'Hindi'
      ? (astro.name.includes('Devavrat') ? 'आचार्य देवव्रत शास्त्री' : astro.name.includes('Dhananjay') ? 'आचार्य धनंजय शास्त्री' : 'वैदिक ज्योतिषी')
      : selectedLanguage === 'Tamil'
        ? (astro.name.includes('Devavrat') ? 'ஆச்சார்ய தேவவ்ரத் சாஸ்திரி' : astro.name.includes('Dhananjay') ? 'ஆச்சார்ய தனஞ்சய் சாஸ்திரி' : 'வேத ஜோதிடர்')
        : selectedLanguage === 'Kannada'
          ? (astro.name.includes('Devavrat') ? 'ಆಚಾರ್ಯ ದೇವವ್ರತ್ ಶಾಸ್ತ್ರಿ' : astro.name.includes('Dhananjay') ? 'ಆಚಾರ್ಯ ಧನಂಜಯ್ ಶಾಸ್ತ್ರಿ' : 'ವೈದಿಕ ಜ್ಯೋತಿಷಿ')
          : selectedLanguage === 'Malayalam'
            ? (astro.name.includes('Devavrat') ? 'ആചാര്യ ദേവവ്രത് ശാസ്ത്രി' : astro.name.includes('Dhananjay') ? 'ആചാര്യ ധനഞ്ജയ് ശാസ്ത്രി' : 'വൈദിക ജ്യോതിഷി')
            : astro.name;

  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);

  // Real consultation states
  const [isWaitingAstrologer, setIsWaitingAstrologer] = useState(!isAi);
  const isWaitingAstrologerRef = useRef(!isAi);
  isWaitingAstrologerRef.current = isWaitingAstrologer;
  const [acceptanceCountdown, setAcceptanceCountdown] = useState(60);
  const [connectionStatusText, setConnectionStatusText] = useState(
    isAi
      ? (cms.connectingAiText || 'Connecting to AI Astrologer...')
      : (cms.callingAstrologerText || 'Calling Astrologer... Waiting for acceptance')
  );

  const insets = useSafeAreaInsets();
  const [isMuted, setMuted] = useState(false);
  const [isCameraOff, setCameraOff] = useState(false);
  const [isSpeakerOn, setSpeakerOn] = useState(true);
  const [isChatOpen, setChatOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const connectedRef = useRef<boolean>(false);
  connectedRef.current = connected;
  const [connecting, setConnecting] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [balance, setBalance] = useState(0);
  const [walletLoading, setWalletLoading] = useState(true);
  const [speakingMsgIdx, setSpeakingMsgIdx] = useState<number | null>(null);
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const callWebViewRef = useRef<WebView<any> | null>(null);
  const fallbackReplyTimerRef = useRef<any>(null);
  const voiceToggleSeqRef = useRef(0);
  const hasSpokenGreetingRef = useRef(false);
  const [totalCharged, setTotalCharged] = useState(0);
  const totalChargedRef = useRef(0);
  totalChargedRef.current = totalCharged;
  const balanceRef = useRef(0);
  balanceRef.current = balance;
  const [endedSummary, setEndedSummary] = useState<{
    durationSec: number;
    amountCharged: number;
    remainingBalance: number;
  } | null>(null);
  const callStartedAtMsRef = useRef<number | null>(null);
  const callTickFnRef = useRef<(() => void) | null>(null);
  const remoteEndCheckFnRef = useRef<(() => void) | null>(null);
  const aiTrialRemainingAtStartRef = useRef<number>(0);
  const aiTrialInitialUsedRef = useRef<number>(0);
  const billedMinutesCountRef = useRef(0);
  const billingInFlightRef = useRef(false);
  const acceptedHandledRef = useRef(false);
  const pollInFlightRef = useRef(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const messagesRef = useRef<Msg[]>([]);
  const isHoldPressRef = useRef(false);
  const startedViaPressInRef = useRef(false);
  const languageModalGuardTsRef = useRef(0);
  const lastSentTextRef = useRef('');
  const lastSentTimestampRef = useRef(0);
  const isSendingMessageRef = useRef(false);
  const holdEndTimerRef = useRef<any>(null);
  const isVoiceSendingRef = useRef(false);

  const updateMessages = (updater: Msg[] | ((prev: Msg[]) => Msg[])) => {
    setMessages((prev) => {
      let next = typeof updater === 'function' ? (updater as (p: Msg[]) => Msg[])(prev) : updater;
      // Filter out immediate consecutive duplicate messages (user messages or duplicate system alerts)
      if (next.length > 1) {
        const cleaned: Msg[] = [];
        for (let i = 0; i < next.length; i++) {
          const curr = next[i];
          const prevMsg = cleaned[cleaned.length - 1];
          if (
            prevMsg &&
            prevMsg.isUser === curr.isUser &&
            prevMsg.text.trim().toLowerCase() === curr.text.trim().toLowerCase()
          ) {
            continue; // Skip consecutive duplicate message
          }
          cleaned.push(curr);
        }
        next = cleaned;
      }
      messagesRef.current = next;
      return next;
    });
  };

  const [ended, setEnded] = useState(false);
  const [lastGeneratedReportId, setLastGeneratedReportId] = useState<string>('');
  const [lastGeneratedReportObj, setLastGeneratedReportObj] = useState<any>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const reviewRedirectTimerRef = useRef<any>(null);
  const redirectTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const hasRedirectedRef = useRef(false);
  const isCancellingRef = useRef(false);
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);
  const [voiceQueryInput, setVoiceQueryInput] = useState('');
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const speechWebViewRef = useRef<any>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isKbShown, setIsKbShown] = useState(false);
  const [rootHeight, setRootHeight] = useState(0);
  const maxRootHeightRef = useRef(0);
  const [isVoiceInputFocused, setIsVoiceInputFocused] = useState(false);
  const [isChatInputFocused, setIsChatInputFocused] = useState(false);
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
  const [analyzingTipText, setAnalyzingTipText] = useState('');
  const [isHoldingMic, setIsHoldingMic] = useState(false);
  const holdStartTimeRef = useRef(0);
  const spokenTranscriptRef = useRef('');
  const voiceScrollRef = useRef<ScrollView>(null);
  const isKbVisibleNow = isKbShown && keyboardHeight > 0;
  const isKeypadActive = isKbVisibleNow;
  const isChatKeypadOpen = isKbVisibleNow;
  const { height: windowH } = useWindowDimensions();
  const screenH = Dimensions.get('screen').height;
  const initialWindowH = useRef(Dimensions.get('window').height).current;
  const osShrunk = maxRootHeightRef.current > 0 && rootHeight > 0
    ? Math.max(0, maxRootHeightRef.current - rootHeight)
    : (Platform.OS === 'android' && windowH < initialWindowH - 120 ? Math.max(0, initialWindowH - windowH) : 0);
  const androidBottomPad = Platform.OS === 'android' && isKbVisibleNow
    ? Math.max(0, keyboardHeight + Math.max(insets.bottom, 0) + 6 - osShrunk)
    : 0;

  const visibleTranscriptMessages = useMemo(
    () => messages.filter((m) => !m.isSystem),
    [messages]
  );

  const mounted = useRef(true);
  const stopCallAudioImmediate = useCallback(() => {
    voiceToggleSeqRef.current += 1;
    if (fallbackReplyTimerRef.current) {
      clearTimeout(fallbackReplyTimerRef.current);
      fallbackReplyTimerRef.current = null;
    }
    if (reviewRedirectTimerRef.current) {
      clearTimeout(reviewRedirectTimerRef.current);
      reviewRedirectTimerRef.current = null;
    }
    redirectTimeoutsRef.current.forEach((t) => clearTimeout(t));
    redirectTimeoutsRef.current.clear();
    stopAstrologerSpeech();
    try {
      callWebViewRef.current?.injectJavaScript(`
        (function() {
          try { if (window.__apStopCallAudio) window.__apStopCallAudio(); } catch (e) {}
          try {
            var els = document.querySelectorAll('audio, video');
            for (var i = 0; i < els.length; i++) {
              els[i].pause();
              if (els[i].srcObject && els[i].srcObject.getTracks) {
                els[i].srcObject.getTracks().forEach(function(t) { t.stop(); });
              }
              els[i].srcObject = null;
            }
          } catch (e) {}
        })();
        true;
      `);
    } catch { }
    if (mounted.current) {
      setIsAiSpeaking(false);
      setSpeakingMsgIdx(null);
    }
  }, []);

  useEffect(() => {
    const onShow = (e: any) => {
      const h = e?.endCoordinates?.height || 0;
      if (h > 0) {
        setIsKbShown(true);
        setKeyboardHeight((prev) => (prev === h ? prev : h));
      }
    };
    const onHide = () => {
      setIsKbShown(false);
      setKeyboardHeight((prev) => (prev === 0 ? prev : 0));
    };

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, onShow);
    const s2 = Keyboard.addListener(hideEvent, onHide);
    const sApp = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        callTickFnRef.current?.();
        remoteEndCheckFnRef.current?.();
      }
      if (state !== 'active' || !Keyboard.isVisible()) {
        setIsKbShown(false);
        setKeyboardHeight(0);
      }
      if (isAi && (state === 'background' || state === 'inactive')) {
        stopCallAudioImmediate();
      }
    });

    return () => {
      s1.remove();
      s2.remove();
      sApp.remove();
    };
  }, [isAi, stopCallAudioImmediate]);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        if (isAi || callEndedRef.current || hasRedirectedRef.current || !connectedRef.current) {
          stopCallAudioImmediate();
        }
        setIsKbShown(false);
        setKeyboardHeight(0);
        setIsChatInputFocused(false);
        setIsVoiceInputFocused(false);
        Keyboard.dismiss();
      };
    }, [isAi, stopCallAudioImmediate])
  );

  useEffect(() => {
    const unsubBeforeRemove = navigation.addListener('beforeRemove', (e: any) => {
      if (hasRedirectedRef.current || callEndedRef.current) {
        isFocusedRef.current = false;
        stopCallAudioImmediate();
        return;
      }
      if (connectedRef.current && !ended && !callEndedRef.current) {
        e?.preventDefault?.();
        setConfirmEndCallVisible(true);
        return;
      }
      // If user swipes back while waiting for Astrologer acceptance, cancel booking cleanly
      if (!isAi && isWaitingAstrologerRef.current && consultationIdRef.current && !acceptedHandledRef.current && !callEndedRef.current) {
        callEndedRef.current = true;
        isCancellingRef.current = true;
        cancelConsultationBooking(consultationIdRef.current, 'Customer exited before acceptance', roomID).catch(() => { });
        if (roomID) signalCallRoomEnded(roomID, 'customer').catch(() => { });
      }
      isFocusedRef.current = false;
      stopCallAudioImmediate();
    });
    return unsubBeforeRemove;
  }, [navigation, stopCallAudioImmediate, ended, isAi, roomID]);

  // Review states
  const [reviewRating, setReviewRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([
    'Accurate Prediction 🎯',
    'Calm & Compassionate 🙏',
  ]);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const secondsRef = useRef(0);
  secondsRef.current = seconds;
  const consultationIdRef = useRef<string | null>(null);
  consultationIdRef.current = consultationId;

  const timers = useRef<{
    countdown?: ReturnType<typeof setInterval>;
    poll?: ReturnType<typeof setInterval>;
    call?: ReturnType<typeof setInterval>;
    balance?: ReturnType<typeof setInterval>;
  }>({});
  const listRef = useRef<FlatList<Msg>>(null);

  const scrollChat = () => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 0);
  const addSystem = (text: string) => {
    updateMessages((m) => [...m, { text, isSystem: true, time: fmt(secondsRef.current) }]);
    scrollChat();
  };

  const stopTimers = () => {
    callTickFnRef.current = null;
    remoteEndCheckFnRef.current = null;
    if (timers.current.countdown) {
      clearInterval(timers.current.countdown);
      timers.current.countdown = undefined;
    }
    if (timers.current.poll) {
      clearInterval(timers.current.poll);
      timers.current.poll = undefined;
    }
    if (timers.current.call) {
      clearInterval(timers.current.call);
      timers.current.call = undefined;
    }
    if (timers.current.balance) {
      clearInterval(timers.current.balance);
      timers.current.balance = undefined;
    }
    stopCallAudioImmediate();
  };

  const startSynchronizedCallTimer = (opts: {
    isAiCall: boolean;
    maxCallSecs?: number;
    activeConsultId?: string;
    initialStartMs?: number;
  }) => {
    // Always clear previous call/balance intervals so duplicate polling ticks can never spawn 2x timers
    if (timers.current.call) {
      clearInterval(timers.current.call);
      timers.current.call = undefined;
    }
    if (timers.current.balance) {
      clearInterval(timers.current.balance);
      timers.current.balance = undefined;
    }

    const startMs =
      opts.initialStartMs && Math.abs(Date.now() - opts.initialStartMs) < 120000
        ? opts.initialStartMs
        : Date.now();
    callStartedAtMsRef.current = startMs;
    billedMinutesCountRef.current = 1; // Minute 1 already handled on connect
    billingInFlightRef.current = false;

    const tick = () => {
      if (!mounted.current || callEndedRef.current || !callStartedAtMsRef.current) return;

      const rawElapsed = Math.max(0, Math.floor((Date.now() - callStartedAtMsRef.current) / 1000));
      const clampedElapsed =
        !opts.isAiCall && opts.maxCallSecs && opts.maxCallSecs > 0
          ? Math.min(rawElapsed, opts.maxCallSecs)
          : rawElapsed;

      if (clampedElapsed !== secondsRef.current) {
        secondsRef.current = clampedElapsed;
        setSeconds(clampedElapsed);
      }

      const activeRateINR = Math.max(1, Number(ratePerMinRef.current) || ratePerMin || 1);
      const activeRateUSD = ratePerMinUsdRef.current;

      // Synchronized per-minute billing driven by exact wall-clock elapsed time
      // Catch up ALL missed slots if OS paused intervals while backgrounded/locked (critical on iOS)
      const currentMinuteSlot = Math.floor(clampedElapsed / 60) + 1;
      const targetSlot = opts.isAiCall
        ? currentMinuteSlot
        : Math.min(currentMinuteSlot, Math.max(1, bookedDurationRef.current));
      const prevSlot = billedMinutesCountRef.current;
      const slotsToBill = Math.max(0, targetSlot - prevSlot);

      if (
        slotsToBill > 0 &&
        !billingInFlightRef.current &&
        !callEndedRef.current
      ) {
        billingInFlightRef.current = true;
        billedMinutesCountRef.current = targetSlot;

        // Calculate free trial slots vs paid slots for AI Voice calls
        const freeSlotsLimit = opts.isAiCall ? aiTrialRemainingAtStartRef.current : 0;
        const paidSlots = Math.max(0, targetSlot - Math.max(prevSlot, freeSlotsLimit));
        const trialSlotsConsumed = Math.max(0, slotsToBill - paidSlots);

        if (trialSlotsConsumed > 0) {
          const nextTrialUsed = aiTrialInitialUsedRef.current + Math.min(targetSlot, freeSlotsLimit);
          updateUserTrialMinutesUsed(authUser?.uid || authUser?.phone, nextTrialUsed).catch(() => { });
        }

        if (paidSlots <= 0) {
          if (opts.isAiCall && targetSlot === freeSlotsLimit && balanceRef.current < activeRateINR) {
            addSystem(`Complimentary trial ending soon. Standard rate (${formatPrice(activeRateINR, activeRateUSD)}/min) applies from next minute.`);
          }
          billingInFlightRef.current = false;
        } else {
          const chargeINR = Number((paidSlots * activeRateINR).toFixed(2));
          const chargeDisplay = formatPrice(
            chargeINR,
            activeRateUSD !== undefined ? Number((paidSlots * activeRateUSD).toFixed(2)) : undefined
          );

          deductWalletBalance(
            chargeINR,
            opts.isAiCall
              ? `AI Consultation with ${astro.name}${paidSlots > 1 ? ` (${paidSlots} mins)` : ''}`
              : `${isVideo ? 'Video' : 'Voice'} Call with ${astro.name}${paidSlots > 1 ? ` (${paidSlots} mins)` : ''}`,
            astro.name,
            opts.activeConsultId,
            { displayAmount: `-${chargeDisplay}`, minutes: paidSlots }
          )
            .then((res) => {
              if (!mounted.current || callEndedRef.current) return;
              if (res.success) {
                balanceRef.current = res.newBalance;
                setBalance(res.newBalance);
                setTotalCharged((prev) => {
                  const next = Number((prev + chargeINR).toFixed(2));
                  totalChargedRef.current = next;
                  return next;
                });
                if (!opts.isAiCall && res.newBalance < activeRateINR) {
                  addSystem(`⚠️ Low balance: ${formatPrice(res.newBalance)} left. Less than 1 minute remaining.`);
                }
              } else if (res.isDepleted) {
                addSystem('Wallet balance exhausted. Ending session...');
                setTimeout(() => {
                  if (!callEndedRef.current) endCall();
                }, 800);
              }
            })
            .catch(() => { })
            .finally(() => {
              billingInFlightRef.current = false;
            });
        }
      }

      // Check booked duration limit for Human consultations AFTER flushing unbilled elapsed minutes
      if (!opts.isAiCall && opts.maxCallSecs && rawElapsed >= opts.maxCallSecs && !callEndedRef.current) {
        endCall({
          forcedDurationSec: opts.maxCallSecs,
          reasonText: 'Booked session duration completed.',
        });
        return;
      }
    };

    callTickFnRef.current = tick;
    tick();
    timers.current.call = setInterval(tick, 500);
  };

  const endCall = async (opts?: {
    byPeer?: boolean;
    peerRole?: 'astrologer' | 'customer' | 'system';
    reasonText?: string;
    forcedDurationSec?: number;
  }) => {
    if (callEndedRef.current) return;
    callEndedRef.current = true;
    const endedWasLocal = !opts?.byPeer;
    if (endedWasLocal && !isAi) {
      try {
        callWebViewRef.current?.injectJavaScript(`
          try { if (window.__apNotifyAndStopCall) window.__apNotifyAndStopCall('customer'); } catch (e) {}
          true;
        `);
      } catch { }
      if (roomID) {
        signalCallRoomEnded(roomID, 'customer').catch(() => { });
      }
    }
    setConnecting(false);
    setConfirmEndCallVisible(false);
    setCallKeepAlive(false).catch(() => { });

    const computedElapsed =
      opts?.forcedDurationSec !== undefined
        ? Math.max(0, opts.forcedDurationSec)
        : callStartedAtMsRef.current
          ? Math.max(0, Math.floor((Date.now() - callStartedAtMsRef.current) / 1000))
          : secondsRef.current;
    const durationSec =
      !isAi && bookedDurationRef.current > 0
        ? Math.min(computedElapsed, bookedDurationRef.current * 60)
        : computedElapsed;

    stopTimers();
    stopCallAudioImmediate();
    secondsRef.current = durationSec;
    setSeconds(durationSec);

    const paidMinutesUsed = isAi
      ? Math.max(0, billedMinutesCountRef.current - aiTrialRemainingAtStartRef.current)
      : Math.max(1, billedMinutesCountRef.current || 1);
    const activeRateNow = Math.max(1, Number(ratePerMinRef.current) || ratePerMin || 1);
    const charged =
      totalChargedRef.current > 0
        ? totalChargedRef.current
        : isAi && aiTrialRemainingAtStartRef.current > 0 && paidMinutesUsed === 0
          ? 0
          : Number((paidMinutesUsed * activeRateNow).toFixed(2));
    const finalBalance = balanceRef.current;
    setEndedSummary({
      durationSec,
      amountCharged: charged,
      remainingBalance: finalBalance,
    });

    setIsWaitingAstrologer(false);
    setIsAiSpeaking(false);
    setIsListening(false);
    if (opts?.byPeer) {
      const msg = opts.reasonText || `Call ended by ${astro.name}`;
      setCallEndedReason(msg);
      showSnackBar(msg, '#D97706');
    } else if (opts?.reasonText) {
      setCallEndedReason(opts.reasonText);
    }
    setEnded(true);

    const consultId = consultationIdRef.current || `call_${Date.now()}`;
    const durationMins = Math.max(1, Math.round(durationSec / 60));
    const durationText = fmt(durationSec);
    const dateFormatted = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const dateISO = new Date().toISOString();

    // 1. Generate & Save Consultation Summary Report for every completed human Voice/Video call,
    // or AI consultation with questions / meaningful voice duration
    const allMsgs = messagesRef.current.length > 0 ? messagesRef.current : messages;
    const userExchanges = allMsgs.filter((m) => m.isUser && m.text && m.text.trim().length > 0);
    const hasUserAskedQuestions = userExchanges.length > 0;
    const hasConnectedCallActivity =
      durationSec > 0 ||
      billedMinutesCountRef.current > 0 ||
      Boolean(callStartedAtMsRef.current);
    const shouldGenerateReport = !isAi
      ? hasConnectedCallActivity
      : hasUserAskedQuestions || durationSec >= 5;

    let genReportId = '';
    if (shouldGenerateReport) {
      setIsGeneratingReport(true);
      try {
        const chatSummary = allMsgs.filter((m) => !m.isSystem).length > 0
          ? allMsgs.filter((m) => !m.isSystem).map((m) => `${m.isUser ? 'Devotee' : astro.name}:\n${m.text}`).join('\n\n')
          : `Devotee ${devoteeName} consulted with Vedic Astrologer ${astro.name} via ${isVideo ? 'Video Call' : 'Voice Call'} (${durationText}) regarding Kundli analysis, planetary transits, and Vedic remedies.`;

        const rep = await generateConsultationSummaryReport(
          {
            consultationId: consultId,
            astrologerName: astro.name,
            astrologerId: String((astro as any).id || (astro as any).uid || 'astro_live'),
            serviceType: isVideo ? 'Video Call' : 'Voice Call',
            durationText,
            durationMinutes: durationMins,
            amountCharged: charged,
            devoteeName,
            devoteeDob,
            devoteeTob,
            devoteePob,
            devoteeLagna,
            devoteeRashi,
            devoteeNakshatra,
            language: selectedLanguage,
            chatSummary,
            primaryConcern: userExchanges[0]?.text || 'Vedic Kundli & Parihar Consultation',
          },
          authUser?.uid || authUser?.phone
        );
        genReportId = rep.id;
        if (mounted.current) {
          setLastGeneratedReportObj(rep);
        }
      } catch (err) {
        console.warn('generateConsultationSummaryReport error:', err);
      } finally {
        if (mounted.current) {
          setIsGeneratingReport(false);
        }
      }
    }
    setLastGeneratedReportId(genReportId);
    setConnected(false);

    if (consultationIdRef.current) {
      completeConsultationBooking(
        consultationIdRef.current,
        opts?.byPeer
          ? {
            roomID,
            durationMinutes: durationMins,
            billedMinutes: Math.max(1, billedMinutesCountRef.current || durationMins),
            totalBilledAmount: charged,
          }
          : {
            endedBy: 'customer',
            roomID,
            durationMinutes: durationMins,
            billedMinutes: Math.max(1, billedMinutesCountRef.current || durationMins),
            totalBilledAmount: charged,
          }
      ).catch(() => { });
    }

    try {
      const stored = await AsyncStorage.getItem('astroparihar_consultation_history');
      const list = stored ? JSON.parse(stored) : [];
      const record = {
        id: consultId,
        customerId: authUser?.uid || 'anonymous_user',
        customerPhone: authUser?.phone || '',
        customerName: devoteeName,
        astrologerName: astro.name,
        astrologer: astro.name,
        type: isVideo ? 'Video Call' : 'Voice Call',
        topic: 'Vedic Kundli & Parihar Consultation',
        date: dateFormatted,
        createdAt: dateISO,
        duration: `${durationMins} min`,
        durationMinutes: durationMins,
        amount: charged,
        price: charged,
        rawAmount: charged,
        avatar: astro.imageUrl,
        roomID,
        rating: 5,
        status: 'completed',
        source: isAi ? 'ai' : 'human',
        emoji: isAi ? '🤖' : isVideo ? '📹' : '🔮',
        color: isAi ? '#81C784' : isVideo ? '#FF6B6B' : '#FFD700',
        reportId: genReportId || undefined,
      };
      const filtered = list.filter((item: any) => item.id !== consultId);
      await AsyncStorage.setItem('astroparihar_consultation_history', JSON.stringify([record, ...filtered]));

      // Also sync to Firestore cleanly without duplicating human consultation bookings
      if (isAi || !consultationIdRef.current) {
        fetch(`https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/${isAi ? 'ai_consultations' : 'consultations'}?key=AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              customerId: { stringValue: authUser?.uid || 'anonymous_user' },
              customerPhone: { stringValue: authUser?.phone || '' },
              customerName: { stringValue: devoteeName },
              astrologerName: { stringValue: astro.name },
              type: { stringValue: isVideo ? 'Video Call' : 'Voice Call' },
              topic: { stringValue: 'Vedic Kundli & Parihar Consultation' },
              duration: { stringValue: `${durationMins} min` },
              durationMinutes: { integerValue: String(durationMins) },
              price: { doubleValue: charged },
              amount: { doubleValue: charged },
              rating: { integerValue: '5' },
              status: { stringValue: 'completed' },
              createdAt: { stringValue: dateISO },
              roomID: { stringValue: roomID },
              reportId: { stringValue: genReportId },
              source: { stringValue: isAi ? 'ai' : 'human' },
            },
          }),
        }).catch(() => { });
      } else {
        fetch(`https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/consultations/${encodeURIComponent(consultationIdRef.current)}?updateMask.fieldPaths=status&updateMask.fieldPaths=durationMinutes&updateMask.fieldPaths=billedMinutes&updateMask.fieldPaths=totalBilledAmount&updateMask.fieldPaths=amount&updateMask.fieldPaths=totalAmount&updateMask.fieldPaths=reportId&updateMask.fieldPaths=completedAt&key=AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              status: { stringValue: 'completed' },
              durationMinutes: { integerValue: String(durationMins) },
              billedMinutes: { integerValue: String(Math.max(1, billedMinutesCountRef.current || durationMins)) },
              totalBilledAmount: { doubleValue: charged },
              amount: { doubleValue: charged },
              totalAmount: { doubleValue: charged },
              reportId: { stringValue: genReportId },
              completedAt: { stringValue: dateISO },
            },
          }),
        }).catch(() => { });
      }
    } catch { }
  };

  const redirectAfterCallToAstrologerProfile = useCallback(() => {
    if (hasRedirectedRef.current) return;
    hasRedirectedRef.current = true;
    callEndedRef.current = true;
    connectedRef.current = false;
    isWaitingAstrologerRef.current = false;
    isFocusedRef.current = false;
    if (reviewRedirectTimerRef.current) {
      clearTimeout(reviewRedirectTimerRef.current);
      reviewRedirectTimerRef.current = null;
    }
    redirectTimeoutsRef.current.forEach((t) => clearTimeout(t));
    redirectTimeoutsRef.current.clear();
    setConnected(false);
    setConnecting(false);
    setIsWaitingAstrologer(false);
    setConfirmEndCallVisible(false);
    setEnded(false);
    setLowBalanceVisible(false);
    setAuthModalVisible(false);
    stopTimers();
    stopCallAudioImmediate();
    if (!isAi) {
      if (extra?.fromProfile && router.canGoBack()) {
        router.back();
      } else {
        router.replace({
          pathname: AppRoutes.astrologerDetailScreen as never,
          params: { extra: JSON.stringify(astro) },
        } as any);
      }
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(AppRoutes.liveAstrologersScreen as any);
    }
  }, [isAi, extra?.fromProfile, astro, stopCallAudioImmediate]);

  const scheduleRedirectToAstrologerProfile = useCallback(
    (delayMs: number) => {
      if (hasRedirectedRef.current) return;
      const t = setTimeout(() => {
        redirectTimeoutsRef.current.delete(t);
        if (mounted.current) {
          redirectAfterCallToAstrologerProfile();
        }
      }, delayMs);
      redirectTimeoutsRef.current.add(t);
    },
    [redirectAfterCallToAstrologerProfile]
  );

  const cancelCallBeforeAcceptance = () => {
    if (isCancellingRef.current || hasRedirectedRef.current) return;
    isCancellingRef.current = true;
    callEndedRef.current = true;
    isWaitingAstrologerRef.current = false;
    const cId = consultationIdRef.current;
    stopTimers();
    stopCallAudioImmediate();
    if (cId) {
      cancelConsultationBooking(cId, 'Cancelled by user before acceptance', roomID).catch(() => { });
    }
    if (roomID) {
      signalCallRoomEnded(roomID, 'customer').catch(() => { });
    }
    showSnackBar('Consultation request cancelled. No amount was deducted.', '#D97706');
    redirectAfterCallToAstrologerProfile();
  };

  const handleCloseEndedPopup = () => {
    redirectAfterCallToAstrologerProfile();
  };

  // 1. Initial wallet subscription & real-time balance sync
  useEffect(() => {
    let isSubscribed = true;
    setWalletLoading(true);
    getWalletBalance()
      .then((b) => {
        if (isSubscribed) setBalance(b);
      })
      .finally(() => {
        if (isSubscribed) setWalletLoading(false);
      });
    const unsub = subscribeWallet((b) => {
      if (isSubscribed) {
        setBalance(b);
        setWalletLoading(false);
      }
    });
    return () => {
      isSubscribed = false;
      unsub();
    };
  }, []);

  // 2. Strict Authentication and 5-min minimum wallet balance verification
  useEffect(() => {
    if (!isAuth) {
      setConnecting(false);
      setAuthModalVisible(true);
      return;
    }

    const minRequired = ratePerMin * 5;

    // If this is an AI Astrologer: Connect and initialize
    if (isAi) {
      const activeConsultId = consultationIdRef.current || `ai_call_${Date.now()}_${roomID}`;
      setConsultationId(activeConsultId);
      consultationIdRef.current = activeConsultId;

      const initialGreeting = selectedLanguage === 'Telugu'
        ? `నమస్కారం! నేను మీ జ్యోతిష నిపుణుడు ${astroDisplayName}. మీ కుండలి పరిశీలించడానికి సిద్ధంగా ఉన్నాను. మీ ఉద్యోగం, వివాహం, ఆర్థికం లేదా గ్రహ పరిహారాల గురించి ఏ ప్రశ్న అయినా అడగండి.`
        : selectedLanguage === 'Hindi'
          ? `नमस्ते! मैं आपका ज्योतिषी ${astroDisplayName} हूँ। आपकी जन्म कुंडली के अनुसार करियर, विवाह, धन या ग्रह शांति के बारे में आप क्या जानना चाहते हैं?`
          : selectedLanguage === 'Tamil'
            ? `வணக்கம்! நான் உங்கள் வேத ஜோதிடர் ${astroDisplayName}. உங்கள் ஜாதகத்தை கணிக்க தயாராக உள்ளேன். உங்கள் தொழில், திருமணம், நிதி அல்லது கிரக பரிகாரங்கள் குறித்து கேளுங்கள்.`
            : selectedLanguage === 'Kannada'
              ? `ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ವೈದಿಕ ಜ್ಯೋತಿಷಿ ${astroDisplayName}. ನಿಮ್ಮ ಜನ್ಮ ಕುಂಡಲಿಯನ್ನು ವಿಶ್ಲೇಷಿಸಲು ಸಿದ್ಧನಾಗಿದ್ದೇನೆ. ನಿಮ್ಮ ಉದ್ಯೋಗ, ವಿವಾಹ, ಆರ್ಥಿಕ ಅಥವಾ ಪರಿಹಾರಗಳ ಬಗ್ಗೆ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಬಹುದು.`
              : selectedLanguage === 'Malayalam'
                ? `നമസ്കാരം! ഞാൻ നിങ്ങളുടെ വൈദിക ജ്യോതിഷി ${astroDisplayName}. നിങ്ങളുടെ ജാതകം പരിശോധിക്കാൻ തയ്യാറാണ്. കരിയർ, വിവാഹം, ധനം, പരിഹാരങ്ങൾ എന്നിവയെക്കുറിച്ച് ചോദിക്കാം.`
                : `Namaste! I am your Vedic astrologer ${astro.name}. I am analyzing your birth chart. Please ask any question regarding career, marriage, finances, or planetary remedies.`;

      // 1. Ensure fresh dynamic pricing, free trial eligibility & verify balance BEFORE connecting
      (async () => {
        const userUid = authUser?.uid || authUser?.phone;
        const [, trialUsed] = await Promise.all([
          useCurrencyStore.getState().refreshPricingSettings().catch(() => { }),
          getUserTrialMinutesUsed(userUid),
        ]);
        const cState = useCurrencyStore.getState();
        const freshVoiceInr = Number(cState.pricingSettings.aiVoicePricePerMinute || 10);
        const freshVoiceUsd = Number(cState.pricingSettings.aiVoicePricePerMinuteUSD || 0.75);
        const exRate = Number(cState.pricingSettings.exchangeRateINRtoUSD || 0.012);
        const trialAllowed = Math.max(0, Number(cState.pricingSettings.newUserTrialMinutes ?? 5));
        const trialRemaining = Math.max(0, trialAllowed - trialUsed);
        aiTrialRemainingAtStartRef.current = trialRemaining;
        aiTrialInitialUsedRef.current = trialUsed;

        const resolvedInr =
          cState.currencyCode === 'USD'
            ? Math.max(1, Math.round(freshVoiceUsd / exRate))
            : freshVoiceInr;
        ratePerMinRef.current = resolvedInr;
        ratePerMinUsdRef.current = freshVoiceUsd;
        const aiMinRequired = trialRemaining > 0 ? 0 : resolvedInr * 5;

        const curBal = await getWalletBalance();
        if (!mounted.current || callEndedRef.current) return;
        setBalance(curBal);

        if (trialRemaining <= 0 && curBal < aiMinRequired) {
          // DO NOT connect: Stop all connection, speech, and timers; show professional low balance dialog
          setConnecting(false);
          setConnected(false);
          setIsWaitingAstrologer(false);
          setIsAiSpeaking(false);
          setLowBalanceVisible(true);
          return;
        }

        // Connect cleanly (using complimentary trial or sufficient wallet balance)
        setConnecting(false);
        setConnected(true);
        setIsWaitingAstrologer(false);

        // 2. Display greeting in transcript
        updateMessages([
          { text: initialGreeting, isSystem: false, isUser: false, time: fmt(0) }
        ]);

        // 3. Audio speech starts ONCE on connect (after stopping any lingering audio)
        const greetSpeechSeq = voiceToggleSeqRef.current;
        if (!hasSpokenGreetingRef.current && !callEndedRef.current && mounted.current && isFocusedRef.current) {
          hasSpokenGreetingRef.current = true;
          speakAstrologerText(initialGreeting, {
            astrologerName: astro.name,
            astrologerId: astroIdStr || undefined,
            gender: astroGenderRef.current,
            voiceId: astroVoiceIdRef.current,
            language: selectedLanguage,
            onStart: () => {
              if (!callEndedRef.current && mounted.current && isFocusedRef.current && greetSpeechSeq === voiceToggleSeqRef.current) {
                setIsAiSpeaking(true);
              }
            },
            onDone: () => {
              if (mounted.current && greetSpeechSeq === voiceToggleSeqRef.current) {
                setIsAiSpeaking(false);
              }
            },
            onError: () => {
              if (mounted.current && greetSpeechSeq === voiceToggleSeqRef.current) {
                setIsAiSpeaking(false);
              }
            },
          });
        }

        // 4. Honor Free Trial Minute 1 if eligible, else deduct Minute 1 from wallet
        if (trialRemaining > 0) {
          updateUserTrialMinutesUsed(userUid, trialUsed + 1).catch(() => { });
          totalChargedRef.current = 0;
          setTotalCharged(0);
          startSynchronizedCallTimer({ isAiCall: true });
          addSystem(`AI Consultation connected (Complimentary Free Trial: ${trialRemaining} free min available).`);
          addSystem(`Session: ${roomID}`);
        } else {
          const firstMin = await deductWalletBalance(
            resolvedInr,
            `1st Min: AI Consultation with ${astro.name}`,
            astro.name,
            undefined,
            { displayAmount: `-${formatPrice(resolvedInr, freshVoiceUsd)}` }
          );
          if (!mounted.current || callEndedRef.current) return;
          if (firstMin.success) {
            balanceRef.current = firstMin.newBalance;
            setBalance(firstMin.newBalance);
            const initCharged = Number(resolvedInr.toFixed(2));
            totalChargedRef.current = initCharged;
            setTotalCharged(initCharged);
            startSynchronizedCallTimer({ isAiCall: true });
            addSystem(`AI Consultation connected. First minute (${formatPrice(resolvedInr, freshVoiceUsd)}) billed.`);
            addSystem(`Session: ${roomID}`);
          } else if (firstMin.isDepleted) {
            stopAstrologerSpeech();
            setIsAiSpeaking(false);
            setLowBalanceVisible(true);
            return;
          }
        }
      })();

      return;
    }

    Promise.all([
      getWalletBalance(),
      useCurrencyStore.getState().refreshPricingSettings().catch(() => { }),
    ]).then(async ([curBal]) => {
      if (!mounted.current || callEndedRef.current || hasRedirectedRef.current) return;
      setBalance(curBal);

      const affordableMins = Math.floor(curBal / Math.max(1, ratePerMin));
      const bookedMins = Math.max(1, Math.min(requestedDurationMins, affordableMins));
      const requiredForSelection = ratePerMin * Math.max(5, requestedDurationMins);

      if (curBal < minRequired || curBal < requiredForSelection) {
        setConnecting(false);
        setLowBalanceVisible(true);
        return;
      }

      setBookedDurationMins(bookedMins);
      bookedDurationRef.current = bookedMins;

      // If this is a REAL HUMAN Astrologer:
      // Create live Firestore booking and wait for astrologer acceptance
      try {
        setConnectionStatusText(`Sending request to ${astro.name}...`);
        const activeProfile = useBirthProfileStore.getState().activeProfile;
        const customerName = activeProfile?.name?.trim() || authUser?.name?.trim() || 'Customer';
        const bookingRes = await createConsultationBooking({
          astrologerId: String((astro as any).id || (astro as any).uid || 'astrologer_live'),
          astrologerName: astro.name,
          customerId: authUser?.uid || 'anonymous_user',
          customerName,
          customerPhone: authUser?.phone || '',
          customerDob: activeProfile?.dob || (authUser as any)?.dob || '',
          customerTob: activeProfile?.time || (authUser as any)?.tob || '',
          customerPob: activeProfile?.place || (authUser as any)?.pob || '',
          customerGender: activeProfile?.gender || (authUser as any)?.gender || '',
          customerRelation: activeProfile?.type || 'Myself',
          type: isVideo ? 'video' : 'voice',
          price: ratePerMin,
          roomID,
          duration: bookedMins,
        });

        if (!mounted.current || callEndedRef.current || hasRedirectedRef.current) {
          if (bookingRes.success && bookingRes.consultationId) {
            cancelConsultationBooking(
              bookingRes.consultationId,
              'Customer exited before booking completed',
              roomID
            ).catch(() => { });
          }
          return;
        }

        if (!bookingRes.success || !bookingRes.consultationId) {
          showSnackBar(bookingRes.error || 'Failed to request consultation.', '#CF4444');
          scheduleRedirectToAstrologerProfile(1200);
          return;
        }

        const activeConsultId = bookingRes.consultationId;
        setConsultationId(activeConsultId);
        setIsWaitingAstrologer(true);
        setConnectionStatusText(`Waiting for ${astro.name} to accept...`);

        // Countdown timer: 60s
        let countdownSec = 60;
        timers.current.countdown = setInterval(() => {
          if (!mounted.current || callEndedRef.current || hasRedirectedRef.current) {
            if (timers.current.countdown) {
              clearInterval(timers.current.countdown);
              timers.current.countdown = undefined;
            }
            return;
          }
          countdownSec -= 1;
          setAcceptanceCountdown(countdownSec);
          if (countdownSec <= 0) {
            if (timers.current.countdown) {
              clearInterval(timers.current.countdown);
              timers.current.countdown = undefined;
            }
            if (timers.current.poll) {
              clearInterval(timers.current.poll);
              timers.current.poll = undefined;
            }
            cancelConsultationBooking(activeConsultId, 'Astrologer timeout (60s)', roomID).catch(() => { });
            showSnackBar(`${astro.name} is currently occupied with devotees. Please try again or select another astrologer.`, '#D97706');
            scheduleRedirectToAstrologerProfile(1500);
          }
        }, 1000);

        // Status Polling every 1.5s (guarded against overlapping async ticks)
        timers.current.poll = setInterval(async () => {
          if (pollInFlightRef.current || acceptedHandledRef.current || callEndedRef.current || !mounted.current) {
            return;
          }
          pollInFlightRef.current = true;
          try {
            const statusRes = await getConsultationStatus(activeConsultId);
            if (!mounted.current || callEndedRef.current || acceptedHandledRef.current) return;

            if (statusRes.status === 'active') {
              // Lock synchronously BEFORE any async calls so a second poll can never spawn duplicate timers!
              acceptedHandledRef.current = true;
              if (timers.current.countdown) {
                clearInterval(timers.current.countdown);
                timers.current.countdown = undefined;
              }
              if (timers.current.poll) {
                clearInterval(timers.current.poll);
                timers.current.poll = undefined;
              }

              const [useDirectRtc] = await Promise.all([
                shouldUseDirectWebRtc().catch(() => true),
                requestCallMediaPermissions(isVideo).catch(() => false),
              ]);
              if (!mounted.current || callEndedRef.current) return;
              setIsWaitingAstrologer(false);
              setConnecting(false);
              setUseWebRtcFallback(useDirectRtc);
              setConnected(true);

              if (statusRes.price && statusRes.price > 0) {
                ratePerMinRef.current = statusRes.price;
              }
              const activeRateNow = Math.max(1, Number(ratePerMinRef.current) || ratePerMin || 1);

              // Deduct 1st minute ONCE (via server start-call-billing; fall back to client wallet deduct only if server billing failed)
              let serverBilledFirstMin = false;
              try {
                const billRes = await startCallBilling(activeConsultId);
                serverBilledFirstMin = Boolean(billRes?.success);
              } catch { }

              if (serverBilledFirstMin) {
                const syncedBal = await getWalletBalance();
                notifyBalance(syncedBal);
                if (!mounted.current || callEndedRef.current) return;
                balanceRef.current = syncedBal;
                setBalance(syncedBal);
                const initCharged = Number(activeRateNow.toFixed(2));
                totalChargedRef.current = initCharged;
                setTotalCharged(initCharged);
                addSystem(`Astrologer accepted! ${bookedMins}-min call connected. First minute (${formatPrice(activeRateNow)}) billed.`);
                addSystem(`Room: ${roomID}`);
              } else {
                const firstMin = await deductWalletBalance(
                  activeRateNow,
                  `1st Min: ${isVideo ? 'Video' : 'Voice'} Call with ${astro.name}`,
                  astro.name,
                  activeConsultId,
                  { displayAmount: `-${formatPrice(activeRateNow)}` }
                );
                if (!mounted.current || callEndedRef.current) return;
                if (firstMin.success) {
                  balanceRef.current = firstMin.newBalance;
                  setBalance(firstMin.newBalance);
                  const initCharged = Number(activeRateNow.toFixed(2));
                  totalChargedRef.current = initCharged;
                  setTotalCharged(initCharged);
                  addSystem(`Astrologer accepted! ${bookedMins}-min call connected. First minute (${formatPrice(activeRateNow)}) billed.`);
                  addSystem(`Room: ${roomID}`);
                }
              }

              // Start single wall-clock synchronized call timer & per-minute billing (anchored to shared acceptedAt when available)
              const parsedAcceptedMs = statusRes.acceptedAt ? Date.parse(statusRes.acceptedAt) : NaN;
              const maxCallSecs = bookedMins * 60;
              startSynchronizedCallTimer({
                isAiCall: false,
                maxCallSecs,
                activeConsultId,
                initialStartMs: Number.isFinite(parsedAcceptedMs) ? parsedAcceptedMs : undefined,
              });

              // Monitor if astrologer ends call externally via consultations OR webrtc_rooms (guarded 1.2s sync + AppState)
              let endPollInFlight = false;
              const checkPeerTerminated = async () => {
                if (endPollInFlight || callEndedRef.current || !mounted.current) return;
                endPollInFlight = true;
                try {
                  const [liveStatus, roomStatus] = await Promise.all([
                    getConsultationStatus(activeConsultId),
                    getCallRoomStatus(roomID),
                  ]);
                  const consultEnded =
                    liveStatus.status === 'completed' ||
                    liveStatus.status === 'cancelled' ||
                    liveStatus.status === 'declined';
                  const roomEndedByPeer =
                    roomStatus.status === 'ended' && roomStatus.endedBy !== 'customer';

                  if (consultEnded || roomEndedByPeer) {
                    if (timers.current.poll) {
                      clearInterval(timers.current.poll);
                      timers.current.poll = undefined;
                    }
                    remoteEndCheckFnRef.current = null;
                    if (!callEndedRef.current) {
                      endCall({
                        byPeer: true,
                        peerRole: ((liveStatus.endedBy || roomStatus.endedBy) as any) || 'astrologer',
                        reasonText:
                          liveStatus.status === 'declined'
                            ? `${astro.name} is unavailable and declined the call.`
                            : `Call ended by ${astro.name}`,
                      });
                    }
                  }
                } finally {
                  endPollInFlight = false;
                }
              };
              remoteEndCheckFnRef.current = checkPeerTerminated;
              timers.current.poll = setInterval(checkPeerTerminated, 1200);
            } else if (statusRes.status === 'declined' || statusRes.status === 'cancelled') {
              acceptedHandledRef.current = true;
              if (timers.current.countdown) {
                clearInterval(timers.current.countdown);
                timers.current.countdown = undefined;
              }
              if (timers.current.poll) {
                clearInterval(timers.current.poll);
                timers.current.poll = undefined;
              }
              showSnackBar(`${astro.name} is unavailable right now. No amount has been deducted.`, '#D97706');
              scheduleRedirectToAstrologerProfile(1500);
            }
          } finally {
            pollInFlightRef.current = false;
          }
        }, 1500);
      } catch (err: any) {
        showSnackBar(err.message || 'Error connecting to astrologer', '#CF4444');
      }
    });

    return () => {
      const wasTerminated = callEndedRef.current;
      mounted.current = false;
      isFocusedRef.current = false;
      callEndedRef.current = true;
      if (!wasTerminated && !isAi) {
        if (connectedRef.current && consultationIdRef.current) {
          completeConsultationBooking(consultationIdRef.current, {
            endedBy: 'customer',
            roomID,
          }).catch(() => { });
        } else if (consultationIdRef.current && !acceptedHandledRef.current) {
          cancelConsultationBooking(consultationIdRef.current, 'Customer exited before acceptance', roomID).catch(() => { });
        } else if (roomID) {
          signalCallRoomEnded(roomID, 'customer').catch(() => { });
        }
      }
      setCallKeepAlive(false).catch(() => { });
      stopTimers();
      stopCallAudioImmediate();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuth]);

  // Clean Android Hardware Back press handling: Prompts confirmation instead of abruptly ending or disconnecting
  useEffect(() => {
    const onBackPress = () => {
      if (confirmEndCallVisible) {
        setConfirmEndCallVisible(false);
        return true;
      }
      if (hasRedirectedRef.current) {
        return true;
      }
      if (connectedRef.current && !ended && !callEndedRef.current) {
        setConfirmEndCallVisible(true);
        return true;
      }
      if (!isAi && isWaitingAstrologerRef.current && !acceptedHandledRef.current && !callEndedRef.current) {
        cancelCallBeforeAcceptance();
        return true;
      }
      redirectAfterCallToAstrologerProfile();
      return true;
    };
    const backSub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => {
      backSub.remove();
    };
  }, [connected, ended, confirmEndCallVisible]);

  const QUICK_VOICE_TOPICS = selectedLanguage === 'Telugu' ? [
    { label: '💼 ఉద్యోగం & కెరీర్', query: 'నా ఉద్యోగం మరియు కెరీర్ భవిష్యత్తు ఎలా ఉంది? ప్రమోషన్ ఎప్పుడు వస్తుంది?' },
    { label: '💍 వివాహ సమయం', query: 'నా జాతకంలో వివాహ యోగం ఎప్పుడు ఉంది? ఎలాంటి సంబంధం కుదురుతుంది?' },
    { label: '💰 ఆర్థిక వృద్ధి', query: 'నా ఆర్థిక పరిస్థితి ఎప్పుడు మెరుగుపడుతుంది? ధన లాభం ఎప్పుడు కలుగుతుంది?' },
    { label: '🪐 రాహు-కేతు పరిహారం', query: 'నా జాతకంలో రాహు కేతు లేదా శని దోషాలు ఉన్నాయా? నివారణ పరిహారాలు ఏమిటి?' },
    { label: '✨ అదృష్ట రత్నం', query: 'నా కుండలికి అత్యంత అనుకూలమైన అదృష్ట రత్నం మరియు రుద్రాక్ష ఏది?' },
    { label: '🙏 శాంతి పరిహారం', query: 'ప్రస్తుతం నా గ్రహ శాంతికి ఏ దేవతా పూజ లేదా హోమం చేయాలి?' },
  ] : selectedLanguage === 'Hindi' ? [
    { label: '💼 करियर व नौकरी', query: 'मेरे करियर और नौकरी में पदोन्नति का समय कब बनेगा?' },
    { label: '💍 विवाह योग', query: 'मेरी कुंडली में विवाह का शुभ योग कब बन रहा है?' },
    { label: '💰 धन व समृद्धि', query: 'आर्थिक स्थिति में सुधार और धन लाभ का योग कब है?' },
    { label: '🪐 ग्रह दोष शांति', query: 'क्या मेरी कुंडली में कोई ग्रह दोष है और उसका निवारण क्या है?' },
    { label: '✨ शुभ रत्न व रुद्राक्ष', query: 'मेरी जन्म कुंडली के अनुसार मेरे लिए सबसे शुभ रत्न और रुद्राक्ष कौन सा है?' },
    { label: '🙏 वैदिक उपाय', query: 'ग्रह शांति के लिए कौन सा सरल एवं सिद्ध उपाय करना चाहिए?' },
  ] : selectedLanguage === 'Tamil' ? [
    { label: '💼 வேலை & தொழில்', query: 'எனது தொழில் மற்றும் வேலை வாய்ப்புகள் எப்படி உள்ளன? பதவி உயர்வு எப்போது கிடைக்கும்?' },
    { label: '💍 திருமண நேரம்', query: 'எனது ஜாதகத்தில் திருமண யோகம் எப்போது கூடிவரும்?' },
    { label: '💰 பண வரவு & செல்வம்', query: 'எனது நிதி நிலைமை எப்போது சீராகும் மற்றும் பண வரவு எப்போது உண்டாகும்?' },
    { label: '🪐 ராகு-கேது பரிகாரம்', query: 'எனது ஜாதகத்தில் ஏழரை சனி அல்லது ராகு தோஷம் உள்ளதா? எளிய பரிகாரங்கள் என்ன?' },
    { label: '✨ அதிர்ஷ்ட ரத்தினம்', query: 'என் ராசி மற்றும் லக்னத்திற்கு உகந்த அதிர்ஷ்ட ரத்தினம் எது?' },
    { label: '🙏 பரிகார பூஜை', query: 'கிரக தோஷ சாந்திக்கு நான் என்ன தெய்வ வழிபாடு செய்ய வேண்டும்?' },
  ] : selectedLanguage === 'Kannada' ? [
    { label: '💼 ಉದ್ಯೋಗ & ವೃತ್ತಿ', query: 'ನನ್ನ ಉದ್ಯೋಗ ಮತ್ತು ವೃತ್ತಿ ಭವಿಷ್ಯ ಹೇಗಿದೆ? ಬಡ್ತಿ ಯಾವಾಗ ಸಿಗಬಹುದು?' },
    { label: '💍 ವಿವಾಹ ಯೋಗ', query: 'ನನ್ನ ಜಾತಕದಲ್ಲಿ ವಿವಾಹ ಯೋಗ ಯಾವಾಗ ಕೂಡಿಬರಲಿದೆ?' },
    { label: '💰 ಆರ್ಥಿಕ ಪ್ರಗತಿ', query: 'ನನ್ನ ಆರ್ಥಿಕ ಪರಿಸ್ಥಿತಿ ಯಾವಾಗ ಸುಧಾರಿಸಲಿದೆ ಮತ್ತು ಧನ ಲಾಭ ಯಾವಾಗ?' },
    { label: '🪐 ರಾಹು-ಕೇತು ಪರಿಹಾರ', query: 'ನನ್ನ ಜಾತಕದಲ್ಲಿ ರಾಹು ಕೇತು ಅಥವಾ ಶನಿ ದೋಷವಿದೆಯೇ? ಸರಳ ಪರಿಹಾರಗಳೇನು?' },
    { label: '✨ ಅದೃಷ್ಟ ರತ್ನ', query: 'ನನ್ನ ಕುಂಡಲಿಗೆ ಅತ್ಯಂತ ಸೂಕ್ತವಾದ ಅದೃಷ್ಟ ರತ್ನ ಮತ್ತು ರುದ್ರಾಕ್ಷಿ ಯಾವುದು?' },
    { label: '🙏 ಶಾಂತಿ ಪರಿಹಾರ', query: 'ಗ್ರಹ ಶಾಂತಿಗಾಗಿ ಯಾವ ದೇವರ ಆರಾಧನೆ ಅಥವಾ ಪೂಜೆ ಮಾಡಬೇಕು?' },
  ] : selectedLanguage === 'Malayalam' ? [
    { label: '💼 ജോലി & കരിയർ', query: 'എന്റെ കരിയറും ജോലിയും എങ്ങനെയുണ്ടാകും? പ്രമോഷൻ എപ്പോഴാണ് ലഭിക്കുക?' },
    { label: '💍 വിവാഹ സമയം', query: 'എന്റെ ജാതകത്തിൽ വിവാഹ സമയം എപ്പോഴാണ് അനുകൂലമാകുന്നത്?' },
    { label: '💰 സാമ്പത്തിക വളർച്ച', query: 'എന്റെ സാമ്പത്തിക സ്ഥിതി എപ്പോൾ മെച്ചപ്പെടും?' },
    { label: '🪐 ദോഷ പരിഹാരം', query: 'എന്റെ ജാതകത്തിൽ എന്തെങ്കിലും ഗ്രഹദോഷങ്ങൾ ഉണ്ടോ? എന്ത് പരിഹാരമാണ് വേണ്ടത്?' },
    { label: '✨ ഭാഗ്യ രത്നം', query: 'എന്റെ നക്ഷത്രത്തിനും ലഗ്നത്തിനും അനുയോജ്യമായ രത്നം ഏതാണ്?' },
    { label: '🙏 വൈദിക പൂജ', query: 'ഗ്രഹശാന്തിക്കായി ഞാൻ ഏത് ദേവതയെയാണ് ഭജിക്കേണ്ടത്?' },
  ] : [
    { label: '💼 Career & Job', query: 'What does my birth chart indicate regarding my career progression and financial stability?' },
    { label: '💍 Marriage Timing', query: 'When will the auspicious window for marriage or relationship harmony open in my chart?' },
    { label: '💰 Wealth & Finance', query: 'What are the upcoming planetary indicators for wealth accumulation and prosperity?' },
    { label: '🪐 Dosha Parihar', query: 'Are there any active planetary doshas affecting me, and what parihar is prescribed?' },
    { label: '✨ Lucky Gemstone', query: 'Which gemstone and rudraksha best align with my ascendant and moon sign?' },
    { label: '🙏 Vedic Remedies', query: 'Which daily mantra and deity sadhana is most potent for my current dasha?' },
  ];

  const sendMessage = async (customText?: string) => {
    if (callEndedRef.current) return;
    const text = (typeof customText === 'string' ? customText : '').trim();
    if (!text) return;

    // Strict deduplication guard: prevent same text being sent within 3 seconds
    const now = Date.now();
    if (
      lastSentTextRef.current.trim().toLowerCase() === text.trim().toLowerCase() &&
      now - lastSentTimestampRef.current < 3000
    ) {
      return;
    }
    if (isSendingMessageRef.current) return;
    isSendingMessageRef.current = true;
    lastSentTextRef.current = text;
    lastSentTimestampRef.current = now;

    Keyboard.dismiss();
    setIsChatInputFocused(false);
    setKeyboardHeight(0);
    // Stop any previous greeting or response voice cleanly before generating next answer so two voices never collide
    voiceToggleSeqRef.current += 1;
    stopAstrologerSpeech();
    setIsAiSpeaking(false);
    setSpeakingMsgIdx(null);
    updateMessages((m) => [...m, { text, isSystem: false, isUser: true, time: fmt(secondsRef.current) }]);
    setIsListening(false);
    scrollChat();

    const speechEpochAtSend = voiceToggleSeqRef.current;
    if (isAi) {
      // ChatGPT-style intelligent clarification for unclear or single-letter queries (e.g. "A", "Vee see", "Dizi ZZ")
      const clarification = analyzeQueryClarification(text, selectedLanguage, astro.name);
      if (clarification && clarification.needsClarification) {
        isSendingMessageRef.current = false;
        setIsAiAnalyzing(false);
        updateMessages((m) => [...m, { text: clarification.message, isSystem: false, isUser: false, time: fmt(secondsRef.current) }]);
        scrollChat();
        if (isSpeakerOn && !isMuted && !callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
          speakAstrologerText(clarification.message, {
            astrologerName: astro.name,
            astrologerId: astroIdStr || undefined,
            gender: astroGenderRef.current,
            voiceId: astroVoiceIdRef.current,
            language: selectedLanguage,
            onStart: () => {
              if (!callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
                setIsAiSpeaking(true);
              }
            },
            onDone: () => setIsAiSpeaking(false),
          });
        }
        return;
      }

      setIsAiAnalyzing(true);
      setAnalyzingTipText(
        selectedLanguage === 'Telugu'
          ? `🔮 మీ జన్మ కుండలి మరియు గ్రహ గోచారాలను విశ్లేషిస్తున్నారు...`
          : selectedLanguage === 'Hindi'
            ? `🔮 आपकी जन्म कुंडली और ग्रह गोचर का विश्लेषण हो रहा है...`
            : selectedLanguage === 'Tamil'
              ? `🔮 உங்கள் ஜாதகம் மற்றும் கிரக நிலைகள் ஆராயப்படுகின்றன...`
              : selectedLanguage === 'Kannada'
                ? `🔮 ನಿಮ್ಮ ಜನ್ಮ ಕುಂಡಲಿ ಮತ್ತು ಗ್ರಹ ಸಂಚಾರಗಳನ್ನು ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...`
                : selectedLanguage === 'Malayalam'
                  ? `🔮 നിങ്ങളുടെ ജാതകവും ഗ്രഹ നിലയും വിശകലനം ചെയ്യുന്നു...`
                  : `🔮 Analyzing your Janam Kundli & planetary transits...`
      );
      try {
        const latestActive = useBirthProfileStore.getState().activeProfile;
        const latestAuth = useAuthStore.getState().user;
        const rawDob = latestActive?.dob || latestAuth?.dob || '';
        const cleanDob = rawDob ? (formatDobToDDMMYYYY(rawDob) || rawDob) : '';
        const freshUserInfo = {
          name: latestActive?.name?.trim() || latestAuth?.name?.trim() || devoteeName,
          dob: cleanDob,
          tob: latestActive?.time || latestAuth?.tob || undefined,
          time: latestActive?.time || latestAuth?.tob || undefined,
          pob: latestActive?.place || latestAuth?.pob || undefined,
          place: latestActive?.place || latestAuth?.pob || undefined,
          gender: latestActive?.gender || latestAuth?.gender || 'Male',
          moonSign: latestActive?.moonSign || latestAuth?.moonSign || undefined,
          nakshatra: latestActive?.nakshatra || latestAuth?.nakshatra || undefined,
        };
        const historyPayload = messagesRef.current
          .filter((m) => !m.isSystem && m.text)
          .slice(-10)
          .map((m) => ({
            role: m.isUser ? ('user' as const) : ('assistant' as const),
            content: m.text,
          }));
        if (historyPayload.length === 0 || historyPayload[historyPayload.length - 1].content !== text) {
          historyPayload.push({ role: 'user', content: text });
        }

        const res = await sendLiveAIChatMessage({
          messages: historyPayload,
          language: selectedLanguage,
          astrologerId: String((astro as any).id || 'acharya-devavrat'),
          userInfo: freshUserInfo,
          userId: latestAuth?.uid || authUser?.uid,
        });
        if (callEndedRef.current || !mounted.current) return;
        if (res.reply) {
          setIsAiAnalyzing(false);
          updateMessages((m) => [...m, { text: res.reply, isSystem: false, isUser: false, time: fmt(secondsRef.current) }]);
          scrollChat();
          if (isSpeakerOn && !isMuted && !callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
            speakAstrologerText(res.reply, {
              astrologerName: astro.name,
              astrologerId: astroIdStr || undefined,
              gender: astroGenderRef.current,
              voiceId: astroVoiceIdRef.current,
              language: selectedLanguage,
              onStart: () => {
                if (!callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
                  setIsAiSpeaking(true);
                }
              },
              onDone: () => setIsAiSpeaking(false),
            });
          }
          return;
        }
      } catch { }
      finally {
        setIsAiAnalyzing(false);
        isSendingMessageRef.current = false;
      }
    } else {
      setTimeout(() => {
        isSendingMessageRef.current = false;
      }, 600);
    }

    if (fallbackReplyTimerRef.current) clearTimeout(fallbackReplyTimerRef.current);
    fallbackReplyTimerRef.current = setTimeout(() => {
      fallbackReplyTimerRef.current = null;
      setIsAiAnalyzing(false);
      if (!mounted.current || callEndedRef.current) return;
      const fallbackReply = selectedLanguage === 'Telugu'
        ? `మీ జన్మ కుండలిని పరిశీలించాను. గ్రహ గోచారాల ప్రభావం సానుకూలంగా ఉంది. నిత్యం ఇష్టదేవతా స్మరణ మరియు తూర్పు ముఖంగా దీపారాధన చేయండి.`
        : selectedLanguage === 'Hindi'
          ? `आपकी जन्म कुंडली के अनुसार देवगुरु बृहस्पति का गोचर शुभ है। प्रतिदिन सूर्य को अर्घ्य दें एवं वैदिक उपाय करें।`
          : selectedLanguage === 'Tamil'
            ? `உங்கள் ஜாதகத்தை கணித்ததில் கிரக நிலைகள் சுபமாக உள்ளன. தினமும் இஷ்ட தெய்வ வழிபாடு மற்றும் விளக்கேற்றி பிரார்த்தனை செய்யவும்.`
            : selectedLanguage === 'Kannada'
              ? `ನಿಮ್ಮ ಜನ್ಮ ಕುಂಡಲಿಯನ್ನು ಪರಿಶೀಲಿಸಿದ್ದೇನೆ. ಗ್ರಹ ಸಂಚಾರಗಳು ಅನುಕೂಲಕರವಾಗಿವೆ. ನಿತ್ಯವೂ ಇಷ್ಟ ದೇವತಾ ಪ್ರಾರ್ಥನೆ ಮತ್ತು ತುಳಸಿ ಪೂಜೆ ಮಾಡಿ.`
              : selectedLanguage === 'Malayalam'
                ? `നിങ്ങളുടെ ജാതകം പരിശോധിച്ചു. ഗ്രഹങ്ങളുടെ സ്വാധീനം അനുകൂലമാണ്. ദിവസവും ഇഷ്ടദേവതാ പ്രാർത്ഥന നടത്തുക.`
                : `Based on your birth chart, the planetary transits are supportive. Maintain mental peace and observe your daily remedies.`;
      updateMessages((m) => [...m, { text: fallbackReply, isSystem: false, isUser: false, time: fmt(secondsRef.current) }]);
      scrollChat();
      if (isAi && isSpeakerOn && !isMuted && !callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
        speakAstrologerText(fallbackReply, {
          astrologerName: astro.name,
          astrologerId: astroIdStr || undefined,
          gender: astroGenderRef.current,
          voiceId: astroVoiceIdRef.current,
          language: selectedLanguage,
          onStart: () => {
            if (!callEndedRef.current && isFocusedRef.current && speechEpochAtSend === voiceToggleSeqRef.current) {
              setIsAiSpeaking(true);
            }
          },
          onDone: () => setIsAiSpeaking(false),
        });
      }
    }, 1500);
  };

  const handleQuickTopicVoiceConsult = (query: string) => {
    sendMessage(query);
  };

  const startVoiceListening = () => {
    stopAstrologerSpeech();
    setIsAiSpeaking(false);
    setIsVoiceInputFocused(false);
    setIsListening(true);
    setVoiceModalVisible(true);
    setSpokenTranscript('');
    spokenTranscriptRef.current = '';
    setSpeechError(null);

    const langCode =
      selectedLanguage === 'Telugu'
        ? 'te-IN'
        : selectedLanguage === 'Hindi'
          ? 'hi-IN'
          : selectedLanguage === 'Tamil'
            ? 'ta-IN'
            : selectedLanguage === 'Kannada'
              ? 'kn-IN'
              : selectedLanguage === 'Malayalam'
                ? 'ml-IN'
                : 'en-IN';

    speechWebViewRef.current?.injectJavaScript(`if (window.startListening) { window.startListening("${langCode}"); } true;`);
  };

  const stopVoiceListeningAndSend = (textToSend?: string) => {
    if (holdEndTimerRef.current) {
      clearTimeout(holdEndTimerRef.current);
      holdEndTimerRef.current = null;
    }
    if (isVoiceSendingRef.current) return;
    isVoiceSendingRef.current = true;
    setTimeout(() => { isVoiceSendingRef.current = false; }, 800);

    Keyboard.dismiss();
    setIsVoiceInputFocused(false);
    speechWebViewRef.current?.injectJavaScript(`if (window.stopListening) { window.stopListening(); } true;`);
    setIsListening(false);
    setIsHoldingMic(false);
    setVoiceModalVisible(false);

    const query = (textToSend !== undefined ? textToSend : (spokenTranscriptRef.current || spokenTranscript)).trim();
    // Clear transcript immediately so it cannot be double-sent
    setSpokenTranscript('');
    spokenTranscriptRef.current = '';

    if (query.length > 0) {
      sendMessage(query);
    }
  };

  const cancelVoiceListening = () => {
    if (holdEndTimerRef.current) {
      clearTimeout(holdEndTimerRef.current);
      holdEndTimerRef.current = null;
    }
    Keyboard.dismiss();
    setIsVoiceInputFocused(false);
    speechWebViewRef.current?.injectJavaScript(`if (window.stopListening) { window.stopListening(); } true;`);
    setIsListening(false);
    setIsHoldingMic(false);
    setVoiceModalVisible(false);
    setSpokenTranscript('');
    spokenTranscriptRef.current = '';
    setSpeechError(null);
  };

  const handleHoldMicStart = () => {
    if (holdEndTimerRef.current) {
      clearTimeout(holdEndTimerRef.current);
      holdEndTimerRef.current = null;
    }
    isHoldPressRef.current = false;
    holdStartTimeRef.current = Date.now();
    if (!isListening) {
      startedViaPressInRef.current = true;
      setIsHoldingMic(true);
      startVoiceListening();
    }
  };

  const handleHoldMicEnd = () => {
    const elapsed = Date.now() - holdStartTimeRef.current;
    setIsHoldingMic(false);

    // If held for 400ms or longer, it was a hold-to-speak action (just like ChatGPT)
    if (elapsed >= 400) {
      isHoldPressRef.current = true;
      startedViaPressInRef.current = false;
      if (holdEndTimerRef.current) clearTimeout(holdEndTimerRef.current);
      holdEndTimerRef.current = setTimeout(() => {
        const text = (spokenTranscriptRef.current || spokenTranscript).trim();
        if (text.length > 0) {
          stopVoiceListeningAndSend(text);
        }
      }, 350);
    }
  };

  const handleMicToggle = () => {
    // Suppress if this release immediately followed starting from onPressIn or hold-to-speak
    if (isHoldPressRef.current) {
      isHoldPressRef.current = false;
      return;
    }
    if (startedViaPressInRef.current) {
      startedViaPressInRef.current = false;
      return;
    }
    if (isListening) {
      stopVoiceListeningAndSend();
    } else {
      startVoiceListening();
    }
  };

  /* animations */
  const pulse = useSharedValue(0.95);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1.05, { duration: 1500, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const conn = useController({ duration: 800, repeat: true, autoStart: true });
  const cv = conn.value;

  const handleReviewSubmit = async () => {
    setIsSubmittingReview(true);
    try {
      await submitConsultationReview({
        astrologerId: String((astro as any).id || 'swami-shankarananda'),
        astrologerName: astro.name,
        customerId: authUser?.uid || undefined,
        customerName: isAuth && devoteeName && devoteeName !== 'Guest' ? devoteeName : undefined,
        rating: reviewRating,
        reviewText: reviewComment.trim() || 'Very accurate reading and compassionate Vedic guidance.',
        tags: selectedTags,
        serviceType: isVideo ? 'Video Call' : 'Voice Call',
      });
      setReviewSubmitted(true);
      showSnackBar('Review submitted! Returning to Astrologer profile...', '#075E54');
      reviewRedirectTimerRef.current = setTimeout(() => {
        redirectAfterCallToAstrologerProfile();
      }, 750);
    } catch {
      setReviewSubmitted(true);
      showSnackBar('Review saved! Returning to Astrologer profile...', '#075E54');
      reviewRedirectTimerRef.current = setTimeout(() => {
        redirectAfterCallToAstrologerProfile();
      }, 750);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const devoteeName = isAuth ? (activeProfile?.name?.trim() || authUser?.name?.trim() || 'Devotee') : 'Guest';
  const devoteeNameRef = useRef(devoteeName);
  devoteeNameRef.current = devoteeName;

  useEffect(() => {
    const keepActive = !isAi && connected && !ended && !callEndedRef.current;
    setCallKeepAlive(keepActive).catch(() => { });
    return () => {
      setCallKeepAlive(false).catch(() => { });
    };
  }, [isAi, connected, ended]);

  // Isolated Customer Outgoing Ringback + Call-Lifted Cue (does not touch call state, timers, or WebRTC)
  const wasWaitingForRingSoundRef = useRef(false);
  useEffect(() => {
    if (isAi || Platform.OS === 'web') return;
    const shouldPlayRingback = isWaitingAstrologer && !connected && !ended && !callEndedRef.current;
    if (shouldPlayRingback) {
      wasWaitingForRingSoundRef.current = true;
      startOutgoingRingback().catch(() => { });
      return () => {
        stopCallSounds().catch(() => { });
      };
    }
    stopCallSounds().catch(() => { });
    if (connected && !ended && !callEndedRef.current && wasWaitingForRingSoundRef.current) {
      wasWaitingForRingSoundRef.current = false;
      playCallConnectedCue().catch(() => { });
    } else if (ended || callEndedRef.current) {
      wasWaitingForRingSoundRef.current = false;
    }
  }, [isAi, isWaitingAstrologer, connected, ended]);

  const callWebViewSource = useMemo(() => {
    if (useWebRtcFallback) {
      return {
        html: buildWebRtcCallHtml({
          roomID,
          role: 'customer',
          userName: devoteeNameRef.current || 'Devotee',
          isVideo,
        }),
        baseUrl: LIVE_BASE_URL,
      };
    }
    return {
      uri: `${LIVE_BASE_URL}/call/${encodeURIComponent(
        roomID
      )}?embed=1&role=customer&uid=${encodeURIComponent(
        authUser?.uid || 'cust'
      )}&name=${encodeURIComponent(devoteeNameRef.current || 'Devotee')}&type=${isVideo ? 'video' : 'call'
        }&duration=${bookedDurationMins}&nativeBilling=1`,
    };
  }, [roomID, useWebRtcFallback, isVideo, authUser?.uid, bookedDurationMins]);
  const devoteeDob = formatDobToDDMMYYYY(chartData?.dob || activeProfile?.dob || authUser?.dob) || '15/10/1995';
  const devoteeTob = chartData?.tob || activeProfile?.time || authUser?.tob || '12:00 PM';
  const devoteePob = chartData?.pob || activeProfile?.place || authUser?.pob || 'New Delhi, India';
  const devoteeRashi = chartData?.moonSign || activeProfile?.moonSign || activeProfile?.zodiac || authUser?.moonSign || authUser?.zodiac || 'Cancer';
  const devoteeNakshatra = chartData?.nakshatra || activeProfile?.nakshatra || authUser?.nakshatra || 'Punarvasu';
  const devoteeNakshatraPada = chartData?.nakshatraPada || 1;
  const devoteeLagna = chartData?.ascendant?.sign || 'Scorpio';

  const activePlanets = chartData?.planets && chartData.planets.length > 0
    ? chartData.planets.map((p) => ({
      name: p.name,
      symbol: p.symbol || p.name.substring(0, 2),
      sign: p.sign,
      house: p.house,
      degree: p.degree,
      color: p.name === 'Sun' ? '#FFB347' : p.name === 'Moon' ? '#E0E0E0' : p.name === 'Mars' ? '#FF6B6B' : p.name === 'Mercury' ? '#90EE90' : p.name === 'Jupiter' ? '#FFD700' : p.name === 'Venus' ? '#FFB6C1' : p.name === 'Saturn' ? '#9370DB' : '#CD853F',
    }))
    : DEFAULT_KUNDLI_PLANETS;

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  const handleToggleSpeakTranscript = useCallback(
    async (m: Msg, msgIdx: number, isMsgSpeaking: boolean) => {
      if (callEndedRef.current) return;
      const seq = ++voiceToggleSeqRef.current;
      if (isMsgSpeaking) {
        await stopAstrologerSpeech();
        if (mounted.current && seq === voiceToggleSeqRef.current) {
          setIsAiSpeaking(false);
          setSpeakingMsgIdx(null);
        }
        return;
      }
      await stopAstrologerSpeech();
      if (!mounted.current || !isFocusedRef.current || seq !== voiceToggleSeqRef.current || callEndedRef.current) return;
      setSpeakingMsgIdx(msgIdx);
      speakAstrologerText(m.text, {
        astrologerName: astro.name,
        astrologerId: astroIdStr || undefined,
        gender: astroGenderRef.current,
        voiceId: astroVoiceIdRef.current,
        language: selectedLanguage,
        onStart: () => {
          if (!callEndedRef.current && mounted.current && isFocusedRef.current && seq === voiceToggleSeqRef.current) {
            setIsAiSpeaking(true);
            setSpeakingMsgIdx(msgIdx);
          }
        },
        onDone: () => {
          if (mounted.current && seq === voiceToggleSeqRef.current) {
            setIsAiSpeaking(false);
            setSpeakingMsgIdx(null);
          }
        },
        onError: () => {
          if (mounted.current && seq === voiceToggleSeqRef.current) {
            setIsAiSpeaking(false);
            setSpeakingMsgIdx(null);
          }
        },
      });
    },
    [astro.name, astroIdStr, selectedLanguage]
  );

  const handleComposerSendStable = useCallback((t: string) => {
    sendMessageRef.current(t);
  }, []);

  const handleComposerFocusScrollStable = useCallback(() => {
    setIsChatInputFocused(true);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
  }, []);

  const handleComposerKbGoneStable = useCallback(() => {
    setIsChatInputFocused(false);
    setIsKbShown(false);
    setKeyboardHeight(0);
  }, []);

  return (
    <View
      style={{ flex: 1, backgroundColor: '#080D1A' }}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        setRootHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
        if (h > maxRootHeightRef.current) {
          maxRootHeightRef.current = h;
        }
      }}
      testID="consultation.screen"
    >
      {/* Sacred Vedic Cosmic Background */}
      <LinearGradient
        colors={['#080D1A', '#0D1527', '#111A30']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />

      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1, paddingBottom: androidBottomPad }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Top Bar: Astrologer Info, Live Timer, Wallet Balance */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 8,
              paddingVertical: 6,
              backgroundColor: 'rgba(13, 21, 39, 0.95)',
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(201, 168, 76, 0.3)',
            }}
          >
            {/* Top Back Navigation Button */}
            <Pressable
              onPress={() => {
                if (connectedRef.current && !ended && !callEndedRef.current) {
                  setConfirmEndCallVisible(true);
                } else if (!isAi && isWaitingAstrologerRef.current && !acceptedHandledRef.current && !callEndedRef.current) {
                  cancelCallBeforeAcceptance();
                } else {
                  redirectAfterCallToAstrologerProfile();
                }
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                borderWidth: 1,
                borderColor: 'rgba(201, 168, 76, 0.3)',
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 5,
              }}
            >
              <AppIcon name="arrow_back" size={16} color="#FFD700" />
            </Pressable>

            {/* Astrologer Avatar & Name */}
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0, marginRight: 5 }}>
              <Avatar uri={astro.imageUrl} size={32} border={1.5} />
              <View style={{ marginLeft: 6, flex: 1, minWidth: 0, justifyContent: 'center' }}>
                <Text
                  numberOfLines={2}
                  ellipsizeMode="tail"
                  style={{ color: '#FFFFFF', fontSize: 12, lineHeight: 15, fontWeight: '700' }}
                >
                  {astro.name}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: connected ? '#3DCB7A' : (ended || callEndedRef.current ? '#EF4444' : (connecting ? '#FFD700' : '#94A3B8')),
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={{
                      marginLeft: 3.5,
                      color: connected ? '#3DCB7A' : (ended || callEndedRef.current ? '#EF4444' : (connecting ? '#FFD700' : '#94A3B8')),
                      fontSize: 9.5,
                      fontWeight: '600',
                    }}
                  >
                    {connected
                      ? (isVideo ? (cms.controlLabels?.video || 'Video') : (cms.uiLabels?.liveBadge || 'Live'))
                      : (ended || callEndedRef.current ? 'Ended' : (connecting ? 'Connecting...' : 'Ready'))}
                  </Text>
                </View>
              </View>
            </View>

            {/* Right Status Actions: Language, Live Timer, Wallet Balance */}
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: 3.5 }}>
              {/* Language Selection Button */}
              <Pressable
                onPress={() => {
                  languageModalGuardTsRef.current = Date.now();
                  setLanguageModalVisible(true);
                }}
                hitSlop={10}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 10,
                  backgroundColor: 'rgba(201, 168, 76, 0.2)',
                  borderWidth: 1,
                  borderColor: '#C9A84C',
                }}
              >
                <AppIcon name="language" color="#FFD700" size={11} />
                <Text style={{ marginLeft: 2, color: '#FFD700', fontSize: 10, fontWeight: '800' }}>
                  {selectedLanguage.substring(0, 3).toUpperCase()}
                </Text>
              </Pressable>

              {/* Timer Pill */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 5.5,
                  paddingVertical: 3.5,
                  borderRadius: 10,
                  backgroundColor: 'rgba(0,0,0,0.5)',
                  borderWidth: 1,
                  borderColor: 'rgba(201,168,76,0.4)',
                }}
              >
                <AppIcon name="timer_outlined" color="#FFD700" size={11} />
                <Text testID="consultation.timer" style={{ marginLeft: 2.5, color: '#FFD700', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2 }}>
                  {ended || endedSummary
                    ? fmt(endedSummary ? endedSummary.durationSec : seconds)
                    : !isAi
                      ? fmt(Math.max(0, bookedDurationMins * 60 - seconds))
                      : fmt(seconds)}
                </Text>
              </View>

              {/* Wallet Balance Pill */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 5.5,
                  paddingVertical: 3.5,
                  borderRadius: 10,
                  backgroundColor: 'rgba(0,0,0,0.5)',
                  borderWidth: 1,
                  borderColor: !walletLoading && balance < 50 ? 'rgba(239,68,68,0.6)' : 'rgba(201,168,76,0.4)',
                }}
              >
                <AppIcon name="account_balance_wallet_outlined" color={!walletLoading && balance < 50 ? '#EF4444' : '#FFD700'} size={11} />
                <Text testID="consultation.balance" style={{ marginLeft: 2.5, color: !walletLoading && balance < 50 ? '#EF4444' : '#FFD700', fontSize: 10.5, fontWeight: '800' }}>
                  {walletLoading ? 'Loading...' : formatPrice(balance)}
                </Text>
              </View>

              {/* Native Force-End Pill for Human Calls so user can always end cleanly even if WebView is still connecting */}
              {!isAi && connected && !ended && !callEndedRef.current ? (
                <Pressable
                  testID="consultation.headerEnd"
                  onPress={() => setConfirmEndCallVisible(true)}
                  hitSlop={6}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 7,
                    paddingVertical: 3.5,
                    borderRadius: 10,
                    backgroundColor: '#EF4444',
                  }}
                >
                  <AppIcon name="call_end_rounded" color="#FFFFFF" size={11} />
                  <Text style={{ marginLeft: 3, color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                    {cms.controlLabels?.endCall || 'End'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Segmented Switch: Devotee Kundli Chart vs Astrologer Voice Stream (hidden during chat keypad for full vertical room) */}
          {!isChatKeypadOpen && (
            <View
              style={{
                flexDirection: 'row',
                marginHorizontal: 16,
                marginTop: 12,
                marginBottom: 4,
                padding: 3,
                borderRadius: 14,
                backgroundColor: 'rgba(13, 21, 39, 0.9)',
                borderWidth: 1,
                borderColor: 'rgba(201, 168, 76, 0.3)',
              }}
            >
              {/* 1. Voice Stream Tab (First Step / Active by Default) */}
              <Pressable
                onPress={() => setCallTab('stream')}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 7,
                  borderRadius: 11,
                  backgroundColor: callTab === 'stream' ? '#C9A84C' : 'transparent',
                }}
              >
                <AppIcon name="headset_mic_rounded" size={13} color={callTab === 'stream' ? '#0A0E1A' : '#94A3B8'} style={{ marginRight: 5 }} />
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: callTab === 'stream' ? '#0A0E1A' : '#94A3B8' }}>
                  {cms.tabs?.stream || 'Voice Stream'}
                </Text>
              </Pressable>

              {/* 2. Birth Chart (Kundli) Tab */}
              <Pressable
                onPress={() => {
                  if (languageModalVisible || Date.now() - languageModalGuardTsRef.current < 400) return;
                  setCallTab('chart');
                  setChatOpen(false);
                }}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 7,
                  borderRadius: 11,
                  backgroundColor: callTab === 'chart' ? '#C9A84C' : 'transparent',
                }}
              >
                <AppIcon name="auto_awesome" size={13} color={callTab === 'chart' ? '#0A0E1A' : '#94A3B8'} style={{ marginRight: 5 }} />
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: callTab === 'chart' ? '#0A0E1A' : '#94A3B8' }}>
                  {cms.tabs?.chart || 'Birth Chart (Kundli)'}
                </Text>
              </Pressable>
            </View>
          )}

          {/* Middle Main View: Kundli Chart OR Astrologer Stream */}
          <View style={{ flex: 1, justifyContent: 'center' }}>
            {connecting && !connected && !ended && !callEndedRef.current && (
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
                <View
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 36,
                    backgroundColor: 'rgba(201, 168, 76, 0.15)',
                    borderWidth: 1.5,
                    borderColor: '#C9A84C',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16,
                  }}
                >
                  <AppIcon name="phone_in_talk" size={32} color="#FFD700" />
                </View>
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center' }}>
                  Connecting to {astro.name}...
                </Text>
                <Text style={{ color: '#CBD5E1', fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 18 }}>
                  Establishing secure Vedic consultation session & computing Janam Kundli
                </Text>
              </View>
            )}

            {(!connecting || connected || ended || callEndedRef.current) && (
              <>
                {!isAi && connected && !ended && !callEndedRef.current && Platform.OS !== 'web' && Boolean(roomID) && (
                  <View
                    style={
                      callTab === 'stream'
                        ? { flex: 1, overflow: 'hidden', zIndex: 2 }
                        : {
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          opacity: 0.01,
                          zIndex: 0,
                          overflow: 'hidden',
                        }
                    }
                    pointerEvents={callTab === 'stream' ? 'auto' : 'none'}
                  >
                    <WebView
                      ref={callWebViewRef}
                      key={`${roomID}_${useWebRtcFallback ? 'rtc' : 'zego'}`}
                      source={callWebViewSource}
                      style={{ flex: 1, backgroundColor: '#050811' }}
                      originWhitelist={['*']}
                      javaScriptEnabled
                      domStorageEnabled
                      androidLayerType="hardware"
                      allowsInlineMediaPlayback
                      allowsAirPlayForMediaPlayback
                      mediaPlaybackRequiresUserAction={false}
                      mediaCapturePermissionGrantType="grant"
                      onPermissionRequest={(request: any) => {
                        try {
                          request.grant(request.resources);
                        } catch { }
                      }}
                      injectedJavaScript={useWebRtcFallback ? undefined : ZEGO_ERROR_DETECTOR_JS}
                      onMessage={(ev: WebViewMessageEvent) => {
                        try {
                          const data = JSON.parse(ev.nativeEvent.data);
                          if (data?.type === 'ZEGO_LOGIN_FAILED' && !useWebRtcFallback) {
                            setUseWebRtcFallback(true);
                          } else if (data?.type === 'PEER_ENDED' && !callEndedRef.current) {
                            endCall({
                              byPeer: true,
                              peerRole: data?.endedBy || 'astrologer',
                              reasonText: `Call ended by ${astro.name}`,
                            });
                          } else if (data?.type === 'CALL_ENDED' && !callEndedRef.current) {
                            endCall();
                          }
                        } catch { }
                      }}
                    />
                  </View>
                )}

                {callTab === 'chart' ? (
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    style={{ flex: 1, zIndex: 2, backgroundColor: '#080D1A' }}
                    contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 32 }}
                  >
                    {/* Devotee Birth Details Header Card */}
                    <View
                      style={{
                        width: '100%',
                        maxWidth: 420,
                        alignSelf: 'center',
                        paddingHorizontal: 15,
                        paddingVertical: 14,
                        borderRadius: 18,
                        backgroundColor: 'rgba(17, 26, 48, 0.95)',
                        borderWidth: 1.5,
                        borderColor: '#C9A84C',
                        shadowColor: '#C9A84C',
                        shadowOpacity: 0.2,
                        shadowRadius: 8,
                        elevation: 4,
                        marginBottom: 14,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800', flex: 1 }}>
                          👤 {devoteeName}
                        </Text>
                        <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(201, 168, 76, 0.25)', borderWidth: 1, borderColor: '#C9A84C', flexDirection: 'row', alignItems: 'center' }}>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>Lagna</Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>{': '}</Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>{devoteeLagna}</Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 10 }}>
                        <Text style={{ color: '#F8FAFC', fontSize: 11.5, fontWeight: '600' }}>
                          📅 {devoteeDob} • ⏰ {devoteeTob}
                        </Text>
                        <Text numberOfLines={1} style={{ color: '#CBD5E1', fontSize: 11.5, fontWeight: '500', flexShrink: 1 }}>
                          📍 {devoteePob}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 7 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 0.8, borderColor: 'rgba(201, 168, 76, 0.35)' }}>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>♈ </Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>Rashi</Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{devoteeRashi}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 0.8, borderColor: 'rgba(201, 168, 76, 0.35)' }}>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>🌟 </Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>Nakshatra</Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{devoteeNakshatra}</Text>
                          <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>{' ('}</Text>
                          <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>Pada</Text>
                          <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>{` ${devoteeNakshatraPada})`}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(201, 168, 76, 0.16)', borderWidth: 0.8, borderColor: 'rgba(201, 168, 76, 0.45)' }}>
                          <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>⏳ </Text>
                          <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>Dasha</Text>
                          <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{chartData?.dasha?.currentMahadasha || 'Jupiter'}</Text>
                          <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>{' / '}</Text>
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{chartData?.dasha?.currentAntardasha || 'Saturn'}</Text>
                        </View>
                      </View>
                    </View>

                    {/* Fully Dynamic Vedic Kundli Chart */}
                    <VedicKundliChart
                      chartData={chartData}
                      devoteeName={devoteeName}
                      dob={devoteeDob}
                      tob={devoteeTob}
                      pob={devoteePob}
                      ascendantSign={devoteeLagna}
                      moonSign={devoteeRashi}
                      nakshatra={devoteeNakshatra}
                      nakshatraPada={devoteeNakshatraPada}
                      planets={activePlanets}
                      chartStyle={inCallChartFormat === 'north' ? 'north-indian' : 'south-indian'}
                      onChartStyleChange={(s) => setInCallChartFormat(s === 'north-indian' ? 'north' : 'south')}
                      showFormatSwitcher={true}
                      showPlanetaryList={true}
                      compact={false}
                    />

                    {chartData?.doshas ? (
                      <View
                        style={{
                          width: '100%',
                          maxWidth: 420,
                          alignSelf: 'center',
                          marginTop: 14,
                          padding: 14,
                          borderRadius: 16,
                          backgroundColor: 'rgba(17, 26, 48, 0.94)',
                          borderWidth: 1,
                          borderColor: 'rgba(201, 168, 76, 0.35)',
                          gap: 8,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <AppIcon name="verified_user" size={14} color="#FFD700" />
                          <Text style={{ color: '#FDE68A', fontSize: 12.5, fontWeight: '800' }}>
                            Dosha &amp; Transit Check
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.08)', gap: 10 }}>
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Manglik</Text>
                          <Text style={{ color: chartData.doshas.isManglik ? '#F59E0B' : '#34D399', fontSize: 11.5, fontWeight: '700', textAlign: 'right' }}>
                            {chartData.doshas.isManglik ? 'Yes' : (chartData.doshas.manglikSeverity || 'No')}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.08)', gap: 10 }}>
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Kaal Sarp</Text>
                          <Text style={{ color: chartData.doshas.kaalSarpPresent ? '#F59E0B' : '#34D399', fontSize: 11.5, fontWeight: '700', textAlign: 'right' }}>
                            {chartData.doshas.kaalSarpPresent ? 'Present' : 'Absent'}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.08)', gap: 10 }}>
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Sade Sati</Text>
                          <Text style={{ color: '#CBD5E1', fontSize: 11.5, fontWeight: '600', flex: 1, textAlign: 'right' }}>
                            {chartData.doshas.sadeSatiStatus || 'Evaluated'}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                  </ScrollView>
                ) : !isAi ? (
                  !connected || ended || callEndedRef.current || Platform.OS === 'web' || !roomID ? (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
                      <Avatar uri={astro.imageUrl} size={92} border={2.5} />
                      <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' }}>
                        {astro.name}
                      </Text>
                      <Text style={{ color: ended || callEndedRef.current ? '#FCA5A5' : '#FFD700', fontSize: 13, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>
                        {ended || callEndedRef.current
                          ? (callEndedReason || 'Consultation Session Ended')
                          : `${isVideo ? 'Video' : 'Voice'} Consultation • Room ${roomID}`}
                      </Text>
                      {(ended || callEndedRef.current) ? (
                        <Pressable
                          onPress={redirectAfterCallToAstrologerProfile}
                          style={{
                            marginTop: 18,
                            paddingHorizontal: 22,
                            paddingVertical: 11,
                            borderRadius: 12,
                            backgroundColor: '#C9A84C',
                          }}
                        >
                          <Text style={{ color: '#0A0E1A', fontSize: 13.5, fontWeight: '800' }}>
                            {isAi ? 'Back to Astrologers' : 'Back to Astrologer Profile'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null
                ) : (
                  /* Native In-App AI Astrologer Voice & Text Consultation View */
                  <View style={{ flex: 1, paddingHorizontal: 14 }}>
                    {/* Astrologer Avatar & Speaking Wave Animation (Collapsed to compact bar during chat keypad) */}
                    {!isChatKeypadOpen ? (
                      <View style={{ alignItems: 'center', marginTop: 2, marginBottom: 8 }}>
                        <Animated.View style={[{ width: 104, height: 104, alignItems: 'center', justifyContent: 'center' }, isAiSpeaking ? pulseStyle : {}]}>
                          <View
                            style={{
                              position: 'absolute',
                              width: 98,
                              height: 98,
                              borderRadius: 49,
                              backgroundColor: isAiSpeaking ? 'rgba(201, 168, 76, 0.28)' : 'rgba(201, 168, 76, 0.12)',
                              borderWidth: 1.5,
                              borderColor: isAiSpeaking ? '#FFD700' : 'rgba(201, 168, 76, 0.4)',
                            }}
                          />
                          <Pressable onPress={handleMicToggle} style={{ alignItems: 'center' }}>
                            <Avatar uri={astro.imageUrl} size={82} border={2.5} />
                          </Pressable>
                        </Animated.View>

                        <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 4 }}>
                          {astro.name}
                        </Text>

                        <Pressable
                          onPressIn={handleHoldMicStart}
                          onPressOut={handleHoldMicEnd}
                          onPress={handleMicToggle}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginTop: 4,
                            paddingHorizontal: 12,
                            paddingVertical: 4.5,
                            borderRadius: 16,
                            backgroundColor: isHoldingMic ? 'rgba(16, 185, 129, 0.3)' : 'rgba(201, 168, 76, 0.2)',
                            borderWidth: 1,
                            borderColor: isHoldingMic ? '#10B981' : '#C9A84C',
                          }}
                        >
                          <AppIcon name={isHoldingMic ? 'graphic_eq' : 'mic_rounded'} size={13} color={isHoldingMic ? '#34D399' : '#FFD700'} style={{ marginRight: 5 }} />
                          <Text style={{ color: isHoldingMic ? '#34D399' : '#FFD700', fontSize: 11, fontWeight: '800' }}>
                            {isHoldingMic
                              ? (selectedLanguage === 'Telugu' ? 'విడువగానే పంపబడుతుంది (Release to Send)' : selectedLanguage === 'Hindi' ? 'छोड़ें - पूछें' : 'Release to Send')
                              : isAiSpeaking
                                ? `🔊 ${astro.name} is speaking...`
                                : selectedLanguage === 'Telugu'
                                  ? 'పట్టుకుని మాట్లాడండి (Hold to Speak)'
                                  : selectedLanguage === 'Hindi'
                                    ? 'दबाकर बोलें (Hold to Speak)'
                                    : 'Hold to speak with astrologer'}
                          </Text>
                        </Pressable>

                        {/* Animated Equalizer Wave Bars */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4, gap: 3 }}>
                          {[0.3, 0.6, 0.9, 1.0, 0.8, 0.5, 0.7, 0.4].map((scale, i) => (
                            <View
                              key={i}
                              style={{
                                width: 3.5,
                                height: isAiSpeaking ? Math.max(4, 16 * scale) : 4,
                                borderRadius: 2,
                                backgroundColor: isAiSpeaking ? '#FFD700' : 'rgba(255, 255, 255, 0.25)',
                              }}
                            />
                          ))}
                        </View>
                      </View>
                    ) : (
                      /* Sleek compact header when typing so transcript gets full space */
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingVertical: 6,
                          paddingHorizontal: 10,
                          marginBottom: 6,
                          borderRadius: 14,
                          backgroundColor: 'rgba(13, 21, 39, 0.88)',
                          borderWidth: 1,
                          borderColor: 'rgba(201, 168, 76, 0.3)',
                          overflow: 'hidden',
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, marginRight: 10 }}>
                          <Avatar uri={astro.imageUrl} size={28} border={1.5} />
                          <View style={{ marginLeft: 8, flex: 1, minWidth: 0 }}>
                            <Text
                              style={{ color: '#FFFFFF', fontSize: 13, lineHeight: 17, fontWeight: '800' }}
                              numberOfLines={2}
                              ellipsizeMode="tail"
                            >
                              {astro.name}
                            </Text>
                            {isAiSpeaking && (
                              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
                                <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#FFD700', marginRight: 4 }} />
                                <Text style={{ color: '#FFD700', fontSize: 10, fontWeight: '700' }} numberOfLines={1}>
                                  {selectedLanguage === 'Telugu' ? 'మాట్లాడుతున్నారు...' : selectedLanguage === 'Hindi' ? 'बोल रहे हैं...' : 'Speaking...'}
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>
                        <Pressable
                          onPress={() => {
                            Keyboard.dismiss();
                            setIsChatInputFocused(false);
                          }}
                          style={{
                            flexShrink: 0,
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 14,
                            backgroundColor: 'rgba(201, 168, 76, 0.18)',
                            borderWidth: 1,
                            borderColor: 'rgba(201, 168, 76, 0.45)',
                          }}
                        >
                          <AppIcon name="keyboard_hide_rounded" size={14} color="#FFD700" />
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>
                            {selectedLanguage === 'Telugu' ? 'కీప్యాడ్ దాచు' : selectedLanguage === 'Hindi' ? 'कीबोर्ड छिपाएं' : 'Hide Keypad'}
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {/* Native Live Transcript Card */}
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 18,
                        backgroundColor: 'rgba(13, 21, 39, 0.96)',
                        borderWidth: 1.2,
                        borderColor: 'rgba(201, 168, 76, 0.4)',
                        padding: 10,
                        marginBottom: isChatKeypadOpen ? 4 : 8,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, paddingBottom: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(201, 168, 76, 0.2)' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <AppIcon name="record_voice_over_rounded" size={14} color="#FFD700" style={{ marginRight: 5 }} />
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 }}>
                            LIVE TRANSCRIPT ({selectedLanguage.toUpperCase()})
                          </Text>
                        </View>
                        <Text style={{ color: '#94A3B8', fontSize: 10, fontWeight: '600' }}>
                          {messages.filter((m) => !m.isSystem).length} exchanges
                        </Text>
                      </View>

                      <FlatList
                        ref={listRef}
                        data={visibleTranscriptMessages}
                        extraData={speakingMsgIdx}
                        keyExtractor={(m, i) => `t_${i}_${m.time}`}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingVertical: 4, flexGrow: 1 }}
                        initialNumToRender={12}
                        maxToRenderPerBatch={8}
                        windowSize={9}
                        updateCellsBatchingPeriod={30}
                        removeClippedSubviews={Platform.OS === 'android'}
                        ListEmptyComponent={
                          <View style={{ padding: 10, borderRadius: 12, backgroundColor: 'rgba(201, 168, 76, 0.12)', borderWidth: 1, borderColor: 'rgba(201, 168, 76, 0.25)' }}>
                            <Text style={{ color: '#FFD700', fontSize: 10.5, fontWeight: '700', marginBottom: 2 }}>
                              {astro.name} • {fmt(seconds)}
                            </Text>
                            <Text style={{ color: '#F8FAFC', fontSize: 11.5, lineHeight: 16 }}>
                              {selectedLanguage === 'Telugu'
                                ? `నమస్కారం! నేను మీ జ్యోతిష నిపుణుడు ${astroDisplayName}. మీ కుండలి పరిశీలించడానికి సిద్ధంగా ఉన్నాను. మీ ఉద్యోగం, వివాహం, ఆర్థికం లేదా గ్రహ పరిహారాల గురించి ఏ ప్రశ్న అయినా అడగండి.`
                                : selectedLanguage === 'Hindi'
                                  ? `नमस्ते! मैं आपका ज्योतिषी ${astroDisplayName} हूँ। आपकी जन्म कुंडली के अनुसार करियर, विवाह, धन या ग्रह शांति के बारे में आप क्या जानना चाहते हैं?`
                                  : `Namaste! I am ${astro.name}. I am actively examining your Janam Kundli. Ask any question regarding your career, marriage, finances, or planetary remedies.`}
                            </Text>
                          </View>
                        }
                        renderItem={({ item: m, index: msgIdx }) => (
                          <ConsultationTranscriptItem
                            m={m}
                            msgIdx={msgIdx}
                            isMsgSpeaking={speakingMsgIdx === msgIdx}
                            astroName={astro.name}
                            selectedLanguage={selectedLanguage}
                            stopLabel={cms.uiLabels?.stopLabel || (selectedLanguage === 'Telugu' ? 'ఆపు' : 'Stop')}
                            listenLabel={cms.uiLabels?.listenLabel || (selectedLanguage === 'Telugu' ? 'వినండి' : 'Listen')}
                            onToggleSpeak={handleToggleSpeakTranscript}
                          />
                        )}
                        ListFooterComponent={
                          isAiAnalyzing ? (
                            <View
                              style={{
                                marginVertical: 6,
                                alignSelf: 'flex-start',
                                maxWidth: '92%',
                                paddingHorizontal: 12,
                                paddingVertical: 9,
                                borderRadius: 14,
                                backgroundColor: 'rgba(201, 168, 76, 0.16)',
                                borderWidth: 1.2,
                                borderColor: '#FFD700',
                                flexDirection: 'row',
                                alignItems: 'center',
                              }}
                            >
                              <ActivityIndicator size="small" color="#FFD700" style={{ marginRight: 8 }} />
                              <View style={{ flex: 1 }}>
                                <Text style={{ color: '#FFD700', fontSize: 10.5, fontWeight: '800' }}>
                                  {astro.name} • {selectedLanguage === 'Telugu' ? 'గ్రహ విశ్లేషణ జరుగుతోంది...' : selectedLanguage === 'Hindi' ? 'ग्रह विश्लेषण हो रहा है...' : 'Analyzing Kundli...'}
                                </Text>
                                <Text style={{ color: '#F8FAFC', fontSize: 11, marginTop: 1, fontWeight: '600', lineHeight: 15 }}>
                                  {analyzingTipText}
                                </Text>
                              </View>
                            </View>
                          ) : null
                        }
                      />

                      {/* Quick Voice Topics Bar (hidden during keypad typing for space) */}
                      {!isChatKeypadOpen && (
                        <View style={{ marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.08)' }}>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
                            {QUICK_VOICE_TOPICS.map((topic, tIdx) => (
                              <Pressable
                                key={tIdx}
                                onPress={() => handleQuickTopicVoiceConsult(topic.query)}
                                style={({ pressed }) => ({
                                  paddingHorizontal: 9,
                                  paddingVertical: 4.5,
                                  borderRadius: 12,
                                  backgroundColor: 'rgba(201, 168, 76, 0.18)',
                                  borderWidth: 1,
                                  borderColor: '#C9A84C',
                                  opacity: pressed ? 0.8 : 1,
                                })}
                              >
                                <Text style={{ color: '#FFD700', fontSize: 10.5, fontWeight: '700' }}>
                                  {topic.label}
                                </Text>
                              </Pressable>
                            ))}
                          </ScrollView>
                        </View>
                      )}

                      {/* Guidance Tooltip while user is asking */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: 'rgba(201, 168, 76, 0.12)',
                          borderRadius: 10,
                          paddingHorizontal: 8,
                          paddingVertical: 3.5,
                          marginTop: 4,
                          marginBottom: 4,
                          borderWidth: 1,
                          borderColor: 'rgba(201, 168, 76, 0.25)',
                        }}
                      >
                        <AppIcon name="lightbulb" size={12} color="#FFD700" style={{ marginRight: 5 }} />
                        <Text style={{ color: '#FFD700', fontSize: 10.5, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                          {selectedLanguage === 'Telugu'
                            ? 'చిట్కా: ఉద్యోగం, వివాహం, ఆర్థికం లేదా గ్రహ పరిహారాల గురించి అడగండి'
                            : selectedLanguage === 'Hindi'
                              ? 'सुझाव: करियर, विवाह, धन लाभ या ग्रह शांति उपाय पूछें'
                              : 'Tip: Ask about career, marriage timing, wealth or dosha remedies'}
                        </Text>
                      </View>

                      {/* Voice / Text Question Input Row (Isolated Memoized Composer) */}
                      <ConsultationComposer
                        selectedLanguage={selectedLanguage}
                        isChatKeypadOpen={isChatKeypadOpen}
                        onSend={handleComposerSendStable}
                        onFocusScroll={handleComposerFocusScrollStable}
                        onKeyboardGone={handleComposerKbGoneStable}
                      />
                    </View>
                  </View>
                )}
              </>
            )}
          </View>

          {/* Bottom Native Voice & Call Controls (AI Hold-to-Speak only for AI; Return-to-Call bar when viewing Kundli) */}
          {!isChatKeypadOpen && (isAi ? (
            <View
              style={{
                marginHorizontal: 14,
                marginTop: 4,
                marginBottom: 12,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 26,
                backgroundColor: 'rgba(13, 21, 39, 0.96)',
                borderWidth: 1.5,
                borderColor: 'rgba(201, 168, 76, 0.4)',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                shadowColor: '#000',
                shadowOpacity: 0.5,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 6 },
                elevation: 8,
              }}
            >
              {/* 1. ChatGPT-Style Hold to Speak Mic Button */}
              <Pressable
                testID="consultation.micSpeak"
                onPressIn={handleHoldMicStart}
                onPressOut={handleHoldMicEnd}
                onPress={handleMicToggle}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: isHoldingMic || isListening ? '#10B981' : '#C9A84C',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 8,
                  opacity: pressed ? 0.9 : 1,
                  shadowColor: isHoldingMic || isListening ? '#10B981' : '#C9A84C',
                  shadowOpacity: 0.5,
                  shadowRadius: 8,
                  elevation: 5,
                  transform: [{ scale: isHoldingMic ? 1.03 : 1 }],
                })}
              >
                <AppIcon name={isHoldingMic || isListening ? 'graphic_eq' : 'mic_rounded'} color={isHoldingMic || isListening ? '#FFFFFF' : '#0A0E1A'} size={18} />
                <Text style={{ marginLeft: 6, color: isHoldingMic || isListening ? '#FFFFFF' : '#0A0E1A', fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                  {isHoldingMic
                    ? (selectedLanguage === 'Telugu' ? 'విడువండి - పంపు' : selectedLanguage === 'Hindi' ? 'छोड़ें - पूछें' : 'Release to Send')
                    : isListening
                      ? (cms.controlLabels?.listening || 'Listening...')
                      : (cms.controlLabels?.holdToSpeak || 'Hold to Speak')}
                </Text>
              </Pressable>

              {/* 2. Speaker Audio Output Toggle */}
              <Pressable
                testID="consultation.speaker"
                onPress={() => setSpeakerOn((v) => { if (v) stopAstrologerSpeech(); return !v; })}
                style={({ pressed }) => ({
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: isSpeakerOn ? 'rgba(201, 168, 76, 0.22)' : 'rgba(255, 255, 255, 0.08)',
                  borderWidth: 1.5,
                  borderColor: isSpeakerOn ? '#C9A84C' : 'rgba(255, 255, 255, 0.2)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <AppIcon name={isSpeakerOn ? 'volume_up_rounded' : 'volume_off_rounded'} color={isSpeakerOn ? '#FFD700' : '#94A3B8'} size={20} />
              </Pressable>

              {/* 3. End Call Button */}
              <Pressable
                testID="consultation.end"
                onPress={() => {
                  if (connected && !ended && !callEndedRef.current) {
                    setConfirmEndCallVisible(true);
                  } else {
                    endCall();
                  }
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: '#EF4444',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 8,
                  opacity: pressed ? 0.85 : 1,
                  shadowColor: '#EF4444',
                  shadowOpacity: 0.35,
                  shadowRadius: 6,
                  elevation: 4,
                })}
              >
                <AppIcon name="call_end_rounded" color="#FFFFFF" size={17} style={{ marginRight: 5 }} />
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                  {cms.controlLabels?.endCall || 'End'}
                </Text>
              </Pressable>
            </View>
          ) : callTab === 'chart' ? (
            <View
              style={{
                marginHorizontal: 14,
                marginTop: 4,
                marginBottom: 12,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 24,
                backgroundColor: 'rgba(13, 21, 39, 0.96)',
                borderWidth: 1.5,
                borderColor: 'rgba(201, 168, 76, 0.4)',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Pressable
                onPress={() => setCallTab('stream')}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: '#C9A84C',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <AppIcon name={isVideo ? 'videocam_rounded' : 'headset_mic_rounded'} color="#0A0E1A" size={17} style={{ marginRight: 6 }} />
                <Text style={{ color: '#0A0E1A', fontSize: 12.5, fontWeight: '800' }}>
                  Return to Call
                </Text>
              </Pressable>
              <Pressable
                testID="consultation.end"
                onPress={() => setConfirmEndCallVisible(true)}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: '#EF4444',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <AppIcon name="call_end_rounded" color="#FFFFFF" size={17} style={{ marginRight: 6 }} />
                <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
                  {cms.controlLabels?.endCall || 'End'}
                </Text>
              </Pressable>
            </View>
          ) : null)}
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Connecting & Astrologer Acceptance Radar Overlay */}
      {connecting ? (
        <View testID="consultation.connecting" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8, 13, 26, 0.97)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
          <View style={{ width: 170, height: 170, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', width: 170, height: 170, borderRadius: 85, borderWidth: 2, borderColor: withAlpha(AppColors.goldAccent, Math.floor(90 * (1 - cv))), transform: [{ scale: 0.6 + cv * 0.6 }] }} />
            <Avatar uri={astro.imageUrl} size={110} border={2.5} />
          </View>

          <Text style={{ marginTop: 24, color: '#FFFFFF', fontSize: 22, fontWeight: '700', textAlign: 'center' }}>{astro.name}</Text>
          <Text style={{ marginTop: 6, color: '#FFD700', fontSize: 13, fontWeight: '600' }}>
            {connectionStatusText}
          </Text>

          {isWaitingAstrologer ? (
            <View style={{ marginTop: 14, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(201,168,76,0.14)', borderWidth: 1, borderColor: AppColors.goldBorder, alignItems: 'center' }}>
              <Text style={{ color: '#F8FAFC', fontSize: 12 }}>
                Ringing astrologer dashboard... ({acceptanceCountdown}s)
              </Text>
            </View>
          ) : null}

          <View style={{ marginTop: 28, flexDirection: 'row' }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ marginHorizontal: 4, width: 8, height: 8, borderRadius: 4, backgroundColor: withAlpha(AppColors.goldAccent, Math.floor(50 + 200 * ((cv + i * 0.33) % 1))) }} />
            ))}
          </View>

          <Pressable
            testID="consultation.cancel"
            onPress={cancelCallBeforeAcceptance}
            style={{ marginTop: 40, paddingHorizontal: 36, paddingVertical: 14, borderRadius: 30, backgroundColor: withAlpha(AppColors.error, 40), borderWidth: 1.5, borderColor: withAlpha(AppColors.error, 160) }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>Cancel Call</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 100% Native Responsive Voice Listening Modal */}
      <Modal visible={voiceModalVisible} transparent statusBarTranslucent animationType="slide" onRequestClose={cancelVoiceListening}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.78)',
            justifyContent: 'flex-end',
            paddingBottom: keyboardHeight,
          }}
        >
          <Pressable
            style={{ flex: 1 }}
            onPress={() => {
              if (isKeypadActive) {
                Keyboard.dismiss();
                setIsVoiceInputFocused(false);
              } else {
                cancelVoiceListening();
              }
            }}
          />
          <View
            style={{
              backgroundColor: '#0D1527',
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderWidth: 1.5,
              borderBottomWidth: 0,
              borderColor: '#C9A84C',
              maxHeight: isKeypadActive
                ? Math.min(screenH - keyboardHeight - (insets.top || 24) - 10, 480)
                : Math.min(620, windowH - 30),
              overflow: 'hidden',
            }}
          >
            <ScrollView
              ref={voiceScrollRef}
              keyboardShouldPersistTaps="always"
              keyboardDismissMode="none"
              bounces={false}
              contentContainerStyle={{
                paddingHorizontal: 20,
                paddingTop: isKeypadActive ? 12 : 16,
                paddingBottom: isKeypadActive ? 16 : Math.max(insets.bottom, 16) + 16,
              }}
            >
              {/* Drag Handle */}
              <View style={{ width: 44, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', alignSelf: 'center', marginBottom: isKeypadActive ? 8 : 14 }} />

              {/* Header: Astrologer + Live Listening Badge */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: isKeypadActive ? 8 : 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                  <Avatar uri={astro.imageUrl} size={isKeypadActive ? 34 : 44} border={2} />
                  <View style={{ marginLeft: 10, flex: 1 }}>
                    <Text numberOfLines={2} style={{ color: '#FFFFFF', fontSize: isKeypadActive ? 14 : 16, lineHeight: 20, fontWeight: '800' }}>
                      {astro.name}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: isKeypadActive ? '#10B981' : '#EF4444', marginRight: 6 }} />
                      <Text style={{ color: '#FFD700', fontSize: isKeypadActive ? 11 : 12, fontWeight: '700' }}>
                        {isKeypadActive
                          ? (cms.uiLabels?.voiceInputTitle || '⌨️ Type or speak your question...')
                          : (cms.controlLabels?.listening || '🎙️ Listening to you speak...')}
                      </Text>
                    </View>
                  </View>
                </View>
                <Pressable
                  onPress={cancelVoiceListening}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close voice modal"
                  style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}
                >
                  <AppIcon name="close_rounded" size={18} color="#CBD5E1" />
                </Pressable>
              </View>

              {/* In Voice Mode: Full Pulsing Mic & Audio Waveform Visualizer */}
              {!isKeypadActive ? (
                <View style={{ alignItems: 'center', marginVertical: 8 }}>
                  <Pressable
                    onPressIn={handleHoldMicStart}
                    onPressOut={handleHoldMicEnd}
                    onPress={handleMicToggle}
                  >
                    <Animated.View
                      style={[
                        pulseStyle,
                        {
                          width: 76,
                          height: 76,
                          borderRadius: 38,
                          backgroundColor: isHoldingMic ? 'rgba(16, 185, 129, 0.35)' : 'rgba(201, 168, 76, 0.25)',
                          borderWidth: 2,
                          borderColor: isHoldingMic ? '#10B981' : '#C9A84C',
                          alignItems: 'center',
                          justifyContent: 'center',
                          shadowColor: isHoldingMic ? '#10B981' : '#C9A84C',
                          shadowOpacity: 0.6,
                          shadowRadius: 16,
                          elevation: 6,
                          transform: [{ scale: isHoldingMic ? 1.08 : 1 }],
                        },
                      ]}
                    >
                      <AppIcon name={isHoldingMic ? 'graphic_eq' : 'mic_rounded'} size={38} color={isHoldingMic ? '#34D399' : '#FFD700'} />
                    </Animated.View>
                  </Pressable>

                  {/* Animated Audio Wave Bars */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 }}>
                    {[14, 24, 34, 26, 16, 28, 18].map((h, i) => (
                      <View
                        key={i}
                        style={{
                          width: 4,
                          height: h,
                          borderRadius: 2,
                          backgroundColor: '#C9A84C',
                          opacity: 0.85,
                        }}
                      />
                    ))}
                  </View>

                  <Text style={{ marginTop: 8, color: '#94A3B8', fontSize: 11.5, fontWeight: '600', textAlign: 'center' }}>
                    {selectedLanguage === 'Telugu'
                      ? 'మీ ప్రశ్నను మాట్లాడండి — మీ మాటలు స్వయంచాలకంగా అక్షరాలుగా మారుతున్నాయి'
                      : selectedLanguage === 'Hindi'
                        ? 'अपना प्रश्न बोलें — आपकी आवाज़ शब्दों में बदल रही है'
                        : 'Speak your question clearly — converting your voice to text in real-time'}
                  </Text>
                </View>
              ) : (
                /* In Keypad Mode: Sleek single-line shortcut with Hide Keypad */
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 2 }}>
                  <Text style={{ color: '#94A3B8', fontSize: 11.5, fontWeight: '600' }}>
                    {selectedLanguage === 'Telugu' ? 'మీ ప్రశ్నను క్రింద టైప్ చేయండి:' : selectedLanguage === 'Hindi' ? 'नीचे अपना प्रश्न टाइप करें:' : 'Type your Vedic question below:'}
                  </Text>
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      setIsVoiceInputFocused(false);
                    }}
                    hitSlop={8}
                    style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(201, 168, 76, 0.15)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(201, 168, 76, 0.35)' }}
                  >
                    <AppIcon name="keyboard_hide" size={14} color="#FFD700" />
                    <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>
                      {selectedLanguage === 'Telugu' ? 'కీప్యాడ్ మూసివేయి' : selectedLanguage === 'Hindi' ? 'कीबोर्ड छिपाएं' : 'Hide Keypad'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Clear Tooltip while user is asking/speaking */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  borderRadius: 12,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  marginVertical: 4,
                  borderWidth: 1,
                  borderColor: 'rgba(16, 185, 129, 0.35)',
                }}
              >
                <AppIcon name="info" size={13} color="#10B981" style={{ marginRight: 6 }} />
                <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '700', flex: 1 }}>
                  {selectedLanguage === 'Telugu'
                    ? 'చిట్కా: మీ ప్రశ్న స్పష్టంగా చెప్పండి, పూర్తయ్యాక క్రింద ఆకుపచ్చ బటన్ నొక్కండి'
                    : selectedLanguage === 'Hindi'
                      ? 'सुझाव: अपना प्रश्न स्पष्ट बोलें, पूरा होने पर नीचे हरा बटन दबाएं'
                      : 'Tip: Speak clearly, then tap "Done Speaking — Ask" when finished'}
                </Text>
              </View>

              {/* Live Speech-to-Text & Typed Question Box */}
              <View
                style={{
                  marginTop: isKeypadActive ? 2 : 6,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  borderWidth: 1.5,
                  borderColor: isKeypadActive || spokenTranscript ? '#C9A84C' : 'rgba(201, 168, 76, 0.4)',
                  minHeight: isKeypadActive ? 85 : 74,
                  maxHeight: 140,
                }}
              >
                <TextInput
                  value={spokenTranscript}
                  onChangeText={setSpokenTranscript}
                  onFocus={() => {
                    setIsVoiceInputFocused(true);
                    setTimeout(() => voiceScrollRef.current?.scrollToEnd({ animated: true }), 100);
                  }}
                  onBlur={() => setIsVoiceInputFocused(false)}
                  multiline
                  autoFocus={false}
                  scrollEnabled={true}
                  textAlignVertical="top"
                  placeholder={
                    cms.uiLabels?.voiceInputPlaceholder ||
                    'Your spoken words will appear here in real-time... (or type here)'
                  }
                  placeholderTextColor="#64748B"
                  style={{
                    color: '#FFFFFF',
                    fontSize: 14,
                    fontWeight: '700',
                    lineHeight: 22,
                    minHeight: isKeypadActive ? 60 : 50,
                  }}
                />
              </View>


              {/* Action Buttons: Done Speaking & Cancel */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: isKeypadActive ? 10 : 14 }}>
                <Pressable
                  onPress={cancelVoiceListening}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.2)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#E2E8F0', fontSize: 13, fontWeight: '700' }}>
                    {cms.controlLabels?.close || 'Cancel'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => stopVoiceListeningAndSend()}
                  style={({ pressed }) => ({
                    flex: 2,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: '#10B981',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.85 : 1,
                    shadowColor: '#10B981',
                    shadowOpacity: 0.45,
                    shadowRadius: 8,
                    elevation: 4,
                  })}
                >
                  <AppIcon name="check_circle_rounded" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>
                    {cms.controlLabels?.send || 'Done Speaking — Ask ✓'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Hidden Speech-to-Text Recognition Engine */}
      <View style={{ width: 0, height: 0, opacity: 0, position: 'absolute' }}>
        <WebView
          ref={speechWebViewRef}
          source={{ html: SPEECH_RECOGNITION_HTML }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={['*']}
          onPermissionRequest={(request: any) => {
            try {
              request.grant(request.resources);
            } catch (e) { }
          }}
          onMessage={(event) => {
            try {
              const data = JSON.parse(event.nativeEvent.data);
              if (data.type === 'RESULT' && data.transcript) {
                const clean = deduplicateTranscript(data.transcript);
                setSpokenTranscript(clean);
                spokenTranscriptRef.current = clean;
              } else if (data.type === 'UNSUPPORTED') {
                if (Platform.OS === 'ios') {
                  setSpeechError('Use keyboard dictation mic or type your question below on iOS.');
                  setVoiceModalVisible(true);
                }
              } else if (data.type === 'ERROR') {
                console.warn('SpeechRecognition note:', data.error);
              }
            } catch (e) { }
          }}
        />
      </View>

      {/* Session Ended Dialog with Rating */}
      <Dialog
        visible={ended}
        onClose={handleCloseEndedPopup}
        barrierDismissible={true}
        style={{ borderRadius: 20, maxHeight: '85%', backgroundColor: colors.surface }}
        testID="consultation.endDialog"
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: '700' }}>
              {selectedLanguage === 'Telugu' ? 'సెషన్ ముగిసింది' : selectedLanguage === 'Hindi' ? 'सत्र समाप्त' : 'Session Ended'}
            </Text>
            <Pressable
              onPress={handleCloseEndedPopup}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={({ pressed }) => ({
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: colors.surfaceVariant,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <AppIcon name="close_rounded" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          {callEndedReason ? (
            <View
              style={{
                marginTop: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: withAlpha(colors.goldAccent, 24),
                borderWidth: 1,
                borderColor: withAlpha(colors.goldAccent, 90),
              }}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
                {callEndedReason}
              </Text>
            </View>
          ) : null}
          <View style={{ marginTop: 16, padding: 16, borderRadius: 16, backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.cardBorder, gap: 8 }}>
            {[
              ['Duration', fmt(endedSummary ? endedSummary.durationSec : seconds)],
              [
                'Amount Charged',
                formatPrice(
                  endedSummary
                    ? endedSummary.amountCharged
                    : totalCharged > 0
                      ? totalCharged
                      : Math.round((seconds / 60) * ratePerMin)
                ),
              ],
              ['Remaining Balance', formatPrice(endedSummary ? endedSummary.remainingBalance : balance)],
            ].map(([l, v]) => (
              <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{l}</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>{v}</Text>
              </View>
            ))}
          </View>

          {/* Interactive Customer Review System */}
          <View style={{ marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: withAlpha(colors.goldAccent, 20), borderWidth: 1, borderColor: colors.cardBorder }}>
            <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700', textAlign: 'center' }}>
              {reviewSubmitted ? 'Review Submitted 🙏' : (cms.uiLabels?.reviewTitle || 'Rate Your Consultation')}
            </Text>
            {!reviewSubmitted && cms.uiLabels?.reviewSubtitle ? (
              <Text style={{ color: colors.textSecondary, fontSize: 11.5, textAlign: 'center', marginTop: 3 }}>
                {cms.uiLabels.reviewSubtitle}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10, gap: 8 }}>
              {[1, 2, 3, 4, 5].map((s) => (
                <Pressable key={s} onPress={() => !reviewSubmitted && setReviewRating(s)}>
                  <AppIcon
                    name={s <= reviewRating ? 'star' : 'star_outline'}
                    color={s <= reviewRating ? colors.goldAccent : colors.textMuted}
                    size={28}
                  />
                </Pressable>
              ))}
            </View>

            {!reviewSubmitted && (
              <>
                <TextInput
                  value={reviewComment}
                  onChangeText={setReviewComment}
                  placeholder={cms.uiLabels?.reviewCommentPlaceholder || 'Share your spiritual feedback...'}
                  placeholderTextColor={colors.textMuted}
                  style={{
                    marginTop: 12,
                    padding: 10,
                    borderRadius: 10,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                    fontSize: 12,
                    minHeight: 48,
                  }}
                  multiline
                />
                <Pressable
                  onPress={handleReviewSubmit}
                  disabled={isSubmittingReview}
                  style={{
                    marginTop: 10,
                    paddingVertical: 10,
                    borderRadius: 10,
                    backgroundColor: colors.goldAccent,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                    {isSubmittingReview ? 'Submitting...' : (cms.uiLabels?.reviewSubmitBtn || 'Submit Review')}
                  </Text>
                </Pressable>
              </>
            )}
          </View>

          {/* 1. Primary CTA: View Consultation Summary Report */}
          {lastGeneratedReportId || isGeneratingReport ? (
            <Pressable
              testID="consultation.viewReport"
              disabled={isGeneratingReport && !lastGeneratedReportId}
              onPress={() => {
                if (!lastGeneratedReportId) return;
                if (reviewRedirectTimerRef.current) {
                  clearTimeout(reviewRedirectTimerRef.current);
                  reviewRedirectTimerRef.current = null;
                }
                setEnded(false);
                stopTimers();
                stopCallAudioImmediate();
                router.replace({
                  pathname: AppRoutes.kundliReportsScreen as never,
                  params: {
                    extra: JSON.stringify({
                      reportId: lastGeneratedReportId,
                      reportObj: lastGeneratedReportObj || undefined,
                      autoOpen: true,
                      returnAstrologer: !isAi ? astro : undefined,
                    }),
                  },
                } as any);
              }}
              style={{
                marginTop: 16,
                height: 48,
                paddingHorizontal: 16,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                opacity: isGeneratingReport && !lastGeneratedReportId ? 0.7 : 1,
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'center',
                shadowColor: '#C9A84C',
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 4,
              }}
            >
              <AppIcon name="description" color="#0A0E1A" size={18} style={{ marginRight: 8 }} />
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{ color: '#0A0E1A', fontSize: 14, fontWeight: '800', textAlign: 'center' }}
              >
                {isGeneratingReport && !lastGeneratedReportId
                  ? 'Preparing Summary Report...'
                  : 'View Summary Report'}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              testID="consultation.backToAstro"
              onPress={redirectAfterCallToAstrologerProfile}
              style={{
                marginTop: 16,
                height: 48,
                paddingHorizontal: 16,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'center',
                shadowColor: '#C9A84C',
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 4,
              }}
            >
              <AppIcon name="arrow_back" color="#0A0E1A" size={18} style={{ marginRight: 8 }} />
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{ color: '#0A0E1A', fontSize: 14, fontWeight: '800', textAlign: 'center' }}
              >
                {isAi ? 'Back to Astrologers' : 'Back to Astrologer Profile'}
              </Text>
            </Pressable>
          )}

          {/* 2. Secondary CTA: Cleanly return to the Astrologer Profile */}
          <Pressable
            testID="consultation.done"
            onPress={redirectAfterCallToAstrologerProfile}
            style={{
              marginTop: 10,
              paddingVertical: 12,
              borderRadius: 14,
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              borderWidth: 1,
              borderColor: 'rgba(201, 168, 76, 0.35)',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
              {isAi ? (cms.uiLabels?.reviewSkipBtn || 'Done / Close →') : 'Back to Astrologer Profile →'}
            </Text>
          </Pressable>
        </ScrollView>
      </Dialog>

      {/* Dynamic Language Change Modal */}
      <PortalOverlay
        visible={languageModalVisible}
        onRequestClose={() => {
          languageModalGuardTsRef.current = Date.now();
          setLanguageModalVisible(false);
        }}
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
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.72)' }}
            onPress={() => {
              languageModalGuardTsRef.current = Date.now();
              setLanguageModalVisible(false);
            }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: 360,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.goldAccent,
              padding: 20,
              elevation: 16,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, marginRight: 10 }}>
                <AppIcon name="translate" size={20} color={colors.goldAccent} style={{ marginRight: 8, flexShrink: 0 }} />
                <Text
                  numberOfLines={2}
                  style={{ color: colors.textPrimary, fontSize: 16, lineHeight: 21, fontWeight: '800', flexShrink: 1 }}
                >
                  Choose Voice & Chat Language
                </Text>
              </View>
              <Pressable
                testID="consultation.langModalClose"
                accessibilityRole="button"
                accessibilityLabel="Close language selector"
                onPress={() => {
                  languageModalGuardTsRef.current = Date.now();
                  setLanguageModalVisible(false);
                }}
                hitSlop={10}
                style={({ pressed }) => ({
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: colors.surfaceVariant,
                  borderWidth: 1,
                  borderColor: colors.cardBorder,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <AppIcon name="close_rounded" size={18} color={colors.textPrimary} />
              </Pressable>
            </View>

            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 14 }}>
              Voices, live speech recitations, chat transcripts, and the final consultation report will instantly adapt to your selected language.
            </Text>

            <View style={{ gap: 8 }}>
              {[
                { name: 'Telugu', native: 'తెలుగు', flag: '🇮🇳' },
                { name: 'Hindi', native: 'हिन्दी', flag: '🇮🇳' },
                { name: 'English', native: 'English', flag: '🌐' },
                { name: 'Tamil', native: 'தமிழ்', flag: '🇮🇳' },
                { name: 'Kannada', native: 'ಕನ್ನಡ', flag: '🇮🇳' },
                { name: 'Malayalam', native: 'മലയാളം', flag: '🇮🇳' },
              ].map((lang) => {
                const isSelected = selectedLanguage === lang.name;
                return (
                  <Pressable
                    key={lang.name}
                    onPress={() => {
                      languageModalGuardTsRef.current = Date.now();
                      setLanguageModalVisible(false);
                      setSelectedLanguage(lang.name);
                      useLanguageStore.getState().setLanguage(lang.name as any);

                      if (!isAi) {
                        // In a live human call, keep the WebRTC audio/video stream untouched & never show Kundli automatically
                        return;
                      }

                      voiceToggleSeqRef.current += 1;
                      stopAstrologerSpeech();
                      setIsAiSpeaking(false);
                      setSpeakingMsgIdx(null);

                      const switchMsg = lang.name === 'Telugu'
                        ? `భాషను తెలుగులోకి మార్చారు. నేను మీ జ్యోతిష ప్రశ్నలకు సమాధానం ఇవ్వడానికి సిద్ధంగా ఉన్నాను.`
                        : lang.name === 'Hindi'
                          ? `भाषा बदलकर हिन्दी कर दी गई है। मैं आपकी कुंडली के विश्लेषण हेतु तत्पर हूँ।`
                          : lang.name === 'Tamil'
                            ? `மொழி தமிழுக்கு மாற்றப்பட்டது. உங்கள் ஜாதகத்தை பகுப்பாய்வு செய்து பதிலளிக்க தயாராக உள்ளேன்.`
                            : lang.name === 'Kannada'
                              ? `ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಜನ್ಮ ಕುಂಡಲಿಯನ್ನು ವಿಶ್ಲೇಷಿಸಿ ಮಾರ್ಗದರ್ಶನ ನೀಡಲು ಸಿದ್ಧನಾಗಿದ್ದೇನೆ.`
                              : lang.name === 'Malayalam'
                                ? `ഭാഷ മലയാളത്തിലേക്ക് മാറ്റിയിരിക്കുന്നു. നിങ്ങളുടെ ജാതകം വിശകലനം ചെയ്ത് മറുപടി നൽകാൻ ഞാൻ തയ്യാറാണ്.`
                                : `Language changed to ${lang.name}. I am ready to answer your astrological questions.`;

                      updateMessages((m) => [
                        ...m,
                        { text: switchMsg, isSystem: false, isUser: false, time: fmt(secondsRef.current) }
                      ]);

                      const langSpeechSeq = voiceToggleSeqRef.current;
                      if (isSpeakerOn && !isMuted && !callEndedRef.current && isFocusedRef.current) {
                        speakAstrologerText(switchMsg, {
                          astrologerName: astro.name,
                          astrologerId: astroIdStr || undefined,
                          gender: astroGenderRef.current,
                          voiceId: astroVoiceIdRef.current,
                          language: lang.name,
                          onStart: () => {
                            if (!callEndedRef.current && isFocusedRef.current && langSpeechSeq === voiceToggleSeqRef.current) {
                              setIsAiSpeaking(true);
                            }
                          },
                          onDone: () => setIsAiSpeaking(false),
                        });
                      }
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                      borderRadius: 14,
                      backgroundColor: isSelected ? withAlpha(colors.goldAccent, 20) : colors.surfaceVariant,
                      borderWidth: 1.5,
                      borderColor: isSelected ? colors.goldAccent : colors.cardBorder,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ fontSize: 16, marginRight: 10 }}>{lang.flag}</Text>
                      <View>
                        <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                          {lang.native}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {lang.name}
                        </Text>
                      </View>
                    </View>
                    {isSelected && <AppIcon name="check_circle" size={18} color={colors.goldAccent} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </PortalOverlay>

      {/* Professional Minimum 5-Min Balance Modal */}
      <Modal
        visible={lowBalanceVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          redirectAfterCallToAstrologerProfile();
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 22,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#0D1527',
              borderRadius: 24,
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              padding: 22,
              shadowColor: '#C9A84C',
              shadowOpacity: 0.35,
              shadowRadius: 16,
              elevation: 8,
            }}
          >
            {/* Header Icon & Title */}
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: 'rgba(201, 168, 76, 0.18)',
                  borderWidth: 1.5,
                  borderColor: '#FFD700',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 12,
                }}
              >
                <AppIcon name="account_balance_wallet" size={30} color="#FFD700" />
              </View>

              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: 18,
                  fontWeight: '800',
                  textAlign: 'center',
                  letterSpacing: 0.3,
                }}
              >
                {cms.uiLabels?.lowBalanceTitle || 'Minimum Balance Required'}
              </Text>

              <Text
                style={{
                  color: '#FFD700',
                  fontSize: 12,
                  fontWeight: '700',
                  marginTop: 3,
                  letterSpacing: 0.5,
                }}
              >
                {cms.uiLabels?.lowBalanceSubtitle || '5 Minutes Consultation Balance'}
              </Text>
            </View>

            {/* Breakdown Card */}
            <View
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                borderRadius: 16,
                padding: 14,
                borderWidth: 1,
                borderColor: 'rgba(201, 168, 76, 0.25)',
                marginBottom: 14,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#94A3B8', fontSize: 12.5, fontWeight: '600' }}>
                  {`${cms.uiLabels?.balanceLabel || 'Current Balance'}:`}
                </Text>
                <Text style={{ color: balance < ratePerMin ? '#EF4444' : '#F59E0B', fontSize: 13.5, fontWeight: '800' }}>
                  {formatPrice(balance)}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#94A3B8', fontSize: 12.5, fontWeight: '600' }}>
                  {selectedLanguage === 'Telugu' ? 'నిమిషానికి రుసుము:' : selectedLanguage === 'Hindi' ? 'प्रति मिनट दर:' : 'Rate per Minute:'}
                </Text>
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                  {formatPrice(ratePerMin, ratePerMinUSD)} / min
                </Text>
              </View>

              <View style={{ height: 1, backgroundColor: 'rgba(201, 168, 76, 0.2)', marginVertical: 2 }} />

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#FFD700', fontSize: 13, fontWeight: '800' }}>
                  {selectedLanguage === 'Telugu' ? '5 నిమిషాలకు అవసరమైనది:' : selectedLanguage === 'Hindi' ? '5 मिनट हेतु आवश्यक:' : 'Required for 5 Min:'}
                </Text>
                <Text style={{ color: '#FFD700', fontSize: 15, fontWeight: '900' }}>
                  {formatPrice(ratePerMin * 5, ratePerMinUSD !== undefined ? ratePerMinUSD * 5 : undefined)}
                </Text>
              </View>
            </View>

            {/* Clear explanation text */}
            <Text
              style={{
                color: '#CBD5E1',
                fontSize: 12.5,
                lineHeight: 18,
                textAlign: 'center',
                marginBottom: 18,
              }}
            >
              {selectedLanguage === 'Telugu'
                ? `జ్యోతిష నిపుణులతో నిరంతరాయంగా మాట్లాడటానికి కనీసం 5 నిమిషాల బ్యాలెన్స్ (${formatPrice(ratePerMin * 5, ratePerMinUSD !== undefined ? ratePerMinUSD * 5 : undefined)}) నిర్వహించాలి. దయచేసి రీఛార్జ్ చేయండి.`
                : selectedLanguage === 'Hindi'
                  ? `निर्बाध परामर्श हेतु वॉलेट में न्यूनतम 5 मिनट का बैलेंस (${formatPrice(ratePerMin * 5, ratePerMinUSD !== undefined ? ratePerMinUSD * 5 : undefined)}) होना आवश्यक है। कृपया आगे बढ़ने के लिए रिचार्ज करें।`
                  : `To maintain an uninterrupted divine consultation, please maintain at least 5 minutes balance (${formatPrice(ratePerMin * 5, ratePerMinUSD !== undefined ? ratePerMinUSD * 5 : undefined)}) in your wallet.`}
            </Text>

            {/* Action Buttons */}
            <Pressable
              onPress={() => {
                setLowBalanceVisible(false);
                push(AppRoutes.walletScreen);
              }}
              style={({ pressed }) => ({
                height: 48,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.9 : 1,
                shadowColor: '#C9A84C',
                shadowOpacity: 0.45,
                shadowRadius: 8,
                elevation: 4,
                marginBottom: 10,
              })}
            >
              <AppIcon name="flash_on" color="#0A0E1A" size={18} style={{ marginRight: 6 }} />
              <Text style={{ color: '#0A0E1A', fontSize: 14, fontWeight: '800' }}>
                {cms.uiLabels?.lowBalanceRechargeBtn || '⚡ Recharge Wallet Now'}
              </Text>
            </Pressable>

            <Pressable
              onPress={redirectAfterCallToAstrologerProfile}
              style={{
                paddingVertical: 10,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '600' }}>
                {selectedLanguage === 'Telugu' ? '← తిరిగి వెళ్ళు' : selectedLanguage === 'Hindi' ? '← वापस जाएं' : '← Go Back'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Authentication Prompt Modal for Guests */}
      <Modal
        visible={authModalVisible}
        transparent
        animationType="fade"
        onRequestClose={redirectAfterCallToAstrologerProfile}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 22,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#0D1527',
              borderRadius: 24,
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              padding: 24,
              alignItems: 'center',
              shadowColor: '#C9A84C',
              shadowOpacity: 0.35,
              shadowRadius: 16,
              elevation: 8,
            }}
          >
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: 'rgba(201, 168, 76, 0.18)',
                borderWidth: 1.5,
                borderColor: '#FFD700',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <AppIcon name="lock" color="#FFD700" size={30} />
            </View>

            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 8 }}>
              {selectedLanguage === 'Telugu' ? 'సంప్రదింపు కోసం లాగిన్ చేయండి' : selectedLanguage === 'Hindi' ? 'परामर्श हेतु लॉगिन करें' : 'Sign In to Consult'}
            </Text>

            <Text style={{ color: '#CBD5E1', fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 20 }}>
              {selectedLanguage === 'Telugu'
                ? 'జ్యోతిష నిపుణులతో లైవ్ కాల్ మాట్లాడటానికి దయచేసి మీ మొబైల్ నంబర్‌తో సైన్ ఇన్ అవ్వండి.'
                : selectedLanguage === 'Hindi'
                  ? 'ज्योतिषी के साथ लाइव कॉल शुरू करने के लिए कृपया अपने मोबाइल नंबर से साइन इन करें।'
                  : 'Please sign in with your mobile number to connect live with certified Vedic astrologers.'}
            </Text>

            <Pressable
              onPress={() => {
                setAuthModalVisible(false);
                push(AppRoutes.signInScreen);
              }}
              style={({ pressed }) => ({
                width: '100%',
                height: 48,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.9 : 1,
                shadowColor: '#C9A84C',
                shadowOpacity: 0.45,
                shadowRadius: 8,
                elevation: 4,
                marginBottom: 10,
              })}
            >
              <AppIcon name="login" color="#0A0E1A" size={18} style={{ marginRight: 6 }} />
              <Text style={{ color: '#0A0E1A', fontSize: 14, fontWeight: '800' }}>
                {selectedLanguage === 'Telugu' ? 'సైన్ ఇన్ అవ్వండి' : selectedLanguage === 'Hindi' ? 'साइन इन करें' : 'Sign In to Proceed'}
              </Text>
            </Pressable>

            <Pressable
              onPress={redirectAfterCallToAstrologerProfile}
              style={{ paddingVertical: 10 }}
            >
              <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '600' }}>
                {selectedLanguage === 'Telugu' ? '← తిరిగి వెళ్ళు' : selectedLanguage === 'Hindi' ? '← वापस जाएं' : '← Go Back'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 4. Professional Confirmation Modal when User taps Back or End Call */}
      <Modal
        visible={confirmEndCallVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmEndCallVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 22,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#0D1527',
              borderRadius: 24,
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              padding: 24,
              alignItems: 'center',
              shadowColor: '#C9A84C',
              shadowOpacity: 0.35,
              shadowRadius: 16,
              elevation: 8,
            }}
          >
            {/* Warning Call End Icon */}
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                borderWidth: 1.5,
                borderColor: '#EF4444',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <AppIcon name="phone_disabled" color="#EF4444" size={30} />
            </View>

            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 8 }}>
              {cms.uiLabels?.endCallTitle || 'End Consultation Session?'}
            </Text>

            <Text style={{ color: '#CBD5E1', fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 20 }}>
              {cms.uiLabels?.endCallSubtitle || `Are you sure you want to end your active consultation with ${astro.name}? A comprehensive Vedic summary report will be prepared for you.`}
            </Text>

            {/* 1. Primary Button: Stay in Call (Golden) */}
            <Pressable
              onPress={() => setConfirmEndCallVisible(false)}
              style={({ pressed }) => ({
                width: '100%',
                height: 48,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.9 : 1,
                shadowColor: '#C9A84C',
                shadowOpacity: 0.45,
                shadowRadius: 8,
                elevation: 4,
                marginBottom: 10,
              })}
            >
              <AppIcon name="phone_in_talk" color="#0A0E1A" size={18} style={{ marginRight: 6 }} />
              <Text style={{ color: '#0A0E1A', fontSize: 14, fontWeight: '800' }}>
                {cms.uiLabels?.endCallCancel || 'Stay in Consultation'}
              </Text>
            </Pressable>

            {/* 2. Secondary Button: End Call (Red border) */}
            <Pressable
              onPress={() => {
                setConfirmEndCallVisible(false);
                endCall();
              }}
              style={({ pressed }) => ({
                width: '100%',
                height: 44,
                borderRadius: 14,
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                borderWidth: 1.5,
                borderColor: '#EF4444',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <AppIcon name="call_end" color="#EF4444" size={17} style={{ marginRight: 6 }} />
              <Text style={{ color: '#EF4444', fontSize: 13.5, fontWeight: '800' }}>
                {cms.uiLabels?.endCallConfirm || 'Yes, End Consultation'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
