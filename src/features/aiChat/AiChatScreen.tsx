import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { AnimatedPressable } from '@/components/AnimatedBox';
import { AppIcon } from '@/components/AppIcon';
import { AppImage } from '@/components/AppImage';
import { lh, Text, TextInput } from '@/components/Text';
import { MarkdownText } from '@/components/MarkdownText';
import { AppRoutes, go, push, useExtra } from '@/navigation/routes';
import { useAuthStore } from '@/features/auth/authStore';
import { useBirthProfileStore } from '@/services/birthProfileStore';
import { useCurrencyStore } from '@/services/currencyStore';
import {
  deductWalletBalance,
  getWalletBalance,
  rechargeWallet,
  subscribeWallet,
} from '@/services/walletService';
import { showConfirmDialog, showSnackBar } from '@/components/overlays';
import { withAlpha } from '@/theme/colors';
import {
  sendLiveAIChatMessage,
  stripTrailingAstrologerQuestions,
} from '@/services/astrologyService';
import {
  fetchAiChatInsights,
  PersonalAstrologyProfile,
  TimelineMilestone,
  YearComparisonOutlook,
} from '@/services/aiChatInsightsService';
import {
  AiChatCompareView,
  AiChatModeTabBar,
  AiChatProfileView,
  AiChatTabId,
  AiChatTimelineView,
} from './AiChatInsightsTabs';
import { generateConsultationSummaryReport } from '@/services/reportService';
import { AppLanguage, useLanguageStore, useTranslation } from '@/theme/languageStore';
import { useThemeColors } from '@/theme/themeStore';
import {
  isFemaleAstrologer,
  speakAstrologerText,
  stopAstrologerSpeech,
} from '@/services/speechService';
import { fetchAiAstrologers } from '@/services/homeDataService';
import { analyzeQueryClarification } from './aiChatClarification';
import { fillCmsTemplate, useAppScreensCmsStore } from '@/services/appScreensCmsStore';

// LayoutAnimation enabled globally hurts Android FlatList scrolling/heavy-load perf; keep local & lightweight.

export interface ChatMessage {
  isUser: boolean;
  text: string;
  time: string;
  recommendations?: string[];
  structured?: {
    conclusion?: string;
    timingWindow?: string;
    diagnosis?: {
      activeDasha?: string;
      keyHouses?: string;
      supportingFactors?: string[];
      contradictoryFactors?: string[];
    };
    whyAstroPariharSaysThis?: string[];
    confidence?: string;
    confidenceRationale?: string;
    pariharProtocol?: any;
  };
  modelUsed?: string;
  isClarification?: boolean;
}

export const LANGUAGES = [
  { code: 'Telugu', label: 'తెలుగు', full: 'తెలుగు (Telugu)' },
  { code: 'Hindi', label: 'हिन्दी', full: 'हिन्दी (Hindi)' },
  { code: 'Tamil', label: 'தமிழ்', full: 'தமிழ் (Tamil)' },
  { code: 'Kannada', label: 'ಕನ್ನಡ', full: 'ಕನ್ನಡ (Kannada)' },
  { code: 'Malayalam', label: 'മലയാളം', full: 'മലയാളം (Malayalam)' },
  { code: 'English', label: 'English', full: 'English (EN)' },
];

export const AI_MODELS = [
  { id: 'auto', name: 'Auto (Recommended)', icon: '⚡', desc: 'Optimal Astrological Synthesis & Fast Calculations' },
  { id: 'vedika-ai', name: 'Vedic Ephemeris AI', icon: '🔮', desc: 'High-Precision Vedic Ephemeris & Kundli Calculations' },
  { id: 'openai-gpt4o', name: 'Deep Synthesis AI', icon: '🧠', desc: 'Deep Astrological Synthesis & Sacred Counsel' },
];

export const ASTROLOGER_PERSONAS: Array<{
  id: string;
  name: string;
  title: string;
  emoji: string;
  color: string;
  gender: 'male' | 'female';
  voiceId: string;
}> = [
  { id: 'acharya-devavrat', name: 'Acharya Devavrat (AI)', title: 'Vedic Grandmaster & Dasha Guru', emoji: '🧘‍♂️', color: '#C9A84C', gender: 'male', voiceId: 'ash' },
  { id: 'vedika', name: 'AstroParihar AI', title: 'Autonomous Vedic Ephemeris Engine', emoji: '🔮', color: '#9370DB', gender: 'female', voiceId: 'coral' },
  { id: 'guru-brihaspati', name: 'Guru Brihaspati (AI)', title: 'Celestial Wisdom & Higher Dharma Guide', emoji: '🕉️', color: '#FF9800', gender: 'male', voiceId: 'onyx' },
  { id: 'astro-ananya', name: 'Astro Ananya (AI)', title: 'Nadi & Kundli Seer', emoji: '🌸', color: '#E91E63', gender: 'female', voiceId: 'coral' },
  { id: 'arjun-pandit', name: 'Arjun Pandit (AI)', title: 'Vedic Kundli Prodigy', emoji: '✨', color: '#2196F3', gender: 'male', voiceId: 'echo' },
  { id: 'ratna-vidya', name: 'Ratna Vidya AI', title: 'Planetary Gem Resonance Specialist', emoji: '💎', color: '#4CAF50', gender: 'female', voiceId: 'nova' },
];

const QUICK_PROMPTS_BY_LANG: Record<string, string[]> = {
  Telugu: [
    '🕉️ మంత్ర పరిహారం: నా గ్రహ శాంతికి ఏ నిత్య వేద మంత్రం & జప విధానం పాటించాలి?',
    '⬡ యంత్ర పరిహారం: దోష నివారణ మరియు సంపద కోసం ఏ సిద్ధి యంత్రాన్ని ఇంట్లో పూజించాలి?',
    '🔥 హోమ పరిహారం: నా జన్మ కుండలి శుద్ధికి ఏ పవిత్ర వైదిక హోమం లేదా హవనం చేయించాలి?',
    '🪔 ఇష్ట దేవత: నా ఇష్ట దేవత & కులదైవం ఎవరు? ఏ పుణ్యక్షేత్ర దర్శనం చేయాలి?',
    '💎 రత్న ధారణ: నా జాతక బలానికి ఏ భాగ్య రత్నం (Ratna) & లోహం ధరించాలి?',
    '📿 రుద్రాక్ష పరిహారం: నా నక్షత్రం, ఆరోగ్యం & మానసిక శాంతికి ఏ ముఖి రుద్రాక్ష అనుకూలం?',
    '🏠 వాస్తు పరిహారం: నా గృహం లేదా వ్యాపారంలో దోష నివారణకు ఏ వాస్తు పరిహారాలు చేయాలి?',
    '🤲 దానం & సేవ: కర్మ దోష విముక్తికి ఏ విధమైన దానం మరియు సేవ చేయాలి?',
  ],
  Hindi: [
    '🕉️ मंत्र परिहार: ग्रह शांति और आत्मिक बल हेतु मुझे कौन सा दैनिक वैदिक मंत्र जपना चाहिए?',
    '⬡ यंत्र परिहार: घर में सुख-समृद्धि एवं दोष निवारण हेतु कौन सा सिद्ध यंत्र स्थापित करें?',
    '🔥 होम परिहार: जन्म पत्रिका के ग्रह दोष शांति हेतु कौन सा वैदिक हवन/होम अनुष्ठान करवाएं?',
    '🪔 इष्ट देवता: मेरी कुंडली के अनुसार मेरे इष्ट देव कौन हैं और कौन सा तीर्थ परिहार करें?',
    '💎 रत्न धारण: कुंडली के शुभ ग्रहों को बल देने हेतु कौन सा भाग्यशाली रत्न व धातु धारण करें?',
    '📿 रुद्राक्ष परिहार: मेरे नक्षत्र, आरोग्य एवं मानसिक शांति हेतु कौन सा मुखी रुद्राक्ष शुभ है?',
    '🏠 वास्तु परिहार: घर और कार्यक्षेत्र में सकारात्मक ऊर्जा हेतु कौन से वास्तु उपाय करें?',
    '🤲 दान एवं सेवा: कर्म दोष निवारण एवं पुण्य फल प्राप्ति हेतु क्या दान व सेवा करनी चाहिए?',
  ],
  Tamil: [
    '🕉️ மந்திர பரிகாரம்: கிரக தோஷ நிவர்த்திக்கு நான் தினமும் ஜபிக்க வேண்டிய வேத மந்திரம் எது?',
    '⬡ எந்திர பரிகாரம்: வீட்டில் தோஷங்களை நீக்கி நலம் பெற எந்த சக்திவாய்ந்த எந்திரத்தை நிறுவ வேண்டும்?',
    '🔥 ஹோம பரிகாரம்: எனது ஜாதக தோஷ பரிகாரத்திற்கு எந்த புனித ஹோமம் செய்ய வேண்டும்?',
    '🪔 இஷ்ட தெய்வம்: எனது இஷ்ட தெய்வம் மற்றும் குலதெய்வம் யார்? எந்த கோவில் பரிகாரம் செய்ய வேண்டும்?',
    '💎 ரத்தின பரிகாரம்: எனது ஜாதகத்திற்கு அதிர்ஷ்டம் தரும் ராசிக் கல் மற்றும் உலோகம் எது?',
    '📿 ருத்ராட்ச பரிகாரம்: எனது நட்சத்திரம் மற்றும் ஆரோக்கியத்திற்கு உகந்த முக ருத்ராட்சம் எது?',
    '🏠 வாஸ்து பரிகாரம்: வீட்டில் நேர்மறை ஆற்றலை அதிகரிக்க என்ன வாஸ்து பரிகாரங்கள் செய்ய வேண்டும்?',
    '🤲 தானம் & சேவை: கர்ம வினைகள் நீங்க நான் செய்ய வேண்டிய முக்கிய தானங்கள் மற்றும் சேவைகள் என்ன?',
  ],
  Kannada: [
    '🕉️ ಮಂತ್ರ ಪರಿಹಾರ: ಗ್ರಹ ಶಾಂತಿಗಾಗಿ ನಾನು ನಿತ್ಯ ಜಪಿಸಬೇಕಾದ ವೈದಿಕ ಮಂತ್ರ ಯಾವುದು?',
    '⬡ ಯಂತ್ರ ಪರಿಹಾರ: ದೋಷ ನಿವಾರಣೆ ಮತ್ತು ಸಮೃದ್ಧಿಗಾಗಿ ಮನೆಯಲ್ಲಿ ಯಾವ ಸಿದ್ಧ ಯಂತ್ರ ಸ್ಥಾಪಿಸಬೇಕು?',
    '🔥 ಹೋಮ ಪರಿಹಾರ: ಕುಂಡಲಿ ದೋಷ ನಿವಾರಣೆಗೆ ಯಾವ ಪವಿತ್ರ ಹೋಮ/ಹವನ ಮಾಡಿಸಬೇಕು?',
    '🪔 ಇಷ್ಟ ದೇವತೆ: ನನ್ನ ಇಷ್ಟ ದೇವತೆ ಯಾರು ಮತ್ತು ಯಾವ ಪುಣ್ಯಕ್ಷೇತ್ರ ಪರಿಹಾರ ದರ್ಶಿಸಬೇಕು?',
    '💎 ರತ್ನ ಧಾರಣೆ: ನನ್ನ ಜನ್ಮ ಕುಂಡಲಿಗೆ ಶುಭ ನೀಡುವ ಅದೃಷ್ಟ ರತ್ನ ಮತ್ತು ಲೋಹ ಯಾವುದು?',
    '📿 ರುದ್ರಾಕ್ಷಿ ಪರಿಹಾರ: ನನ್ನ ನಕ್ಷತ್ರ ಮತ್ತು ಆರೋಗ್ಯಕ್ಕೆ ಯಾವ ಮುಖಿ ರುದ್ರಾಕ್ಷಿ ಧರಿಸಬೇಕು?',
    '🏠 ವಾಸ್ತು ಪರಿಹಾರ: ಮನೆ ಮತ್ತು ಕಾರ್ಯಸ್ಥಳದಲ್ಲಿ ಸುಖ-ಶಾಂತಿಗೆ ಯಾವ ವಾಸ್ತು ಪರಿಹಾರ ಮಾಡಬೇಕು?',
    '🤲 ದಾನ & ಸೇವೆ: ಕರ್ಮ ದೋಷ ಪರಿಹಾರಕ್ಕೆ ಯಾವ ವಿಶೇಷ ದಾನ ಮತ್ತು ಸೇವೆ ಮಾಡಬೇಕು?',
  ],
  Malayalam: [
    '🕉️ മന്ത്ര പരിഹാരം: ഗ്രഹദോഷ ശാന്തിക്കായി ഞാൻ നിത്യവും ജപിക്കേണ്ട വേദ മന്ത്രം ഏതാണ്?',
    '⬡ യന്ത്ര പരിഹാരം: ഗൃഹദോഷങ്ങൾ നീക്കി ഐശ്വര്യം വരാൻ ഏത് യന്ത്രമാണ് പ്രതിഷ്ഠിക്കേണ്ടത്?',
    '🔥 ഹോമ പരിഹാരം: ജാതക ദോഷ പരിഹാരത്തിനായി ചെയ്യേണ്ട വിശുദ്ധ ഹോമം ഏതാണ്?',
    '🪔 ഇഷ്ടദേവത: എന്റെ ഇഷ്ടദേവതയും കുലദേവതയും ആരാണ്? ഏത് ക്ഷേത്ര പരിഹാരമാണ് വേണ്ടത്?',
    '💎 രത്ന ധാരണം: എന്റെ കുണ്ഡലിക്ക് അനുയോജ്യമായ ഭാഗ്യ രത്നവും ലോഹവും ഏതാണ്?',
    '📿 രുദ്രാക്ഷ പരിഹാരം: എന്റെ നക്ഷത്രത്തിനും ആരോഗ്യത്തിനും ഉചിതമായ മുഖി രുദ്രാക്ഷം ഏതാണ്?',
    '🏠 വാസ്തു പരിഹാരം: വീട്ടിലെ ഊർജ്ജ സന്തുലനത്തിനായി എന്തെല്ലാം വാസ്തു പരിഹാരങ്ങൾ ചെയ്യണം?',
    '🤲 ദാനം & സേവ: കർമ്മദോഷ നിവാരണത്തിനായി എന്തെല്ലാം ദാനങ്ങളും സേവകളുമാണ് ചെയ്യേണ്ടത്?',
  ],
  English: [
    '🕉️ Mantra: What daily Vedic mantra & Japa protocol should I chant for planetary peace?',
    '⬡ Yantra: Which energized Yantra should I install at home to remove doshas & attract prosperity?',
    '🔥 Homa: Which sacred Vedic Homa is specifically suited for my chart & planetary doshas?',
    '🪔 Ishta Devata: Who is my Ishta Devata & Kuladevata, and which temple pariharam should I visit?',
    '💎 Gemstone: Which lucky Ratna (gemstone) and metal should I wear according to my Kundli?',
    '📿 Rudraksha: Which Mukhi Rudraksha is most auspicious for my nakshatra, health & mind?',
    '🏠 Vastu: What Vastu dosha remedies should I apply to balance energy in my living space?',
    '🤲 Dana & Seva: What specific charity (food, clothes, grains) should I perform for karmic balance?',
  ],
};

const PLACEHOLDERS_BY_LANG: Record<string, string> = {
  Telugu: 'జ్యోతిష్య ప్రశ్నను అడగండి...',
  Hindi: 'वैदिक प्रश्न यहाँ पूछें...',
  Tamil: 'உங்கள் கேள்வியைக் கேளுங்கள்...',
  Kannada: 'ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ...',
  Malayalam: 'നിങ്ങളുടെ ചോദ്യം ചോദിക്കുക...',
  English: 'Ask Acharya Devavrat...',
};



function getWelcomeMessage(lang: string, name: string, astroName: string = 'Acharya Devavrat') {
  const currentYear = new Date().getFullYear();
  const safeName = (name && name.trim() && name.trim() !== 'Devotee') ? name.trim() : 'Guest';
  const cms = useAppScreensCmsStore.getState().config.aiChat;
  const cmsRecs = cms.quickPromptsByLang?.[lang]?.length
    ? cms.quickPromptsByLang[lang]
    : (QUICK_PROMPTS_BY_LANG[lang] || QUICK_PROMPTS_BY_LANG.English);
  const cmsTemplate = cms.welcomeTemplatesByLang?.[lang] || cms.welcomeTemplatesByLang?.English;
  if (cmsTemplate) {
    return {
      content: fillCmsTemplate(cmsTemplate, { name: safeName, astroName, year: String(currentYear) }),
      recommendations: cmsRecs,
    };
  }
  if (lang === 'Telugu') {
    return {
      content: `**నమస్కారం మరియు శుభాశీస్సులు, ${safeName}!** 🙏\n\nనేను **${astroName}**, మీ వ్యక్తిగత వేద జ్యోతిష్య మార్గదర్శకుడిని. ${currentYear} సంవత్సరానికి సంబంధించి మీ **కుండలి, కెరీర్, వివాహం, ఆర్థిక స్థితి లేదా వేద పరిహారాల** గురించి ఏదైనా అడగండి. ఈరోజు మీకు ఎలా సహాయపడగలను?`,
      recommendations: QUICK_PROMPTS_BY_LANG.Telugu,
    };
  }
  if (lang === 'Hindi') {
    return {
      content: `**नमस्ते एवं आशीर्वाद, ${safeName}!** 🙏\n\nमैं **${astroName}** हूँ, आपका व्यक्तिगत वैदिक ज्योतिषी एवं आध्यात्मिक मार्गदर्शक। वर्ष ${currentYear} के लिए अपनी **कुंडली, करियर, विवाह, धन या वैदिक उपायों** के बारे में कोई भी प्रश्न पूछें। आज मैं आपका किस प्रकार मार्गदर्शन करूँ?`,
      recommendations: QUICK_PROMPTS_BY_LANG.Hindi,
    };
  }
  if (lang === 'Tamil') {
    return {
      content: `**வணக்கம் மற்றும் ஆசிகள், ${safeName}!** 🙏\n\nநான் **${astroName}**, உங்கள் தனிப்பட்ட வேத ஜோதிடர் மற்றும் ஆன்மீக வழிகாட்டி. ${currentYear} ஆம் ஆண்டிற்கான உங்கள் **ஜாதகம், தொழில், திருமணம் அல்லது பரிகாரங்கள்** பற்றி என்னிடம் கேளுங்கள். இன்று உங்களுக்கு எவ்வாறு உதவ முடியும்?`,
      recommendations: QUICK_PROMPTS_BY_LANG.Tamil,
    };
  }
  if (lang === 'Kannada') {
    return {
      content: `**ನಮಸ್ಕಾರ ಮತ್ತು ಶುಭಾಶೀರ್ವಾದಗಳು, ${safeName}!** 🙏\n\nನಾನು **${astroName}**, ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ವೈದಿಕ ಜ್ಯೋತಿಷಿ ಮತ್ತು ಆಧ್ಯಾತ್ಮಿಕ ಮಾರ್ಗದರ್ಶಕ. ${currentYear} ವರ್ಷಕ್ಕೆ ಸಂಬಂಧಿಸಿದ ನಿಮ್ಮ **ಕುಂಡಲಿ, ವೃತ್ತಿ, ವಿವಾಹ ಅಥವಾ ಪರಿಹಾರಗಳ** ಬಗ್ಗೆ ಕೇಳಿ. ಇಂದು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?`,
      recommendations: QUICK_PROMPTS_BY_LANG.Kannada,
    };
  }
  if (lang === 'Malayalam') {
    return {
      content: `**നമസ്കാരം, അനുഗ്രഹങ്ങൾ, ${safeName}!** 🙏\n\nഞാൻ **${astroName}**, നിങ്ങളുടെ വ്യക്തിഗത വൈദിക ജ്യോതിഷിയും ആത്മീയ വഴികാട്ടിയും. ${currentYear} വർഷത്തെ നിങ്ങളുടെ **ജാതകം, തൊഴിൽ, വിവാഹം അല്ലെങ്കിൽ പരിഹാരങ്ങൾ** സംബന്ധിച്ച് എന്തും ചോദിക്കാം. ഇന്ന് ഞാൻ നിങ്ങളെ എങ്ങനെ സഹായിക്കണം?`,
      recommendations: QUICK_PROMPTS_BY_LANG.Malayalam,
    };
  }
  return {
    content: `**Namaste and blessings, ${safeName}!** 🙏\n\nI am **${astroName}**, your personal Vedic Astrologer & spiritual guide. Ask me any question about your **Kundli, career, marriage, finances, planetary dashas, or daily remedies** for ${currentYear}. How may I guide your chart today?`,
    recommendations: QUICK_PROMPTS_BY_LANG.English,
  };
}

export function currentTime(now = new Date()) {
  const h = now.getHours() > 12 ? now.getHours() - 12 : now.getHours() || 12;
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;
}

function approxCos(a: number): number {
  return a < 1.57 ? 1 - (a * a) / 2 : a < 3.14 ? (-(a - 3.14) * (a - 3.14)) / 2 + 1 - 1 : ((a - 3.14) * (a - 3.14)) / 2 - 1;
}
const approxSin = (a: number) => approxCos(a - 1.5708);

const WHATSAPP_DOODLE_EMOJIS = [
  '✨', '🌙', '🔮', '🕉️', '☀️', '🪐', '🪷', '⭐', '🔔', '🌿',
  '🕯️', '🌸', '🕊️', '📜', '💎', '☕', '💬', '🎵', '💖', '🔆',
  '🌟', '🧘', '☸️', '📿', '🎯', '🌞', '🌌', '🪄', '☁️', '🌺',
  '⏳', '🔭', '🌈', '💫', '📖', '🍵', '🍂', '🌻', '🧿', '🍀',
  '🔥', '🌊', '🪔', '🛡️', '🎶', '💌', '🧭', '🌠',
];

const WhatsAppBackground = React.memo(function WhatsAppBackground() {
  const { width, height } = useWindowDimensions();

  // WhatsApp-style scattered doodle emojis
  const doodleItems = useMemo(() => {
    const colSpacing = 74;
    const rowSpacing = 80;
    const cols = Math.ceil(width / colSpacing) + 2;
    const rows = Math.ceil(height / rowSpacing) + 2;
    const items: {
      id: string;
      emoji: string;
      x: number;
      y: number;
      rotation: string;
      size: number;
      opacity: number;
    }[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = r * 19 + c * 31;
        const emojiIndex = (seed + (r % 7) * 5) % WHATSAPP_DOODLE_EMOJIS.length;
        const emoji = WHATSAPP_DOODLE_EMOJIS[emojiIndex];
        const staggerX = r % 2 === 1 ? colSpacing * 0.5 : 0;
        const jitterX = (seed % 7) - 3;
        const jitterY = ((seed * 3) % 7) - 3;
        const x = c * colSpacing + staggerX + jitterX - 8;
        const y = r * rowSpacing + jitterY - 8;
        const rotation = `${((seed * 11) % 46) - 23}deg`;
        const size = 15 + (seed % 5);
        const opacity = 0.085 + ((seed % 4) * 0.01); // 0.085 to 0.115 subtle watermark opacity

        items.push({
          id: `d_${r}_${c}`,
          emoji,
          x,
          y,
          rotation,
          size,
          opacity,
        });
      }
    }
    return items;
  }, [width, height]);

  // Subtle micro constellation lines & dots between doodles
  const { lines, dots } = useMemo(() => {
    const spacing = 104;
    let l = '';
    let d = '';
    for (let x = 0; x < width + spacing; x += spacing) {
      for (let y0 = 0; y0 < height + spacing; y0 += spacing) {
        const y = y0 + (Math.floor(x / spacing) % 2 === 0 ? 36 : 0);
        const r = 5;
        for (let i = 0; i < 4; i++) {
          const angle = (i * 90 * 3.14159) / 180;
          l += `M${x} ${y}L${x + r * approxCos(angle)} ${y + r * approxSin(angle)}`;
        }
        d += `M${x - 1.5} ${y}a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0`;
      }
    }
    return { lines: l, dots: d };
  }, [width, height]);

  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: '#EFE7DE',
        overflow: 'hidden',
      }}
    >
      {/* WhatsApp parchment beige base */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#EFE7DE' }} />

      {/* Subtle micro constellation lines */}
      <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
        <Path d={lines} stroke="#D4C9B8" strokeWidth={0.8} fill="none" opacity={0.3} />
        <Path d={dots} fill="#D4C9B8" opacity={0.35} />
      </Svg>

      {/* Scattered WhatsApp doodle emojis wallpaper */}
      {doodleItems.map((item) => (
        <Text
          key={item.id}
          style={{
            position: 'absolute',
            left: item.x,
            top: item.y,
            fontSize: item.size,
            opacity: item.opacity,
            transform: [{ rotate: item.rotation }],
          }}
        >
          {item.emoji}
        </Text>
      ))}
    </View>
  );
});

const TypingDot = React.memo(function TypingDot({ delayMs }: { delayMs: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(withTiming(-4, { duration: 280 }), withTiming(0, { duration: 280 }), withTiming(0, { duration: 260 })),
        -1,
        false
      )
    );
  }, [delayMs, y]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ marginHorizontal: 1.5, width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#C9A84C' }, animStyle]} />;
});

const TypingIndicator = React.memo(function TypingIndicator({ language = 'English', astrologerName = 'Astrologer' }: { language?: string; astrologerName?: string }) {
  const cms = useAppScreensCmsStore((s) => s.config.aiChat);
  const tipText =
    cms.typingTipByLang?.[language] ||
    (language === 'Telugu' || language === 'te'
      ? 'మీ జన్మ కుండలి మరియు గ్రహ గోచారాలను విశ్లేషిస్తున్నారు...'
      : language === 'Hindi' || language === 'hi'
        ? 'आपकी जन्म कुंडली और ग्रह गोचर का विश्लेषण हो रहा है...'
        : 'Analyzing your Janam Kundli & planetary transits...');

  return (
    <View style={{ paddingBottom: 8, paddingLeft: 4, flexDirection: 'row', alignItems: 'flex-start' }} testID="aiChat.typing">
      <View style={{ width: 30, height: 30, borderRadius: 15, marginRight: 6, backgroundColor: '#8B1A1A', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        <Text style={{ fontSize: 13 }}>🔮</Text>
      </View>
      <View style={{
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        borderBottomLeftRadius: 2,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        elevation: 2,
        maxWidth: '85%',
        borderWidth: 1,
        borderColor: 'rgba(201, 168, 76, 0.4)',
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
          <Text style={{ color: '#8B1A1A', fontSize: 11, fontWeight: '800', marginRight: 6 }}>
            {astrologerName}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TypingDot delayMs={0} />
            <TypingDot delayMs={150} />
            <TypingDot delayMs={300} />
          </View>
        </View>
        <Text style={{ color: '#4B5563', fontSize: 11, fontWeight: '600', lineHeight: 15 }}>
          {tipText}
        </Text>
      </View>
    </View>
  );
});

export const STRUCTURED_CARD_STRINGS: Record<string, {
  activeDasha: string;
  hideEvidence: string;
  viewEvidence: string;
  recommendedHomam: string;
  mantra: string;
}> = {
  Telugu: {
    activeDasha: '✦ ప్రస్తుత దశ:',
    hideEvidence: '▲ జ్యోతిష్య ఆధారాలను దాచు',
    viewEvidence: '▼ జ్యోతిష్య ఆధారాన్ని చూడండి',
    recommendedHomam: '🕉️ సూచించిన హోమం:',
    mantra: 'మంత్రం:',
  },
  te: {
    activeDasha: '✦ ప్రస్తుత దశ:',
    hideEvidence: '▲ జ్యోతిష్య ఆధారాలను దాచు',
    viewEvidence: '▼ జ్యోతిష్య ఆధారాన్ని చూడండి',
    recommendedHomam: '🕉️ సూచించిన హోమం:',
    mantra: 'మంత్రం:',
  },
  Hindi: {
    activeDasha: '✦ सक्रिय दशा:',
    hideEvidence: '▲ ज्योतिषीय प्रमाण छिपाएं',
    viewEvidence: '▼ ज्योतिषीय आधार देखें',
    recommendedHomam: '🕉️ अनुशंसित हवन / होम:',
    mantra: 'मंत्र:',
  },
  hi: {
    activeDasha: '✦ सक्रिय दशा:',
    hideEvidence: '▲ ज्योतिषीय प्रमाण छिपाएं',
    viewEvidence: '▼ ज्योतिषीय आधार देखें',
    recommendedHomam: '🕉️ अनुशंसित हवन / होम:',
    mantra: 'मंत्र:',
  },
  Tamil: {
    activeDasha: '✦ தற்போதைய தசை:',
    hideEvidence: '▲ ஜோதிட ஆதாரங்களை மறைக்கவும்',
    viewEvidence: '▼ ஜோதிட அடிப்படையைக் காண்க',
    recommendedHomam: '🕉️ பரிந்துரைக்கப்பட்ட ஹோமம்:',
    mantra: 'மந்திரம்:',
  },
  ta: {
    activeDasha: '✦ தற்போதைய தசை:',
    hideEvidence: '▲ ஜோதிட ஆதாரங்களை மறைக்கவும்',
    viewEvidence: '▼ ஜோதிட அடிப்படையைக் காண்க',
    recommendedHomam: '🕉️ பரிந்துரைக்கப்பட்ட ஹோமம்:',
    mantra: 'மந்திரம்:',
  },
  Kannada: {
    activeDasha: '✦ ಪ್ರಸ್ತುತ ದಶೆ:',
    hideEvidence: '▲ ಜ್ಯೋತಿಷ್ಯ ಪುರಾವೆ ಮರೆಮಾಡಿ',
    viewEvidence: '▼ ಜ್ಯೋತಿಷ್ಯ ಆಧಾರ ನೋಡಿ',
    recommendedHomam: '🕉️ ಸೂಚಿಸಿದ ಹೋಮ:',
    mantra: 'ಮಂತ್ರ:',
  },
  kn: {
    activeDasha: '✦ ಪ್ರಸ್ತುತ ದಶೆ:',
    hideEvidence: '▲ ಜ್ಯೋತಿಷ್ಯ ಪುರಾವೆ ಮರೆಮಾಡಿ',
    viewEvidence: '▼ ಜ್ಯೋತಿಷ್ಯ ಆಧಾರ ನೋಡಿ',
    recommendedHomam: '🕉️ ಸೂಚಿಸಿದ ಹೋಮ:',
    mantra: 'ಮಂತ್ರ:',
  },
  Malayalam: {
    activeDasha: '✦ നിലവിലെ ദശ:',
    hideEvidence: '▲ ജ്യോതിഷ തെളിവുകൾ മറയ്ക്കുക',
    viewEvidence: '▼ ജ്യോതിഷ അടിസ്ഥാനം കാണുക',
    recommendedHomam: '🕉️ നിർദ്ദേശിച്ച ഹോമം:',
    mantra: 'മന്ത്രം:',
  },
  ml: {
    activeDasha: '✦ നിലവിലെ ദശ:',
    hideEvidence: '▲ ജ്യോതിഷ തെളിവുകൾ മറയ്ക്കുക',
    viewEvidence: '▼ ജ്യോതിഷ അടിസ്ഥാനം കാണുക',
    recommendedHomam: '🕉️ നിർദ്ദേശിച്ച ഹോമം:',
    mantra: 'മന്ത്രം:',
  },
  English: {
    activeDasha: '✦ Active Dasha:',
    hideEvidence: '▲ Hide Astrological Evidence',
    viewEvidence: '▼ View Astrological Basis',
    recommendedHomam: '🕉️ Recommended Homam:',
    mantra: 'Mantra:',
  },
  en: {
    activeDasha: '✦ Active Dasha:',
    hideEvidence: '▲ Hide Astrological Evidence',
    viewEvidence: '▼ View Astrological Basis',
    recommendedHomam: '🕉️ Recommended Homam:',
    mantra: 'Mantra:',
  },
};

export const SUBTITLE_BY_LANG: Record<string, string> = {
  Telugu: 'ఆన్‌లైన్ • సర్టిఫైడ్ వేద AI జ్యోతిష్యులు',
  Hindi: 'ऑनलाइन • प्रमाणित वैदिक एआई ज्योतिषी',
  Tamil: 'ஆன்லைன் • சான்றளிக்கப்பட்ட வேத AI ஜோதிடர்',
  Kannada: 'ಆನ್‌ಲೈನ್ • ಪ್ರಮಾಣೀಕೃತ ವೈದಿಕ AI ಜ್ಯೋತಿಷಿ',
  Malayalam: 'ഓൺലൈൻ • സർട്ടിഫൈഡ് വൈദിക AI ജ്യോതിഷി',
  English: 'Online • Certified Vedic AI Astrologer',
};

export const BALANCE_LABEL_BY_LANG: Record<string, string> = {
  Telugu: 'బ్యాలెన్స్: ',
  Hindi: 'बैलेंस: ',
  Tamil: 'இருப்பு: ',
  Kannada: 'ಬ್ಯಾಲೆನ್ಸ್: ',
  Malayalam: 'ബാലൻസ്: ',
  English: 'Balance: ',
};

export const FREE_PROMPTS_LABEL: Record<string, (n: number) => string> = {
  Telugu: (n) => `⚡ ${n} ఉచిత ప్రశ్నలు`,
  Hindi: (n) => `⚡ ${n} मुफ्त प्रश्न`,
  Tamil: (n) => `⚡ ${n} இலவச கேள்விகள்`,
  Kannada: (n) => `⚡ ${n} ಉಚಿತ ಪ್ರಶ್ನೆಗಳು`,
  Malayalam: (n) => `⚡ ${n} സൗജന്യ ചോദ്യങ്ങൾ`,
  English: (n) => `⚡ ${n} Free Prompts`,
};

export const PROMPT_COST_LABEL: Record<string, (cost: string) => string> = {
  Telugu: (cost) => `⚡ ${cost} / ప్రశ్న`,
  Hindi: (cost) => `⚡ ${cost} / प्रश्न`,
  Tamil: (cost) => `⚡ ${cost} / கேள்வி`,
  Kannada: (cost) => `⚡ ${cost} / ಪ್ರಶ್ನೆ`,
  Malayalam: (cost) => `⚡ ${cost} / ചോദ്യം`,
  English: (cost) => `⚡ ${cost} / prompt`,
};

export const RECHARGE_LABEL_BY_LANG: Record<string, string> = {
  Telugu: '+ రీఛార్జ్ ↗',
  Hindi: '+ रिचार्ज ↗',
  Tamil: '+ ரீசார்ஜ் ↗',
  Kannada: '+ ರೀಚಾರ್ಜ್ ↗',
  Malayalam: '+ റീചാർജ് ↗',
  English: '+ Recharge ↗',
};

export const AUDIO_LABEL_BY_LANG: Record<string, { listen: string; stop: string }> = {
  Telugu: { listen: 'వినండి', stop: 'ఆపండి' },
  Hindi: { listen: 'सुनें', stop: 'रोकें' },
  Tamil: { listen: 'கேளுங்கள்', stop: 'நிறுத்து' },
  Kannada: { listen: 'ಕೇಳಿ', stop: 'ನಿಲ್ಲಿಸಿ' },
  Malayalam: { listen: 'കേൾക്കുക', stop: 'നിർത്തുക' },
  English: { listen: 'Listen', stop: 'Stop' },
};

export const AUTH_PLACEHOLDER: Record<string, string> = {
  Telugu: 'ప్రశ్నలు అడగడానికి సైన్ ఇన్ చేయండి...',
  Hindi: 'प्रश्न पूछने के लिए साइन इन करें...',
  Tamil: 'கேள்விகள் கேட்க உள்நுழையவும்...',
  Kannada: 'ಪ್ರಶ್ನೆ ಕೇಳಲು ಸೈನ್ ಇನ್ ಮಾಡಿ...',
  Malayalam: 'ചോദ്യങ്ങൾ ചോദിക്കാൻ സൈൻ ഇൻ ചെയ്യുക...',
  English: 'Sign in to ask questions...',
};

export function localizeAstrologicalString(text: string, lang: string): string {
  if (!text) return '';
  const normLang =
    /telugu|^te$/i.test(lang || '') ? 'Telugu' :
    /hindi|^hi$/i.test(lang || '') ? 'Hindi' :
    /tamil|^ta$/i.test(lang || '') ? 'Tamil' :
    /kannada|^kn$/i.test(lang || '') ? 'Kannada' :
    /malayalam|^ml$/i.test(lang || '') ? 'Malayalam' : 'English';

  if (normLang === 'English') return text;

  const EXACT_MAP: Record<string, Record<string, string>> = {
    'Next 3 to 6 Months (Auspicious Transit Window)': {
      Telugu: 'రాబోయే 3 నుండి 6 నెలలు (శుభ గోచార సమయం)',
      Hindi: 'आगामी 3 से 6 महीने (शुभ गोचर कालखंड)',
      Tamil: 'அடுத்த 3 முதல் 6 மாதங்கள் (சுப பெயர்ச்சி காலம்)',
      Kannada: 'ಮುಂದಿನ 3 ರಿಂದ 6 ತಿಂಗಳು (ಶುಭ ಸಂಚಾರ ಕಾಲ)',
      Malayalam: 'അടുത്ത 3 മുതൽ 6 മാസം വരെ (ശുഭ ഗ്രഹ സഞ്ചാര സമയം)',
    },
    'Lagna and Moon sign equilibrium provides emotional stability.': {
      Telugu: 'లగ్నం మరియు చంద్ర రాశి సమతుల్యత మానసిక స్థిరత్వాన్ని మరియు స్పష్టతను ఇస్తుంది.',
      Hindi: 'लग्न और चंद्र राशि का संतुलन मानसिक शांति और स्पष्टता प्रदान करता है।',
      Tamil: 'லக்னம் மற்றும் சந்திர ராசியின் சமநிலை மன அமைதியைத் தருகிறது.',
      Kannada: 'ಲಗ್ನ ಮತ್ತು ಚಂದ್ರ ರಾಶಿಯ ಸಮತೋಲನವು ಮಾನಸಿಕ ಸ್ಥಿರತೆಯನ್ನು ನೀಡುತ್ತದೆ.',
      Malayalam: 'ലഗ്നത്തിന്റെയും ചന്ദ്ര രാശിയുടെയും സന്തുലിതാവസ്ഥ മാനസിക സ്ഥിരത നൽകുന്നു.',
    },
    'Mahadasha lord aligns with core enterprise.': {
      Telugu: 'మహాదశాధిపతి మీ ప్రధాన లక్ష్యాలు మరియు కార్యసిద్ధికి అనుకూలంగా ఉన్నారు.',
      Hindi: 'महादशाधिपति मुख्य कार्यों और उन्नति के अनुकूल संरेखित हैं।',
      Tamil: 'மகாதிசாதிபதி முக்கிய முயற்சிகளுக்கு சாதகமாக உள்ளார்.',
      Kannada: 'ಮಹಾದಶಾಧಿಪತಿಯು ಮುಖ್ಯ ಕಾರ್ಯಸಾಧನೆಗೆ ಪೂರಕವಾಗಿದ್ದಾರೆ.',
      Malayalam: 'മഹാദശാധിപൻ നിങ്ങളുടെ പ്രധാന ലക്ഷ്യങ്ങൾക്ക് അനുകൂലമായി നിലകൊള്ളുന്നു.',
    },
    'Remedial resonance accelerates obstacle dissolution.': {
      Telugu: 'వేద పరిహారాల ఆచరణ ఆటంకాలను వేగంగా తొలగిస్తుంది.',
      Hindi: 'शास्त्रोक्त वैदिक उपायों का अनुष्ठान बाधाओं का शीघ्र निवारण करता है।',
      Tamil: 'பரிகாரங்களின் சக்தி தடைகளை விரைவாக நீக்குகிறது.',
      Kannada: 'ಪರಿಹಾರಗಳ ಆಚರಣೆಯು ಅಡೆತಡೆಗಳನ್ನು ಶೀಘ್ರವಾಗಿ ನಿವಾರಿಸುತ್ತದೆ.',
      Malayalam: 'പരിഹാര ക്രിയകൾ തടസ്സങ്ങളെ വേഗത്തിൽ ഇല്ലാതാക്കുന്നു.',
    },
    'Lagna Lord (Benefic) in favorable quadrant': {
      Telugu: 'లగ్నాధిపతి కేంద్ర స్థానంలో శుభ బలాన్ని కలిగి ఉన్నారు.',
      Hindi: 'लग्नेश केंद्र भाव में शुभ स्थिति में हैं।',
      Tamil: 'லக்னாதிபதி கேந்திர ஸ்தானத்தில் சுப பலத்துடன் உள்ளார்.',
      Kannada: 'ಲಗ್ನಾಧಿಪತಿಯು ಕೇಂದ್ರ ಸ್ಥಾನದಲ್ಲಿ ಶುಭ ಬಲ ಹೊಂದಿದ್ದಾರೆ.',
      Malayalam: 'ലഗ്നാധിപൻ കേന്ദ്ര സ്ഥാനത്ത് ശുഭ ബലത്തോടെ സ്ഥിതി ചെയ്യുന്നു.',
    },
    'Benefic transit of Jupiter amplifying auspicious results': {
      Telugu: 'గురు శుభ సంచారం సత్ఫలితాలను మరింత వృద్ధి చేస్తోంది.',
      Hindi: 'बृहस्पति का शुभ गोचर सकारात्मक परिणामों को बढ़ा रहा है।',
      Tamil: 'குருவின் சுப பெயர்ச்சி நற்பலன்களை அதிகரிக்கிறது.',
      Kannada: 'ಗುರುವಿನ ಶುಭ ಸಂಚಾರವು ಸತ್ಫಲಗಳನ್ನು ವೃದ್ಧಿಸುತ್ತಿದೆ.',
      Malayalam: 'വ്യാഴത്തിന്റെ ശുഭ സഞ്ചാരം സത്ഫലങ്ങൾ വർദ്ധിപ്പിക്കുന്നു.',
    },
  };

  const trimmed = text.trim();
  if (EXACT_MAP[trimmed]?.[normLang]) {
    return EXACT_MAP[trimmed][normLang];
  }

  let result = text;

  const PLANET_MAP: Record<string, Record<string, string>> = {
    Jupiter: { Telugu: 'గురు', Hindi: 'गुरु', Tamil: 'குரு', Kannada: 'ಗುರು', Malayalam: 'വ്യാഴ' },
    Mercury: { Telugu: 'బుధ', Hindi: 'बुध', Tamil: 'புதன்', Kannada: 'ಬುಧ', Malayalam: 'ബുധ' },
    Saturn: { Telugu: 'శని', Hindi: 'शनि', Tamil: 'சனி', Kannada: 'ಶನಿ', Malayalam: 'ശനി' },
    Venus: { Telugu: 'శుక్ర', Hindi: 'शुक्र', Tamil: 'சுக்கிர', Kannada: 'ಶುಕ್ರ', Malayalam: 'ശുക്ര' },
    Mars: { Telugu: 'కుజ', Hindi: 'मंगल', Tamil: 'செவ்வாய்', Kannada: 'ಮಂಗಳ', Malayalam: 'ചൊവ്വ' },
    Sun: { Telugu: 'సూర్య', Hindi: 'सूर्य', Tamil: 'சூரிய', Kannada: 'ಸೂರ್ಯ', Malayalam: 'സൂര്യ' },
    Moon: { Telugu: 'చంద్ర', Hindi: 'चंद्र', Tamil: 'சந்திர', Kannada: 'ಚಂದ್ರ', Malayalam: 'ചന്ദ്ര' },
    Rahu: { Telugu: 'రాహు', Hindi: 'राहु', Tamil: 'ராகு', Kannada: 'ರಾಹು', Malayalam: 'രാഹു' },
    Ketu: { Telugu: 'కేతు', Hindi: 'केतु', Tamil: 'கேது', Kannada: 'ಕೇತು', Malayalam: 'കേതു' },
  };

  const DASHA_MAP: Record<string, Record<string, string>> = {
    Mahadasha: { Telugu: 'మహాదశ', Hindi: 'महादशा', Tamil: 'மகாதிசை', Kannada: 'ಮಹಾದಶೆ', Malayalam: 'മഹാദശ' },
    Antardasha: { Telugu: 'అంతర్దశ', Hindi: 'अंतर्दशा', Tamil: 'புத்தி', Kannada: 'ಅಂತರ್ದಶೆ', Malayalam: 'അപഹാരം' },
    Bhukti: { Telugu: 'భుక్తి', Hindi: 'भुक्ति', Tamil: 'புக்தி', Kannada: 'ಭುಕ್ತಿ', Malayalam: 'ഭുക്തി' },
  };

  const ZODIAC_MAP: Record<string, Record<string, string>> = {
    Aries: { Telugu: 'మేషం (Mesha)', Hindi: 'मेष', Tamil: 'மேஷம்', Kannada: 'ಮೇಷ', Malayalam: 'മേടം' },
    Taurus: { Telugu: 'వృషభం (Vrishabha)', Hindi: 'वृषभ', Tamil: 'ரிஷபம்', Kannada: 'ವೃಷಭ', Malayalam: 'ഇടവം' },
    Gemini: { Telugu: 'మిథునం (Mithuna)', Hindi: 'मिथुन', Tamil: 'மிதுனம்', Kannada: 'ಮಿಥುನ', Malayalam: 'മിഥുനം' },
    Cancer: { Telugu: 'కర్కాటకం (Karkataka)', Hindi: 'कर्क', Tamil: 'கடகம்', Kannada: 'ಕರ್ಕಾಟಕ', Malayalam: 'കർക്കടകം' },
    Leo: { Telugu: 'సింహం (Simha)', Hindi: 'सिंह', Tamil: 'சிம்மம்', Kannada: 'ಸಿಂಹ', Malayalam: 'ചിങ്ങം' },
    Virgo: { Telugu: 'కన్య (Kanya)', Hindi: 'कन्या', Tamil: 'கன்னி', Kannada: 'ಕನ್ಯಾ', Malayalam: 'കന്നി' },
    Libra: { Telugu: 'తుల (Tula)', Hindi: 'तुला', Tamil: 'துலாம்', Kannada: 'ತುಲಾ', Malayalam: 'തുലാം' },
    Scorpio: { Telugu: 'వృశ్చికం (Vrischika)', Hindi: 'वृश्चिक', Tamil: 'விருச்சிகம்', Kannada: 'ವೃಶ್ಚಿಕ', Malayalam: 'വൃശ്ചികം' },
    Sagittarius: { Telugu: 'ధనుస్సు (Dhanu)', Hindi: 'धनु', Tamil: 'தனுசு', Kannada: 'ಧನುಸ್ಸು', Malayalam: 'ധനു' },
    Capricorn: { Telugu: 'మకరం (Makara)', Hindi: 'मकर', Tamil: 'மகரம்', Kannada: 'ಮಕರ', Malayalam: 'മകരം' },
    Aquarius: { Telugu: 'కుంభం (Kumbha)', Hindi: 'कुंभ', Tamil: 'கும்பம்', Kannada: 'ಕುಂಭ', Malayalam: 'കുംഭം' },
    Pisces: { Telugu: 'మీనం (Meena)', Hindi: 'मीन', Tamil: 'மீனம்', Kannada: 'ಮೀನ', Malayalam: 'മീനം' },
  };

  const HOMAM_MAP: Record<string, Record<string, string>> = {
    'Navagraha Homam': { Telugu: 'నవగ్రహ హోమం', Hindi: 'नवग्रह हवन', Tamil: 'நவக்கிரக ஹோமம்', Kannada: 'ನವಗ್ರಹ ಹೋಮ', Malayalam: 'നവഗ്രഹ ഹോമം' },
    'Maha Mrityunjaya Homam': { Telugu: 'మహా మృత్యుంజయ హోమం', Hindi: 'महामृत्युंजय हवन', Tamil: 'மகா மிருத்யுஞ்சய ஹோமம்', Kannada: 'ಮಹಾ ಮೃತ್ಯುಂಜಯ ಹೋಮ', Malayalam: 'മഹാ മൃത്യുഞ്ജയ ഹോമം' },
    'Ganapathi Homam': { Telugu: 'గణపతి హోమం', Hindi: 'गणपति हवन', Tamil: 'கணபதி ஹோமம்', Kannada: 'ಗಣಪತಿ ಹೋಮ', Malayalam: 'ഗണപതി ഹോമം' },
    'Chandi Homam': { Telugu: 'చండీ హోమం', Hindi: 'चंडी हवन', Tamil: 'சண்டி ஹோமம்', Kannada: 'ಚಂಡೀ ಹೋಮ', Malayalam: 'ചണ്ഡീ ഹോമം' },
    'Sudarshana Homam': { Telugu: 'సుదర్శన హోమం', Hindi: 'सुदर्शन हवन', Tamil: 'சுதர்சன ஹோமம்', Kannada: 'ಸುದರ್ಶನ ಹೋಮ', Malayalam: 'സുദർശന ഹോമം' },
  };

  Object.keys(HOMAM_MAP).forEach((h) => {
    const loc = HOMAM_MAP[h][normLang];
    if (loc) result = result.replace(new RegExp(h, 'gi'), loc);
  });

  Object.keys(PLANET_MAP).forEach((planet) => {
    const localized = PLANET_MAP[planet][normLang];
    if (localized) {
      result = result.replace(new RegExp(`\\b${planet}\\b`, 'g'), localized);
    }
  });

  Object.keys(DASHA_MAP).forEach((d) => {
    const localized = DASHA_MAP[d][normLang];
    if (localized) {
      result = result.replace(new RegExp(`\\b${d}\\b`, 'g'), localized);
    }
  });

  Object.keys(ZODIAC_MAP).forEach((z) => {
    const localized = ZODIAC_MAP[z][normLang];
    if (localized) {
      result = result.replace(new RegExp(`\\b${z}\\b`, 'g'), localized);
    }
  });

  if (result.includes('Auspicious Transit Window') || result.includes('Transit Window')) {
    const transMap: Record<string, string> = {
      Telugu: 'శుభ గోచార సమయం',
      Hindi: 'शुभ गोचर कालखंड',
      Tamil: 'சுப பெயர்ச்சி காலம்',
      Kannada: 'ಶುಭ ಸಂಚಾರ ಕಾಲ',
      Malayalam: 'ശുഭ ഗ്രഹ സഞ്ചാര സമയം',
    };
    if (transMap[normLang]) {
      result = result.replace(/Auspicious Transit Window/gi, transMap[normLang]);
      result = result.replace(/Transit Window/gi, transMap[normLang]);
    }
  }

  const nextMonthsMatch = result.match(/Next\s+(\d+)\s+to\s+(\d+)\s+Months/i);
  if (nextMonthsMatch) {
    const m1 = nextMonthsMatch[1];
    const m2 = nextMonthsMatch[2];
    const monthsMap: Record<string, string> = {
      Telugu: `రాబోయే ${m1} నుండి ${m2} నెలలు`,
      Hindi: `आगामी ${m1} से ${m2} महीने`,
      Tamil: `அடுத்த ${m1} முதல் ${m2} மாதங்கள்`,
      Kannada: `ಮುಂದಿನ ${m1} ರಿಂದ ${m2} ತಿಂಗಳು`,
      Malayalam: `അടുത്ത ${m1} മുതൽ ${m2} മാസം വരെ`,
    };
    if (monthsMap[normLang]) {
      result = result.replace(nextMonthsMatch[0], monthsMap[normLang]);
    }
  }

  return result;
}

const StructuredAnalysisCard = React.memo(function StructuredAnalysisCard({ structured, language }: { structured: ChatMessage['structured']; language: string }) {
  const [expanded, setExpanded] = useState(false);
  const cms = useAppScreensCmsStore((s) => s.config.aiChat);
  if (!structured) return null;

  const normLang =
    /telugu|^te$/i.test(language || '') ? 'Telugu' :
    /hindi|^hi$/i.test(language || '') ? 'Hindi' :
    /tamil|^ta$/i.test(language || '') ? 'Tamil' :
    /kannada|^kn$/i.test(language || '') ? 'Kannada' :
    /malayalam|^ml$/i.test(language || '') ? 'Malayalam' : 'English';

  const cardLabels =
    cms.structuredCardStringsByLang?.[normLang] ||
    STRUCTURED_CARD_STRINGS[normLang] ||
    STRUCTURED_CARD_STRINGS.English;
  const timingWindowText = structured.timingWindow ? localizeAstrologicalString(structured.timingWindow, normLang) : null;
  const conclusionText = structured.conclusion ? localizeAstrologicalString(structured.conclusion, normLang) : null;
  const activeDashaText = structured.diagnosis?.activeDasha ? localizeAstrologicalString(structured.diagnosis.activeDasha, normLang) : null;
  const confidenceText = structured.confidence ? String(structured.confidence).trim() : '';
  const confidenceRationale = structured.confidenceRationale
    ? localizeAstrologicalString(structured.confidenceRationale, normLang)
    : '';
  const confColor = /strong|high/i.test(confidenceText)
    ? '#1B5E20'
    : /mixed|caut/i.test(confidenceText)
    ? '#B45309'
    : '#8B5A00';
  const confBg = /strong|high/i.test(confidenceText)
    ? 'rgba(46,125,50,0.12)'
    : /mixed|caut/i.test(confidenceText)
    ? 'rgba(217,119,6,0.12)'
    : 'rgba(201,168,76,0.15)';

  return (
    <View style={{ marginTop: 8, borderRadius: 12, backgroundColor: '#FAF7F2', borderWidth: 1, borderColor: '#C9A84C', padding: 10 }}>
      {(timingWindowText || confidenceText) ? (
        <View style={{ marginBottom: 6 }}>
          {timingWindowText ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: confidenceText ? 5 : 0 }}>
              <Text style={{ fontSize: 13 }}>📅</Text>
              <Text style={{ flex: 1, marginLeft: 6, color: '#8B1A1A', fontSize: 12, fontWeight: '700', flexWrap: 'wrap' }}>
                {timingWindowText}
              </Text>
            </View>
          ) : null}
          {confidenceText ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: confBg, borderWidth: 1, borderColor: confColor }}>
                <Text style={{ color: confColor, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }}>
                  {confidenceText}
                </Text>
              </View>
              {confidenceRationale ? (
                <Text style={{ flex: 1, flexShrink: 1, color: '#5A4A35', fontSize: 11, lineHeight: 15, flexWrap: 'wrap' }}>
                  {confidenceRationale}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {conclusionText ? (
        <View style={{ padding: 8, borderRadius: 8, backgroundColor: 'rgba(201,168,76,0.15)', marginBottom: 6 }}>
          <MarkdownText
            content={conclusionText}
            baseStyle={{ color: '#5A3D0B', fontSize: 12, fontWeight: '600', lineHeight: 17 }}
            boldColor="#3B2404"
            headingColor="#3B2404"
            bulletColor="#8B5A00"
          />
        </View>
      ) : null}

      {activeDashaText ? (
        <Text style={{ color: '#4A5568', fontSize: 11, marginBottom: 4 }}>
          {cardLabels.activeDasha} <Text style={{ fontWeight: '700', color: '#1A1A1A' }}>{activeDashaText}</Text>
        </Text>
      ) : null}

      <Pressable onPress={() => setExpanded((e) => !e)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
        <Text style={{ color: '#8B1A1A', fontSize: 11, fontWeight: '600' }}>
          {expanded ? cardLabels.hideEvidence : cardLabels.viewEvidence}
        </Text>
      </Pressable>

      {expanded && structured.whyAstroPariharSaysThis?.length ? (
        <View style={{ marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#E2D9C8' }}>
          {structured.whyAstroPariharSaysThis.map((pt, i) => (
            <MarkdownText
              key={i}
              content={`• ${localizeAstrologicalString(pt, normLang)}`}
              baseStyle={{ color: '#4A5568', marginBottom: 3, ...lh(11, 1.4) }}
              boldColor="#1A1A1A"
              headingColor="#8B1A1A"
              bulletColor="#8B1A1A"
            />
          ))}
          {structured.pariharProtocol?.recommendedHomam ? (
            <View style={{ marginTop: 6, padding: 6, borderRadius: 6, backgroundColor: '#FFF2E0' }}>
              <Text style={{ color: '#D97706', fontSize: 11, fontWeight: '700' }}>
                {cardLabels.recommendedHomam} {localizeAstrologicalString(structured.pariharProtocol.recommendedHomam, normLang)}
              </Text>
              {structured.pariharProtocol.dailyMantra ? (
                <Text style={{ color: '#78350F', fontSize: 10, marginTop: 2 }}>
                  {cardLabels.mantra} {structured.pariharProtocol.dailyMantra}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const SEEN_BUBBLE_KEYS = new Set<string>();

const Bubble = React.memo(function Bubble({
  msg,
  index,
  onPromptTap,
  onVoiceTap,
  isSpeaking,
  language = 'English',
}: {
  msg: ChatMessage;
  index: number;
  onPromptTap: (s: string) => void;
  onVoiceTap?: (text: string, index: number) => void;
  isSpeaking?: boolean;
  language?: string;
}) {
  const { width } = useWindowDimensions();
  const cmsAudio = useAppScreensCmsStore((s) => s.config.aiChat.audioLabelByLang);
  const audioLabels = cmsAudio?.[language] || AUDIO_LABEL_BY_LANG[language] || AUDIO_LABEL_BY_LANG.English;
  const seenKey = `${index}_${msg.time}_${msg.text.slice(0, 24)}`;
  const shouldAnimate = !SEEN_BUBBLE_KEYS.has(seenKey) && index > 0;
  const p = useSharedValue(shouldAnimate ? 0 : 1);
  useEffect(() => {
    if (!SEEN_BUBBLE_KEYS.has(seenKey)) {
      SEEN_BUBBLE_KEYS.add(seenKey);
      if (shouldAnimate) {
        p.value = withTiming(1, { duration: 160 });
      }
    }
  }, [seenKey, shouldAnimate, p]);
  const maxW = width * 0.82;
  const anim = useAnimatedStyle(() => {
    const slide = 1 - Math.pow(1 - p.value, 3);
    const fade = 1 - (1 - p.value) * (1 - p.value);
    return { opacity: fade, transform: [{ translateX: (1 - slide) * (msg.isUser ? 0.06 : -0.06) * width }] };
  });
  const bg = msg.isUser ? '#D9FDD3' : '#FFFFFF';
  const displayedText = msg.isClarification || msg.isUser ? msg.text : stripTrailingAstrologerQuestions(msg.text, language);
  const astrologerName = !msg.isUser
    ? (msg.modelUsed || 'AstroParihar AI')
        .replace(/\s*\([^)]*(?:vedika|engine|live)[^)]*\)/gi, '')
        .replace(/\s*\(Live\)/gi, '')
        .trim() || 'AstroParihar AI'
    : '';

  return (
    <Animated.View style={[{ marginBottom: 10, flexDirection: 'row', alignItems: 'flex-end', justifyContent: msg.isUser ? 'flex-end' : 'flex-start' }, anim]}>
      {!msg.isUser ? (
        <View style={{ width: 28, height: 28, borderRadius: 14, marginRight: 4, marginBottom: 2, borderWidth: 1, borderColor: '#C9A84C', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <LinearGradient colors={['#8B1A1A', '#3D0A0A']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          <Text style={{ fontSize: 13 }}>🔮</Text>
        </View>
      ) : null}
      <View style={{ maxWidth: maxW, flexShrink: 1 }}>
        <View
          style={{
            minWidth: 96,
            paddingLeft: 12,
            paddingRight: 12,
            paddingTop: msg.isUser ? 8 : 9,
            paddingBottom: 6,
            backgroundColor: bg,
            borderTopLeftRadius: 14,
            borderTopRightRadius: 14,
            borderBottomLeftRadius: msg.isUser ? 14 : 2,
            borderBottomRightRadius: msg.isUser ? 2 : 14,
            shadowColor: '#000',
            shadowOpacity: 0.06,
            shadowRadius: 2,
            shadowOffset: { width: 0, height: 1 },
            elevation: 1,
            borderWidth: 0.5,
            borderColor: msg.isUser ? 'rgba(0,128,105,0.18)' : 'rgba(0,0,0,0.06)',
          }}
        >
          {!msg.isUser ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
                gap: 8,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  flexShrink: 1,
                  color: '#008069',
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {astrologerName}
              </Text>
              <Pressable
                testID={`aiChat.voice.${index}`}
                onPress={() => onVoiceTap?.(displayedText, index)}
                style={{
                  flexShrink: 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 3.5,
                  borderRadius: 12,
                  backgroundColor: isSpeaking ? 'rgba(201,168,76,0.25)' : 'rgba(0,128,105,0.08)',
                  borderWidth: 1,
                  borderColor: isSpeaking ? '#C9A84C' : 'rgba(0,128,105,0.2)',
                }}
              >
                <AppIcon
                  name={isSpeaking ? 'stop_circle_rounded' : 'volume_up_rounded'}
                  size={13}
                  color={isSpeaking ? '#C9A84C' : '#008069'}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    marginLeft: 4,
                    color: isSpeaking ? '#C9A84C' : '#008069',
                    fontSize: 10.5,
                    fontWeight: '700',
                  }}
                >
                  {isSpeaking ? (audioLabels?.stop || 'Stop') : (audioLabels?.listen || 'Listen')}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <MarkdownText
            content={displayedText}
            baseStyle={{ color: '#111B21', ...lh(14, 1.48) }}
            boldColor="#075E54"
            headingColor="#075E54"
            bulletColor="#008069"
          />

          {msg.structured ? <StructuredAnalysisCard structured={msg.structured} language={language} /> : null}

          {!msg.isUser ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, paddingTop: 4, borderTopWidth: 0.6, borderTopColor: 'rgba(0,128,105,0.18)' }}>
              <AppIcon name="verified_rounded" size={11} color="#008069" style={{ marginRight: 4 }} />
              <Text style={{ color: '#008069', fontSize: 10, fontWeight: '700' }}>
                {language === 'Telugu' || language === 'te'
                  ? 'వేద జ్యోతిష విశ్లేషణ • పైన "వినండి" నొక్కి ఆడియో వినవచ్చు'
                  : language === 'Hindi' || language === 'hi'
                    ? 'वैदिक ज्योतिषीय समाधान • ऊपर "Listen" दबाकर ऑडियो सुनें'
                    : 'Vedic Astrological Guidance • Tap "Listen" above to hear audio'}
              </Text>
            </View>
          ) : null}

          {/* Time & Delivery Status - in normal flow so it never overlaps text or wraps awkwardly */}
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', marginTop: 3, marginLeft: 8 }}>
            <Text style={{ color: '#667781', fontSize: 10, fontWeight: '500' }}>{msg.time}</Text>
            {msg.isUser ? <AppIcon name="done_all" size={14} color="#53BDEB" style={{ marginLeft: 3 }} /> : null}
          </View>
        </View>

        {!msg.isUser && msg.recommendations && msg.recommendations.length > 0 ? (
          <View style={{ marginTop: 8, gap: 7 }}>
            {msg.recommendations.map((rec, rIdx) => (
              <Pressable
                key={rIdx}
                onPress={() => onPromptTap(rec)}
                style={({ pressed }) => ({
                paddingHorizontal: 14,
                paddingVertical: 9,
                borderRadius: 20,
                backgroundColor: '#FFFFFF',
                borderWidth: 1.2,
                borderColor: '#C9A84C',
                shadowColor: '#C9A84C',
                shadowOpacity: 0.06,
                shadowRadius: 3,
                elevation: 1,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
              >
                <Text style={{ color: '#4A320A', fontSize: 12.5, fontWeight: '600', lineHeight: 18 }}>{rec}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {msg.isUser ? <View style={{ width: 4 }} /> : null}
    </Animated.View>
  );
});

export interface TopicItem {
  id: string;
  label: string;
  labelByLang?: Record<string, string>;
  emoji: string;
  promptByLang: Record<string, string>;
}

export const TOPICS: TopicItem[] = [
  {
    id: 'All',
    label: 'All',
    labelByLang: {
      Telugu: 'అన్నీ',
      Hindi: 'सभी',
      Tamil: 'அனைத்தும்',
      Kannada: 'ಎಲ್ಲವೂ',
      Malayalam: 'എല്ലാം',
      English: 'All',
    },
    emoji: '✨',
    promptByLang: {},
  },
  {
    id: 'Remedies',
    label: 'Remedies',
    labelByLang: {
      Telugu: 'పరిహారాలు',
      Hindi: 'उपाय',
      Tamil: 'பரிகாரங்கள்',
      Kannada: 'ಪರಿಹಾರಗಳು',
      Malayalam: 'പരിഹാരങ്ങൾ',
      English: 'Remedies',
    },
    emoji: '🕉️',
    promptByLang: {
      Telugu: 'నమస్కారం, నా జన్మ కుండలిని పరిశీలించి గ్రహ దోష నివారణకు తగిన అష్ట పరిహారాలు, నిత్య మంత్రాలు, మరియు రత్న ధారణ పూజా విధానాలు సూచించండి.',
      Hindi: 'नमस्ते, कृपया मेरी जन्म पत्रिका का विश्लेषण कर ग्रह शांति हेतु अनुकूल वैदिक उपाय (अष्ट परिहार), रत्न, सिद्ध मंत्र एवं दान विधान बताएं।',
      Tamil: 'வணக்கம், எனது ஜாதகத்தை ஆய்வு செய்து அஷ்ட பரிகாரங்கள், கிரக தோஷ நிவர்த்தி மந்திரங்கள் மற்றும் எளிய பரிகார முறைகளை பரிந்துரைக்கவும்.',
      Kannada: 'ನಮಸ್ಕಾರ, ನನ್ನ ಜನ್ಮ ಕುಂಡಲಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಗ್ರಹ ದೋಷ ಶಾಂತಿಗೆ ಸೂಕ್ತ ಅಷ್ಟ ಪರಿಹಾರಗಳು, ಮಂತ್ರಗಳು ಮತ್ತು ದಾನ ವಿಧಾನಗಳನ್ನು ತಿಳಿಸಿ.',
      Malayalam: 'നമസ്കാരം, എന്റെ ജാതകം പരിശോധിച്ച് ഗ്രഹദോഷ ശാന്തിക്ക് അനുയോജ്യമായ അഷ്ട പരിഹാരങ്ങളും മന്ത്രങ്ങളും നിർദ്ദേശിക്കുക.',
      English: 'Namaste, please analyze my birth chart and prescribe personalized Vedic remedies (Ashta Parihar, planetary mantras, gemstone, and puja rituals) to pacify afflictions and strengthen benefic planets.',
    },
  },
  {
    id: 'Career',
    label: 'Career',
    labelByLang: {
      Telugu: 'కెరీర్',
      Hindi: 'करियर',
      Tamil: 'தொழில்',
      Kannada: 'ವೃತ್ತಿ',
      Malayalam: 'കരിയർ',
      English: 'Career',
    },
    emoji: '💼',
    promptByLang: {
      Telugu: 'నా జాతకంలో 10వ భావం మరియు ప్రస్తుతం నడుస్తున్న దశ ఆధారంగా ఉద్యోగ మార్పు, ప్రమోషన్ మరియు కెరీర్ పురోగతి ఎలా ఉందో చెప్పండి.',
      Hindi: 'मेरी कुंडली के 10वें भाव और वर्तमान महादशा के आधार पर करियर उन्नति, पदोन्नति अथवा नौकरी परिवर्तन का शुभ समय बताएं।',
      Tamil: 'எனது ஜாதகத்தில் 10-ஆம் வீடு மற்றும் தற்போதைய தசா புத்தியின்படி தொழில் வளர்ச்சி, வேலை மாற்றம் எப்போது சாத்தியமாகும்?',
      Kannada: 'ನನ್ನ ಕುಂಡಲಿಯ 10ನೇ ಸ್ಥಾನ ಮತ್ತು ದಶಾ ಕಾಲದ ಪ್ರಕಾರ ವೃತ್ತಿ ಪ್ರಗತಿ, ಬಡ್ತಿ ಅಥವಾ ಉದ್ಯೋಗ ಬದಲಾವಣೆಗೆ ಸೂಕ್ತ ಸಮಯ ತಿಳಿಸಿ.',
      Malayalam: 'എന്റെ ജാതകത്തിലെ പത്താം ഭാവം പരിശോധിച്ച് ജോലി മാറ്റം, പ്രമോഷൻ, തൊഴിൽ വളർച്ച എന്നിവയെക്കുറിച്ച് വ്യക്തമാക്കുക.',
      English: 'Please analyze my 10th house and active planetary dasha for career growth, job change, promotion, and professional milestones.',
    },
  },
  {
    id: 'Love',
    label: 'Love',
    labelByLang: {
      Telugu: 'ప్రేమ',
      Hindi: 'प्रेम',
      Tamil: 'காதல்',
      Kannada: 'ಪ್ರೀತಿ',
      Malayalam: 'പ്രണയം',
      English: 'Love',
    },
    emoji: '❤️',
    promptByLang: {
      Telugu: 'నా జాతకంలో 5వ మరియు 7వ స్థానాల ఆధారంగా ప్రేమ సంబంధాలు, అనుకూలత మరియు భవిష్యత్ దాంపత్య జీవితం ఎలా ఉంటుందో విశ్లేషించండి.',
      Hindi: 'मेरी जन्म कुंडली के 5वें और 7वें भाव के अनुसार प्रेम संबंध, अनुकूलता और भविष्य के रिश्ते की स्थिति का विश्लेषण करें।',
      Tamil: 'எனது ஜாதகத்தில் 5 மற்றும் 7-ஆம் வீடுகளின் அடிப்படையில் காதல் உறவு, ஒற்றுமை மற்றும் எதிர்காலம் குறித்து விளக்கவும்.',
      Kannada: 'ನನ್ನ ಜನ್ಮ ಕುಂಡಲಿಯ 5 ಮತ್ತು 7ನೇ ಸ್ಥಾನಗಳ ಪ್ರಕಾರ ಪ್ರೇಮ ಸಂಬಂಧಗಳು, ಹೊಂದಾಣಿಕೆ ಮತ್ತು ಭವಿಷ್ಯದ ಬಗ್ಗೆ ವಿಶ್ಲೇಷಿಸಿ.',
      Malayalam: 'എന്റെ ജാതകത്തിലെ 5, 7 ഭാവങ്ങളുടെ അടിസ്ഥാനത്തിൽ പ്രണയ ബന്ധങ്ങളും അനുയോജ്യതയും വിശകലനം ചെയ്യുക.',
      English: 'Please analyze my 5th and 7th houses for love life, relationship compatibility, emotional harmony, and romantic prospects.',
    },
  },
  {
    id: 'Marriage',
    label: 'Marriage',
    labelByLang: {
      Telugu: 'వివాహం',
      Hindi: 'विवाह',
      Tamil: 'திருமணம்',
      Kannada: 'ವಿವಾಹ',
      Malayalam: 'വിവാഹം',
      English: 'Marriage',
    },
    emoji: '💍',
    promptByLang: {
      Telugu: 'నా జాతకంలో వివాహ యోగం ఎప్పుడు ఉంది? 7వ స్థానం ప్రకారం నా జీవిత భాగస్వామి స్వభావం మరియు వైవాహిక జీవితం ఎలా ఉంటుంది?',
      Hindi: 'मेरी कुंडली में विवाह का शुभ योग कब बनेगा? 7वें भाव के अनुसार जीवनसाथी का स्वरूप एवं दांपत्य जीवन कैसा रहेगा?',
      Tamil: 'எனக்கு திருமண யோகம் எப்போது கூடிவரும்? 7-ஆம் பாவத்தின்படி எனது வாழ்க்கை துணைவர் மற்றும் இல்லற வாழ்க்கை எவ்வாறு அமையும்?',
      Kannada: 'ನನ್ನ ಜಾತಕದಲ್ಲಿ ವಿವಾಹ ಯೋಗ ಯಾವಾಗ ಬರುತ್ತದೆ? 7ನೇ ಸ್ಥಾನದ ಪ್ರಕಾರ ನನ್ನ ಜೀವನ ಸಂಗಾತಿ ಮತ್ತು ದಾಂಪತ್ಯ ಜೀವನ ಹೇಗಿರುತ್ತದೆ?',
      Malayalam: 'എനിക്ക് വിവാഹ യോഗം എപ്പോഴാണ്? ഏഴാം ഭാവം അനുസരിച്ച് എന്റെ ജീവിത പങ്കാളിയെക്കുറിച്ചും ദാമ്പത്യത്തെക്കുറിച്ചും പറയുക.',
      English: 'When is the most auspicious timing for my marriage, and what does my 7th house reveal about my future spouse and married life?',
    },
  },
  {
    id: 'Money',
    label: 'Money',
    labelByLang: {
      Telugu: 'ఆర్థికం',
      Hindi: 'धन',
      Tamil: 'தன யோகம்',
      Kannada: 'ಧನ ಯೋಗ',
      Malayalam: 'ധനം',
      English: 'Money',
    },
    emoji: '💰',
    promptByLang: {
      Telugu: 'నా జాతకంలో 2వ మరియు 11వ ధన స్థానాల ప్రకారం సంపద ప్రాప్తి, ఆర్థిక స్థిరత్వం మరియు పెట్టుబడుల లాభాలు ఎలా ఉన్నాయి?',
      Hindi: 'मेरी कुंडली के 2वें और 11वें धन भाव के अनुसार आर्थिक स्थिति, धन संचय और निवेश के लिए कौन सा समय सबसे उत्तम रहेगा?',
      Tamil: 'எனது ஜாதகத்தில் 2 மற்றும் 11-ஆம் வீடுகளின்படி தன யோகம், நிதி நிலைமை மற்றும் முதலீடுகளுக்கான பலன்கள் எவ்வாறு உள்ளன?',
      Kannada: 'ನನ್ನ ಕುಂಡಲಿಯ 2 ಮತ್ತು 11ನೇ ಸ್ಥಾನಗಳ ಪ್ರಕಾರ ಧನ ಯೋಗ, ಆರ್ಥಿಕ ಸ್ಥಿರತೆ ಮತ್ತು ಹೂಡಿಕೆಗಳ ಬಗ್ಗೆ ತಿಳಿಸಿ.',
      Malayalam: 'എന്റെ ജാതകത്തിലെ ധന ഭാവങ്ങൾ അനുസരിച്ച് സാമ്പത്തിക സ്ഥിതിയും നിക്ഷേപ നേട്ടങ്ങളും എങ്ങനെയെന്ന് വ്യക്തമാക്കുക.',
      English: 'Please examine my 2nd and 11th houses of wealth for financial prosperity, debt clearance, and auspicious investment timing.',
    },
  },
  {
    id: 'Health',
    label: 'Health',
    labelByLang: {
      Telugu: 'ఆరోగ్యం',
      Hindi: 'स्वास्थ्य',
      Tamil: 'ஆரோக்கியம்',
      Kannada: 'ಆರೋಗ್ಯ',
      Malayalam: 'ആരോഗ്യം',
      English: 'Health',
    },
    emoji: '🌿',
    promptByLang: {
      Telugu: 'నా జాతకంలో 6వ భావం మరియు గ్రహ గోచారం ప్రకారం శారీరక ఆరోగ్యం, రక్షణ మరియు శక్తి వృద్ధికి ఎలాంటి సూచనలు ఉన్నాయి?',
      Hindi: 'मेरी कुंडली के 6वें भाव और गोचर के अनुसार स्वास्थ्य, रोग मुक्ति एवं दीर्घायु के लिए क्या सावधानियां और उपाय आवश्यक हैं?',
      Tamil: 'எனது ஜாதகத்தில் 6-ஆம் பாவத்தின்படி உடல் நலம், ஆரோக்கியம் மற்றும் பாதுகாப்புக்கான பரிகார ஆலோசனைகள் என்ன?',
      Kannada: 'ನನ್ನ ಕುಂಡಲಿಯ 6ನೇ ಸ್ಥಾನ ಮತ್ತು ಗೋಚಾರ ಫಲಗಳ ಪ್ರಕಾರ ಆರೋಗ್ಯ ಸುಧಾರಣೆ ಮತ್ತು ರಕ್ಷಣೆಗೆ ಅಗತ್ಯ ಪರಿಹಾರಗಳನ್ನು ತಿಳಿಸಿ.',
      Malayalam: 'എന്റെ ജാതകത്തിലെ ആറാം ഭാവം അനുസരിച്ച് ആരോഗ്യ രക്ഷയ്ക്കും ദീർഘായുസ്സിനുമുള്ള നിർദ്ദേശങ്ങൾ നൽകുക.',
      English: 'Please evaluate my 6th house, Ascendant lord, and active planetary transits for health vitality, wellness, and preventive parihars.',
    },
  },
  {
    id: 'Family',
    label: 'Family',
    labelByLang: {
      Telugu: 'కుటుంబం',
      Hindi: 'परिवार',
      Tamil: 'குடும்பம்',
      Kannada: 'ಕುಟುಂಬ',
      Malayalam: 'കുടുംബം',
      English: 'Family',
    },
    emoji: '👨‍👩‍👧',
    promptByLang: {
      Telugu: 'నా జాతకంలో 4వ స్థానం ప్రకారం కుటుంబ సామరస్యం, గృహ శాంతి మరియు తల్లిదండ్రుల ఆశీర్వాదం ఎలా ఉంది?',
      Hindi: 'मेरी कुंडली के 4थे भाव के अनुसार पारिवारिक सुख, गृह शांति और माता-पिता के स्वास्थ्य व स्नेह का मार्गदर्शन करें।',
      Tamil: 'எனது ஜாதகத்தில் 4-ஆம் வீட்டின்படி குடும்ப அமைதி, மகிழ்ச்சி மற்றும் பெற்றோரின் ஆசிகள் குறித்து விவரிக்கவும்.',
      Kannada: 'ನನ್ನ ಕುಂಡಲಿಯ 4ನೇ ಸ್ಥಾನದ ಪ್ರಕಾರ ಕುಟುಂಬ ಸಾಮರಸ್ಯ, ಗೃಹ ಶಾಂತಿ ಮತ್ತು ಸುಖ ಸಂತೋಷದ ಬಗ್ಗೆ ಮಾರ್ಗದರ್ಶನ ನೀಡಿ.',
      Malayalam: 'എന്റെ ജാതകത്തിലെ നാലാം ഭാവം അനുസരിച്ച് കുടുംബ സമാധാനവും ഗൃഹ ശാന്തിയും എങ്ങനെയെന്ന് വിശകലനം ചെയ്യുക.',
      English: 'Please examine my 4th house for family harmony, domestic happiness, ancestral blessings, and peaceful living environment.',
    },
  },
];

interface AiChatComposerProps {
  isAuth: boolean;
  isTyping: boolean;
  walletLoading: boolean;
  freeChatsLoading: boolean;
  freeChatsRemaining: number;
  walletBalance: number;
  promptCostINR: number;
  selectedLanguage: string;
  placeholder: string;
  authPlaceholder: string;
  keyboardSpacerHeight: number;
  onRequireAuth: () => void;
  onRequireRecharge: () => void;
  onSendText: (text: string) => void;
  onKeyboardGone: () => void;
}

const AiChatComposer = React.memo(function AiChatComposer({
  isAuth,
  isTyping,
  walletLoading,
  freeChatsLoading,
  freeChatsRemaining,
  walletBalance,
  promptCostINR,
  selectedLanguage,
  placeholder,
  authPlaceholder,
  keyboardSpacerHeight,
  onRequireAuth,
  onRequireRecharge,
  onSendText,
  onKeyboardGone,
}: AiChatComposerProps) {
  const [input, setInput] = useState('');
  const inputRef = useRef<any>(null);

  const handleSubmit = () => {
    if (!isAuth) {
      onRequireAuth();
    } else if (isTyping) {
      return;
    } else if (!walletLoading && !freeChatsLoading && freeChatsRemaining <= 0 && walletBalance < promptCostINR) {
      onRequireRecharge();
    } else if (input.trim().length > 0) {
      const toSend = input.trim();
      setInput('');
      onSendText(toSend);
    }
  };

  return (
    <View
      style={{
        backgroundColor: '#EFE7DE',
        borderTopWidth: 0.5,
        borderTopColor: 'rgba(0,0,0,0.06)',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: 'rgba(0, 168, 132, 0.08)',
          paddingHorizontal: 14,
          paddingVertical: 5,
          borderBottomWidth: 0.5,
          borderBottomColor: 'rgba(0, 168, 132, 0.15)',
        }}
      >
        <AppIcon name="lightbulb" size={13} color="#008069" style={{ marginRight: 6 }} />
        <Text style={{ color: '#008069', fontSize: 11, fontWeight: '700', flex: 1 }} numberOfLines={1}>
          {selectedLanguage === 'Telugu'
            ? 'చిట్కా: కెరీర్, వివాహం, ఆర్థికం లేదా గ్రహ దోషాల గురించి అడగండి'
            : selectedLanguage === 'Hindi'
              ? 'सुझाव: करियर, विवाह, धन लाभ या ग्रह शांति उपाय पूछें'
              : 'Tip: Ask about your career, marriage timing, wealth or dosha remedies'}
        </Text>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 8,
        }}
      >
        <Pressable
          onPress={() => {
            if (!isAuth) {
              onRequireAuth();
            } else {
              inputRef.current?.focus();
            }
          }}
          style={{
            flex: 1,
            minHeight: 44,
            borderRadius: 24,
            backgroundColor: '#FFFFFF',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            shadowColor: '#000',
            shadowOpacity: 0.06,
            shadowRadius: 2,
            elevation: 1,
          }}
        >
          <AppIcon name="mood" size={22} color="#8696A0" style={{ marginRight: 6 }} />
          <TextInput
            ref={inputRef}
            testID="aiChat.input"
            value={input}
            onChangeText={setInput}
            multiline
            numberOfLines={4}
            placeholder={!isAuth ? authPlaceholder : placeholder}
            placeholderTextColor="#8A8A8A"
            editable={isAuth}
            onBlur={() => {
              if (!Keyboard.isVisible()) {
                onKeyboardGone();
              }
            }}
            onSubmitEditing={handleSubmit}
            style={{ flex: 1, paddingVertical: 10, color: '#111B21', fontSize: 14, maxHeight: 4 * 22 + 20 }}
          />
        </Pressable>
        <Pressable
          testID="aiChat.send"
          onPress={handleSubmit}
          disabled={isTyping || (isAuth && input.trim().length === 0 && (freeChatsRemaining > 0 || walletBalance >= promptCostINR))}
          style={{
            marginLeft: 8,
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: '#00A884',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: !isAuth || input.trim().length > 0 || (freeChatsRemaining <= 0 && walletBalance < promptCostINR) ? 1 : 0.6,
            shadowColor: '#00A884',
            shadowOpacity: 0.35,
            shadowRadius: 4,
            elevation: 2,
          }}
        >
          <AppIcon name={!isAuth ? 'lock' : 'send_rounded'} color="#FFFFFF" size={19} />
        </Pressable>
      </View>

      {/* Dedicated Keyboard Spacer that cleanly matches keyboard height */}
      <View style={{ height: keyboardSpacerHeight }} />
    </View>
  );
});

export default function AiChatScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const initialWindowH = useRef(Dimensions.get('window').height).current;
  const colors = useThemeColors();
  const { t } = useTranslation();
  const cms = useAppScreensCmsStore((s) => s.config.aiChat);
  const activeLanguages = cms.languages?.length ? cms.languages : LANGUAGES;
  const activeAiModels = cms.aiModels?.length ? cms.aiModels : AI_MODELS;
  const rawParams = useLocalSearchParams<{
    initialPrompt?: string;
    astrologerName?: string;
    astrologerId?: string;
    avatarUrl?: string;
    voiceGender?: string;
    voiceId?: string;
    gender?: string;
  }>();
  const routeExtra = useExtra<{
    initialPrompt?: string;
    astrologerName?: string;
    astrologerId?: string;
    avatarUrl?: string;
    voiceGender?: string;
    voiceId?: string;
    gender?: string;
  }>();
  const params = useMemo(
    () => ({
      initialPrompt: routeExtra?.initialPrompt || rawParams.initialPrompt,
      astrologerName: routeExtra?.astrologerName || rawParams.astrologerName,
      astrologerId: routeExtra?.astrologerId || rawParams.astrologerId,
      avatarUrl: routeExtra?.avatarUrl || rawParams.avatarUrl,
      voiceGender: routeExtra?.voiceGender || rawParams.voiceGender,
      voiceId: routeExtra?.voiceId || rawParams.voiceId,
      gender: routeExtra?.gender || rawParams.gender,
    }),
    [routeExtra, rawParams.initialPrompt, rawParams.astrologerName, rawParams.astrologerId, rawParams.avatarUrl, rawParams.voiceGender, rawParams.voiceId, rawParams.gender]
  );

  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);
  const setSelectedLanguage = (lang: string) => {
    useLanguageStore.getState().setLanguage(lang as AppLanguage);
  };
  const [selectedModel, setSelectedModel] = useState<'auto' | 'vedika-ai' | 'openai-gpt4o'>('auto');
  const [selectedAstrologer, setSelectedAstrologer] = useState<{
    id: string;
    name: string;
    title: string;
    emoji?: string;
    color?: string;
    avatarUrl?: string;
    gender?: 'male' | 'female';
    voiceId?: string;
  }>(() => {
    const rawParamGender = (params.voiceGender || params.gender || '').toLowerCase();
    if (params.astrologerName) {
      const g: 'male' | 'female' =
        rawParamGender === 'female'
          ? 'female'
          : rawParamGender === 'male'
          ? 'male'
          : isFemaleAstrologer(params.astrologerName)
          ? 'female'
          : 'male';
      return {
        id: params.astrologerId || 'ai-custom',
        name: params.astrologerName,
        title: 'Vedic Astrologer & AI Jyotish',
        emoji: '🔮',
        color: '#C9A84C',
        avatarUrl: params.avatarUrl,
        gender: g,
        voiceId: params.voiceId || (g === 'female' ? 'coral' : 'ash'),
      };
    }
    return ASTROLOGER_PERSONAS.find((a) => a.id === params.astrologerId) || ASTROLOGER_PERSONAS[0];
  });

  useEffect(() => {
    if (params.astrologerName && params.astrologerName !== selectedAstrologer.name) {
      const rawParamGender = (params.voiceGender || params.gender || '').toLowerCase();
      const g: 'male' | 'female' =
        rawParamGender === 'female'
          ? 'female'
          : rawParamGender === 'male'
          ? 'male'
          : isFemaleAstrologer(params.astrologerName)
          ? 'female'
          : 'male';
      setSelectedAstrologer({
        id: params.astrologerId || 'ai-custom',
        name: params.astrologerName,
        title: 'Vedic Astrologer & AI Jyotish',
        emoji: '🔮',
        color: '#C9A84C',
        avatarUrl: params.avatarUrl,
        gender: g,
        voiceId: params.voiceId || (g === 'female' ? 'coral' : 'ash'),
      });
    }
  }, [params.astrologerName, params.astrologerId, params.avatarUrl, params.voiceGender, params.voiceId, params.gender]);

  // Silently sync live Male/Female voice profile from Firestore/Admin Dashboard (never shown in UI)
  useEffect(() => {
    let cancelled = false;
    fetchAiAstrologers()
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        const match = list.find(
          (a) =>
            (selectedAstrologer.id && a.id === selectedAstrologer.id) ||
            a.name.toLowerCase() === selectedAstrologer.name.toLowerCase()
        );
        if (match && (match.voiceGender || match.voiceId)) {
          setSelectedAstrologer((prev) => {
            const nextGender = match.voiceGender || prev.gender;
            const nextVoiceId = match.voiceId || prev.voiceId;
            if (prev.gender === nextGender && prev.voiceId === nextVoiceId) return prev;
            return { ...prev, gender: nextGender, voiceId: nextVoiceId };
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedAstrologer.id, selectedAstrologer.name]);

  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [showModelModal, setShowModelModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));

  const [userProfile, setUserProfile] = useState<any>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const currentLang = useLanguageStore.getState().selectedLanguage || 'English';
    const isCurrentlyAuth = Boolean(
      useAuthStore.getState().isAuthenticated &&
      useAuthStore.getState().user &&
      (useAuthStore.getState().user?.uid || useAuthStore.getState().user?.phone)
    );
    const initName = isCurrentlyAuth
      ? (useBirthProfileStore.getState().activeProfile?.name?.trim() ||
         useAuthStore.getState().user?.name?.trim() ||
         'User')
      : 'Guest';
    const initialAstro = params.astrologerName
      ? { name: params.astrologerName, id: params.astrologerId || 'ai-custom' }
      : (ASTROLOGER_PERSONAS.find((a) => a.id === params.astrologerId) || ASTROLOGER_PERSONAS[0]);
    const welcome = getWelcomeMessage(currentLang, initName, initialAstro.name);
    return [
      {
        isUser: false,
        text: welcome.content,
        time: currentTime(),
        recommendations: welcome.recommendations,
        modelUsed: initialAstro.name,
      },
    ];
  });
  const [isTyping, setIsTyping] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState('All');
  const [activeTab, setActiveTab] = useState<AiChatTabId>('chat');
  const [astroProfile, setAstroProfile] = useState<PersonalAstrologyProfile | null>(null);
  const [yearComparison, setYearComparison] = useState<YearComparisonOutlook[]>([]);
  const [selectedCompareYear, setSelectedCompareYear] = useState<number>(new Date().getFullYear());
  const [timelineMilestones, setTimelineMilestones] = useState<TimelineMilestone[]>([]);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const listRef = useRef<FlatList<ChatMessage | 'typing'>>(null);
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const mounted = useRef(true);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const lastAutoPromptRef = useRef<string | null>(null);
  const spokenWelcomeSessionRef = useRef<string | null>(null);
  const autoSpeakTimerRef = useRef<any>(null);
  const resetSpeakTimerRef = useRef<any>(null);
  const clarifyTimerRef = useRef<any>(null);
  const initialPromptTimerRef = useRef<any>(null);
  const voicePressSeqRef = useRef(0);
  const resetEpochRef = useRef(0);
  const sendAbortRef = useRef<AbortController | null>(null);
  const isSendingRef = useRef(false);

  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);

  const haltAllChatVoice = useCallback(() => {
    if (autoSpeakTimerRef.current) {
      clearTimeout(autoSpeakTimerRef.current);
      autoSpeakTimerRef.current = null;
    }
    if (resetSpeakTimerRef.current) {
      clearTimeout(resetSpeakTimerRef.current);
      resetSpeakTimerRef.current = null;
    }
    if (clarifyTimerRef.current) {
      clearTimeout(clarifyTimerRef.current);
      clarifyTimerRef.current = null;
    }
    if (initialPromptTimerRef.current) {
      clearTimeout(initialPromptTimerRef.current);
      initialPromptTimerRef.current = null;
    }
    voicePressSeqRef.current += 1;
    stopAstrologerSpeech();
    if (mounted.current) {
      setSpeakingIndex(null);
    }
  }, []);

  const handleToggleVoice = async (text: string, idx: number) => {
    const seq = ++voicePressSeqRef.current;
    if (autoSpeakTimerRef.current) {
      clearTimeout(autoSpeakTimerRef.current);
      autoSpeakTimerRef.current = null;
    }

    if (speakingIndex === idx) {
      await stopAstrologerSpeech();
      if (mounted.current && seq === voicePressSeqRef.current) {
        setSpeakingIndex(null);
      }
      return;
    }

    await stopAstrologerSpeech();
    if (!mounted.current || !isFocusedRef.current || seq !== voicePressSeqRef.current) return;
    setSpeakingIndex(idx);

    const resolvedGender: 'male' | 'female' =
      selectedAstrologer.gender === 'female'
        ? 'female'
        : selectedAstrologer.gender === 'male'
        ? 'male'
        : isFemaleAstrologer(selectedAstrologer.name)
        ? 'female'
        : 'male';

    speakAstrologerText(text, {
      language: selectedLanguage,
      astrologerName: selectedAstrologer.name,
      astrologerId: selectedAstrologer.id,
      gender: resolvedGender,
      voiceId: selectedAstrologer.voiceId,
      onStart: () => {
        if (mounted.current && isFocusedRef.current && seq === voicePressSeqRef.current) setSpeakingIndex(idx);
      },
      onDone: () => {
        if (mounted.current && seq === voicePressSeqRef.current) setSpeakingIndex(null);
      },
      onError: () => {
        if (mounted.current && seq === voicePressSeqRef.current) setSpeakingIndex(null);
      },
    });
  };

  useEffect(() => {
    const unsubBeforeRemove = navigation.addListener('beforeRemove', () => {
      isFocusedRef.current = false;
      haltAllChatVoice();
    });
    return () => {
      unsubBeforeRemove();
      mounted.current = false;
      isFocusedRef.current = false;
      sendAbortRef.current?.abort();
      haltAllChatVoice();
    };
  }, [navigation, haltAllChatVoice]);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        // Stop AI audio immediately whenever user leaves, switches tabs, or navigates onto another screen
        isFocusedRef.current = false;
        haltAllChatVoice();
        setKeyboardHeight(0);
        setIsKbShown(false);
        Keyboard.dismiss();
      };
    }, [haltAllChatVoice])
  );

  const handleResetChat = () => {
    showConfirmDialog({
      title: cms.uiLabels?.clearChatTitle || 'Reset Consultation Chat?',
      message: cms.uiLabels?.clearChatMessage || 'Do you want to clear current chat messages and start a fresh astrological consultation?',
      icon: 'restart_alt',
      tone: 'danger',
      buttons: [
        { text: cms.uiLabels?.cancelLabel || 'Cancel', style: 'cancel' },
        {
          text: cms.uiLabels?.clearLabel || 'Reset Chat',
          style: 'destructive',
          onPress: async () => {
            stopAstrologerSpeech();
            setSpeakingIndex(null);
            spokenWelcomeSessionRef.current = null;
            resetEpochRef.current += 1;
            sendAbortRef.current?.abort();
            isSendingRef.current = false;
            setIsTyping(false);
            if (isAuth) {
              const userKey = authUser?.uid || authUser?.phone || 'user';
              await AsyncStorage.removeItem(`astroparihar_chat_messages_${userKey}_${selectedAstrologer.id}_${activeProfileStorageTag}`).catch(() => {});
              await AsyncStorage.removeItem(`astroparihar_chat_messages_${userKey}_${selectedAstrologer.id}`).catch(() => {});
            }
            await AsyncStorage.removeItem(`astroparihar_chat_messages_${selectedAstrologer.id}`).catch(() => {});

            const userName = isAuth
              ? (activeProfile?.name?.trim() ||
                 useBirthProfileStore.getState().activeProfile?.name?.trim() ||
                 authUser?.name?.trim() ||
                 userProfile?.name?.trim() ||
                 'User')
              : 'Guest';
            const welcome = getWelcomeMessage(selectedLanguage, userName, selectedAstrologer.name);
            setMessages([
              {
                isUser: false,
                text: welcome.content,
                time: currentTime(),
                recommendations: welcome.recommendations,
                modelUsed: selectedAstrologer.name,
              },
            ]);

            showSnackBar(
              selectedLanguage === 'Telugu'
                ? 'చాట్ విజయవంతంగా రీసెట్ చేయబడింది'
                : selectedLanguage === 'Hindi'
                ? 'चैट सफलतापूर्वक रीसेट कर दी गई'
                : 'Chat has been reset successfully',
              '#008069'
            );
          },
        },
      ],
    });
  };

  const activeProfile = useBirthProfileStore((s) => s.activeProfile);
  const loadProfiles = useBirthProfileStore((s) => s.loadProfiles);

  useEffect(() => {
    if (isAuth) {
      loadProfiles();
    }
  }, [isAuth]);

  // Load saved birth profile as fallback only when authenticated (always re-sync on profile updates)
  useEffect(() => {
    if (!isAuth) {
      setUserProfile(null);
      return;
    }
    const cleanPhone = authUser?.phone ? authUser.phone.replace(/\D/g, '') : '';
    const scopedKey = authUser?.uid
      ? `astroparihar_user_birth_details_${authUser.uid}`
      : cleanPhone
      ? `astroparihar_user_birth_details_${cleanPhone}`
      : 'astroparihar_user_birth_details';

    (async () => {
      try {
        const storedScoped = await AsyncStorage.getItem(scopedKey);
        const storedFallback = storedScoped || (await AsyncStorage.getItem('astroparihar_user_birth_details'));
        if (storedFallback) {
          setUserProfile(JSON.parse(storedFallback));
        } else if (authUser?.name || authUser?.dob) {
          setUserProfile({
            name: authUser.name,
            dob: authUser.dob,
            time: authUser.tob,
            tob: authUser.tob,
            place: authUser.pob,
            pob: authUser.pob,
            gender: authUser.gender,
          });
        }
      } catch {}
    })();
  }, [isAuth, authUser?.uid, authUser?.phone, authUser?.name, authUser?.dob, authUser?.tob, authUser?.pob]);

  const effectiveUserInfo = useMemo(() => {
    if (!isAuth) return null;
    if (activeProfile) {
      return {
        name: activeProfile.name,
        relationship: activeProfile.type,
        dob: activeProfile.dob,
        time: activeProfile.time,
        tob: activeProfile.time,
        place: activeProfile.place,
        pob: activeProfile.place,
        gender: activeProfile.gender,
        nakshatra: activeProfile.nakshatra,
        sign: activeProfile.sign || activeProfile.zodiac,
        moonSign: activeProfile.moonSign,
      };
    }
    if (authUser && (authUser.name || authUser.dob)) {
      return {
        name: authUser.name || userProfile?.name || 'Devotee',
        dob: authUser.dob || userProfile?.dob || '',
        time: authUser.tob || userProfile?.tob || userProfile?.time || '',
        tob: authUser.tob || userProfile?.tob || userProfile?.time || '',
        place: authUser.pob || userProfile?.pob || userProfile?.place || '',
        pob: authUser.pob || userProfile?.pob || userProfile?.place || '',
        gender: authUser.gender || userProfile?.gender || 'Male',
        zodiac: authUser.zodiac || userProfile?.zodiac || '',
      };
    }
    return userProfile;
  }, [isAuth, activeProfile, authUser, userProfile]);

  const activeProfileStorageTag = useMemo(() => {
    const nm = String(effectiveUserInfo?.name || 'user').trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14);
    const db = String(effectiveUserInfo?.dob || '').replace(/[^a-zA-Z0-9]/g, '');
    const pid = activeProfile?.id ? String(activeProfile.id).replace(/[^a-zA-Z0-9_-]/g, '') : 'main';
    return `${pid}_${nm}_${db}`;
  }, [activeProfile?.id, effectiveUserInfo?.name, effectiveUserInfo?.dob]);

  useEffect(() => {
    if (!isAuth || !effectiveUserInfo?.dob) {
      setAstroProfile(null);
      setYearComparison([]);
      setTimelineMilestones([]);
      return;
    }
    let cancelled = false;
    setInsightsLoading(true);
    fetchAiChatInsights(effectiveUserInfo)
      .then((bundle) => {
        if (cancelled) return;
        if (bundle.profile) setAstroProfile(bundle.profile);
        if (bundle.yearComparison?.length) {
          setYearComparison(bundle.yearComparison);
          setSelectedCompareYear((prev) =>
            bundle.yearComparison.some((y) => y.year === prev) ? prev : bundle.yearComparison[0].year
          );
        }
        if (bundle.timeline?.length) setTimelineMilestones(bundle.timeline);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setInsightsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAuth,
    effectiveUserInfo?.dob,
    effectiveUserInfo?.tob,
    effectiveUserInfo?.time,
    effectiveUserInfo?.pob,
    effectiveUserInfo?.place,
    effectiveUserInfo?.name,
  ]);

  const { currencyCode, currencySymbol, formatPrice, getPromptCost, getRechargeOptions } = useCurrencyStore();

  useFocusEffect(
    useCallback(() => {
      void useCurrencyStore.getState().refreshPricingSettings();
    }, [])
  );
  const promptCost = getPromptCost();
  const rechargeOptions = getRechargeOptions();
  const [selectedRechargeIdx, setSelectedRechargeIdx] = useState(2);
  const activeRecharge = rechargeOptions[selectedRechargeIdx] || rechargeOptions[0];

  const [walletBalance, setWalletBalance] = useState(0);
  const [walletLoading, setWalletLoading] = useState(true);
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState(500);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('UPI');
  const [isRecharging, setIsRecharging] = useState(false);

  const [freeChatsRemaining, setFreeChatsRemaining] = useState(5);
  const [freeChatsLoading, setFreeChatsLoading] = useState(true);
  const freeStorageKey = authUser?.uid ? `astroparihar_free_chats_${authUser.uid}` : 'astroparihar_free_chats_guest';

  useEffect(() => {
    let active = true;
    setFreeChatsLoading(true);
    AsyncStorage.getItem(freeStorageKey)
      .then((val) => {
        if (!active) return;
        if (val !== null) {
          const num = parseInt(val, 10);
          if (!isNaN(num)) setFreeChatsRemaining(num);
        } else {
          setFreeChatsRemaining(5);
        }
      })
      .finally(() => {
        if (active) setFreeChatsLoading(false);
      });
    return () => { active = false; };
  }, [authUser?.uid, freeStorageKey]);

  useEffect(() => {
    let isMounted = true;
    setWalletLoading(true);
    getWalletBalance()
      .then((b) => {
        if (isMounted) setWalletBalance(b);
      })
      .finally(() => {
        if (isMounted) setWalletLoading(false);
      });
    const unsub = subscribeWallet((b) => {
      if (isMounted) {
        setWalletBalance(b);
        setWalletLoading(false);
      }
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [isAuth, authUser?.uid]);

  const handleExecuteRecharge = async () => {
    setIsRecharging(true);
    try {
      const res = await rechargeWallet(activeRecharge.value, selectedPaymentMethod, {
        currency: currencyCode,
        displayAmount: `+${activeRecharge.amount}`,
        creditedINR: activeRecharge.valueINR,
      });
      if (res.success) {
        setWalletBalance(res.newBalance);
        setShowRechargeModal(false);
        showSnackBar(`${activeRecharge.amount} added via ${selectedPaymentMethod}! New balance: ${formatPrice(res.newBalance)}`, '#008069');
      } else {
        showSnackBar('Recharge failed. Please try again.', '#CF4444');
      }
    } catch {
      showSnackBar('Payment failed. Please try again.', '#CF4444');
    } finally {
      setIsRecharging(false);
    }
  };

  // Load saved chat history or set initial welcome message when language, astrologer or auth changes
  useEffect(() => {
    let isCancelled = false;

    // When NOT authenticated, ALWAYS show fresh Guest greeting.
    // Never show previously saved chat messages from any user session.
    if (!isAuth) {
      const welcome = getWelcomeMessage(selectedLanguage, 'Guest', selectedAstrologer.name);
      setMessages([
        {
          isUser: false,
          text: welcome.content,
          time: currentTime(),
          recommendations: welcome.recommendations,
          modelUsed: selectedAstrologer.name,
        },
      ]);
      return;
    }

    const userKey = authUser?.uid || authUser?.phone || 'user';
    const storageKey = `astroparihar_chat_messages_${userKey}_${selectedAstrologer.id}_${activeProfileStorageTag}`;

    AsyncStorage.getItem(storageKey).then((saved) => {
      if (isCancelled) return;
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
            return;
          }
        } catch {}
      }
      const userName =
        effectiveUserInfo?.name?.trim() ||
        activeProfile?.name?.trim() ||
        useBirthProfileStore.getState().activeProfile?.name?.trim() ||
        authUser?.name?.trim() ||
        userProfile?.name?.trim() ||
        'Guest';
      const welcome = getWelcomeMessage(selectedLanguage, userName, selectedAstrologer.name);
      setMessages([
        {
          isUser: false,
          text: welcome.content,
          time: currentTime(),
          recommendations: welcome.recommendations,
          modelUsed: selectedAstrologer.name,
        },
      ]);
      // Never autoplay greeting in AI Chat; voice plays only when user clicks Listen.
    });

    return () => {
      isCancelled = true;
      if (autoSpeakTimerRef.current) {
        clearTimeout(autoSpeakTimerRef.current);
        autoSpeakTimerRef.current = null;
      }
    };
  }, [selectedLanguage, selectedAstrologer.id, isAuth, activeProfileStorageTag, authUser?.name, activeProfile?.name, userProfile?.name]);

  // Persist messages whenever a new message is sent or received (scoped to active birth profile)
  useEffect(() => {
    if (!isAuth) return;
    if (messages.length > 1 || messages.some((m) => m.isUser)) {
      const userKey = authUser?.uid || authUser?.phone || 'user';
      const storageKey = `astroparihar_chat_messages_${userKey}_${selectedAstrologer.id}_${activeProfileStorageTag}`;
      AsyncStorage.setItem(storageKey, JSON.stringify(messages)).catch(() => {});
    }
  }, [messages, selectedAstrologer.id, isAuth, authUser?.uid, authUser?.phone, activeProfileStorageTag]);

  const itemLayoutOffsets = useRef<{ [key: string]: number }>({});
  const lastUserQueryIndex = useRef<number>(-1);

  const scrollToBottom = () => {
    setTimeout(() => {
      if (!mounted.current || !isFocusedRef.current) return;
      scrollRef.current?.scrollToEnd({ animated: true });
      listRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const scrollToMessageStart = () => {
    // Exact message starting point: Anchor viewport so the user's query and the
    // top/beginning of the AI reply are visible.
    // NEVER jump to the top of the entire chat history (y=0), and NEVER jump to the ending.
    setTimeout(() => {
      if (!listRef.current || !mounted.current || !isFocusedRef.current) return;
      const uIdx = lastUserQueryIndex.current;
      const userOffset = uIdx >= 0 ? itemLayoutOffsets.current[String(uIdx)] : undefined;
      const aiOffset = uIdx >= 0 ? itemLayoutOffsets.current[String(uIdx + 1)] : undefined;

      const targetY =
        typeof userOffset === 'number' && userOffset > 0
          ? userOffset
          : (typeof aiOffset === 'number' && aiOffset > 0 ? aiOffset : null);

      if (targetY !== null && targetY > 0) {
        listRef.current.scrollToOffset({
          offset: Math.max(0, targetY - 6),
          animated: true,
        });
      }
    }, 120);
  };

  const sendMessage = async (text: string) => {
    if (text.trim().length === 0) return;
    if (isSendingRef.current) return;

    // 0. Stop any ongoing voice speech and pending greeting timer immediately
    if (autoSpeakTimerRef.current) {
      clearTimeout(autoSpeakTimerRef.current);
      autoSpeakTimerRef.current = null;
    }
    if (clarifyTimerRef.current) {
      clearTimeout(clarifyTimerRef.current);
      clarifyTimerRef.current = null;
    }
    const sendVoiceSeq = ++voicePressSeqRef.current;
    stopAstrologerSpeech();
    setSpeakingIndex(null);

    // 0b. Gate on authentication: Without sign in, AI Astro chat cannot be used
    if (!isAuth) {
      setShowAuthModal(true);
      return;
    }

    const userMsgText = text.trim();
    const hasFreePrompt = !freeChatsLoading && freeChatsRemaining > 0;

    // Clarify unclear queries first without spending wallet or free prompt
    const clarification = analyzeQueryClarification(userMsgText, selectedLanguage, selectedAstrologer.name);
    if (clarification && clarification.needsClarification) {
      const newMsg: ChatMessage = { isUser: true, text: userMsgText, time: currentTime() };
      lastUserQueryIndex.current = messages.length;
      setMessages((prev) => [...prev, newMsg]);
      scrollToBottom();
      setIsTyping(true);
      clarifyTimerRef.current = setTimeout(() => {
        clarifyTimerRef.current = null;
        if (!mounted.current) return;
        setIsTyping(false);
        const replyText = clarification.message;
        const msgIdx = messages.length + 1;
        setMessages((prev) => [
          ...prev,
          {
            isUser: false,
            text: replyText,
            time: currentTime(),
            recommendations:
              cms.quickPromptsByLang?.[selectedLanguage]?.length
                ? cms.quickPromptsByLang[selectedLanguage]
                : (QUICK_PROMPTS_BY_LANG[selectedLanguage] || QUICK_PROMPTS_BY_LANG.English),
            modelUsed: selectedAstrologer.name,
            isClarification: true,
          },
        ]);
        scrollToMessageStart();
      }, 350);
      return;
    }

    // 1. Check wallet balance BEFORE adding message or calling AI if user has no free chats left
    if (!hasFreePrompt && !walletLoading && walletBalance < promptCost.costINR) {
      setShowRechargeModal(true);
      return;
    }

    isSendingRef.current = true;
    const newMsg: ChatMessage = { isUser: true, text: userMsgText, time: currentTime() };
    lastUserQueryIndex.current = messages.length;
    setMessages((prev) => [...prev, newMsg]);
    scrollToBottom();
    setIsTyping(true);

    try {
      const chatHistory = [...messages, newMsg].map((m) => ({
        role: m.isUser ? ('user' as const) : ('assistant' as const),
        content: m.text,
      }));

      // Always read freshest active profile right before sending
      const latestActive = useBirthProfileStore.getState().activeProfile;
      const latestAuth = useAuthStore.getState().user;
      const freshUserInfo = latestActive
        ? {
            name: latestActive.name,
            relationship: latestActive.type,
            dob: latestActive.dob,
            time: latestActive.time,
            tob: latestActive.time,
            place: latestActive.place,
            pob: latestActive.place,
            gender: latestActive.gender,
            nakshatra: latestActive.nakshatra,
            sign: latestActive.sign || latestActive.zodiac,
            moonSign: latestActive.moonSign,
          }
        : (effectiveUserInfo || (latestAuth ? {
            name: latestAuth.name,
            dob: latestAuth.dob,
            time: latestAuth.tob,
            tob: latestAuth.tob,
            place: latestAuth.pob,
            pob: latestAuth.pob,
            gender: latestAuth.gender,
          } : undefined));

      const epochAtSend = resetEpochRef.current;
      sendAbortRef.current?.abort();
      const sendCtrl = new AbortController();
      sendAbortRef.current = sendCtrl;
      const res = await sendLiveAIChatMessage({
        messages: chatHistory,
        language: selectedLanguage,
        astrologerId: selectedAstrologer.id,
        modelPreference: selectedModel,
        userInfo: freshUserInfo,
        userId: authUser?.uid,
        signal: sendCtrl.signal,
      });
      if (sendAbortRef.current === sendCtrl) sendAbortRef.current = null;

      if (!mounted.current || epochAtSend !== resetEpochRef.current) return;
      setIsTyping(false);

      const isSuccessfulReply = Boolean(
        res &&
        res.reply &&
        res.reply.trim().length > 0 &&
        res.modelUsed !== 'Offline Notice'
      );

      // Deduct ONLY AFTER a verified non-offline AI reply arrives (prevents billing on failures/double-taps)
      if (isSuccessfulReply) {
        if (hasFreePrompt) {
          const updated = Math.max(0, freeChatsRemaining - 1);
          setFreeChatsRemaining(updated);
          AsyncStorage.setItem(freeStorageKey, String(updated)).catch(() => {});
        } else {
          try {
            const deductRes = await deductWalletBalance(
              promptCost.costINR,
              `AI Astrologer Consultation: ${selectedAstrologer.name}`,
              selectedAstrologer.name,
              undefined,
              { displayAmount: `-${promptCost.label}` }
            );
            if (deductRes.success) {
              setWalletBalance(deductRes.newBalance);
            }
          } catch (e) {
            console.warn('Wallet deduction note:', e);
          }
        }
      }

      if (res.newBalance !== undefined) {
        setWalletBalance(res.newBalance);
      }
      if (res.profile) setAstroProfile(res.profile);
      if (Array.isArray(res.yearComparison) && res.yearComparison.length > 0) {
        setYearComparison(res.yearComparison);
        setSelectedCompareYear((prev) =>
          res.yearComparison!.some((y) => y.year === prev) ? prev : res.yearComparison![0].year
        );
      }
      if (Array.isArray(res.timeline) && res.timeline.length > 0) {
        setTimelineMilestones(res.timeline);
      }

      setMessages((prev) => [
        ...prev,
        {
          isUser: false,
          text: res.reply,
          time: currentTime(),
          recommendations: res.recommendations,
          structured: res.structured,
          modelUsed: selectedAstrologer.name,
        },
      ]);
      scrollToMessageStart();
      // Voice plays only on explicit Listen button press in AI Chat (no autoplay).

      // Automatically record session and generate summary report
      const sessionConsultId = `ai_chat_${Date.now()}`;
      generateConsultationSummaryReport(
        {
          consultationId: sessionConsultId,
          astrologerName: selectedAstrologer.name,
          astrologerId: selectedAstrologer.id,
          serviceType: 'AI Chat',
          durationText: '10 min',
          durationMinutes: 10,
          amountCharged: hasFreePrompt || !isSuccessfulReply ? 0 : promptCost.costINR,
          devoteeName: freshUserInfo?.name || 'Devotee',
          devoteeDob: freshUserInfo?.dob || '',
          devoteeTob: freshUserInfo?.tob || '',
          devoteePob: freshUserInfo?.pob || '',
          devoteeRashi: freshUserInfo?.zodiac || freshUserInfo?.moonSign || '',
          chatSummary: `User: ${userMsgText}\n\n${selectedAstrologer.name}: ${res.reply}`,
          primaryConcern: userMsgText,
          language: selectedLanguage,
        },
        authUser?.uid || authUser?.phone
      ).catch(() => {});

      // Record in local consultation history
      try {
        const stored = await AsyncStorage.getItem('astroparihar_consultation_history');
        const list = stored ? JSON.parse(stored) : [];
        const dateFormatted = new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        const dateISO = new Date().toISOString();
        const aiRecord = {
          id: sessionConsultId,
          customerId: authUser?.uid || 'anonymous_user',
          customerPhone: authUser?.phone || '',
          customerName: freshUserInfo?.name || 'Devotee',
          astrologerName: selectedAstrologer.name,
          astrologer: selectedAstrologer.name,
          type: 'AI Chat',
          topic: userMsgText.length > 50 ? `${userMsgText.substring(0, 50)}...` : userMsgText,
          date: dateFormatted,
          createdAt: dateISO,
          duration: '10 min',
          durationMinutes: 10,
          amount: hasFreePrompt || !isSuccessfulReply ? 0 : promptCost.costINR,
          price: hasFreePrompt || !isSuccessfulReply ? 0 : promptCost.costINR,
          rawAmount: hasFreePrompt || !isSuccessfulReply ? 0 : promptCost.costINR,
          rating: 5,
          status: 'completed',
          source: 'ai',
          emoji: '🤖',
          color: '#81C784',
          reportId: `rep_consult_${sessionConsultId}`,
        };
        await AsyncStorage.setItem('astroparihar_consultation_history', JSON.stringify([aiRecord, ...list.filter((x: any) => x.id !== sessionConsultId)]));
      } catch {}
    } catch {
      if (!mounted.current) return;
      setIsTyping(false);
      setMessages((prev) => [
        ...prev,
        {
          isUser: false,
          text: useLanguageStore.getState().translateText('The celestial transits are moving into harmony. May Lord Shiva and the planetary deities grant peace, clarity, and auspicious fortune to your inquiries.'),
          time: currentTime(),
          recommendations:
            cms.quickPromptsByLang?.[selectedLanguage]?.length
              ? cms.quickPromptsByLang[selectedLanguage]
              : (QUICK_PROMPTS_BY_LANG[selectedLanguage] || QUICK_PROMPTS_BY_LANG.English),
        },
      ]);
      scrollToMessageStart();
    } finally {
      isSendingRef.current = false;
    }
  };

  // Auto-send initial prompt if routed with one from Home or Remedies cards while focused
  useEffect(() => {
    const promptText = params.initialPrompt?.trim();
    if (promptText && isFocused && lastAutoPromptRef.current !== promptText) {
      lastAutoPromptRef.current = promptText;
      if (initialPromptTimerRef.current) clearTimeout(initialPromptTimerRef.current);
      initialPromptTimerRef.current = setTimeout(() => {
        initialPromptTimerRef.current = null;
        if (mounted.current && isFocusedRef.current) {
          sendMessageRef.current(promptText);
        }
      }, 400);
    }
    return () => {
      if (initialPromptTimerRef.current) {
        clearTimeout(initialPromptTimerRef.current);
        initialPromptTimerRef.current = null;
      }
    };
  }, [params.initialPrompt, isFocused]);

  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isKbShown, setIsKbShown] = useState(false);
  const [rootHeight, setRootHeight] = useState(0);
  const maxRootHeightRef = useRef(0);
  const handleToggleVoiceRef = useRef(handleToggleVoice);
  handleToggleVoiceRef.current = handleToggleVoice;
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const isAuthRef = useRef(isAuth);
  isAuthRef.current = isAuth;

  useEffect(() => {
    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const onShow = (e: any) => {
      const h = e?.endCoordinates?.height || 0;
      if (h > 0) {
        setIsKbShown(true);
        setKeyboardHeight((prev) => (prev === h ? prev : h));
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          listRef.current?.scrollToEnd({ animated: true });
        }, 60);
      }
    };
    const onHide = () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      setIsKbShown(false);
      setKeyboardHeight((prev) => (prev === 0 ? prev : 0));
    };

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, onShow);
    const s2 = Keyboard.addListener(hideEvent, onHide);
    const sApp = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !Keyboard.isVisible()) {
        setIsKbShown(false);
        setKeyboardHeight(0);
      }
      if (state === 'background' || state === 'inactive') {
        haltAllChatVoice();
      }
    });

    return () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      s1.remove();
      s2.remove();
      sApp.remove();
    };
  }, [haltAllChatVoice]);

  const handleVoiceTapStable = useCallback((text: string, idx: number) => {
    handleToggleVoiceRef.current(text, idx);
  }, []);

  const handlePromptTapStable = useCallback((promptText: string) => {
    if (!isAuthRef.current) {
      setShowAuthModal(true);
    } else {
      sendMessageRef.current(promptText);
    }
  }, []);

  const handleKeyboardGoneStable = useCallback(() => {
    setIsKbShown(false);
    setKeyboardHeight(0);
  }, []);

  const handleRequireAuthStable = useCallback(() => setShowAuthModal(true), []);
  const handleRequireRechargeStable = useCallback(() => setShowRechargeModal(true), []);

  const chatKeyExtractor = useCallback(
    (item: ChatMessage | 'typing', i: number) => (item === 'typing' ? 'typing' : `m_${i}`),
    []
  );

  const renderChatItem = useCallback(
    ({ item, index }: { item: ChatMessage | 'typing'; index: number }) => (
      <View
        onLayout={(e) => {
          itemLayoutOffsets.current[String(index)] = e.nativeEvent.layout.y;
        }}
      >
        {item === 'typing' ? (
          <TypingIndicator language={selectedLanguage} astrologerName={selectedAstrologer.name} />
        ) : (
          <Bubble
            msg={item}
            index={index}
            isSpeaking={speakingIndex === index}
            onVoiceTap={handleVoiceTapStable}
            onPromptTap={handlePromptTapStable}
            language={selectedLanguage}
          />
        )}
      </View>
    ),
    [selectedLanguage, selectedAstrologer.name, speakingIndex, handleVoiceTapStable, handlePromptTapStable]
  );

  const onBack = () => {
    isFocusedRef.current = false;
    haltAllChatVoice();
    if (router.canGoBack()) router.back();
    else go(AppRoutes.homeDashboardScreen);
  };

  const currentPlaceholder =
    cms.placeholdersByLang?.[selectedLanguage] ||
    PLACEHOLDERS_BY_LANG[selectedLanguage] ||
    PLACEHOLDERS_BY_LANG.English;
  const listData: (ChatMessage | 'typing')[] = isTyping ? [...messages, 'typing'] : messages;

  return (
    <View
      style={{ flex: 1, backgroundColor: '#EFE7DE' }}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        setRootHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
        if (h > maxRootHeightRef.current) {
          maxRootHeightRef.current = h;
        }
      }}
      testID="aiChat.screen"
    >
      <WhatsAppBackground />
      <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Custom Rich Header with Language & Reset */}
        <View style={{ paddingLeft: 6, paddingRight: 10, paddingVertical: 8, backgroundColor: '#008069', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, elevation: 4, zIndex: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable testID="aiChat.back" onPress={onBack} style={{ minWidth: 32, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
              <AppIcon name="arrow_back" color="#FFFFFF" size={22} />
            </Pressable>

            {/* Astrologer Avatar & Name */}
            <Pressable
              onPress={() => setShowModelModal(true)}
              style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', marginLeft: 2, marginRight: 8 }}
            >
              <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: '#C9A84C', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0D1B2A' }}>
                {selectedAstrologer.avatarUrl ? (
                  <AppImage
                    uri={selectedAstrologer.avatarUrl}
                    width={38}
                    height={38}
                    fit="cover"
                    errorWidget={
                      <View style={{ width: 38, height: 38, backgroundColor: '#8B1A1A', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 16 }}>{selectedAstrologer.emoji || '🔮'}</Text>
                      </View>
                    }
                  />
                ) : (
                  <>
                    <LinearGradient colors={['#8B1A1A', '#3D0A0A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
                    <Text style={{ fontSize: 18 }}>{selectedAstrologer.emoji || '🔮'}</Text>
                  </>
                )}
              </View>
              <View style={{ marginLeft: 8, flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} ellipsizeMode="tail" style={{ color: '#FFFFFF', fontSize: 13.5, lineHeight: 17, fontWeight: '700' }}>
                  {selectedAstrologer.name}
                </Text>
                <Text numberOfLines={1} ellipsizeMode="tail" style={{ color: '#B2DFDB', fontSize: 10 }}>
                  {cms.subtitleByLang?.[selectedLanguage] || SUBTITLE_BY_LANG[selectedLanguage] || 'Online • Certified Vedic AI Astrologer'}
                </Text>
              </View>
            </Pressable>

            {/* Right Group: Language Selector Pill + Chat Reset Button */}
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: 6 }}>
              {/* Language Selector Pill */}
              <Pressable
                testID="aiChat.langPill"
                onPress={() => setShowLanguageModal(true)}
                hitSlop={8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 12,
                  backgroundColor: 'rgba(255,255,255,0.22)',
                  borderWidth: 1.2,
                  borderColor: '#FFD700',
                }}
                accessibilityRole="button"
                accessibilityLabel="Select Language"
              >
                <AppIcon name="language" color="#FFD700" size={13} />
                <Text style={{ marginLeft: 3, fontSize: 11, color: '#FFFFFF', fontWeight: '800' }}>
                  {selectedLanguage.substring(0, 3).toUpperCase()}
                </Text>
              </Pressable>

              {/* Chat Reset Button */}
              <Pressable
                testID="aiChat.resetChat"
                onPress={handleResetChat}
                hitSlop={8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 12,
                  backgroundColor: 'rgba(255,255,255,0.16)',
                  borderWidth: 1.2,
                  borderColor: 'rgba(255,255,255,0.45)',
                }}
                accessibilityRole="button"
                accessibilityLabel="Reset Chat"
              >
                <AppIcon name="restart_alt" color="#FFFFFF" size={13} />
                <Text style={{ marginLeft: 3, fontSize: 11, color: '#FFFFFF', fontWeight: '700' }}>
                  Reset
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Dynamic Wallet Balance & Pricing Bar (Matching Website AIChatSidebar) */}
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 7,
            backgroundColor: '#F8F3EA',
            borderBottomWidth: 1,
            borderBottomColor: '#E5D9C8',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Pressable
            onPress={() => setShowRechargeModal(true)}
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                backgroundColor: withAlpha('#8B1A1A', 15),
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 6,
              }}
            >
              <AppIcon name="account_balance_wallet" size={14} color="#8B1A1A" />
            </View>
            {!walletLoading ? (
              <Text style={{ color: '#6B5E55', fontSize: 12, fontWeight: '500' }}>
                {cms.balanceLabelByLang?.[selectedLanguage] || BALANCE_LABEL_BY_LANG[selectedLanguage] || 'Balance: '}
              </Text>
            ) : null}
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: '800',
                color: walletLoading ? '#6B5E55' : (walletBalance < promptCost.costINR ? '#CF4444' : '#8B1A1A'),
              }}
            >
              {walletLoading ? 'Balance loading...' : formatPrice(walletBalance)}
            </Text>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 8,
                backgroundColor: freeChatsRemaining > 0 ? '#E6F4EA' : '#FFFDFC',
                borderWidth: 1,
                borderColor: freeChatsRemaining > 0 ? '#34A853' : '#E5D9C8',
                marginRight: 8,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: freeChatsLoading ? '#6B5E55' : (freeChatsRemaining > 0 ? '#137333' : '#C9A84C') }}>
                {freeChatsLoading
                  ? 'Loading...'
                  : freeChatsRemaining > 0
                  ? (cms.freePromptsSuffixByLang?.[selectedLanguage]
                      ? `⚡ ${freeChatsRemaining} ${cms.freePromptsSuffixByLang[selectedLanguage]}`
                      : (FREE_PROMPTS_LABEL[selectedLanguage] ? FREE_PROMPTS_LABEL[selectedLanguage](freeChatsRemaining) : `⚡ ${freeChatsRemaining} Free Prompts`))
                  : (cms.promptCostSuffixByLang?.[selectedLanguage]
                      ? `⚡ ${promptCost.label} ${cms.promptCostSuffixByLang[selectedLanguage]}`
                      : (PROMPT_COST_LABEL[selectedLanguage] ? PROMPT_COST_LABEL[selectedLanguage](promptCost.label) : `⚡ ${promptCost.label} / prompt`))}
              </Text>
            </View>
            <Pressable
              onPress={() => setShowRechargeModal(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 12,
                backgroundColor: withAlpha('#008069', 15),
                borderWidth: 1,
                borderColor: '#008069',
              }}
            >
              <Text style={{ color: '#008069', fontSize: 11, fontWeight: '700' }}>
                {cms.rechargeLabelByLang?.[selectedLanguage] || RECHARGE_LABEL_BY_LANG[selectedLanguage] || '+ Recharge ↗'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* AI Chat Mode Navigation Bar (Chat | Profile | Compare | Timeline) above Remedies */}
        <AiChatModeTabBar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            Keyboard.dismiss();
            setActiveTab(tab);
          }}
          language={selectedLanguage}
        />

        {/* Topic Chips with Remedies in First Position (hidden when keyboard is open or outside Chat tab) */}
        {activeTab === 'chat' && !(isKbShown && keyboardHeight > 0) && (
          <View style={{ height: 42, backgroundColor: '#EFE7DE', borderBottomWidth: 1, borderBottomColor: '#E2D9C8' }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center' }}>
              {TOPICS.map((topic) => {
                const sel = selectedTopic === topic.id;
                const isRemedies = topic.id === 'Remedies';
                return (
                  <AnimatedPressable
                    key={topic.id}
                    testID={`aiChat.topic.${topic.id.toLowerCase()}`}
                    onPress={() => {
                      setSelectedTopic(topic.id);
                      if (topic.id !== 'All') {
                        const prompt =
                          topic.promptByLang[selectedLanguage] ||
                          topic.promptByLang.English ||
                          `Tell me about my ${topic.label} prospects and astrological remedies.`;
                        sendMessage(prompt);
                      }
                    }}
                    duration={180}
                    style={{
                      marginRight: 8,
                      paddingHorizontal: 13,
                      paddingVertical: 5,
                      borderRadius: 100,
                      backgroundColor: sel ? (isRemedies ? '#8B1A1A' : '#008069') : '#FFFFFF',
                      borderWidth: isRemedies ? 1.5 : 1,
                      borderColor: isRemedies ? (sel ? '#C9A84C' : '#8B1A1A') : (sel ? '#008069' : '#E2D9C8'),
                      flexDirection: 'row',
                      alignItems: 'center',
                      shadowColor: isRemedies ? '#8B1A1A' : '#000',
                      shadowOpacity: isRemedies ? 0.12 : 0.06,
                      shadowRadius: 2,
                      elevation: 1,
                    }}
                  >
                    <Text style={{ fontSize: 12, marginRight: 5 }}>{topic.emoji}</Text>
                    <Text
                      style={{
                        color: sel ? '#FFFFFF' : (isRemedies ? '#8B1A1A' : '#4A5568'),
                        fontSize: 11,
                        fontWeight: (sel || isRemedies) ? '700' : '600',
                      }}
                    >
                      {topic.labelByLang?.[selectedLanguage] || topic.label}
                    </Text>
                  </AnimatedPressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Active Tab View (Chat | Profile | Compare | Timeline) */}
        {activeTab === 'profile' ? (
          <AiChatProfileView
            profile={astroProfile}
            userName={effectiveUserInfo?.name || authUser?.name || 'Devotee'}
            loading={insightsLoading}
            bottomInset={insets.bottom}
            onAskQuestion={(questionText) => {
              setActiveTab('chat');
              setTimeout(() => sendMessage(questionText), 60);
            }}
            onGoToChat={() => setActiveTab('chat')}
          />
        ) : activeTab === 'compare' ? (
          <AiChatCompareView
            yearComparison={yearComparison}
            selectedYear={selectedCompareYear}
            onSelectYear={setSelectedCompareYear}
            loading={insightsLoading}
            bottomInset={insets.bottom}
            onAskQuestion={(questionText) => {
              setActiveTab('chat');
              setTimeout(() => sendMessage(questionText), 60);
            }}
            onGoToChat={() => setActiveTab('chat')}
          />
        ) : activeTab === 'timeline' ? (
          <AiChatTimelineView
            milestones={timelineMilestones}
            loading={insightsLoading}
            bottomInset={insets.bottom}
            onAskQuestion={(questionText) => {
              setActiveTab('chat');
              setTimeout(() => sendMessage(questionText), 60);
            }}
            onGoToChat={() => setActiveTab('chat')}
          />
        ) : (
        <>
        {/* Message Feed */}
        <View style={{ flex: 1, backgroundColor: 'transparent' }}>
          <FlatList
            ref={listRef}
            data={listData}
            keyExtractor={chatKeyExtractor}
            renderItem={renderChatItem}
            extraData={speakingIndex}
            style={{ flex: 1, backgroundColor: 'transparent' }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 12, paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={9}
            updateCellsBatchingPeriod={30}
            removeClippedSubviews={Platform.OS === 'android'}
          />
        </View>

        {/* Guest Auth Banner or Low Balance Warning Banner */}
        {!isAuth ? (
          <View
            style={{
              marginHorizontal: 10,
              marginBottom: 8,
              padding: 12,
              borderRadius: 14,
              backgroundColor: '#FFF8E7',
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              shadowColor: '#C9A84C',
              shadowOpacity: 0.15,
              shadowRadius: 4,
              elevation: 2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: 'rgba(201,168,76,0.2)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 10,
                }}
              >
                <AppIcon name="lock" size={18} color="#8B1A1A" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#8B1A1A', fontSize: 13, fontWeight: '800' }}>
                  {cms.uiLabels?.signInModalTitle || 'Sign In Required to Consult'}
                </Text>
                <Text style={{ color: '#5A4A3A', fontSize: 11, marginTop: 2 }}>
                  {cms.uiLabels?.signInModalSubtitle || 'Please sign in or register to chat with AI Astrologers. First 5 questions are 100% Free!'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => go(AppRoutes.signInScreen)}
              style={{
                marginTop: 8,
                paddingVertical: 9,
                borderRadius: 10,
                backgroundColor: '#075E54',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>
                {`🔐 ${cms.uiLabels?.signInModalButton || 'Sign In / Register Now ↗'}`}
              </Text>
            </Pressable>
          </View>
        ) : (!walletLoading && !freeChatsLoading && freeChatsRemaining <= 0 && walletBalance < promptCost.costINR) && (
          <View
            style={{
              marginHorizontal: 10,
              marginBottom: 8,
              padding: 10,
              borderRadius: 12,
              backgroundColor: '#FFF5F5',
              borderWidth: 1,
              borderColor: '#FEB2B2',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <AppIcon name="warning_amber_rounded" size={17} color="#E53E3E" style={{ marginRight: 6, marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#C53030', fontSize: 12, fontWeight: '700' }}>
                  {`${cms.uiLabels?.rechargeModalTitle || 'Low Wallet Balance'} (${formatPrice(walletBalance)})`}
                </Text>
                <Text style={{ color: '#9B2C2C', fontSize: 11, marginTop: 1 }}>
                  {cms.uiLabels?.rechargeModalSubtitle || `Each prompt requires ${promptCost.label}. Please recharge your wallet to continue chatting.`}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => setShowRechargeModal(true)}
              style={{
                marginTop: 7,
                paddingVertical: 7,
                borderRadius: 8,
                backgroundColor: '#008069',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                {`⚡ ${cms.uiLabels?.rechargeModalButton || 'Recharge Wallet Now'}`}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Chat Input Widget - Isolated memoized composer so keystrokes never re-render messages */}
        {(() => {
          const isKeyboardUp = isKbShown && keyboardHeight > 0;
          const osShrunk = maxRootHeightRef.current > 0 && rootHeight > 0
            ? Math.max(0, maxRootHeightRef.current - rootHeight)
            : (Platform.OS === 'android' && windowHeight < initialWindowH - 120 ? Math.max(0, initialWindowH - windowHeight) : 0);

          const neededAndroidOffset = Math.max(0, keyboardHeight + Math.max(insets.bottom, 0) + 6 - osShrunk);

          const keyboardSpacerHeight = Platform.OS === 'android'
            ? (isKeyboardUp ? neededAndroidOffset : Math.max(insets.bottom, 12))
            : (isKeyboardUp ? 0 : Math.max(insets.bottom, 10));

          const authPlaceholder =
            cms.authPlaceholderByLang?.[selectedLanguage] ||
            AUTH_PLACEHOLDER[selectedLanguage] ||
            'Sign in to ask questions...';

          return (
            <AiChatComposer
              isAuth={isAuth}
              isTyping={isTyping}
              walletLoading={walletLoading}
              freeChatsLoading={freeChatsLoading}
              freeChatsRemaining={freeChatsRemaining}
              walletBalance={walletBalance}
              promptCostINR={promptCost.costINR}
              selectedLanguage={selectedLanguage}
              placeholder={currentPlaceholder}
              authPlaceholder={authPlaceholder}
              keyboardSpacerHeight={keyboardSpacerHeight}
              onRequireAuth={handleRequireAuthStable}
              onRequireRecharge={handleRequireRechargeStable}
              onSendText={(t) => sendMessageRef.current(t)}
              onKeyboardGone={handleKeyboardGoneStable}
            />
          );
        })()}
        </>
        )}
      </KeyboardAvoidingView>

      {/* 1. Language Selection Modal */}
      <Modal visible={showLanguageModal} transparent animationType="fade" onRequestClose={() => setShowLanguageModal(false)}>
        <Pressable onPress={() => setShowLanguageModal(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A', borderRadius: 24, padding: 22, borderWidth: 1.5, borderColor: '#C9A84C' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <Text style={{ color: colors.isLight ? '#1F1535' : '#FFFFFF', fontSize: 18, fontWeight: '800' }}>🌐 {cms.uiLabels?.selectLanguageTitle || 'Select Astrology Language'}</Text>
              <Pressable onPress={() => setShowLanguageModal(false)} style={{ padding: 4 }}>
                <AppIcon name="close" color={colors.isLight ? '#5A6A85' : '#A0A8C0'} size={22} />
              </Pressable>
            </View>
            <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 12.5, marginBottom: 14, lineHeight: 18 }}>
              {t('Choose your preferred language for horoscope readings and AI consultations.', 'Choose your preferred language for horoscope readings and AI consultations.')}
            </Text>
            {activeLanguages.map((lang) => {
              const isSel = selectedLanguage === lang.code;
              return (
                <Pressable
                  key={lang.code}
                  onPress={() => {
                    setSelectedLanguage(lang.code);
                    setShowLanguageModal(false);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 13,
                    paddingHorizontal: 16,
                    borderRadius: 14,
                    marginBottom: 8,
                    backgroundColor: isSel ? 'rgba(201,168,76,0.22)' : (colors.isLight ? '#F5F5F7' : '#16253B'),
                    borderWidth: 1.2,
                    borderColor: isSel ? '#C9A84C' : 'transparent',
                  }}
                >
                  <Text style={{ color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 15, fontWeight: isSel ? '800' : '600' }}>
                    {lang.full}
                  </Text>
                  {isSel ? <AppIcon name="check_circle" color="#C9A84C" size={20} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>

      {/* 2. Model & Astrologer Persona Selection Modal */}
      <Modal visible={showModelModal} transparent animationType="fade" onRequestClose={() => setShowModelModal(false)}>
        <Pressable onPress={() => setShowModelModal(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A', borderRadius: 24, padding: 20, borderWidth: 1.5, borderColor: '#C9A84C', maxHeight: '85%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: colors.isLight ? '#1F1535' : '#FFFFFF', fontSize: 18, fontWeight: '800' }}>🔮 {cms.uiLabels?.selectModelTitle || 'Vedic Engine & Astrologer'}</Text>
              <Pressable onPress={() => setShowModelModal(false)} style={{ padding: 4 }}>
                <AppIcon name="close" color={colors.isLight ? '#5A6A85' : '#A0A8C0'} size={22} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Engine Model Section */}
              <Text style={{ color: '#C9A84C', fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                {t('AI Calculation Engine', 'AI Calculation Engine')}
              </Text>
              {activeAiModels.map((m) => {
                const isSel = selectedModel === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setSelectedModel(m.id as any)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 14,
                      marginBottom: 8,
                      backgroundColor: isSel ? 'rgba(201,168,76,0.22)' : (colors.isLight ? '#F5F5F7' : '#16253B'),
                      borderWidth: 1.2,
                      borderColor: isSel ? '#C9A84C' : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 20 }}>{m.icon}</Text>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={{ color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 13, fontWeight: '700' }}>{t(m.name, m.name)}</Text>
                      <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 10.5 }}>{t(m.desc, m.desc)}</Text>
                    </View>
                    {isSel ? <AppIcon name="check_circle" color="#C9A84C" size={18} /> : null}
                  </Pressable>
                );
              })}

              {/* Astrologer Persona Section */}
              <Text style={{ color: '#C9A84C', fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginTop: 12, marginBottom: 8 }}>
                {t('Vedic Master Persona', 'Vedic Master Persona')}
              </Text>
              {ASTROLOGER_PERSONAS.map((astro) => {
                const isSel = selectedAstrologer.id === astro.id;
                return (
                  <Pressable
                    key={astro.id}
                    onPress={() => {
                      setSelectedAstrologer(astro);
                      setShowModelModal(false);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 14,
                      marginBottom: 8,
                      backgroundColor: isSel ? 'rgba(201,168,76,0.22)' : (colors.isLight ? '#F5F5F7' : '#16253B'),
                      borderWidth: 1.2,
                      borderColor: isSel ? '#C9A84C' : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 22 }}>{astro.emoji}</Text>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={{ color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 13, fontWeight: '700' }}>{astro.name}</Text>
                      <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 10.5 }}>{astro.title}</Text>
                    </View>
                    {isSel ? <AppIcon name="check_circle" color="#C9A84C" size={18} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* 3. Recharge Wallet Modal (Matching Website & App Wallet module) */}
      <Modal
        visible={showRechargeModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowRechargeModal(false)}
      >
        <Pressable
          onPress={() => setShowRechargeModal(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(24, insets.bottom + 12),
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              maxHeight: '92%',
            }}
          >
            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              {/* Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(201,168,76,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 10, borderWidth: 1, borderColor: '#C9A84C' }}>
                    <Text style={{ fontSize: 18 }}>⚡</Text>
                  </View>
                  <View>
                    <Text style={{ color: colors.isLight ? '#1F1535' : '#FFFFFF', fontSize: 18, fontWeight: '800' }}>{cms.uiLabels?.rechargeModalTitle || 'Recharge Wallet'}</Text>
                    <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 11 }}>{cms.uiLabels?.rechargeModalSubtitle || 'Instant credit for AI & Astrologer Consultations'}</Text>
                  </View>
                </View>
                <Pressable onPress={() => setShowRechargeModal(false)} style={{ padding: 4 }}>
                  <AppIcon name="close" color={colors.isLight ? '#5A6A85' : '#A0A8C0'} size={22} />
                </Pressable>
              </View>

              {/* Current Balance & Prompt Cost Bar */}
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.isLight ? '#FAF5E8' : '#16253B',
                  borderWidth: 1,
                  borderColor: 'rgba(201,168,76,0.3)',
                  marginBottom: 16,
                }}
              >
                <View>
                  <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 11 }}>{t('Current Balance', 'Current Balance')}</Text>
                  <Text style={{ color: walletBalance < promptCost.costINR ? '#FF6B6B' : (colors.isLight ? '#B45309' : '#FFD700'), fontSize: 20, fontWeight: '800', marginTop: 2 }}>
                    {formatPrice(walletBalance)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 11 }}>{t('Consultation Rate', 'Consultation Rate')}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                    <Text style={{ color: '#C9A84C', fontSize: 13, fontWeight: '700' }}>{promptCost.label} per prompt</Text>
                  </View>
                </View>
              </View>

              {/* Select Recharge Amount */}
              <Text style={{ color: '#C9A84C', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 }}>
                {t('Select Amount', 'Select Amount')}
              </Text>

              {/* Row 1: Top 3 amounts (e.g. ₹100, ₹200, ₹500) */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                {rechargeOptions.slice(0, 3).map((opt, idx) => {
                  const isSel = selectedRechargeIdx === idx;
                  return (
                    <Pressable
                      key={opt.amount}
                      onPress={() => setSelectedRechargeIdx(idx)}
                      style={{
                        flex: 1,
                        paddingVertical: 12,
                        paddingHorizontal: 6,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isSel ? 'rgba(201,168,76,0.25)' : (colors.isLight ? '#F5F5F7' : '#16253B'),
                        borderWidth: isSel ? 2 : 1,
                        borderColor: isSel ? '#C9A84C' : (colors.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'),
                      }}
                    >
                      <Text style={{ color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 15, fontWeight: '800' }}>
                        {opt.amount}
                      </Text>
                      {opt.bonus ? (
                        <Text style={{ color: '#16A34A', fontSize: 9.5, fontWeight: '700', marginTop: 2 }}>
                          {opt.bonus}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {/* Row 2: Next 2 popular amounts (e.g. ₹1000, ₹2000) */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                {rechargeOptions.slice(3, 5).map((opt, idx) => {
                  const actualIdx = idx + 3;
                  const isSel = selectedRechargeIdx === actualIdx;
                  return (
                    <Pressable
                      key={opt.amount}
                      onPress={() => setSelectedRechargeIdx(actualIdx)}
                      style={{
                        flex: 1,
                        paddingVertical: 12,
                        paddingHorizontal: 8,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isSel ? 'rgba(201,168,76,0.25)' : (colors.isLight ? '#F5F5F7' : '#16253B'),
                        borderWidth: isSel ? 2 : 1,
                        borderColor: isSel ? '#C9A84C' : (colors.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'),
                      }}
                    >
                      <Text style={{ color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 15, fontWeight: '800' }}>
                        {opt.amount}
                      </Text>
                      {opt.bonus ? (
                        <Text style={{ color: '#16A34A', fontSize: 9.5, fontWeight: '700', marginTop: 2 }}>
                          {opt.bonus}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {/* Payment Method Selector */}
              <Text style={{ color: '#C9A84C', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8 }}>
                {t('Select Payment Method', 'Select Payment Method')}
              </Text>
              <View style={{ gap: 8, marginBottom: 18 }}>
                {(currencyCode === 'INR'
                  ? [
                      { id: 'UPI', label: 'Google Pay / PhonePe / Paytm (UPI)', icon: '📱' },
                      { id: 'Card', label: 'Credit / Debit Card (Visa, RuPay, Master)', icon: '💳' },
                      { id: 'Net Banking', label: 'Net Banking (All Major Indian Banks)', icon: '🏦' },
                    ]
                  : [
                      { id: 'Card', label: 'Credit / Debit Card (Visa, Master, Amex)', icon: '💳' },
                      { id: 'PayPal', label: 'PayPal / Apple Pay / Google Pay', icon: '🌐' },
                      { id: 'Wire', label: 'International Wire Transfer', icon: '🏦' },
                    ]
                ).map((pm) => {
                  const isSel = selectedPaymentMethod === pm.id;
                  return (
                    <Pressable
                      key={pm.id}
                      onPress={() => setSelectedPaymentMethod(pm.id)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        padding: 12,
                        borderRadius: 12,
                        backgroundColor: isSel ? 'rgba(201,168,76,0.18)' : (colors.isLight ? '#F8F9FA' : '#16253B'),
                        borderWidth: 1,
                        borderColor: isSel ? '#C9A84C' : (colors.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)'),
                      }}
                    >
                      <Text style={{ fontSize: 18, marginRight: 10 }}>{pm.icon}</Text>
                      <Text style={{ flex: 1, color: isSel ? '#C9A84C' : (colors.isLight ? '#1F1535' : '#FFFFFF'), fontSize: 13, fontWeight: isSel ? '700' : '500' }}>
                        {pm.label}
                      </Text>
                      {isSel ? (
                        <AppIcon name="check_circle" color="#C9A84C" size={18} />
                      ) : (
                        <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.isLight ? '#9CA3AF' : '#A0A8C0' }} />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              {/* Pay Button */}
              <Pressable
                onPress={handleExecuteRecharge}
                disabled={isRecharging}
                style={{
                  paddingVertical: 14,
                  borderRadius: 14,
                  backgroundColor: '#C9A84C',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  shadowColor: '#C9A84C',
                  shadowOpacity: 0.35,
                  shadowRadius: 6,
                  elevation: 3,
                  opacity: isRecharging ? 0.7 : 1,
                }}
              >
                <Text style={{ color: '#080D1A', fontSize: 15, fontWeight: '800' }}>
                  {isRecharging ? t('Processing Secure Payment...', 'Processing Secure Payment...') : `${cms.uiLabels?.rechargeModalButton || 'Pay & Recharge'} ${activeRecharge.amount}`}
                </Text>
              </Pressable>

              {/* Redirect to full wallet screen */}
              <Pressable
                onPress={() => {
                  setShowRechargeModal(false);
                  push(AppRoutes.walletScreen);
                }}
                style={{ marginTop: 12, alignItems: 'center', paddingVertical: 4 }}
              >
                <Text style={{ color: colors.isLight ? '#5A6A85' : '#A0A8C0', fontSize: 12, textDecorationLine: 'underline' }}>
                  {t('View Full Wallet & Transaction History →', 'View Full Wallet & Transaction History →')}
                </Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 4. Auth Required Modal */}
      <Modal visible={showAuthModal} transparent animationType="fade" onRequestClose={() => setShowAuthModal(false)}>
        <Pressable onPress={() => setShowAuthModal(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: 24 }}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.isLight ? '#FFFFFF' : '#0D1B2A',
              borderRadius: 24,
              padding: 24,
              borderWidth: 1.5,
              borderColor: '#C9A84C',
              shadowColor: '#C9A84C',
              shadowOpacity: 0.25,
              shadowRadius: 16,
              elevation: 8,
            }}
          >
            <View style={{ alignItems: 'center', marginBottom: 16 }}>
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 29,
                  backgroundColor: colors.isLight ? 'rgba(201,168,76,0.14)' : 'rgba(201,168,76,0.22)',
                  borderWidth: 1.5,
                  borderColor: '#C9A84C',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                <AppIcon name="lock" color="#C9A84C" size={28} />
              </View>
              <Text
                style={{
                  color: colors.isLight ? '#1F1535' : '#FFFFFF',
                  fontSize: 20,
                  fontWeight: '800',
                  textAlign: 'center',
                  letterSpacing: 0.3,
                }}
              >
                {cms.uiLabels?.signInModalTitle || 'Sign In to Consult'}
              </Text>
              <Text
                style={{
                  color: colors.isLight ? '#4A5568' : '#CBD5E1',
                  fontSize: 13.5,
                  textAlign: 'center',
                  marginTop: 10,
                  lineHeight: 20,
                }}
              >
                {cms.uiLabels?.signInModalSubtitle || 'Please sign in to your AstroParihar account to consult with AI Astrologers. Your first 5 consultation prompts are 100% Free!'}
              </Text>
            </View>

            <Pressable
              onPress={() => {
                setShowAuthModal(false);
                go(AppRoutes.signInScreen);
              }}
              style={{
                paddingVertical: 14,
                borderRadius: 14,
                backgroundColor: '#C9A84C',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
                shadowColor: '#C9A84C',
                shadowOpacity: 0.3,
                shadowRadius: 6,
                elevation: 3,
              }}
            >
              <Text style={{ color: '#080D1A', fontSize: 15, fontWeight: '800' }}>
                {cms.uiLabels?.signInModalButton || 'Sign In / Register Now ↗'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowAuthModal(false)}
              style={{ marginTop: 12, alignItems: 'center', paddingVertical: 6 }}
            >
              <Text style={{ color: colors.isLight ? '#718096' : '#94A3B8', fontSize: 13.5, fontWeight: '600' }}>
                {cms.uiLabels?.cancelLabel || 'Maybe Later'}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
