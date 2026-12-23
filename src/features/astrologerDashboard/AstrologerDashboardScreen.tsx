/**
 * Complete Astrologer Portal Dashboard & Live Customer Consultation Room
 * 1:1 Mobile Port of Website:
 * - `/astrologer-dashboard` (Overview, Probation/Full-Time Audit, Website Directory Visibility & Live Card Preview, Reviews & Upcoming)
 * - `/astrologer-dashboard/consultations` (Real-time Firestore Incoming Requests, Active Sessions, History, Accept/Decline/End Call)
 * - `/astrologer-dashboard/earnings` (Real-time Completed Consultation Revenue, Withdraw Funds, Statement Download, Transactions Table)
 * - `/astrologer-dashboard/profile` (Avatar Upload, Location & Device, Bio, Education & Certifications, Professional Attributes)
 * - `/call/[roomID]` (Live ZegoCloud/WebRTC Call Room + In-Call Customer Bio & Generated Reports Drawer + Report Inspector Modal)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { AppBar } from '@/components/AppBar';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton, LinearProgress, OutlinedButton, StatusBadge, Switch } from '@/components/common';
import { BottomSheet, Dialog, PortalOverlay, SheetContainer, showSnackBar } from '@/components/overlays';
import { lh, Text, TextInput } from '@/components/Text';
import { LIVE_BASE_URL } from '@/config/api';
import { ASTRO_SESSION_KEY } from '@/features/astrologerAuth/AstrologerLoginScreen';
import { AppRoutes, go, useExtra } from '@/navigation/routes';
import {
  acceptConsultationCall,
  completeConsultationBooking,
  createAstrologerWithdrawalRequest,
  declineConsultationCall,
  fetchAstrologerConsultations,
  fetchAstrologerPayouts,
  fetchAstrologerProfileFromFirestore,
  fetchAstrologerReviews,
  fetchCustomerProfileAndReports,
  getCallRoomStatus,
  getConsultationStatus,
  saveAstrologerProfileToFirestore,
  signalCallRoomEnded,
} from '@/services/consultationService';
import { patchCachedRealAstrologerOnline } from '@/services/homeDataService';
import { VedicKundliChart } from '@/components/VedicKundliChart';
import { LanguagePickerModal } from '@/components/LanguagePickerModal';
import { fetchCalculatedKundli, KundliChartData } from '@/services/astrologyService';
import { useLanguageStore } from '@/theme/languageStore';
import {
  playCallConnectedCue,
  setCallKeepAlive,
  startIncomingRingtone,
  stopCallSounds,
} from '@/services/callKeepAlive';
import { shareEarningsStatementPdf } from '@/services/earningsPdfService';
import { AppColors, withAlpha } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import {
  registerAstrologerPushToken,
  scheduleIncomingConsultationAlert,
  unregisterPushTokensForPortal,
} from '@/services/notificationStore';
import { requestCallMediaPermissions } from '@/utils/mediaPermissions';
import { shouldUseDirectWebRtc } from '@/services/zegoService';
import { buildWebRtcCallHtml, ZEGO_ERROR_DETECTOR_JS } from '@/services/webrtcCallHtml';

function getSessionDurationMins(item?: Record<string, any> | null): number {
  const raw = Number(item?.durationMinutes || item?.duration || 5);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 5;
}

function getSessionRatePerMin(item?: Record<string, any> | null, fallbackRate = 25): number {
  const raw = Number(item?.ratePerMin ?? item?.price);
  return Number.isFinite(raw) && raw > 0 ? raw : (fallbackRate || 25);
}

function getSessionEstimatedTotal(item?: Record<string, any> | null, fallbackRate = 25): number {
  const billed = Number(item?.totalBilledAmount);
  if (Number.isFinite(billed) && billed > 0) return Math.round(billed);
  const explicitTotal = Number(item?.totalAmount);
  if (Number.isFinite(explicitTotal) && explicitTotal > 0) return Math.round(explicitTotal);
  const explicitAmt = Number(item?.amount);
  if (Number.isFinite(explicitAmt) && explicitAmt > 0) return Math.round(explicitAmt);
  return Math.round(getSessionRatePerMin(item, fallbackRate) * getSessionDurationMins(item));
}

function normalizeBirthDobInput(raw?: string | null): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || /not\s+provided|not\s+specified|n\/a|sign\s+in/i.test(s)) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return s;
}

type MainTab = 'overview' | 'consultations' | 'earnings' | 'profile';
type ConsultSubTab = 'requests' | 'active' | 'history';

const PRIMARY_SKILL_OPTIONS = [
  'Vedic Astrology',
  'Vedic Astrology, Numerology',
  'Vedic Astrology, Vastu',
  'Vedic Astrology, Palmistry',
  'Numerology',
  'Palmistry',
  'Vastu Shastra',
  'Tarot Reading',
  'Face Reading',
  'KP Astrology',
  'Prashna Kundli',
  'Gemstone Consultancy',
  'Nadi Astrology',
  'Lal Kitab',
];

export default function AstrologerDashboardScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);
  const navigation = useNavigation();
  const allowExitNavRef = useRef<boolean>(false);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const cms = useAppScreensCmsStore((s) => s.config.astrologerDashboard);
  const loginSupportEmail = useAppScreensCmsStore((s) => s.config.astrologerLogin.adminSupportEmail);
  const adminSupportEmail = cms.blockedSupportEmail || loginSupportEmail || 'admin@astroparihar.com';
  const primarySkillOptions = cms.primarySkillOptions?.length
    ? cms.primarySkillOptions
    : PRIMARY_SKILL_OPTIONS;

  // Navigation Tabs
  const portalExtra = useExtra<{ tab?: MainTab; consultationId?: string }>();
  const [activeTab, setActiveTab] = useState<MainTab>(portalExtra?.tab || 'overview');
  const [consultSubTab, setConsultSubTab] = useState<ConsultSubTab>('requests');

  useEffect(() => {
    if (portalExtra?.consultationId || portalExtra?.tab === 'consultations') {
      setActiveTab('consultations');
      setConsultSubTab('requests');
    }
  }, [portalExtra?.consultationId, portalExtra?.tab]);

  // Astrologer Session & Firestore Profile State (hydrated strictly from real session + Firestore)
  const [currentId, setCurrentId] = useState<string>('');
  const [astrologerName, setAstrologerName] = useState<string>('Astrologer');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(false);
  const [showOnWebsite, setShowOnWebsite] = useState<boolean>(false);

  // Probation & Full-Time Approval States
  const [astrologerStatus, setAstrologerStatus] = useState<'full_time' | 'probation' | 'active'>('probation');
  const [isFullTimeApproved, setIsFullTimeApproved] = useState<boolean>(false);
  const [probationMonths, setProbationMonths] = useState<number>(Number(cms.defaultProbationMonths || 3));
  const [daysRemaining, setDaysRemaining] = useState<number>(0);
  const [isProbationExpired, setIsProbationExpired] = useState<boolean>(false);
  const [consultationsCompleted, setConsultationsCompleted] = useState<number>(0);
  const [consultationTarget, setConsultationTarget] = useState<number>(Number(cms.defaultProbationTarget || 25));
  const hasCustomProbationMonthsRef = useRef<boolean>(false);
  const hasCustomProbationTargetRef = useRef<boolean>(false);
  const hasExplicitEndDateRef = useRef<boolean>(false);
  const probationStartIsoRef = useRef<string>('');
  const [rating, setRating] = useState<number>(0);
  const [reviewsCount, setReviewsCount] = useState<number>(0);
  const [reviewsList, setReviewsList] = useState<
    Array<{ id: string; userName: string; comment: string; rating: number; createdAt: string }>
  >([]);
  const [payoutsList, setPayoutsList] = useState<Array<Record<string, any>>>([]);
  const [withdrawing, setWithdrawing] = useState<boolean>(false);
  const [requestSent, setRequestSent] = useState<boolean>(false);

  // Profile & Directory Fields
  const [nameUpdatedAt, setNameUpdatedAt] = useState<string>('');
  const [showNameEditModal, setShowNameEditModal] = useState<boolean>(false);
  const [showNameConfirmModal, setShowNameConfirmModal] = useState<boolean>(false);
  const [showNameLockedModal, setShowNameLockedModal] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>('');
  const [isSavingName, setIsSavingName] = useState<boolean>(false);
  const [aboutBio, setAboutBio] = useState<string>('');
  const [specialties, setSpecialties] = useState<string>('');
  const [languagesText, setLanguagesText] = useState<string>('');
  const [experienceText, setExperienceText] = useState<string>('');
  const [pricePerMin, setPricePerMin] = useState<number>(25);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [phoneType, setPhoneType] = useState<string>('Android');
  const [education, setEducation] = useState<string>('');
  const [certifications, setCertifications] = useState<string>('');
  const [dailyHours, setDailyHours] = useState<string>('');
  const [workingElsewhere, setWorkingElsewhere] = useState<string>('No');
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [showSkillPicker, setShowSkillPicker] = useState<boolean>(false);

  // Live Consultations State (Polled from Firestore `consultations` collection)
  const [consultations, setConsultations] = useState<Array<Record<string, any>>>([]);
  const [loadingConsultations, setLoadingConsultations] = useState<boolean>(true);
  const [initialDashboardReady, setInitialDashboardReady] = useState<boolean>(false);
  const [processingCallId, setProcessingCallId] = useState<string | null>(null);

  // Active Live Call Room Modal State (`/call/[roomID]` equivalent)
  const [activeCallSession, setActiveCallSession] = useState<Record<string, any> | null>(null);
  const [callTimeLeft, setCallTimeLeft] = useState<number>(300);
  const [useWebZegoView, setUseWebZegoView] = useState<boolean>(false);
  const [useWebRtcFallback, setUseWebRtcFallback] = useState<boolean>(false);
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [isCamOff, setIsCamOff] = useState<boolean>(false);

  // In-Call Customer Profile & Generated Reports Drawer State
  const [showCustomerDrawer, setShowCustomerDrawer] = useState<boolean>(false);
  const [loadingCustomerData, setLoadingCustomerData] = useState<boolean>(false);
  const [customerDetails, setCustomerDetails] = useState<Record<string, any> | null>(null);
  const [customerReports, setCustomerReports] = useState<Array<Record<string, any>>>([]);
  const [selectedReportModal, setSelectedReportModal] = useState<Record<string, any> | null>(null);

  // In-Call Customer Birth Kundli State (Available for both Audio & Video Calls)
  const [astroCallTab, setAstroCallTab] = useState<'stream' | 'chart'>('stream');
  const [customerChartData, setCustomerChartData] = useState<KundliChartData | null>(null);
  const [loadingCustomerChart, setLoadingCustomerChart] = useState<boolean>(false);
  const [customerChartStyle, setCustomerChartStyle] = useState<'south-indian' | 'north-indian'>('south-indian');
  const [editingCustomerBirth, setEditingCustomerBirth] = useState<boolean>(false);
  const editingCustomerBirthRef = useRef<boolean>(false);
  editingCustomerBirthRef.current = editingCustomerBirth;
  const [birthDraftName, setBirthDraftName] = useState<string>('');
  const [birthDraftDob, setBirthDraftDob] = useState<string>('');
  const [birthDraftTob, setBirthDraftTob] = useState<string>('12:00 PM');
  const [birthDraftPob, setBirthDraftPob] = useState<string>('New Delhi, India');

  // Sign Out, Peer Ended & Withdraw Modals
  const [showLogoutModal, setShowLogoutModal] = useState<boolean>(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState<boolean>(false);
  const [peerEndedNotice, setPeerEndedNotice] = useState<{
    customerName: string;
    message: string;
  } | null>(null);
  const [accountBlocked, setAccountBlocked] = useState<{
    type: 'suspended' | 'deactivated';
    reason: string;
  } | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const alertedIncomingIdsRef = useRef<Set<string>>(new Set());
  const astroCallWebViewRef = useRef<WebView<any> | null>(null);
  const activeCallSessionRef = useRef<Record<string, any> | null>(null);
  activeCallSessionRef.current = activeCallSession;
  const endingCallIdsRef = useRef<Set<string>>(new Set());

  const stopAstroCallWebViewAudio = useCallback(() => {
    try {
      astroCallWebViewRef.current?.injectJavaScript(`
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
    } catch {}
  }, []);

  const ringVibrateTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopIncomingRing = useCallback(() => {
    if (ringVibrateTimerRef.current) {
      clearInterval(ringVibrateTimerRef.current);
      ringVibrateTimerRef.current = null;
    }
    stopCallSounds().catch(() => {});
    try {
      Vibration.cancel();
    } catch {}
    try {
      Speech.stop();
    } catch {}
  }, []);

  const evaluateRemoteRestriction = useCallback(async (remoteData: Record<string, any> | null) => {
    if (!remoteData) return false;
    const status = String(remoteData.status || remoteData.lifecycleStatus || '')
      .toLowerCase()
      .trim();
    const isSuspended = Boolean(remoteData.isSuspended || status === 'suspended');
    const isDeactivated = Boolean(
      remoteData.isActive === false ||
        remoteData.dashboardDisabled === true ||
        status === 'deactivated' ||
        status === 'inactive' ||
        status === 'blocked'
    );

    if (isSuspended || isDeactivated) {
      setIsOnline(false);
      setActiveCallSession(null);
      setAccountBlocked({
        type: isSuspended ? 'suspended' : 'deactivated',
        reason:
          String(remoteData.suspensionReason || '').trim() ||
          (isSuspended
            ? 'Your astrologer account has been suspended by the administrator. Dashboard access is disabled.'
            : 'Your astrologer account has been deactivated by the administrator. Dashboard access is disabled.'),
      });
      await AsyncStorage.removeItem(ASTRO_SESSION_KEY).catch(() => {});
      return true;
    }
    return false;
  }, []);

  // 1. Hydrate Astrologer Session & Fetch Real Profile from Firestore
  const loadAstrologerData = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(ASTRO_SESSION_KEY);
      if (!raw) {
        allowExitNavRef.current = true;
        go(AppRoutes.astrologerLoginScreen);
        return;
      }
      const session = JSON.parse(raw);
      const targetId = session.id || '';
      if (!targetId) {
        allowExitNavRef.current = true;
        go(AppRoutes.astrologerLoginScreen);
        return;
      }

      registerAstrologerPushToken(
        targetId,
        String(session.phone || ''),
        String(session.name || 'Astrologer')
      ).catch(() => {});

      // Fetch live profile, reviews, payouts, AND consultations concurrently BEFORE painting Overview metrics
      // so probation/full-time banners, counts, earnings, and online status never flicker through stale defaults.
      const [remoteData, revResult, payouts, consultDocs] = await Promise.all([
        fetchAstrologerProfileFromFirestore(targetId),
        fetchAstrologerReviews(targetId),
        fetchAstrologerPayouts(targetId),
        fetchAstrologerConsultations(targetId),
      ]);

      setCurrentId(targetId);
      setConsultations(consultDocs);
      setLoadingConsultations(false);
      setPayoutsList(payouts);
      setReviewsList(revResult.reviews);

      if (remoteData) {
        const blocked = await evaluateRemoteRestriction(remoteData);
        if (blocked) {
          setInitialDashboardReady(true);
          return;
        }
        setAstrologerName(remoteData.name || session.name || 'Astrologer');
        if (remoteData.nameUpdatedAt || remoteData.lastNameChangedAt) {
          setNameUpdatedAt(String(remoteData.nameUpdatedAt || remoteData.lastNameChangedAt));
        } else if (session.nameUpdatedAt) {
          setNameUpdatedAt(String(session.nameUpdatedAt));
        }
        setEmail(remoteData.email || session.email || '');
        setPhone(String(remoteData.phone || session.phone || ''));
        if (typeof remoteData.isOnline === 'boolean') {
          setIsOnline(remoteData.isOnline);
        } else if (typeof session.isOnline === 'boolean') {
          setIsOnline(session.isOnline);
        }
        if (remoteData.showOnWebsite !== undefined || remoteData.isPublished !== undefined) {
          setShowOnWebsite(Boolean(remoteData.showOnWebsite || remoteData.isPublished));
        } else if (typeof session.showOnWebsite === 'boolean') {
          setShowOnWebsite(session.showOnWebsite);
        }
        if (remoteData.about || remoteData.bio || remoteData.applicationData?.bio) {
          setAboutBio(remoteData.about || remoteData.bio || remoteData.applicationData?.bio);
        } else if (session.bio) {
          setAboutBio(session.bio);
        }
        const skillsStr = Array.isArray(remoteData.skills)
          ? remoteData.skills.join(', ')
          : Array.isArray(remoteData.specialisations)
          ? remoteData.specialisations.join(', ')
          : remoteData.skills || remoteData.specialisation || remoteData.speciality || session.specialisation;
        if (skillsStr) setSpecialties(skillsStr);

        const langsStr = Array.isArray(remoteData.languages)
          ? remoteData.languages.join(', ')
          : remoteData.languages || (Array.isArray(session.languages) ? session.languages.join(', ') : session.languages);
        if (langsStr) setLanguagesText(langsStr);

        if (remoteData.experienceYears) {
          setExperienceText(`${remoteData.experienceYears}+ Years`);
        } else if (remoteData.experience) {
          setExperienceText(String(remoteData.experience));
        } else if (session.experience) {
          setExperienceText(String(session.experience));
        }
        if (remoteData.amount !== undefined || remoteData.pricePerMin !== undefined) {
          setPricePerMin(Number(remoteData.amount ?? remoteData.pricePerMin ?? 25));
        }
        if (remoteData.profileImageUrl || remoteData.avatar) {
          setAvatarUrl(remoteData.profileImageUrl || remoteData.avatar);
        }
        if (remoteData.city) setCity(remoteData.city);
        else if (session.city) setCity(session.city);
        if (remoteData.education || remoteData.learningBackground) {
          setEducation(remoteData.education || remoteData.learningBackground);
        }
        if (remoteData.certifications || remoteData.courseDetails) {
          const certVal = remoteData.certifications || remoteData.courseDetails;
          setCertifications(Array.isArray(certVal) ? certVal.join(', ') : String(certVal));
        }
        if (remoteData.dailyHours) setDailyHours(String(remoteData.dailyHours));
        if (remoteData.workingElsewhere) setWorkingElsewhere(String(remoteData.workingElsewhere));
        if (remoteData.phoneType) setPhoneType(String(remoteData.phoneType));
        if (remoteData.fullTimeApprovalRequested) setRequestSent(true);

        const status = String(remoteData.status || remoteData.lifecycleStatus || 'probation').toLowerCase();
        const fullTime = Boolean(
          remoteData.isFullTimeApproved || status === 'full_time' || status === 'verified'
        );
        setAstrologerStatus(fullTime ? 'full_time' : 'probation');
        setIsFullTimeApproved(fullTime);

        hasCustomProbationMonthsRef.current = Boolean(remoteData.probationMonths);
        hasCustomProbationTargetRef.current = Boolean(remoteData.probationTarget);
        hasExplicitEndDateRef.current = Boolean(remoteData.probationEndDate);

        const pMonths = Number(remoteData.probationMonths || cms.defaultProbationMonths || 3);
        setProbationMonths(pMonths);
        if (remoteData.probationTarget) {
          setConsultationTarget(Number(remoteData.probationTarget));
        } else {
          setConsultationTarget(Number(cms.defaultProbationTarget || 25));
        }

        const startIso = remoteData.appliedAt || remoteData.createdAt || remoteData.updatedAt || new Date().toISOString();
        probationStartIsoRef.current = startIso;
        const startDate = new Date(startIso);
        const endDate = remoteData.probationEndDate
          ? new Date(remoteData.probationEndDate)
          : new Date(startDate.getTime() + pMonths * 30 * 24 * 60 * 60 * 1000);
        const diffDays = Math.ceil((endDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        setDaysRemaining(Math.max(0, diffDays));
        if (diffDays <= 0 && !fullTime) {
          setIsProbationExpired(true);
          setIsOnline(false);
        } else {
          setIsProbationExpired(false);
        }

        if (remoteData.consultationsCount !== undefined) {
          setConsultationsCompleted(Number(remoteData.consultationsCount));
        } else if (remoteData.consultations !== undefined) {
          setConsultationsCompleted(Number(remoteData.consultations));
        }

        if (revResult.reviewsCount > 0) {
          setRating(revResult.averageRating);
          setReviewsCount(revResult.reviewsCount);
        } else {
          setRating(Number(remoteData.rating || 0));
          setReviewsCount(Number(remoteData.reviewsCount || remoteData.reviews || 0));
        }

        // Keep cached session synced with latest live flags so next launch has zero stale flicker
        AsyncStorage.setItem(
          ASTRO_SESSION_KEY,
          JSON.stringify({
            ...session,
            name: remoteData.name || session.name,
            isOnline: typeof remoteData.isOnline === 'boolean' ? remoteData.isOnline : session.isOnline,
            status: fullTime ? 'full_time' : status,
            isFullTimeApproved: fullTime,
          })
        ).catch(() => {});
      } else {
        setAstrologerName(session.name || 'Astrologer');
        setPhone(session.phone || '');
        setEmail(session.email || '');
        if (session.specialisation) setSpecialties(session.specialisation);
        if (session.experience) setExperienceText(String(session.experience));
        if (session.languages && (!Array.isArray(session.languages) || session.languages.length > 0)) {
          setLanguagesText(
            Array.isArray(session.languages) ? session.languages.join(', ') : String(session.languages)
          );
        }
        if (session.bio) setAboutBio(session.bio);
        if (session.city) setCity(session.city);
        if (session.nameUpdatedAt) setNameUpdatedAt(String(session.nameUpdatedAt));
        if (typeof session.isOnline === 'boolean') setIsOnline(session.isOnline);
        if (typeof session.showOnWebsite === 'boolean') setShowOnWebsite(session.showOnWebsite);
        const sessStatus = String(session.status || '').toLowerCase();
        const sessFullTime = Boolean(session.isFullTimeApproved || sessStatus === 'full_time' || sessStatus === 'verified');
        setAstrologerStatus(sessFullTime ? 'full_time' : 'probation');
        setIsFullTimeApproved(sessFullTime);
        if (revResult.reviewsCount > 0) {
          setRating(revResult.averageRating);
          setReviewsCount(revResult.reviewsCount);
        }
      }
      setInitialDashboardReady(true);
    } catch (err) {
      console.warn('loadAstrologerData error:', err);
      setInitialDashboardReady(true);
    }
  }, []);

  // 2. Poll Live Consultations from Firestore every 3.5 seconds
  const refreshConsultations = useCallback(async (idToQuery: string) => {
    if (!idToQuery) return;
    const docs = await fetchAstrologerConsultations(idToQuery);
    setConsultations(docs);
    setLoadingConsultations(false);
  }, []);

  useEffect(() => {
    useAppScreensCmsStore.getState().fetchConfig(true).catch(() => {});
    loadAstrologerData();
  }, [loadAstrologerData]);

  useEffect(() => {
    if (!hasCustomProbationMonthsRef.current && cms.defaultProbationMonths) {
      const nextMonths = Number(cms.defaultProbationMonths);
      setProbationMonths(nextMonths);
      if (!hasExplicitEndDateRef.current && probationStartIsoRef.current) {
        const endMs =
          new Date(probationStartIsoRef.current).getTime() + nextMonths * 30 * 24 * 60 * 60 * 1000;
        setDaysRemaining(Math.max(0, Math.ceil((endMs - Date.now()) / (1000 * 60 * 60 * 24))));
      }
    }
    if (!hasCustomProbationTargetRef.current && cms.defaultProbationTarget) {
      setConsultationTarget(Number(cms.defaultProbationTarget));
    }
  }, [cms.defaultProbationMonths, cms.defaultProbationTarget]);

  const lastLocalOnlineToggleAtRef = useRef<number>(0);

  useEffect(() => {
    if (!currentId || !initialDashboardReady || accountBlocked) return;
    let tickCount = 0;
    pollTimerRef.current = setInterval(async () => {
      refreshConsultations(currentId);
      tickCount += 1;
      // Sync live Online/Offline status & admin updates (every ~3.5s)
      const liveProfile = await fetchAstrologerProfileFromFirestore(currentId);
      if (liveProfile) {
        if (
          typeof liveProfile.isOnline === 'boolean' &&
          Date.now() - lastLocalOnlineToggleAtRef.current > 4000
        ) {
          setIsOnline(Boolean(liveProfile.isOnline));
        }
        if (liveProfile.amount !== undefined || liveProfile.pricePerMin !== undefined) {
          setPricePerMin(Number(liveProfile.amount ?? liveProfile.pricePerMin ?? 25));
        }
      }
      // Check live suspension/deactivation/full-time status every ~7 seconds
      if (tickCount % 2 === 0) {
        const isBlocked = await evaluateRemoteRestriction(liveProfile);
        if (!isBlocked && liveProfile) {
          const st = String(liveProfile.status || liveProfile.lifecycleStatus || 'probation').toLowerCase();
          const ft = Boolean(liveProfile.isFullTimeApproved || st === 'full_time' || st === 'verified');
          setIsFullTimeApproved(ft);
          setAstrologerStatus(ft ? 'full_time' : 'probation');
          if (ft) {
            setIsProbationExpired(false);
            setRequestSent(false);
          } else {
            if (liveProfile.probationMonths) {
              hasCustomProbationMonthsRef.current = true;
              setProbationMonths(Number(liveProfile.probationMonths));
            }
            if (liveProfile.probationTarget) {
              hasCustomProbationTargetRef.current = true;
              setConsultationTarget(Number(liveProfile.probationTarget));
            }
            if (liveProfile.probationEndDate) {
              hasExplicitEndDateRef.current = true;
              const diff = Math.ceil((new Date(liveProfile.probationEndDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
              setDaysRemaining(Math.max(0, diff));
              setIsProbationExpired(diff <= 0);
            }
          }
        }
      }
    }, 3500);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [currentId, initialDashboardReady, accountBlocked, refreshConsultations, evaluateRemoteRestriction]);

  // Keep Android screen/Wi-Fi/audio alive during active calls
  useEffect(() => {
    setCallKeepAlive(Boolean(activeCallSession)).catch(() => {});
    return () => {
      setCallKeepAlive(false).catch(() => {});
    };
  }, [activeCallSession]);

  const activeCallEndAtMsRef = useRef<number | null>(null);
  const activeCallStartMsRef = useRef<number | null>(null);

  // 3. In-Call Countdown Timer & Immediate Remote Termination Sync (anchored to acceptedAt + AppState)
  useEffect(() => {
    if (!activeCallSession) {
      activeCallEndAtMsRef.current = null;
      activeCallStartMsRef.current = null;
      return;
    }
    const durMins = getSessionDurationMins(activeCallSession);
    if (!activeCallEndAtMsRef.current) {
      const parsedAccepted = activeCallSession.acceptedAt ? Date.parse(String(activeCallSession.acceptedAt)) : NaN;
      const startMs =
        Number.isFinite(parsedAccepted) && Math.abs(Date.now() - parsedAccepted) < 120000
          ? parsedAccepted
          : Date.now();
      activeCallStartMsRef.current = startMs;
      activeCallEndAtMsRef.current = startMs + durMins * 60 * 1000;
    }

    const syncRemaining = () => {
      if (!activeCallEndAtMsRef.current) return;
      const nextLeft = Math.max(0, Math.ceil((activeCallEndAtMsRef.current - Date.now()) / 1000));
      setCallTimeLeft(nextLeft);
      if (nextLeft <= 0) {
        clearInterval(id);
        const cur = activeCallSessionRef.current;
        if (cur) {
          setTimeout(() => {
            handleEndActiveCall(cur, { byPeer: false });
          }, 0);
        }
      }
    };

    const id = setInterval(syncRemaining, 500);
    syncRemaining();
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') syncRemaining();
    });
    return () => {
      clearInterval(id);
      appSub.remove();
    };
  }, [activeCallSession]);

  useEffect(() => {
    if (!activeCallSession?.id || activeCallSession.isLocalSimulation) return;
    const sessionSnap = activeCallSession;
    const sessionId = String(sessionSnap.id);
    const roomIdStr = sessionSnap.roomID ? String(sessionSnap.roomID) : '';

    let pollInFlight = false;
    const checkRemoteEnd = async () => {
      if (pollInFlight || !activeCallSessionRef.current || activeCallSessionRef.current.id !== sessionId) return;
      pollInFlight = true;
      try {
        const [live, roomState] = await Promise.all([
          getConsultationStatus(sessionId),
          roomIdStr ? getCallRoomStatus(roomIdStr) : Promise.resolve({ status: 'unknown' } as { status: string; endedBy?: string }),
        ]);
        if (!activeCallSessionRef.current || activeCallSessionRef.current.id !== sessionId) return;

        const consultEnded =
          live.status === 'completed' || live.status === 'cancelled' || live.status === 'declined';
        const roomEndedByPeer = roomState.status === 'ended' && roomState.endedBy !== 'astrologer';

        if (consultEnded || roomEndedByPeer) {
          const custName = String(sessionSnap.customerName || 'Customer');
          const msg =
            live.status === 'cancelled'
              ? `${custName} cancelled the call.`
              : `${custName} ended the consultation call.`;
          handleEndActiveCall(sessionSnap, { byPeer: true, peerMessage: msg });
        }
      } finally {
        pollInFlight = false;
      }
    };

    const statusPollId = setInterval(checkRemoteEnd, 1200);
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') checkRemoteEnd();
    });
    return () => {
      clearInterval(statusPollId);
      appSub.remove();
    };
  }, [activeCallSession?.id]);

  useEffect(() => {
    if (!activeCallSession?.id) return;
    const matched = consultations.find((c) => c.id === activeCallSession.id);
    if (!matched) return;
    const st = String(matched.status || '').toLowerCase();
    if (st === 'completed' || st === 'cancelled' || st === 'declined') {
      const custName = String(activeCallSession.customerName || 'Customer');
      handleEndActiveCall(activeCallSession, {
        byPeer: true,
        peerMessage:
          st === 'cancelled'
            ? `${custName} cancelled the call.`
            : `${custName} ended the consultation call.`,
      });
    }
  }, [consultations, activeCallSession]);

  // Derived Consultation & Earnings Metrics (100% Real Computed Values)
  const incomingRequests = consultations.filter((c) => c.status === 'pending');
  const incomingReqKey = incomingRequests.map((r) => String(r.id)).join(',');

  // Audible chime + vibration alert whenever a new pending call arrives while dashboard is open
  useEffect(() => {
    if (activeCallSession || incomingRequests.length === 0) {
      stopIncomingRing();
      return;
    }
    const newReq = incomingRequests.find((r) => !alertedIncomingIdsRef.current.has(String(r.id)));
    if (!newReq) return;

    incomingRequests.forEach((r) => alertedIncomingIdsRef.current.add(String(r.id)));
    if (Platform.OS !== 'web') {
      scheduleIncomingConsultationAlert({
        consultationId: String(newReq.id || ''),
        roomID: newReq.roomID ? String(newReq.roomID) : undefined,
        customerName: String(newReq.customerName || 'Customer'),
        callType: String(newReq.type || 'audio'),
        durationMins: getSessionDurationMins(newReq),
        rateLabel: `₹${getSessionEstimatedTotal(newReq, pricePerMin)}`,
      }).catch(() => {});

      startIncomingRingtone().catch(() => {});

      try {
        if (Platform.OS === 'android') {
          Vibration.vibrate([450, 650, 450, 650], true);
        } else {
          Vibration.vibrate();
          if (!ringVibrateTimerRef.current) {
            ringVibrateTimerRef.current = setInterval(() => {
              try { Vibration.vibrate(); } catch {}
            }, 1400);
          }
        }
      } catch {}
      try {
        Speech.stop();
        const caller = newReq.customerName || 'a customer';
        const kind = newReq.type === 'video' ? 'video' : 'audio';
        Speech.speak(`Incoming ${kind} consultation request from ${caller}`, {
          rate: 0.96,
          pitch: 1.04,
        });
      } catch {}
    }
  }, [incomingReqKey, activeCallSession, stopIncomingRing]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        stopIncomingRing();
        if (!activeCallSessionRef.current) {
          stopAstroCallWebViewAudio();
        }
      };
    }, [stopIncomingRing, stopAstroCallWebViewAudio])
  );

  useEffect(() => {
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopIncomingRing();
      }
    });
    return () => {
      appStateSub.remove();
      stopIncomingRing();
      stopAstroCallWebViewAudio();
      const curActive = activeCallSessionRef.current;
      if (curActive && !curActive.isLocalSimulation) {
        if (curActive.id) {
          completeConsultationBooking(curActive.id, {
            endedBy: 'astrologer',
            roomID: curActive.roomID ? String(curActive.roomID) : undefined,
          }).catch(() => {});
        } else if (curActive.roomID) {
          signalCallRoomEnded(String(curActive.roomID), 'astrologer').catch(() => {});
        }
      }
    };
  }, [stopIncomingRing, stopAstroCallWebViewAudio]);
  const activeSessions = consultations.filter((c) => c.status === 'active');
  const historySessions = consultations.filter(
    (c) =>
      c.status === 'completed' ||
      c.status === 'declined' ||
      c.status === 'missed' ||
      c.status === 'cancelled'
  );
  const completedTransactions = consultations.filter((c) => c.status === 'completed');
  const completedConsultationsCount = Math.max(consultationsCompleted, completedTransactions.length);
  const totalEarnings = completedTransactions.reduce(
    (sum, item) => sum + getSessionEstimatedTotal(item, pricePerMin),
    0
  );
  const todayStr = new Date().toDateString();
  const todayCompleted = completedTransactions.filter((item) => {
    const dt = item.completedAt || item.createdAt || item.date;
    return dt ? new Date(dt).toDateString() === todayStr : false;
  });
  const todayEarnings = todayCompleted.reduce(
    (sum, item) => sum + getSessionEstimatedTotal(item, pricePerMin),
    0
  );
  const totalWithdrawnOrPending = payoutsList
    .filter((p) => p.status !== 'rejected' && p.status !== 'failed')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const availableBalance = Math.max(0, totalEarnings - totalWithdrawnOrPending);
  const nextPayoutDateStr = (() => {
    const now = new Date();
    const firstNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return firstNextMonth.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  })();

  /* ==================== HANDLERS ==================== */
  const handleToggleOnline = async (nextVal: boolean) => {
    if (isProbationExpired && !isFullTimeApproved) {
      showSnackBar(
        cms.probationLockedToast ||
          'Probation period concluded. Dashboard locked until Admin approves Full-Time status.',
        AppColors.error
      );
      return;
    }
    lastLocalOnlineToggleAtRef.current = Date.now();
    setIsOnline(nextVal);
    patchCachedRealAstrologerOnline(currentId, nextVal);

    const savedOk = await saveAstrologerProfileToFirestore(currentId, {
      isOnline: nextVal,
      updatedAt: new Date().toISOString(),
    });
    if (!savedOk) {
      setIsOnline(!nextVal);
      patchCachedRealAstrologerOnline(currentId, !nextVal);
      showSnackBar('Failed to update availability status. Please try again.', AppColors.error);
      return;
    }

    showSnackBar(`You are now ${nextVal ? 'Online & Ready for Calls' : 'Offline'}`);
    AsyncStorage.getItem(ASTRO_SESSION_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        return AsyncStorage.setItem(
          ASTRO_SESSION_KEY,
          JSON.stringify({ ...parsed, isOnline: nextVal })
        );
      })
      .catch(() => {});
    fetch(`${LIVE_BASE_URL}/api/admin/audit-logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actorName: astrologerName || 'Astrologer',
        actorEmail: email || undefined,
        actorRole: 'Astrologer',
        source: 'Mobile App',
        module: 'Availability Status',
        category: 'status',
        action: nextVal ? 'ASTROLOGER_WENT_ONLINE' : 'ASTROLOGER_WENT_OFFLINE',
        entity: `Astrologer: ${astrologerName || currentId}`,
        entityId: currentId,
        previousValue: !nextVal ? 'Online' : 'Offline',
        newValue: nextVal ? 'Online' : 'Offline',
        details: `Astrologer toggled availability to ${nextVal ? 'Online' : 'Offline'} from mobile app.`,
        severity: 'info',
      }),
    }).catch(() => {});
  };

  const handleSaveProfileDetails = async () => {
    setIsSavingProfile(true);
    try {
      const skillsArray = specialties.split(',').map((s) => s.trim()).filter(Boolean);
      const langsArray = languagesText.split(',').map((l) => l.trim()).filter(Boolean);
      const certArray = certifications.split(',').map((c) => c.trim()).filter(Boolean);

      const isPlaceholderName = ['verified astrologer', 'astrologer', 'astrologer candidate', 'unknown astrologer', 'acharya'].includes(
        astrologerName.trim().toLowerCase()
      );
      await saveAstrologerProfileToFirestore(currentId, {
        ...(isPlaceholderName ? {} : { name: astrologerName }),
        about: aboutBio,
        bio: aboutBio,
        skills: skillsArray,
        specialisations: skillsArray,
        speciality: skillsArray[0] || 'Vedic Jyotish',
        languages: langsArray,
        experience: experienceText,
        experienceYears: parseInt(experienceText.replace(/[^0-9]/g, ''), 10) || 0,
        amount: Number(pricePerMin) || 25,
        pricePerMin: Number(pricePerMin) || 25,
        profileImageUrl: avatarUrl,
        photoURL: avatarUrl,
        avatar: avatarUrl,
        city,
        education,
        certifications: certArray,
        dailyHours,
        workingElsewhere,
        phoneType,
        showOnWebsite,
        isPublished: showOnWebsite,
        updatedAt: new Date().toISOString(),
      });

      // Invalidate local astrologers directory cache so customer screens reflect changes immediately
      await AsyncStorage.removeItem('astroparihar_real_astrologers_cache');

      // Also update local session cache
      const raw = await AsyncStorage.getItem(ASTRO_SESSION_KEY);
      const existing = raw ? JSON.parse(raw) : {};
      await AsyncStorage.setItem(
        ASTRO_SESSION_KEY,
        JSON.stringify({
          ...existing,
          name: astrologerName,
          specialisation: specialties,
          experience: experienceText,
          languages: langsArray,
          bio: aboutBio,
          avatar: avatarUrl,
          profileImageUrl: avatarUrl,
          isOnline,
          showOnWebsite,
        })
      );

      showSnackBar('Profile and public directory details saved to Firestore!');
      fetch(`${LIVE_BASE_URL}/api/admin/audit-logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorName: astrologerName || 'Astrologer',
          actorEmail: email || undefined,
          actorRole: 'Astrologer',
          source: 'Mobile App',
          module: 'Astrologer Profile',
          category: 'astrologer',
          action: 'ASTROLOGER_PROFILE_UPDATED',
          entity: `Astrologer: ${astrologerName || currentId}`,
          entityId: currentId,
          newValue: `${city || 'India'} · ₹${Number(pricePerMin) || 25}/min`,
          details: `Astrologer saved profile details (bio, skills, languages, city, experience) in mobile app.`,
          severity: 'info',
        }),
      }).catch(() => {});
    } catch {
      showSnackBar('Saved profile details locally.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const NAME_CHANGE_COOLDOWN_DAYS = 60;
  const isGenericDisplayName = (val: string) =>
    ['', 'verified astrologer', 'astrologer', 'astrologer candidate', 'unknown astrologer', 'acharya'].includes(
      val.trim().toLowerCase()
    );

  const nameChangePolicy = useMemo(() => {
    // Allow setting a real name if no change timestamp exists yet or current name is a placeholder
    if (!nameUpdatedAt || isGenericDisplayName(astrologerName)) {
      return {
        canEdit: true,
        daysRemaining: 0,
        lastUpdatedStr: '',
        nextAllowedStr: '',
      };
    }
    const lastMs = Date.parse(nameUpdatedAt);
    if (Number.isNaN(lastMs)) {
      return {
        canEdit: true,
        daysRemaining: 0,
        lastUpdatedStr: '',
        nextAllowedStr: '',
      };
    }
    const cooldownMs = NAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
    const elapsedMs = Date.now() - lastMs;
    if (elapsedMs >= cooldownMs) {
      return {
        canEdit: true,
        daysRemaining: 0,
        lastUpdatedStr: new Date(lastMs).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        nextAllowedStr: '',
      };
    }
    const daysRemaining = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / (24 * 60 * 60 * 1000)));
    return {
      canEdit: false,
      daysRemaining,
      lastUpdatedStr: new Date(lastMs).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      nextAllowedStr: new Date(lastMs + cooldownMs).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    };
  }, [nameUpdatedAt, astrologerName]);

  const handleContactAdminForNameChange = () => {
    const subject = encodeURIComponent(`Astrologer Name Change Request (${currentId || phone || 'Portal'})`);
    const body = encodeURIComponent(
      `Namaste Admin Team,\n\nI would like to request a display name update on my AstroParihar Astrologer profile.\n\nCurrent Name: ${astrologerName}\nPhone: ${phone}\nAstrologer ID: ${currentId}\nRequested New Name: `
    );
    Linking.openURL(`mailto:${adminSupportEmail}?subject=${subject}&body=${body}`).catch(() => {
      showSnackBar(`Please contact Admin at ${adminSupportEmail} for urgent name changes.`);
    });
  };

  const handleOpenNameEdit = () => {
    if (!nameChangePolicy.canEdit) {
      setShowNameLockedModal(true);
      return;
    }
    setNameDraft(isGenericDisplayName(astrologerName) ? '' : astrologerName);
    setShowNameEditModal(true);
  };

  const handleProceedToNameConfirm = () => {
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2) {
      showSnackBar('Please enter a valid full name (at least 2 characters).', AppColors.error);
      return;
    }
    if (isGenericDisplayName(trimmed)) {
      showSnackBar('Please enter your actual display name.', AppColors.error);
      return;
    }
    if (trimmed === astrologerName.trim()) {
      showSnackBar('New name is the same as your current name.');
      return;
    }
    setShowNameConfirmModal(true);
  };

  const handleConfirmSaveName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || !currentId) return;
    setIsSavingName(true);
    const previousName = astrologerName;
    const nowIso = new Date().toISOString();
    try {
      const ok = await saveAstrologerProfileToFirestore(currentId, {
        name: trimmed,
        nameUpdatedAt: nowIso,
        updatedAt: nowIso,
      });
      // Mirror name change event to server audit log (non-blocking)
      fetch(`${LIVE_BASE_URL}/api/admin/audit-logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorName: trimmed,
          actorEmail: email || undefined,
          actorRole: 'Astrologer',
          source: 'Mobile App',
          module: 'Astrologer Profile',
          category: 'astrologer',
          action: 'ASTROLOGER_NAME_CHANGED',
          entity: `Astrologer: ${trimmed}`,
          entityId: currentId,
          previousValue: previousName || '—',
          newValue: trimmed,
          details: `Astrologer changed display name from "${previousName || '—'}" to "${trimmed}" in mobile app.`,
          severity: 'info',
        }),
      }).catch(() => {});
      await AsyncStorage.removeItem('astroparihar_real_astrologers_cache');
      const raw = await AsyncStorage.getItem(ASTRO_SESSION_KEY);
      const existing = raw ? JSON.parse(raw) : {};
      await AsyncStorage.setItem(
        ASTRO_SESSION_KEY,
        JSON.stringify({
          ...existing,
          name: trimmed,
          nameUpdatedAt: nowIso,
        })
      );
      setAstrologerName(trimmed);
      setNameUpdatedAt(nowIso);
      setShowNameConfirmModal(false);
      setShowNameEditModal(false);
      showSnackBar(
        ok
          ? `Display name updated to "${trimmed}". Next change available after 60 days (or contact Admin).`
          : `Saved "${trimmed}" locally. Contact Admin (${adminSupportEmail}) if needed.`
      );
    } catch {
      showSnackBar('Could not update display name. Please try again or contact Admin.', AppColors.error);
    } finally {
      setIsSavingName(false);
    }
  };

  const handlePickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showSnackBar('Photo library permission is required to update profile photo.', AppColors.error);
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.55,
        base64: true,
      });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        const dataUrl = asset.base64
          ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`
          : asset.uri;
        setAvatarUrl(dataUrl);
        // Immediately persist new image to Firestore & clear customer directory cache
        await saveAstrologerProfileToFirestore(currentId, {
          profileImageUrl: dataUrl,
          photoURL: dataUrl,
          avatar: dataUrl,
          updatedAt: new Date().toISOString(),
        });
        await AsyncStorage.removeItem('astroparihar_real_astrologers_cache');
        showSnackBar('Profile photo updated & synced live to Astrologer Directory!');
      }
    } catch {
      showSnackBar('Failed to pick image.', AppColors.error);
    }
  };

  // Accept Incoming Call -> Updates Firestore & Opens In-App Call Room
  const handleAcceptCall = async (req: Record<string, any>) => {
    stopIncomingRing();
    setProcessingCallId(req.id);
    try {
      if (!req.isLocalSimulation) {
        await acceptConsultationCall(req.id);
      }
      // Update local state immediately
      setConsultations((prev) =>
        prev.map((c) => (c.id === req.id ? { ...c, status: 'active' } : c))
      );
      showSnackBar(`Accepted consultation with ${req.customerName || 'Customer'}. Connecting...`);
      await openLiveCallRoom({ ...req, status: 'active' });
    } catch {
      showSnackBar('Failed to accept consultation.', AppColors.error);
    } finally {
      setProcessingCallId(null);
    }
  };

  const handleDeclineCall = async (req: Record<string, any>) => {
    stopIncomingRing();
    setProcessingCallId(req.id);
    try {
      if (!req.isLocalSimulation) {
        await declineConsultationCall(req.id, req.roomID ? String(req.roomID) : undefined);
      }
      setConsultations((prev) =>
        prev.map((c) => (c.id === req.id ? { ...c, status: 'declined' } : c))
      );
      showSnackBar('Consultation request declined.');
    } finally {
      setProcessingCallId(null);
    }
  };

  const handleEndActiveCall = async (
    sessionItem: Record<string, any>,
    opts?: { byPeer?: boolean; peerMessage?: string }
  ) => {
    const sid = String(sessionItem?.id || '');
    if (sid && endingCallIdsRef.current.has(sid)) return;
    if (sid) endingCallIdsRef.current.add(sid);

    stopIncomingRing();
    if (!opts?.byPeer) {
      try {
        astroCallWebViewRef.current?.injectJavaScript(`
          try { if (window.__apNotifyAndStopCall) window.__apNotifyAndStopCall('astrologer'); } catch (e) {}
          true;
        `);
      } catch {}
      if (sessionItem?.roomID) {
        signalCallRoomEnded(String(sessionItem.roomID), 'astrologer').catch(() => {});
      }
    }
    stopAstroCallWebViewAudio();
    setCallKeepAlive(false).catch(() => {});

    const custName = String(sessionItem?.customerName || 'Customer');
    if (activeCallSessionRef.current?.id === sessionItem.id) {
      setActiveCallSession(null);
      setUseWebRtcFallback(false);
      setAstroCallTab('stream');
      setCustomerChartData(null);
      setEditingCustomerBirth(false);
    }

    try {
      const wasAlreadyCompleted =
        String(
          consultations.find((c) => c.id === sessionItem.id)?.status || ''
        ).toLowerCase() === 'completed';

      const durMinsMax = getSessionDurationMins(sessionItem);
      const elapsedSec = activeCallStartMsRef.current
        ? Math.max(1, Math.min(durMinsMax * 60, Math.floor((Date.now() - activeCallStartMsRef.current) / 1000)))
        : Math.max(1, durMinsMax * 60 - callTimeLeft);
      const actualDurMins = Math.max(1, Math.min(durMinsMax, Math.round(elapsedSec / 60) || 1));
      const elapsedSlots = Math.max(1, Math.min(durMinsMax, Math.floor(elapsedSec / 60) + 1));
      const existingBilledMins = Number(sessionItem.billedMinutes) || 0;
      const finalBilledMins = Math.max(1, existingBilledMins || elapsedSlots);
      const sessionRate = getSessionRatePerMin(sessionItem, pricePerMin);
      const existingBilledAmt = Number(sessionItem.totalBilledAmount) || 0;
      const finalBilledAmt = existingBilledAmt > 0 ? existingBilledAmt : Math.round(finalBilledMins * sessionRate);

      if (!sessionItem.isLocalSimulation && !opts?.byPeer) {
        await completeConsultationBooking(sessionItem.id, {
          endedBy: 'astrologer',
          roomID: sessionItem.roomID ? String(sessionItem.roomID) : undefined,
          durationMinutes: actualDurMins,
          billedMinutes: finalBilledMins,
          totalBilledAmount: finalBilledAmt,
        });
      }

      const nextCount = wasAlreadyCompleted
        ? completedConsultationsCount
        : completedConsultationsCount + 1;
      setConsultations((prev) =>
        prev.map((c) =>
          c.id === sessionItem.id
            ? {
                ...c,
                status: 'completed',
                completedAt: c.completedAt || new Date().toISOString(),
                durationMinutes: c.durationMinutes || actualDurMins,
                billedMinutes: c.billedMinutes || finalBilledMins,
                totalBilledAmount: c.totalBilledAmount || finalBilledAmt,
              }
            : c
        )
      );
      if (!wasAlreadyCompleted) {
        setConsultationsCompleted((prev) => Math.max(prev + 1, nextCount));
        if (!sessionItem.isLocalSimulation && currentId && !opts?.byPeer) {
          saveAstrologerProfileToFirestore(currentId, {
            consultationsCount: nextCount,
            consultations: nextCount,
            updatedAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      if (opts?.byPeer) {
        const msg = opts.peerMessage || `${custName} ended the consultation call.`;
        showSnackBar(msg, '#D97706');
        setPeerEndedNotice({ customerName: custName, message: msg });
      } else {
        showSnackBar('Consultation completed and logged in Earnings.');
      }
    } catch {
      showSnackBar(opts?.peerMessage || 'Ended consultation session.');
    } finally {
      if (sid) {
        setTimeout(() => endingCallIdsRef.current.delete(sid), 3000);
      }
    }
  };

  const resolveAndLoadCustomerKundli = async (
    sessionItem: Record<string, any> | null,
    cDet: Record<string, any> | null,
    cReps: Array<Record<string, any>>,
    override?: { name?: string; dob?: string; tob?: string; pob?: string; gender?: string }
  ) => {
    const repWithDob = cReps.find((r) => normalizeBirthDobInput(r?.details?.dob));
    const resolvedDob =
      normalizeBirthDobInput(override?.dob) ||
      normalizeBirthDobInput(sessionItem?.customerDob) ||
      normalizeBirthDobInput(cDet?.dob) ||
      normalizeBirthDobInput(repWithDob?.details?.dob);
    const resolvedTob =
      (override?.tob ||
        sessionItem?.customerTob ||
        cDet?.tob ||
        cDet?.birthTime ||
        cDet?.time ||
        repWithDob?.details?.time ||
        repWithDob?.details?.tob ||
        '12:00 PM')
        .toString()
        .trim() || '12:00 PM';
    const resolvedPob =
      (override?.pob ||
        sessionItem?.customerPob ||
        cDet?.pob ||
        cDet?.birthPlace ||
        cDet?.place ||
        repWithDob?.details?.place ||
        repWithDob?.details?.pob ||
        'New Delhi, India')
        .toString()
        .trim() || 'New Delhi, India';
    const resolvedName =
      (override?.name ||
        sessionItem?.customerName ||
        cDet?.name ||
        repWithDob?.details?.name ||
        'Customer')
        .toString()
        .trim() || 'Customer';
    const resolvedGender =
      (override?.gender ||
        sessionItem?.customerGender ||
        cDet?.gender ||
        repWithDob?.details?.gender ||
        'Male')
        .toString()
        .trim() || 'Male';

    if (override || !editingCustomerBirthRef.current) {
      setBirthDraftName(resolvedName);
      setBirthDraftDob(resolvedDob);
      setBirthDraftTob(resolvedTob);
      setBirthDraftPob(resolvedPob);
    }

    if (!resolvedDob) {
      setCustomerChartData(null);
      setLoadingCustomerChart(false);
      return;
    }

    setLoadingCustomerChart(true);
    try {
      const calculated = await fetchCalculatedKundli({
        name: resolvedName,
        dob: resolvedDob,
        tob: resolvedTob,
        pob: resolvedPob,
        gender: resolvedGender,
      });
      setCustomerChartData(calculated);
    } catch {
      // keep previous chart data if any
    } finally {
      setLoadingCustomerChart(false);
    }
  };

  const openLiveCallRoom = async (sessionItem: Record<string, any>) => {
    stopIncomingRing();
    playCallConnectedCue().catch(() => {});
    const durMins = getSessionDurationMins(sessionItem);
    const isVideoCall = sessionItem.type === 'video';
    const [useDirectRtc] = await Promise.all([
      shouldUseDirectWebRtc().catch(() => true),
      requestCallMediaPermissions(isVideoCall).catch(() => false),
    ]);
    const parsedAccepted = sessionItem.acceptedAt ? Date.parse(String(sessionItem.acceptedAt)) : NaN;
    const startMs =
      Number.isFinite(parsedAccepted) && Math.abs(Date.now() - parsedAccepted) < 120000
        ? parsedAccepted
        : Date.now();
    activeCallStartMsRef.current = startMs;
    activeCallEndAtMsRef.current = startMs + durMins * 60 * 1000;
    setCallTimeLeft(Math.max(1, Math.ceil((activeCallEndAtMsRef.current - Date.now()) / 1000)));
    setUseWebRtcFallback(useDirectRtc);
    setUseWebZegoView(Platform.OS !== 'web');
    setPeerEndedNotice(null);
    setAstroCallTab('stream');
    setCustomerChartData(null);
    setEditingCustomerBirth(false);
    setActiveCallSession(sessionItem);

    // Pre-calculate customer's Birth Kundli immediately if booking already carries DOB
    if (normalizeBirthDobInput(sessionItem.customerDob)) {
      resolveAndLoadCustomerKundli(sessionItem, null, []);
    }

    // Pre-fetch customer profile & reports for the astrologer's in-call drawer + Birth Kundli
    if (sessionItem.customerId) {
      setLoadingCustomerData(true);
      const { customerDetails: cDet, customerReports: cReps } =
        await fetchCustomerProfileAndReports(sessionItem.customerId);
      const mergedDetails = cDet || {
        name: sessionItem.customerName || 'Customer',
        dob: sessionItem.customerDob || 'Not provided',
        tob: sessionItem.customerTob || '',
        pob: sessionItem.customerPob || '',
        phone: sessionItem.customerPhone || '',
        email: '',
        place: sessionItem.customerPob || '',
      };
      setCustomerDetails(mergedDetails);
      setCustomerReports(cReps);
      setLoadingCustomerData(false);
      await resolveAndLoadCustomerKundli(sessionItem, mergedDetails, cReps);
    } else {
      await resolveAndLoadCustomerKundli(sessionItem, null, []);
    }
  };

  const handleExportStatement = async () => {
    try {
      const txns = completedTransactions.slice(0, 100).map((txn) => {
        const rawDate = txn.completedAt || txn.createdAt || txn.date || '';
        const formattedDate = rawDate
          ? new Date(rawDate).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '';
        return {
          id: String(txn.id || 'TXN').slice(0, 10).toUpperCase(),
          customer: String(txn.customerName || 'Customer'),
          type: txn.type === 'video' ? 'Video' : 'Call',
          date: formattedDate || String(rawDate).slice(0, 10),
          amount: `+₹${getSessionEstimatedTotal(txn, pricePerMin).toLocaleString('en-IN')}`,
        };
      });

      const shared = await shareEarningsStatementPdf({
        astrologerName: astrologerName || 'Astrologer',
        email,
        phone,
        generatedAt: new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        availableBalance: `₹${availableBalance.toLocaleString('en-IN')}`,
        totalEarnings: `₹${totalEarnings.toLocaleString('en-IN')}`,
        completedCalls: completedConsultationsCount,
        nextPayoutDate: nextPayoutDateStr,
        transactions: txns,
      });
      if (!shared) {
        showSnackBar('PDF statement export is available on Android and Web.', AppColors.error);
      }
    } catch (err: any) {
      showSnackBar(err?.message || 'Unable to generate PDF statement.', AppColors.error);
    }
  };

  const handleConfirmWithdrawal = async () => {
    if (availableBalance <= 0) {
      setShowWithdrawModal(false);
      showSnackBar('No available balance to withdraw yet.', AppColors.error);
      return;
    }
    setWithdrawing(true);
    try {
      const ok = await createAstrologerWithdrawalRequest({
        astrologerId: currentId,
        astrologerName,
        amount: availableBalance,
      });
      if (ok) {
        const updatedPayouts = await fetchAstrologerPayouts(currentId);
        setPayoutsList(updatedPayouts);
        setShowWithdrawModal(false);
        showSnackBar('Withdrawal request submitted to Accounts department!');
      } else {
        showSnackBar('Could not submit withdrawal request right now.', AppColors.error);
      }
    } finally {
      setWithdrawing(false);
    }
  };

  const confirmSignOut = async () => {
    stopIncomingRing();
    let signOutId = currentId;
    let signOutPhone = phone;
    try {
      const raw = await AsyncStorage.getItem(ASTRO_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        signOutId = signOutId || String(parsed?.id || '');
        signOutPhone = signOutPhone || String(parsed?.phone || '');
      }
      await AsyncStorage.removeItem(ASTRO_SESSION_KEY);
      await AsyncStorage.removeItem('astroparihar_active_portal');
    } catch {}
    await Promise.race([
      unregisterPushTokensForPortal({
        portal: 'astrologer',
        uid: signOutId || undefined,
        phone: signOutPhone || undefined,
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 1800)),
    ]).catch(() => {});
    setShowLogoutModal(false);
    showSnackBar('Signed out of Astrologer Dashboard');
    allowExitNavRef.current = true;
    go(AppRoutes.astrologerLoginScreen);
  };

  useEffect(() => {
    const unsubBeforeRemove = navigation.addListener('beforeRemove', (e: any) => {
      if (allowExitNavRef.current) return;
      const actionType = e?.data?.action?.type;
      if (actionType === 'POP' || actionType === 'GO_BACK' || actionType === 'POP_TO_TOP') {
        e?.preventDefault?.();
      }
    });
    return unsubBeforeRemove;
  }, [navigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeCallSession) {
        stopAstroCallWebViewAudio();
        handleEndActiveCall(activeCallSession);
        return true;
      }
      if (showLogoutModal) {
        setShowLogoutModal(false);
        return true;
      }
      if (langModalVisible) {
        setLangModalVisible(false);
        return true;
      }
      if (showNameConfirmModal) {
        setShowNameConfirmModal(false);
        return true;
      }
      if (showNameLockedModal) {
        setShowNameLockedModal(false);
        return true;
      }
      if (showNameEditModal) {
        setShowNameEditModal(false);
        return true;
      }
      if (showWithdrawModal) {
        setShowWithdrawModal(false);
        return true;
      }
      if (selectedReportModal) {
        setSelectedReportModal(null);
        return true;
      }
      if (showCustomerDrawer) {
        setShowCustomerDrawer(false);
        return true;
      }
      if (peerEndedNotice) {
        setPeerEndedNotice(null);
        return true;
      }
      if (Platform.OS === 'android') {
        BackHandler.exitApp();
      }
      return true;
    });
    return () => sub.remove();
  }, [
    activeCallSession,
    stopAstroCallWebViewAudio,
    showLogoutModal,
    langModalVisible,
    showNameConfirmModal,
    showNameLockedModal,
    showNameEditModal,
    showWithdrawModal,
    selectedReportModal,
    showCustomerDrawer,
    peerEndedNotice,
  ]);

  const formatTimeDisplay = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const astroCallWebViewSource = useMemo(() => {
    if (!activeCallSession?.roomID) return undefined;
    if (useWebRtcFallback) {
      return {
        html: buildWebRtcCallHtml({
          roomID: String(activeCallSession.roomID),
          role: 'astrologer',
          userName: astrologerName || 'Astrologer',
          isVideo: activeCallSession.type === 'video',
        }),
        baseUrl: LIVE_BASE_URL,
      };
    }
    return {
      uri: `${LIVE_BASE_URL}/call/${encodeURIComponent(
        activeCallSession.roomID
      )}?embed=1&role=astrologer&uid=${encodeURIComponent(
        currentId || 'astrologer'
      )}&name=${encodeURIComponent(astrologerName || 'Astrologer')}&type=${
        activeCallSession.type === 'video' ? 'video' : 'call'
      }&duration=${encodeURIComponent(String(getSessionDurationMins(activeCallSession)))}`,
    };
  }, [
    activeCallSession?.id,
    activeCallSession?.roomID,
    activeCallSession?.type,
    useWebRtcFallback,
    astrologerName,
    currentId,
  ]);

  if (accountBlocked) {
    const isSuspended = accountBlocked.type === 'suspended';
    return (
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[
          styles.container,
          { backgroundColor: colors.background, justifyContent: 'center', padding: 24 },
        ]}
        testID="astrologerDashboard.blockedScreen"
      >
        <StatusBar style={colors.isLight ? 'dark' : 'light'} />
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 24,
            borderWidth: 1.5,
            borderColor: 'rgba(220, 38, 38, 0.45)',
            padding: 24,
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 22,
              backgroundColor: 'rgba(220, 38, 38, 0.14)',
              borderWidth: 1,
              borderColor: 'rgba(220, 38, 38, 0.35)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <AppIcon name="block" size={36} color="#DC2626" />
          </View>
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 4,
              borderRadius: 100,
              backgroundColor: 'rgba(220, 38, 38, 0.14)',
              marginBottom: 10,
            }}
          >
            <Text style={{ color: '#DC2626', fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>
              {isSuspended
                ? (cms.blockedSuspendedTitle || 'Account Suspended')
                : (cms.blockedDeactivatedTitle || 'Account Deactivated')}
            </Text>
          </View>
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 20,
              fontWeight: '800',
              textAlign: 'center',
            }}
          >
            Astrologer Dashboard Disabled
          </Text>
          <Text
            style={{
              color: colors.textSecondary,
              textAlign: 'center',
              marginTop: 10,
              ...lh(13.5, 1.5),
            }}
          >
            {accountBlocked.reason}
          </Text>
          <Text
            style={{
              color: colors.textMuted,
              textAlign: 'center',
              marginTop: 8,
              ...lh(12, 1.45),
            }}
          >
            {cms.blockedDescription ||
              'Your profile has been hidden from the customer app and your dashboard session has been signed out until reactivated by an administrator.'}
          </Text>

          <View style={{ width: '100%', gap: 10, marginTop: 22 }}>
            <ElevatedButton
              label={cms.blockedContactSupportBtn || 'Contact Admin Support'}
              icon="mail_outline"
              onPress={() => {
                Linking.openURL(
                  `mailto:${adminSupportEmail}?subject=Astrologer%20Account%20Suspension%20Support`
                ).catch(() => showSnackBar(`Admin Email: ${adminSupportEmail}`));
              }}
              paddingV={13}
              radius={14}
            />
            <OutlinedButton
              label={cms.blockedReturnLoginBtn || 'Return to Astrologer Login'}
              onPress={async () => {
                await AsyncStorage.removeItem(ASTRO_SESSION_KEY).catch(() => {});
                allowExitNavRef.current = true;
                go(AppRoutes.astrologerLoginScreen);
              }}
              paddingV={12}
              radius={14}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['bottom']}
      style={[styles.container, { backgroundColor: colors.background }]}
      testID="astrologerDashboard.screen"
    >
      <StatusBar style={colors.isLight ? 'dark' : 'light'} />
      <AppBar
        title={cms.headerTitle || 'Astrologer Portal'}
        testIDPrefix="astrologerDashboard.appBar"
        actions={[
          <Pressable
            key="lang"
            testID="astrologerDashboard.languageBtn"
            onPress={() => setLangModalVisible(true)}
            hitSlop={6}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 9,
              paddingVertical: 6,
              marginRight: 2,
              borderRadius: 12,
              backgroundColor: 'rgba(201, 149, 43, 0.16)',
              borderWidth: 1,
              borderColor: 'rgba(201, 149, 43, 0.4)',
              gap: 4,
            }}
          >
            <AppIcon name="language" size={15} color={AppColors.goldAccent} />
            <Text style={{ color: AppColors.goldAccent, fontSize: 11, fontWeight: '800' }}>
              {selectedLanguage.substring(0, 3).toUpperCase()}
            </Text>
          </Pressable>,
          {
            icon: 'logout_rounded',
            onPress: () => setShowLogoutModal(true),
            testID: 'astrologerDashboard.logoutBtn',
            color: AppColors.error,
          },
        ]}
      />

      {/* Top Navigation Tab Bar (Matching AstrologerSidebar.tsx) */}
      <View
        style={[
          styles.topTabBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.divider },
        ]}
      >
        {(
          [
            { id: 'overview', label: cms.mainTabs?.overview || 'Overview', icon: 'dashboard', badge: 0 },
            {
              id: 'consultations',
              label: cms.mainTabs?.consultations || 'Consultations',
              icon: 'forum',
              badge: incomingRequests.length + activeSessions.length,
            },
            { id: 'earnings', label: cms.mainTabs?.earnings || 'Earnings', icon: 'account_balance_wallet', badge: 0 },
            { id: 'profile', label: cms.mainTabs?.profile || 'Profile', icon: 'person', badge: 0 },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              testID={`astrologerDashboard.tab.${tab.id}`}
              onPress={() => setActiveTab(tab.id)}
              style={[
                styles.topTabBtn,
                isActive && {
                  borderBottomWidth: 2.5,
                  borderBottomColor: colors.goldAccent,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%', paddingHorizontal: 2 }}>
                <AppIcon
                  name={tab.icon}
                  size={14}
                  color={isActive ? colors.goldAccent : colors.textSecondary}
                  style={{ flexShrink: 0 }}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.68}
                  style={{
                    color: isActive ? colors.textPrimary : colors.textSecondary,
                    fontSize: 11.5,
                    fontWeight: isActive ? '800' : '600',
                    marginLeft: 4,
                    flexShrink: 1,
                  }}
                >
                  {tab.label}
                </Text>
                {tab.badge > 0 ? (
                  <View style={[styles.tabBadge, { backgroundColor: AppColors.error, flexShrink: 0 }]}>
                    <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' }}>
                      {tab.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* ==================== GLOBAL INCOMING / ACTIVE CALL ALERT BANNER ==================== */}
        {incomingRequests.map((req) => (
          <View
            key={req.id}
            style={[
              styles.incomingAlertBanner,
              {
                backgroundColor: colors.isLight ? '#2C1410' : '#1E160B',
                borderColor: colors.goldAccent,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: 'rgba(201,168,76,0.25)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon
                  name={req.type === 'video' ? 'videocam' : 'phone_in_talk'}
                  size={22}
                  color={colors.goldAccent}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: AppColors.online,
                    }}
                  />
                  <Text style={{ color: '#FDE68A', fontSize: 14, fontWeight: '800' }}>
                    Incoming {req.type === 'video' ? 'Video' : 'Audio'} Consultation
                  </Text>
                </View>
                <Text style={{ color: '#FFFFFF', fontSize: 12.5, marginTop: 2 }}>
                  <Text style={{ fontWeight: '800' }}>{req.customerName || 'Customer'}</Text> is waiting ({getSessionDurationMins(req)} mins • ₹{getSessionEstimatedTotal(req, pricePerMin)})
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Pressable
                onPress={() => handleDeclineCall(req)}
                style={[
                  styles.callActionBtn,
                  {
                    backgroundColor: 'rgba(207,68,68,0.2)',
                    borderColor: AppColors.error,
                    flex: 0.45,
                  },
                ]}
              >
                <AppIcon name="close" size={16} color="#FCA5A5" />
                <Text style={{ color: '#FCA5A5', fontSize: 12.5, fontWeight: '700', marginLeft: 5 }}>
                  Decline
                </Text>
              </Pressable>

              <Pressable
                testID={`astrologerDashboard.acceptCall.${req.id}`}
                onPress={() => handleAcceptCall(req)}
                style={[
                  styles.callActionBtn,
                  {
                    backgroundColor: AppColors.success,
                    borderColor: AppColors.success,
                    flex: 1,
                  },
                ]}
              >
                <AppIcon name="call" size={16} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginLeft: 6 }}>
                  Accept & Join Call Now
                </Text>
              </Pressable>
            </View>
          </View>
        ))}

        {/* =================================================================================
            INITIAL SYNCHRONIZED LOADING STATE (Prevents Probation/Metrics/Online-Offline Flicker)
           ================================================================================= */}
        {!initialDashboardReady ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.cardBorder,
              borderWidth: 1,
              borderRadius: 20,
              paddingVertical: 44,
              paddingHorizontal: 24,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 8,
            }}
          >
            <ActivityIndicator size="large" color={colors.goldAccent} />
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 14, textAlign: 'center' }}>
              Loading Astrologer Workspace...
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6, textAlign: 'center' }}>
              Syncing live profile, status &amp; consultation metrics
            </Text>
          </View>
        ) : (
        <>
        {/* =================================================================================
            TAB 1: OVERVIEW (Matches `/astrologer-dashboard/page.tsx`)
           ================================================================================= */}
        {activeTab === 'overview' ? (
          <View style={{ gap: 16 }}>
            {/* 1. Probation / Full-Time Status Banner */}
            {isProbationExpired && !isFullTimeApproved ? (
              <View
                style={[
                  styles.probationExpiredCard,
                  {
                    backgroundColor: colors.isLight ? '#FFFBEB' : 'rgba(212, 130, 26, 0.14)',
                    borderColor: AppColors.warning,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      backgroundColor: 'rgba(212, 130, 26, 0.22)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AppIcon name="lock" size={22} color={AppColors.warning} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        fontSize: 15,
                        fontWeight: '800',
                      }}
                    >
                      {cms.probationExpiredTitle || 'Probation Period Concluded — Full-Time Approval Required'}
                    </Text>
                    <Text
                      style={{
                        color: colors.textSecondary,
                        marginTop: 4,
                        ...lh(12, 1.45),
                      }}
                    >
                      {(cms.probationExpiredDesc ||
                        'Your {months}-month supervised probation period has concluded. Request Full-Time Approval from the Verification Committee to unlock live consultations.'
                      ).replace(/\{months\}/g, String(probationMonths))}
                    </Text>
                  </View>
                </View>

                <ElevatedButton
                  label={
                    requestSent
                      ? (cms.approvalRequestedBtn || '✓ Approval Requested')
                      : (cms.requestApprovalBtn || 'Request Full-Time Approval')
                  }
                  disabled={requestSent}
                  onPress={async () => {
                    setRequestSent(true);
                    await saveAstrologerProfileToFirestore(currentId, {
                      fullTimeApprovalRequested: true,
                      fullTimeApprovalRequestedAt: new Date().toISOString(),
                      consultationsCount: completedConsultationsCount,
                    });
                    showSnackBar(
                      cms.fullTimeRequestSentToast ||
                        'Full-Time Approval request dispatched to the Admin Verification Committee!'
                    );
                  }}
                  style={{ marginTop: 12 }}
                  paddingV={12}
                  fontSize={13}
                />
              </View>
            ) : !isFullTimeApproved && astrologerStatus === 'probation' ? (
              <View
                style={[
                  styles.probationActiveBar,
                  {
                    backgroundColor: colors.surface,
                    borderColor: withAlpha(colors.goldAccent, 95),
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        backgroundColor: withAlpha(AppColors.primary, 28),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <AppIcon name="schedule" size={18} color={colors.goldAccent} />
                    </View>
                    <View style={{ marginLeft: 10, flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '800' }}>
                          {cms.probationBannerTitle || 'Probation Audit Track'}
                        </Text>
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: 100,
                            backgroundColor: withAlpha(colors.goldAccent, 30),
                          }}
                        >
                          <Text style={{ color: colors.goldAccent, fontSize: 10, fontWeight: '800' }}>
                            {`${daysRemaining} ${cms.probationDaysLeftSuffix || 'Days Left'} (${probationMonths}-Mo ${cms.probationTrialLabel || 'Trial'})`}
                          </Text>
                        </View>
                      </View>
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>
                        {`${cms.probationProgressPrefix || 'Trial Progress:'} ${completedConsultationsCount}/${consultationTarget} ${cms.probationProgressSuffix || 'Consultations Completed'}`}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={{ marginTop: 10 }}>
                  <LinearProgress
                    value={Math.min(1, completedConsultationsCount / Math.max(1, consultationTarget))}
                    height={6}
                    color={colors.goldAccent}
                    backgroundColor={colors.surfaceVariant}
                  />
                </View>
                {completedConsultationsCount >= consultationTarget ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <Text style={{ color: AppColors.success, fontSize: 12, fontWeight: '700' }}>
                      {cms.probationTargetMetLabel || '✓ Audit Target Completed — Ready for Full-Time Review'}
                    </Text>
                    <ElevatedButton
                      label={
                        requestSent
                          ? (cms.approvalRequestedBtn || '✓ Approval Requested')
                          : (cms.requestApprovalBtn || 'Request Full-Time Approval')
                      }
                      disabled={requestSent}
                      onPress={async () => {
                        setRequestSent(true);
                        await saveAstrologerProfileToFirestore(currentId, {
                          fullTimeApprovalRequested: true,
                          fullTimeApprovalRequestedAt: new Date().toISOString(),
                          consultationsCount: completedConsultationsCount,
                        });
                        showSnackBar(
                          cms.fullTimeRequestSentToast ||
                            'Full-Time Approval request dispatched to the Admin Verification Committee!'
                        );
                      }}
                      paddingV={11}
                      fontSize={12.5}
                    />
                  </View>
                ) : null}
              </View>
            ) : (
              <View
                style={[
                  styles.probationActiveBar,
                  {
                    backgroundColor: 'rgba(45, 158, 107, 0.12)',
                    borderColor: AppColors.success,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <AppIcon name="verified" size={18} color={AppColors.success} />
                  <Text
                    style={{
                      color: AppColors.success,
                      fontSize: 12.5,
                      fontWeight: '800',
                      marginLeft: 8,
                    }}
                  >
                    {cms.fullTimeBannerTitle || 'Verified Full-Time Astrologer • Full consultation privileges active'}
                  </Text>
                </View>
              </View>
            )}

            {/* 2. Welcome & Online/Offline Header Card */}
            <View
              style={[
                styles.heroCard,
                {
                  backgroundColor: colors.isLight ? '#2C1410' : colors.surface,
                  borderColor: withAlpha(colors.goldAccent, 90),
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <Text style={{ color: '#F7EFE4', fontSize: 18, fontWeight: '800' }}>
                      {`${cms.welcomePrefix || 'Welcome,'} ${astrologerName}!`}
                    </Text>
                    <StatusBadge
                      status={isOnline ? 'online' : 'offline'}
                      customLabel={isOnline ? (cms.onlineLabel || 'Online') : (cms.offlineLabel || 'Offline')}
                    />
                  </View>
                  <Text style={{ color: 'rgba(247,239,228,0.75)', fontSize: 12, marginTop: 4 }}>
                    {cms.welcomeSubtitle || 'Toggle your live availability to receive audio & video calls from customers.'}
                  </Text>
                </View>
                <Switch
                  testID="astrologerDashboard.onlineSwitch"
                  value={isOnline}
                  onValueChange={handleToggleOnline}
                  activeColor={AppColors.online}
                />
              </View>
            </View>

            {/* 3. 4-Card Performance Metrics Grid (100% Real Live Values) */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {[
                {
                  label: cms.todayEarningsLabel || "Today's Earnings",
                  value: `₹${todayEarnings.toLocaleString()}`,
                  trendCount: `${todayCompleted.length} `,
                  trend: cms.todayCompletedSuffix || 'completed today',
                  icon: 'currency_rupee',
                },
                {
                  label: cms.activeQueueLabel || 'Active Queue',
                  value: String(incomingRequests.length + activeSessions.length),
                  trendCount: '',
                  trend: isOnline
                    ? (cms.queueListeningLabel || 'Live & Listening')
                    : (cms.queuePausedLabel || 'Queue Paused'),
                  icon: 'forum',
                },
                {
                  label: cms.totalConsultationsLabel || 'Total Consultations',
                  value: String(completedConsultationsCount),
                  trendCount: '',
                  trend: cms.allTimeCompletedLabel || 'All-time completed',
                  icon: 'people',
                },
                {
                  label: cms.averageRatingLabel || 'Average Rating',
                  value: reviewsCount > 0 && rating > 0 ? `${rating.toFixed(1)} ★` : '0.0 ★',
                  trendCount: reviewsCount > 0 ? `${reviewsCount} ` : '',
                  trend:
                    reviewsCount > 0
                      ? (cms.verifiedReviewsSuffix || 'verified reviews')
                      : (cms.noReviewsCountLabel || 'No reviews yet'),
                  icon: 'star',
                },
              ].map((stat) => (
                <View
                  key={stat.label}
                  style={[
                    styles.metricCard,
                    { backgroundColor: colors.surface, borderColor: colors.cardBorder },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700', flex: 1, marginRight: 4 }}>
                      {stat.label}
                    </Text>
                    <AppIcon name={stat.icon} size={16} color={colors.goldAccent} style={{ flexShrink: 0 }} />
                  </View>
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontSize: 21,
                      fontWeight: '800',
                      marginTop: 6,
                    }}
                  >
                    {stat.value}
                  </Text>
                  <Text style={{ color: AppColors.success, fontSize: 10.5, fontWeight: '700', marginTop: 3 }}>
                    {stat.trendCount}
                    {stat.trend}
                  </Text>
                </View>
              ))}
            </View>

            {/* 4. Recent Customer Reviews (100% Real Firestore Reviews) */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.cardBorder },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginBottom: 12 }}>
                {cms.reviewsSectionTitle || 'Recent Customer Reviews'}
              </Text>
              {reviewsList.length === 0 ? (
                <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 19 }}>
                  {cms.noReviewsEmptyText ||
                    'No customer reviews yet. Completed consultations with seeker feedback will appear here.'}
                </Text>
              ) : (
                reviewsList.slice(0, 5).map((rev, idx) => (
                  <View
                    key={rev.id || idx}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceVariant,
                      marginBottom: idx < Math.min(reviewsList.length, 5) - 1 ? 8 : 0,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                        {rev.userName}
                      </Text>
                      <Text style={{ color: colors.goldAccent, fontSize: 12, fontWeight: '800' }}>
                        {'★'.repeat(Math.max(1, Math.min(5, Math.round(rev.rating))))}
                      </Text>
                    </View>
                    {rev.comment ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                        &ldquo;{rev.comment}&rdquo;
                      </Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* =================================================================================
            TAB 2: CONSULTATIONS (Matches `/astrologer-dashboard/consultations/page.tsx`)
           ================================================================================= */}
        {activeTab === 'consultations' ? (
          <View style={{ gap: 14 }}>
            <View>
              <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
                {cms.consultsSectionTitle || 'Live Customer Consultations'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {cms.consultsSectionSubtitle || 'Synced in real time with customer bookings'}
              </Text>
            </View>

            {/* Sub-Tabs: Incoming Requests | Active Sessions | History */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'requests', label: cms.consultSubTabs?.requests || 'Incoming Requests', count: incomingRequests.length },
                  { id: 'active', label: cms.consultSubTabs?.active || 'Active Sessions', count: activeSessions.length },
                  { id: 'history', label: cms.consultSubTabs?.history || 'History', count: historySessions.length },
                ] as const
              ).map((st) => {
                const active = consultSubTab === st.id;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => setConsultSubTab(st.id)}
                    style={[
                      styles.subTabPill,
                      {
                        backgroundColor: active ? AppColors.primary : colors.surface,
                        borderColor: active ? colors.goldAccent : colors.cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : colors.textSecondary,
                        fontSize: 11.5,
                        fontWeight: '700',
                      }}
                    >
                      {st.label} ({st.count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {loadingConsultations ? (
              <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                <ActivityIndicator size="large" color={colors.goldAccent} />
              </View>
            ) : consultSubTab === 'requests' ? (
              incomingRequests.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.cardBorder },
                  ]}
                >
                  <AppIcon name="schedule" size={38} color={colors.textMuted} />
                  <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                    {cms.noRequestsTitle || 'No incoming requests at the moment'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 4, textAlign: 'center' }}>
                    {cms.noRequestsSubtitle ||
                      'Stay online to receive live audio & video consultation requests from customers.'}
                  </Text>
                </View>
              ) : (
                incomingRequests.map((req) => (
                  <View
                    key={req.id}
                    style={[
                      styles.sectionCard,
                      { backgroundColor: colors.surface, borderColor: colors.goldAccent },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                          {req.customerName || 'Customer'}
                        </Text>
                        <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 2 }}>
                          {'Room:'} {req.roomID} {'• '} {'Requested just now'}
                        </Text>
                      </View>
                      <StatusBadge
                        status="online"
                        customLabel={req.type === 'video' ? '🎥 Video Call' : '📞 Audio Call'}
                      />
                    </View>

                    <View
                      style={{
                        marginTop: 12,
                        padding: 12,
                        borderRadius: 12,
                        backgroundColor: colors.surfaceVariant,
                        gap: 6,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>Duration:</Text>
                        <Text style={{ color: colors.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
                          {getSessionDurationMins(req)} {'mins'}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>Earnings:</Text>
                        <Text style={{ color: AppColors.success, fontSize: 13, fontWeight: '800' }}>
                          ₹{getSessionEstimatedTotal(req, pricePerMin)} (₹{getSessionRatePerMin(req, pricePerMin)}
                          {'/min'}
                          )
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                      <OutlinedButton
                        label="Decline"
                        icon="close"
                        color={AppColors.error}
                        borderColor={withAlpha(AppColors.error, 120)}
                        onPress={() => handleDeclineCall(req)}
                        style={{ flex: 0.45 }}
                        paddingV={12}
                      />
                      <ElevatedButton
                        label={processingCallId === req.id ? 'Connecting...' : 'Accept & Connect'}
                        icon="check"
                        loading={processingCallId === req.id}
                        onPress={() => handleAcceptCall(req)}
                        bg={AppColors.success}
                        style={{ flex: 1 }}
                        paddingV={12}
                        fontSize={13.5}
                      />
                    </View>
                  </View>
                ))
              )
            ) : consultSubTab === 'active' ? (
              activeSessions.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.cardBorder },
                  ]}
                >
                  <AppIcon name="forum" size={38} color={colors.textMuted} />
                  <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                    {cms.noActiveSessionsTitle || 'No active sessions currently'}
                  </Text>
                </View>
              ) : (
                activeSessions.map((sess) => (
                  <View
                    key={sess.id}
                    style={[
                      styles.sectionCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: AppColors.success,
                        borderLeftWidth: 4,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                          {sess.customerName || 'Customer'}
                        </Text>
                        <Text numberOfLines={1} style={{ color: AppColors.success, fontSize: 11.5, fontWeight: '700', marginTop: 2 }}>
                          {'● '}
                          {'Session In Progress'}
                          {' ('}
                          {sess.type === 'video' ? 'Video' : 'Audio'}
                          {')'}
                        </Text>
                      </View>
                      <Text style={{ color: colors.goldAccent, fontSize: 15, fontWeight: '800', flexShrink: 0 }}>
                        ₹{getSessionEstimatedTotal(sess, pricePerMin)}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                      <ElevatedButton
                        label="Rejoin Call & View Reports"
                        icon="videocam"
                        onPress={() => openLiveCallRoom(sess)}
                        style={{ flex: 1 }}
                        paddingV={12}
                        fontSize={13}
                      />
                      <OutlinedButton
                        label="End Call"
                        color={AppColors.error}
                        borderColor={withAlpha(AppColors.error, 120)}
                        onPress={() => handleEndActiveCall(sess)}
                        style={{ flex: 0.4 }}
                        paddingV={12}
                      />
                    </View>
                  </View>
                ))
              )
            ) : historySessions.length === 0 ? (
              <View
                style={[
                  styles.emptyBox,
                  { backgroundColor: colors.surface, borderColor: colors.cardBorder },
                ]}
              >
                <AppIcon name="history" size={38} color={colors.textMuted} />
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                  {cms.noHistoryTitle || 'Your consultation history will appear here'}
                </Text>
              </View>
            ) : (
              historySessions.map((hist) => (
                <View
                  key={hist.id}
                  style={[
                    styles.sectionCard,
                    { backgroundColor: colors.surface, borderColor: colors.cardBorder },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '800' }}>
                        {hist.customerName || 'Customer'}
                      </Text>
                      <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 2 }}>
                        {hist.type === 'video' ? 'Video Consultation' : 'Audio Consultation'} •{' '}
                        {hist.date || 'Recent'}
                      </Text>
                    </View>
                    <StatusBadge
                      status={hist.status === 'completed' ? 'active' : 'offline'}
                      customLabel={String(hist.status || 'completed').toUpperCase()}
                    />
                  </View>
                  <View
                    style={{
                      marginTop: 10,
                      paddingTop: 8,
                      borderTopWidth: 1,
                      borderTopColor: colors.divider,
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Earnings:</Text>
                    <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '800' }}>
                      {hist.status === 'completed' ? `₹${getSessionEstimatedTotal(hist, pricePerMin)}` : '₹0'}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* =================================================================================
            TAB 3: EARNINGS & PAYOUTS (Matches `/astrologer-dashboard/earnings/page.tsx`)
           ================================================================================= */}
        {activeTab === 'earnings' ? (
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
                  {cms.earningsSectionTitle || 'Earnings & Payouts'}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {cms.earningsSectionSubtitle || 'Track your consultation revenue and manage withdrawals'}
                </Text>
              </View>
              <Pressable
                onPress={handleExportStatement}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  flexShrink: 0,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: colors.goldAccent,
                }}
              >
                <AppIcon name="share" size={15} color="#1A1A2E" />
                <Text style={{ color: '#1A1A2E', fontSize: 11.5, fontWeight: '800', marginLeft: 5 }}>
                  {cms.statementBtnLabel || 'Statement'}
                </Text>
              </Pressable>
            </View>

            {/* 3 Summary Cards (100% Real Balances & Dynamic Payout Date) */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.cardBorder },
              ]}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                {cms.availableBalanceLabel || 'Available Balance'}
              </Text>
              <Text
                style={{
                  color: colors.goldAccent,
                  fontSize: 32,
                  fontWeight: '800',
                  marginTop: 4,
                }}
              >
                ₹{availableBalance.toLocaleString()}
              </Text>
              <ElevatedButton
                label={cms.withdrawButtonLabel || 'Withdraw Funds'}
                icon="account_balance"
                disabled={availableBalance <= 0}
                onPress={() => setShowWithdrawModal(true)}
                style={{ marginTop: 12 }}
                paddingV={13}
                fontSize={13.5}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View
                style={[
                  styles.sectionCard,
                  { flex: 1, backgroundColor: colors.surface, borderColor: colors.cardBorder },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                  {cms.allTimeEarningsLabel || 'Total Earnings (All Time)'}
                </Text>
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: 22,
                    fontWeight: '800',
                    marginTop: 6,
                  }}
                >
                  ₹{totalEarnings.toLocaleString()}
                </Text>
                <Text style={{ color: AppColors.success, fontSize: 10.5, fontWeight: '700', marginTop: 4 }}>
                  {'↗ '}
                  {cms.allTimeEarningsNote || 'Based on completed calls'}
                </Text>
              </View>

              <View
                style={[
                  styles.sectionCard,
                  { flex: 1, backgroundColor: colors.surface, borderColor: colors.cardBorder },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                  {cms.nextPayoutLabel || 'Next Payout Date'}
                </Text>
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: 17,
                    fontWeight: '800',
                    marginTop: 6,
                  }}
                >
                  {'📅 '}
                  {nextPayoutDateStr}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 10.5, marginTop: 4 }}>
                  {cms.nextPayoutNote || 'Auto-settled 1st of month'}
                </Text>
              </View>
            </View>

            {/* Recent Transactions Table */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.cardBorder },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15.5, fontWeight: '800', marginBottom: 12 }}>
                {cms.recentTransactionsTitle || 'Recent Transactions'}
                {` (${completedTransactions.length})`}
              </Text>
              {completedTransactions.length === 0 ? (
                <Text style={{ color: colors.textMuted, fontSize: 12.5, textAlign: 'center', paddingVertical: 18 }}>
                  {cms.noTransactionsText ||
                    'No completed consultations yet. Accept a call in Consults to record real earnings.'}
                </Text>
              ) : (
                completedTransactions.map((txn, idx) => (
                  <View
                    key={txn.id || idx}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingVertical: 10,
                      borderBottomWidth: idx < completedTransactions.length - 1 ? 1 : 0,
                      borderBottomColor: colors.divider,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
                      <Text numberOfLines={2} style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '700' }}>
                        {'Consultation'}
                        {' ('}
                        {txn.type === 'video' ? 'Video' : 'Call'}
                        {') — '}
                        {txn.customerName || 'Customer'}
                      </Text>
                      <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                        {'ID'}
                        {`: ${String(txn.id || 'TXN').slice(0, 9).toUpperCase()} • `}
                        {txn.date || 'Today'}
                      </Text>
                    </View>
                    <Text style={{ color: AppColors.success, fontSize: 14.5, fontWeight: '800', flexShrink: 0 }}>
                      +₹{getSessionEstimatedTotal(txn, pricePerMin)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* =================================================================================
            TAB 4: MY ASTROLOGER PROFILE (Matches `/astrologer-dashboard/profile/page.tsx`)
           ================================================================================= */}
        {activeTab === 'profile' ? (
          <View style={{ gap: 16 }}>
            {/* Avatar & Admin Metrics Card */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.cardBorder,
                  alignItems: 'center',
                },
              ]}
            >
              <Pressable onPress={handlePickAvatar} style={{ position: 'relative' }}>
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 48,
                      borderWidth: 2,
                      borderColor: colors.goldAccent,
                    }}
                    contentFit="cover"
                  />
                ) : (
                  <View
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 48,
                      backgroundColor: AppColors.primary,
                      borderWidth: 2,
                      borderColor: colors.goldAccent,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: '#FDE68A', fontSize: 36, fontWeight: '800' }}>
                      {astrologerName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    backgroundColor: colors.goldAccent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppIcon name="photo_camera" size={16} color="#1A1A2E" />
                </View>
              </Pressable>

              <Text style={{ color: colors.textPrimary, fontSize: 19, fontWeight: '800', marginTop: 10 }}>
                {astrologerName}
              </Text>
              <Pressable
                onPress={handleOpenNameEdit}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 6,
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: 100,
                  backgroundColor: nameChangePolicy.canEdit
                    ? withAlpha(colors.goldAccent, 24)
                    : colors.surfaceVariant,
                  borderWidth: 1,
                  borderColor: nameChangePolicy.canEdit
                    ? colors.goldAccent
                    : colors.cardBorder,
                }}
              >
                <AppIcon
                  name={nameChangePolicy.canEdit ? 'edit' : 'lock_outline'}
                  size={13}
                  color={nameChangePolicy.canEdit ? colors.goldAccent : colors.textMuted}
                />
                <Text
                  style={{
                    color: nameChangePolicy.canEdit ? colors.textPrimary : colors.textMuted,
                    fontSize: 11.5,
                    fontWeight: '700',
                  }}
                >
                  {nameChangePolicy.canEdit
                    ? 'Edit Name'
                    : `Name Locked (${nameChangePolicy.daysRemaining}d left)`}
                </Text>
              </Pressable>
              <Text style={{ color: colors.goldAccent, fontSize: 12.5, fontWeight: '700', marginTop: 6 }}>
                {specialties || 'Vedic Jyotish'}
              </Text>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 14, width: '100%' }}>
                <View
                  style={{
                    flex: 1,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: colors.surfaceVariant,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                    {cms.averageRatingLabel || 'Rating'}
                  </Text>
                  <Text style={{ color: colors.goldAccent, fontSize: 14, fontWeight: '800', marginTop: 2 }}>
                    {reviewsCount > 0 && rating > 0 ? `★ ${rating.toFixed(1)} (${reviewsCount})` : '★ 0.0 (0)'}
                  </Text>
                </View>
                <View
                  style={{
                    flex: 1,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: colors.surfaceVariant,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                    {cms.totalConsultationsLabel || 'Consultations'}
                  </Text>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '800', marginTop: 2 }}>
                    {completedConsultationsCount}
                  </Text>
                </View>
              </View>
            </View>

            {/* Location & Contact Card */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.cardBorder },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15.5, fontWeight: '800' }}>
                {cms.profileLocationTitle || 'Location & Contact'}
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Display Name (Editable once every 60 days)
              </Text>
              <Pressable
                onPress={handleOpenNameEdit}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 11,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600', flex: 1, marginRight: 8 }}
                >
                  {astrologerName}
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 8,
                    backgroundColor: nameChangePolicy.canEdit
                      ? withAlpha(colors.goldAccent, 30)
                      : withAlpha(colors.textMuted, 25),
                  }}
                >
                  <AppIcon
                    name={nameChangePolicy.canEdit ? 'edit' : 'lock_outline'}
                    size={12}
                    color={nameChangePolicy.canEdit ? colors.goldAccent : colors.textSecondary}
                  />
                  <Text
                    style={{
                      color: nameChangePolicy.canEdit ? colors.textPrimary : colors.textSecondary,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {nameChangePolicy.canEdit ? 'Change' : `${nameChangePolicy.daysRemaining}d lock`}
                  </Text>
                </View>
              </Pressable>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                {nameChangePolicy.canEdit
                  ? `Name can only be changed once every 60 days. For special corrections, contact Admin (${adminSupportEmail}).`
                  : `Last changed on ${nameChangePolicy.lastUpdatedStr}. Next change allowed on ${nameChangePolicy.nextAllowedStr}. Need urgent help? Contact Admin.`}
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Email (Verified)</Text>
              <TextInput
                value={email}
                editable={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textMuted,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>City / Location</Text>
              <TextInput
                value={city}
                onChangeText={setCity}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Phone Device</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {['Android', 'iPhone (iOS)'].map((dev) => (
                  <Pressable
                    key={dev}
                    onPress={() => setPhoneType(dev)}
                    style={[
                      styles.subTabPill,
                      {
                        backgroundColor: phoneType === dev ? AppColors.primary : colors.surfaceVariant,
                        borderColor: phoneType === dev ? colors.goldAccent : colors.cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: phoneType === dev ? '#FFFFFF' : colors.textSecondary,
                        fontSize: 12.5,
                        fontWeight: '700',
                      }}
                    >
                      {dev}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Education, Certifications & Professional Attributes */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.cardBorder },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15.5, fontWeight: '800' }}>
                {cms.profileEducationTitle || 'Education & Professional Attributes'}
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Highest Education
              </Text>
              <TextInput
                value={education}
                onChangeText={setEducation}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Certifications (Comma Separated)
              </Text>
              <TextInput
                value={certifications}
                onChangeText={setCertifications}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {cms.aboutFieldLabel || 'About Me & Consultation Approach (Shown to Customers)'}
              </Text>
              <TextInput
                value={aboutBio}
                onChangeText={setAboutBio}
                multiline
                numberOfLines={3}
                placeholder={
                  cms.aboutFieldPlaceholder ||
                  'Share your astrological background, Vedic lineage, and how you guide clients...'
                }
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {cms.specialisationsFieldLabel || 'Specialisations'}
              </Text>
              <TextInput
                value={specialties}
                onChangeText={setSpecialties}
                placeholder="Vedic Jyotish, Kundali"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {cms.languagesFieldLabel || 'Languages Spoken'}
              </Text>
              <TextInput
                value={languagesText}
                onChangeText={setLanguagesText}
                placeholder="Hindi, English"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {cms.experienceFieldLabel || 'Experience Display'}
              </Text>
              <TextInput
                value={experienceText}
                onChangeText={setExperienceText}
                placeholder="e.g. 5+ Years"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.cardBorder,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Primary Skill / Specialty
              </Text>
              <Pressable
                onPress={() => setShowSkillPicker(true)}
                style={[
                  styles.selectorRow,
                  { backgroundColor: colors.surfaceVariant, borderColor: colors.cardBorder },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '600', flex: 1 }}>
                  {specialties}
                </Text>
                <AppIcon name="arrow_drop_down_rounded" size={20} color={colors.goldAccent} />
              </Pressable>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Daily Hours Available
                  </Text>
                  <TextInput
                    value={dailyHours}
                    onChangeText={setDailyHours}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceVariant,
                        borderColor: colors.cardBorder,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Rate / Min (🔒 Admin)
                  </Text>
                  <TextInput
                    value={`₹${pricePerMin}/min`}
                    editable={false}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceVariant,
                        borderColor: colors.cardBorder,
                        color: colors.textMuted,
                      },
                    ]}
                  />
                </View>
              </View>

              <ElevatedButton
                label={isSavingProfile ? (cms.savingProfileLabel || 'Saving Changes...') : (cms.profileSaveChangesBtn || 'Save Profile Changes')}
                loading={isSavingProfile}
                icon="save"
                onPress={handleSaveProfileDetails}
                style={{ marginTop: 18 }}
                paddingV={15}
              />

              <OutlinedButton
                label={cms.profileSignOutBtn || 'Sign Out of Astrologer Portal'}
                icon="logout_rounded"
                color={AppColors.error}
                borderColor={withAlpha(AppColors.error, 120)}
                onPress={() => setShowLogoutModal(true)}
                style={{ marginTop: 12 }}
                paddingV={14}
              />
            </View>
          </View>
        ) : null}
        </>
        )}
      </ScrollView>

      {/* =====================================================================================
          FULL-SCREEN LIVE CALL SESSION + IN-CALL CUSTOMER REPORTS DRAWER (`/call/[roomID]`)
         ===================================================================================== */}
      <PortalOverlay
        visible={activeCallSession !== null}
        onRequestClose={() => {
          stopAstroCallWebViewAudio();
          if (activeCallSession) {
            handleEndActiveCall(activeCallSession);
          } else {
            setActiveCallSession(null);
          }
        }}
      >
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#050811' }}>
          {/* Top Floating Call Control Bar (Matches `/call/[roomID]/page.tsx` lines 386-441) */}
          <View style={styles.callTopHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0, marginRight: 6 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: callTimeLeft < 60 ? AppColors.error : AppColors.online,
                  marginRight: 5,
                }}
              />
              <Text
                style={{
                  color: callTimeLeft < 60 ? '#FCA5A5' : '#FFFFFF',
                  fontSize: 14,
                  fontWeight: '800',
                }}
              >
                {formatTimeDisplay(callTimeLeft)}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 5 }}>
              {/* Quick Birth Kundli Switcher Button */}
              <Pressable
                testID="astrologerDashboard.inCallKundliBtn"
                onPress={() => setAstroCallTab((prev) => (prev === 'chart' ? 'stream' : 'chart'))}
                style={[
                  styles.customerReportsBtn,
                  {
                    paddingHorizontal: 9,
                    paddingVertical: 6,
                    backgroundColor:
                      astroCallTab === 'chart' ? '#FDE68A' : 'rgba(201,168,76,0.22)',
                    borderWidth: 1,
                    borderColor: '#C9952B',
                  },
                ]}
              >
                <AppIcon
                  name={astroCallTab === 'chart' ? 'videocam' : 'auto_awesome'}
                  size={13}
                  color={astroCallTab === 'chart' ? '#0A0E1A' : '#FDE68A'}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: astroCallTab === 'chart' ? '#0A0E1A' : '#FDE68A',
                    fontSize: 10.5,
                    fontWeight: '800',
                    marginLeft: 3,
                  }}
                >
                  {astroCallTab === 'chart' ? 'Live Call' : 'Kundli'}
                </Text>
              </Pressable>

              {/* Language Switcher Pill */}
              <Pressable
                testID="astrologerDashboard.inCallLanguageBtn"
                onPress={() => setLangModalVisible(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  borderRadius: 100,
                  backgroundColor: 'rgba(201,168,76,0.18)',
                  borderWidth: 1,
                  borderColor: 'rgba(201,168,76,0.6)',
                  gap: 3,
                }}
              >
                <AppIcon name="language" size={12} color="#FFD700" />
                <Text style={{ color: '#FFD700', fontSize: 10, fontWeight: '800' }}>
                  {selectedLanguage.substring(0, 3).toUpperCase()}
                </Text>
              </Pressable>

              {/* Customer Profile & Reports Drawer Trigger Button */}
              <Pressable
                testID="astrologerDashboard.inCallCustomerReportsBtn"
                onPress={() => setShowCustomerDrawer(true)}
                style={[styles.customerReportsBtn, { paddingHorizontal: 9, paddingVertical: 6 }]}
              >
                <AppIcon name="description" size={13} color="#FFFFFF" />
                <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '800', marginLeft: 3 }}>
                  Reports ({customerReports.length})
                </Text>
              </Pressable>

              {/* End Call Button */}
              <Pressable
                testID="astrologerDashboard.inCallEndBtn"
                onPress={() => activeCallSession && handleEndActiveCall(activeCallSession)}
                style={[styles.endCallHeaderBtn, { paddingHorizontal: 10, paddingVertical: 6 }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' }}>
                  End
                </Text>
              </Pressable>
            </View>
          </View>

          {/* 2-Tab Bar: Live Audio/Video Stream vs Customer Birth Kundli (Keeps WebView mounted in background) */}
          <View
            style={{
              flexDirection: 'row',
              marginHorizontal: 14,
              marginTop: 8,
              marginBottom: 6,
              padding: 4,
              borderRadius: 14,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(201,168,76,0.25)',
            }}
          >
            <Pressable
              onPress={() => setAstroCallTab('stream')}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 7,
                borderRadius: 10,
                backgroundColor: astroCallTab === 'stream' ? '#C9A84C' : 'transparent',
              }}
            >
              <AppIcon
                name={activeCallSession?.type === 'video' ? 'videocam' : 'headset_mic_rounded'}
                size={14}
                color={astroCallTab === 'stream' ? '#0A0E1A' : '#94A3B8'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: astroCallTab === 'stream' ? '#0A0E1A' : '#CBD5E1',
                }}
              >
                {activeCallSession?.type === 'video' ? 'Video Call' : 'Voice Call'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setAstroCallTab('chart')}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 7,
                borderRadius: 10,
                backgroundColor: astroCallTab === 'chart' ? '#C9A84C' : 'transparent',
              }}
            >
              <AppIcon
                name="auto_awesome"
                size={14}
                color={astroCallTab === 'chart' ? '#0A0E1A' : '#94A3B8'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: astroCallTab === 'chart' ? '#0A0E1A' : '#CBD5E1',
                }}
              >
                Customer Birth Kundli
              </Text>
            </Pressable>
          </View>

          {/* Main Call Stage: Keeps WebView Live Underneath When Viewing Customer's Birth Kundli */}
          <View style={{ flex: 1, position: 'relative' }}>
            <View
              style={
                astroCallTab === 'chart'
                  ? {
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      opacity: 0.01,
                      zIndex: 0,
                    }
                  : { flex: 1, zIndex: 1 }
              }
              pointerEvents={astroCallTab === 'chart' ? 'none' : 'auto'}
            >
          {useWebZegoView && activeCallSession?.roomID && astroCallWebViewSource && Platform.OS !== 'web' ? (
            <WebView
              ref={astroCallWebViewRef}
              key={`${activeCallSession.roomID}_${useWebRtcFallback ? 'rtc' : 'zego'}`}
              source={astroCallWebViewSource}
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
                } catch {}
              }}
              injectedJavaScript={useWebRtcFallback ? undefined : ZEGO_ERROR_DETECTOR_JS}
              onMessage={(ev: WebViewMessageEvent) => {
                try {
                  const data = JSON.parse(ev.nativeEvent.data);
                  if (data?.type === 'ZEGO_LOGIN_FAILED' && !useWebRtcFallback) {
                    setUseWebRtcFallback(true);
                  } else if (data?.type === 'PEER_ENDED' && activeCallSession) {
                    handleEndActiveCall(activeCallSession, {
                      byPeer: true,
                      peerMessage: `${activeCallSession.customerName || 'Customer'} ended the consultation call.`,
                    });
                  } else if (data?.type === 'CALL_ENDED' && activeCallSession) {
                    handleEndActiveCall(activeCallSession);
                  }
                } catch {}
              }}
            />
          ) : (
            <View style={{ flex: 1, justifyContent: 'space-between', padding: 20 }}>
              {/* Customer Avatar & Live Connection Info */}
              <View style={{ alignItems: 'center', marginTop: 32 }}>
                <View
                  style={{
                    width: 110,
                    height: 110,
                    borderRadius: 55,
                    backgroundColor: 'rgba(201,168,76,0.18)',
                    borderWidth: 2,
                    borderColor: colors.goldAccent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#FDE68A', fontSize: 42, fontWeight: '800' }}>
                    {(activeCallSession?.customerName || 'C').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 14 }}>
                  {activeCallSession?.customerName || 'Customer'}
                </Text>
                <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '600', marginTop: 4 }}>
                  {activeCallSession?.type === 'video'
                    ? '🎥 Live 1-on-1 Video Consultation'
                    : '📞 Live 1-on-1 Audio Consultation'}{' '}
                  • Room: {activeCallSession?.roomID}
                </Text>

                {/* Quick Customer Birth Summary Card */}
                <View
                  style={{
                    marginTop: 22,
                    width: '100%',
                    padding: 16,
                    borderRadius: 18,
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderWidth: 1,
                    borderColor: 'rgba(201,168,76,0.3)',
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>
                      🪐 Customer Birth & Session Access
                    </Text>
                    <Pressable onPress={() => setShowCustomerDrawer(true)}>
                      <Text style={{ color: colors.goldAccent, fontSize: 11.5, fontWeight: '800', textDecorationLine: 'underline' }}>
                        Open Full Reports Drawer →
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600', marginTop: 8 }}>
                    DOB: {customerChartData?.dob || customerDetails?.dob || activeCallSession?.customerDob || 'Not provided'}
                    {customerChartData?.tob || activeCallSession?.customerTob || customerDetails?.tob
                      ? ` • ${customerChartData?.tob || activeCallSession?.customerTob || customerDetails?.tob}`
                      : ''}
                  </Text>
                  <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 }}>
                    Place: {customerChartData?.pob || activeCallSession?.customerPob || customerDetails?.pob || customerDetails?.place || 'Not provided'}
                  </Text>
                  <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 }}>
                    Generated Reports Available: {customerReports.length} Report(s)
                  </Text>

                  <Pressable
                    onPress={() => setAstroCallTab('chart')}
                    style={{
                      marginTop: 10,
                      paddingVertical: 10,
                      borderRadius: 10,
                      backgroundColor: '#C9952B',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: '#0A0E1A', fontSize: 12.5, fontWeight: '800' }}>
                      🪐 Open Customer Birth Kundli Chart
                    </Text>
                  </Pressable>

                  {Platform.OS !== 'web' ? (
                    <Pressable
                      onPress={() => setUseWebZegoView(true)}
                      style={{
                        marginTop: 12,
                        paddingVertical: 10,
                        borderRadius: 10,
                        backgroundColor: 'rgba(201,168,76,0.2)',
                        borderWidth: 1,
                        borderColor: colors.goldAccent,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '800' }}>
                        Switch to ZegoCloud WebRTC Video Stream
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Bottom Call Controls Bar */}
              <View style={styles.callControlsBar}>
                <Pressable
                  onPress={() => setIsMicMuted(!isMicMuted)}
                  style={[
                    styles.callControlCircle,
                    { backgroundColor: isMicMuted ? AppColors.error : 'rgba(255,255,255,0.12)' },
                  ]}
                >
                  <AppIcon name={isMicMuted ? 'mic_off' : 'mic'} size={22} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  onPress={() => setIsCamOff(!isCamOff)}
                  style={[
                    styles.callControlCircle,
                    { backgroundColor: isCamOff ? AppColors.error : 'rgba(255,255,255,0.12)' },
                  ]}
                >
                  <AppIcon name={isCamOff ? 'videocam_off' : 'videocam'} size={22} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  onPress={() => setShowCustomerDrawer(true)}
                  style={[
                    styles.callControlCircle,
                    { backgroundColor: 'rgba(201,168,76,0.28)', borderWidth: 1, borderColor: colors.goldAccent },
                  ]}
                >
                  <AppIcon name="description" size={22} color="#FDE68A" />
                </Pressable>

                <Pressable
                  onPress={() => activeCallSession && handleEndActiveCall(activeCallSession)}
                  style={[styles.callControlCircle, { backgroundColor: AppColors.error, width: 58, height: 58, borderRadius: 29 }]}
                >
                  <AppIcon name="call_end" size={26} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          )}
            </View>

            {/* Customer Birth Kundli Overlay Stage (Audio & Video continue uninterrupted underneath) */}
            {astroCallTab === 'chart' ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ flex: 1, zIndex: 2, backgroundColor: '#080D1A' }}
                contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 32 }}
              >
                {/* Customer Birth Details Header Card */}
                <View
                  style={{
                    width: '100%',
                    maxWidth: 420,
                    alignSelf: 'center',
                    paddingHorizontal: 15,
                    paddingVertical: 14,
                    borderRadius: 18,
                    backgroundColor: 'rgba(17, 26, 48, 0.96)',
                    borderWidth: 1.5,
                    borderColor: '#C9A84C',
                    marginBottom: 14,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }} numberOfLines={1}>
                        👤 {customerChartData?.name || customerDetails?.name || activeCallSession?.customerName || 'Customer'}
                      </Text>
                      <Text style={{ color: '#94A3B8', fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                        Customer Birth Kundli (Live Consultation View)
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {customerChartData?.ascendant?.sign ? (
                        <View
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 4,
                            borderRadius: 8,
                            backgroundColor: 'rgba(201, 168, 76, 0.25)',
                            borderWidth: 1,
                            borderColor: '#C9A84C',
                            flexDirection: 'row',
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>
                            Lagna
                          </Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>
                            {': '}
                          </Text>
                          <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '800' }}>
                            {customerChartData.ascendant.sign}
                          </Text>
                        </View>
                      ) : null}
                      <Pressable
                        onPress={() => setEditingCustomerBirth((prev) => !prev)}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 8,
                          backgroundColor: 'rgba(255,255,255,0.1)',
                          borderWidth: 1,
                          borderColor: 'rgba(255,255,255,0.2)',
                        }}
                      >
                        <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>
                          {editingCustomerBirth ? 'Cancel' : 'Edit'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {editingCustomerBirth ? (
                    <View style={{ marginTop: 12, gap: 8 }}>
                      <TextInput
                        value={birthDraftName}
                        onChangeText={setBirthDraftName}
                        placeholder="Customer Name"
                        placeholderTextColor="#94A3B8"
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.08)',
                          color: '#FFFFFF',
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderWidth: 1,
                          borderColor: 'rgba(201,168,76,0.35)',
                          fontSize: 13,
                        }}
                      />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          value={birthDraftDob}
                          onChangeText={setBirthDraftDob}
                          placeholder="DOB (YYYY-MM-DD)"
                          placeholderTextColor="#94A3B8"
                          style={{
                            flex: 1,
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            color: '#FFFFFF',
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            borderWidth: 1,
                            borderColor: 'rgba(201,168,76,0.35)',
                            fontSize: 13,
                          }}
                        />
                        <TextInput
                          value={birthDraftTob}
                          onChangeText={setBirthDraftTob}
                          placeholder="TOB (e.g. 08:30 AM)"
                          placeholderTextColor="#94A3B8"
                          style={{
                            flex: 1,
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            color: '#FFFFFF',
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            borderWidth: 1,
                            borderColor: 'rgba(201,168,76,0.35)',
                            fontSize: 13,
                          }}
                        />
                      </View>
                      <TextInput
                        value={birthDraftPob}
                        onChangeText={setBirthDraftPob}
                        placeholder="Place of Birth (City, State)"
                        placeholderTextColor="#94A3B8"
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.08)',
                          color: '#FFFFFF',
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderWidth: 1,
                          borderColor: 'rgba(201,168,76,0.35)',
                          fontSize: 13,
                        }}
                      />
                      <Pressable
                        onPress={() => {
                          setEditingCustomerBirth(false);
                          resolveAndLoadCustomerKundli(activeCallSession, customerDetails, customerReports, {
                            name: birthDraftName,
                            dob: birthDraftDob,
                            tob: birthDraftTob,
                            pob: birthDraftPob,
                          });
                        }}
                        style={{
                          backgroundColor: '#C9952B',
                          paddingVertical: 10,
                          borderRadius: 10,
                          alignItems: 'center',
                        }}
                      >
                        <Text style={{ color: '#0A0E1A', fontSize: 12.5, fontWeight: '800' }}>
                          Recalculate Birth Kundli
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 10 }}>
                        <Text style={{ color: '#F8FAFC', fontSize: 11.5, fontWeight: '600' }}>
                          📅 {customerChartData?.dob || birthDraftDob || 'DOB Not Provided'} • ⏰ {customerChartData?.tob || birthDraftTob || '12:00 PM'}
                        </Text>
                        <Text numberOfLines={1} style={{ color: '#CBD5E1', fontSize: 11.5, fontWeight: '500', flexShrink: 1 }}>
                          📍 {customerChartData?.pob || birthDraftPob || 'Location Not Provided'}
                        </Text>
                      </View>

                      {customerChartData ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 7 }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingHorizontal: 9,
                              paddingVertical: 4,
                              borderRadius: 8,
                              backgroundColor: 'rgba(255,255,255,0.08)',
                              borderWidth: 0.8,
                              borderColor: 'rgba(201,168,76,0.35)',
                            }}
                          >
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>♈ </Text>
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>Rashi</Text>
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{customerChartData.moonSign}</Text>
                          </View>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingHorizontal: 9,
                              paddingVertical: 4,
                              borderRadius: 8,
                              backgroundColor: 'rgba(255,255,255,0.08)',
                              borderWidth: 0.8,
                              borderColor: 'rgba(201,168,76,0.35)',
                            }}
                          >
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>🌟 </Text>
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>Nakshatra</Text>
                            <Text style={{ color: '#FFD700', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                              {customerChartData.nakshatra}
                            </Text>
                            <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>
                              {' ('}
                            </Text>
                            <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>
                              Pada
                            </Text>
                            <Text style={{ color: '#94A3B8', fontSize: 10.5, fontWeight: '600' }}>
                              {` ${customerChartData.nakshatraPada || 1})`}
                            </Text>
                          </View>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingHorizontal: 9,
                              paddingVertical: 4,
                              borderRadius: 8,
                              backgroundColor: 'rgba(201,168,76,0.16)',
                              borderWidth: 0.8,
                              borderColor: 'rgba(201,168,76,0.45)',
                            }}
                          >
                            <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>⏳ </Text>
                            <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>Dasha</Text>
                            <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>{': '}</Text>
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                              {customerChartData.dasha?.currentMahadasha || 'Jupiter'}
                            </Text>
                            <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>{' / '}</Text>
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                              {customerChartData.dasha?.currentAntardasha || 'Saturn'}
                            </Text>
                          </View>
                        </View>
                      ) : null}
                    </>
                  )}
                </View>

                {loadingCustomerChart ? (
                  <View style={{ paddingVertical: 48, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator size="large" color="#C9A84C" />
                    <Text style={{ color: '#CBD5E1', fontSize: 13, fontWeight: '600', marginTop: 12 }}>
                      Calculating customer&apos;s Vedic Birth Kundli...
                    </Text>
                  </View>
                ) : customerChartData ? (
                  <>
                    <VedicKundliChart
                      chartData={customerChartData}
                      devoteeName={customerChartData.name}
                      dob={customerChartData.dob}
                      tob={customerChartData.tob}
                      pob={customerChartData.pob}
                      ascendantSign={customerChartData.ascendant?.sign}
                      moonSign={customerChartData.moonSign}
                      nakshatra={customerChartData.nakshatra}
                      nakshatraPada={customerChartData.nakshatraPada || 1}
                      planets={customerChartData.planets}
                      chartStyle={customerChartStyle}
                      onChartStyleChange={(s) => setCustomerChartStyle(s)}
                      showFormatSwitcher={true}
                      showPlanetaryList={true}
                      compact={false}
                    />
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
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <AppIcon name="verified_user" size={14} color="#FFD700" />
                          <Text style={{ color: '#FDE68A', fontSize: 12.5, fontWeight: '800' }}>
                            Dosha &amp; Transit Check
                          </Text>
                        </View>
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: 'rgba(201,168,76,0.16)',
                            borderWidth: 0.8,
                            borderColor: 'rgba(201,168,76,0.4)',
                          }}
                        >
                          <Text style={{ color: '#FFD700', fontSize: 10, fontWeight: '700' }}>
                            {customerChartData.dasha?.currentMahadasha || 'Jupiter'} / {customerChartData.dasha?.currentAntardasha || 'Saturn'}
                          </Text>
                        </View>
                      </View>

                      <View style={{ gap: 8 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 8,
                            paddingHorizontal: 10,
                            borderRadius: 10,
                            backgroundColor: 'rgba(255,255,255,0.04)',
                            borderWidth: 0.8,
                            borderColor: 'rgba(255,255,255,0.08)',
                            gap: 10,
                          }}
                        >
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Manglik</Text>
                          <Text
                            style={{
                              color: customerChartData.doshas?.isManglik ? '#F59E0B' : '#34D399',
                              fontSize: 11.5,
                              fontWeight: '700',
                              flexShrink: 1,
                              textAlign: 'right',
                            }}
                          >
                            {customerChartData.doshas?.isManglik ? 'Yes' : (customerChartData.doshas?.manglikSeverity || 'No')}
                          </Text>
                        </View>

                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 8,
                            paddingHorizontal: 10,
                            borderRadius: 10,
                            backgroundColor: 'rgba(255,255,255,0.04)',
                            borderWidth: 0.8,
                            borderColor: 'rgba(255,255,255,0.08)',
                            gap: 10,
                          }}
                        >
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Kaal Sarp</Text>
                          <Text
                            style={{
                              color: customerChartData.doshas?.kaalSarpPresent ? '#F59E0B' : '#34D399',
                              fontSize: 11.5,
                              fontWeight: '700',
                              flexShrink: 1,
                              textAlign: 'right',
                            }}
                          >
                            {customerChartData.doshas?.kaalSarpPresent ? 'Present' : 'Absent'}
                          </Text>
                        </View>

                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 8,
                            paddingHorizontal: 10,
                            borderRadius: 10,
                            backgroundColor: 'rgba(255,255,255,0.04)',
                            borderWidth: 0.8,
                            borderColor: 'rgba(255,255,255,0.08)',
                            gap: 10,
                          }}
                        >
                          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>Sade Sati</Text>
                          <Text
                            style={{
                              color: '#CBD5E1',
                              fontSize: 11.5,
                              fontWeight: '600',
                              flex: 1,
                              textAlign: 'right',
                            }}
                          >
                            {customerChartData.doshas?.sadeSatiStatus || 'Evaluated'}
                          </Text>
                        </View>
                      </View>

                      {customerChartData.yogas && customerChartData.yogas.length > 0 ? (
                        <View style={{ marginTop: 2, paddingTop: 10, borderTopWidth: 0.8, borderTopColor: 'rgba(255,255,255,0.1)', gap: 6 }}>
                          <Text style={{ color: '#FDE68A', fontSize: 11.5, fontWeight: '800' }}>
                            Active Yogas
                          </Text>
                          {customerChartData.yogas.slice(0, 3).map((y) => (
                            <View key={y.name} style={{ backgroundColor: 'rgba(201,168,76,0.08)', borderRadius: 10, padding: 9, borderWidth: 0.6, borderColor: 'rgba(201,168,76,0.25)' }}>
                              <Text style={{ color: '#FFD700', fontSize: 11.5, fontWeight: '800' }}>{y.name}</Text>
                              <Text style={{ color: '#CBD5E1', fontSize: 11, marginTop: 2, lineHeight: 15 }}>{y.description}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  </>
                ) : (
                  <View
                    style={{
                      width: '100%',
                      maxWidth: 420,
                      alignSelf: 'center',
                      padding: 24,
                      borderRadius: 18,
                      backgroundColor: 'rgba(255,255,255,0.05)',
                      borderWidth: 1,
                      borderColor: 'rgba(201,168,76,0.3)',
                      alignItems: 'center',
                    }}
                  >
                    <AppIcon name="auto_awesome" size={32} color="#C9A84C" />
                    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginTop: 10, textAlign: 'center' }}>
                      Birth Date Not Found in Customer Profile
                    </Text>
                    <Text style={{ color: '#94A3B8', fontSize: 12.5, textAlign: 'center', marginTop: 6 }}>
                      Ask the customer for their Date, Time, and Place of Birth, then tap Edit above to generate their chart live during this call.
                    </Text>
                    <Pressable
                      onPress={() => setEditingCustomerBirth(true)}
                      style={{
                        marginTop: 14,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                        borderRadius: 10,
                        backgroundColor: '#C9952B',
                      }}
                    >
                      <Text style={{ color: '#0A0E1A', fontSize: 12.5, fontWeight: '800' }}>
                        Enter Customer Birth Details
                      </Text>
                    </Pressable>
                  </View>
                )}
              </ScrollView>
            ) : null}
          </View>
          {activeCallSession !== null ? (
            <LanguagePickerModal
              visible={langModalVisible}
              onClose={() => setLangModalVisible(false)}
              darkSurface={true}
            />
          ) : null}
        </SafeAreaView>
      </PortalOverlay>

      {/* =====================================================================================
          IN-CALL CUSTOMER BIO & GENERATED REPORTS DRAWER (Matches `/call/[roomID]` lines 450-599)
         ===================================================================================== */}
      <BottomSheet
        visible={showCustomerDrawer}
        onClose={() => setShowCustomerDrawer(false)}
        maxHeightRatio={0.88}
      >
        <SheetContainer style={{ padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: AppColors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="person" size={20} color="#FDE68A" />
              </View>
              <View style={{ marginLeft: 10 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                  {customerDetails?.name || activeCallSession?.customerName || 'Customer Profile'}
                </Text>
                <Text style={{ color: AppColors.success, fontSize: 10.5, fontWeight: '800' }}>
                  ● Live Call Session Access
                </Text>
              </View>
            </View>
            <Pressable onPress={() => setShowCustomerDrawer(false)} style={{ padding: 6 }}>
              <AppIcon name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView style={{ marginTop: 14, maxHeight: 460 }} showsVerticalScrollIndicator={false}>
            {/* Customer Bio & Birth Info Card */}
            <View
              style={{
                padding: 14,
                borderRadius: 14,
                backgroundColor: colors.surfaceVariant,
                borderWidth: 1,
                borderColor: colors.cardBorder,
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  color: colors.goldAccent,
                  fontSize: 11,
                  fontWeight: '800',
                  textTransform: 'uppercase',
                  marginBottom: 8,
                }}
              >
                Customer Bio & Birth Info
              </Text>
              <View style={{ gap: 4 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 12.5 }}>
                  <Text style={{ color: colors.textMuted }}>Name: </Text>
                  <Text style={{ fontWeight: '700' }}>
                    {customerChartData?.name || customerDetails?.name || activeCallSession?.customerName || 'Customer'}
                  </Text>
                </Text>
                <Text style={{ color: colors.textPrimary, fontSize: 12.5 }}>
                  <Text style={{ color: colors.textMuted }}>Date of Birth: </Text>
                  <Text style={{ fontWeight: '700' }}>
                    {customerChartData?.dob || customerDetails?.dob || activeCallSession?.customerDob || 'Not provided'}
                  </Text>
                </Text>
                <Text style={{ color: colors.textPrimary, fontSize: 12.5 }}>
                  <Text style={{ color: colors.textMuted }}>Time &amp; Place: </Text>
                  <Text style={{ fontWeight: '700' }}>
                    {(customerChartData?.tob || activeCallSession?.customerTob || customerDetails?.tob || '12:00 PM')}{' • '}
                    {(customerChartData?.pob || activeCallSession?.customerPob || customerDetails?.pob || customerDetails?.place || 'Not provided')}
                  </Text>
                </Text>
                {customerDetails?.phone ? (
                  <Text style={{ color: colors.textPrimary, fontSize: 12.5 }}>
                    <Text style={{ color: colors.textMuted }}>Phone: </Text>
                    <Text style={{ fontWeight: '700' }}>{customerDetails.phone}</Text>
                  </Text>
                ) : null}
                {customerChartData ? (
                  <Text style={{ color: colors.goldAccent, fontSize: 12, fontWeight: '700', marginTop: 4 }}>
                    Lagna: {customerChartData.ascendant?.sign} • Rashi: {customerChartData.moonSign} • {customerChartData.nakshatra}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => {
                  setShowCustomerDrawer(false);
                  setAstroCallTab('chart');
                }}
                style={{
                  marginTop: 12,
                  paddingVertical: 9,
                  paddingHorizontal: 12,
                  borderRadius: 10,
                  backgroundColor: '#C9952B',
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: '#0A0E1A', fontSize: 12, fontWeight: '800' }}>
                  🪐 Open Customer Birth Kundli
                </Text>
              </Pressable>
            </View>

            {/* Customer Generated Reports List */}
            <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: '800', marginBottom: 10 }}>
              Customer Generated Reports ({customerReports.length})
            </Text>

            {loadingCustomerData ? (
              <ActivityIndicator size="small" color={colors.goldAccent} style={{ marginVertical: 20 }} />
            ) : customerReports.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
                This customer has not generated any reports yet.
              </Text>
            ) : (
              customerReports.map((rep, i) => (
                <View
                  key={rep.id || i}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceVariant,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                    marginBottom: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: '800' }}>
                      {rep.type || 'Custom Astrological Report'}
                    </Text>
                    {rep.details?.dob ? (
                      <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                        {rep.details.dob} • {rep.details.time || ''} • {rep.details.place || ''}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => setSelectedReportModal(rep)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      backgroundColor: AppColors.primary,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' }}>
                      👁️ View Report
                    </Text>
                  </Pressable>
                </View>
              ))
            )}
          </ScrollView>

          <Text style={{ color: colors.textMuted, fontSize: 10.5, textAlign: 'center', marginTop: 10 }}>
            🔒 Temporary access enabled only during active call session.
          </Text>
        </SheetContainer>
      </BottomSheet>

      {/* Selected Report Inspector Modal (Matches `/call/[roomID]` lines 602-705) */}
      <Dialog
        visible={selectedReportModal !== null}
        onClose={() => setSelectedReportModal(null)}
      >
        {selectedReportModal ? (
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
              {selectedReportModal.type || 'Customer Report'}
            </Text>
            {(() => {
              try {
                const parsed = JSON.parse(selectedReportModal.reportContent);
                if (parsed && parsed.recommendationTitle) {
                  return (
                    <View style={{ marginTop: 12, gap: 10 }}>
                      <View
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          backgroundColor: withAlpha(colors.goldAccent, 24),
                          borderWidth: 1,
                          borderColor: colors.goldAccent,
                        }}
                      >
                        <Text style={{ color: colors.goldAccent, fontSize: 10.5, fontWeight: '800' }}>
                          {parsed.recommendationTitle}
                        </Text>
                        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 2 }}>
                          {parsed.recommendationName}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>
                          {parsed.timing}
                        </Text>
                      </View>
                      {parsed.astrologicalAnalysis ? (
                        <View
                          style={{
                            padding: 12,
                            borderRadius: 12,
                            backgroundColor: colors.surfaceVariant,
                          }}
                        >
                          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '800' }}>
                            ASTROLOGICAL ANALYSIS
                          </Text>
                          <Text style={{ color: colors.textPrimary, fontSize: 12.5, marginTop: 4 }}>
                            {parsed.astrologicalAnalysis}
                          </Text>
                        </View>
                      ) : null}
                      {parsed.procedure ? (
                        <View
                          style={{
                            padding: 12,
                            borderRadius: 12,
                            backgroundColor: colors.surfaceVariant,
                          }}
                        >
                          <Text style={{ color: colors.goldAccent, fontSize: 11, fontWeight: '800' }}>
                            RECOMMENDED PARIHAR PROCEDURE
                          </Text>
                          <Text style={{ color: colors.textPrimary, fontSize: 12.5, marginTop: 4 }}>
                            {parsed.procedure}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  );
                }
              } catch {}
              return (
                <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 10 }}>
                  {selectedReportModal.reportContent}
                </Text>
              );
            })()}
            <ElevatedButton
              label="Close Report"
              onPress={() => setSelectedReportModal(null)}
              style={{ marginTop: 16 }}
              paddingV={12}
            />
          </ScrollView>
        ) : null}
      </Dialog>

      {/* Primary Specialty Picker Sheet */}
      <BottomSheet visible={showSkillPicker} onClose={() => setShowSkillPicker(false)}>
        <SheetContainer style={{ padding: 20 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 12 }}>
            Select Primary Skill / Specialty
          </Text>
          <ScrollView style={{ maxHeight: 340 }}>
            {primarySkillOptions.map((sk) => (
              <Pressable
                key={sk}
                onPress={() => {
                  setSpecialties(sk);
                  setShowSkillPicker(false);
                }}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.divider,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                  {sk}
                </Text>
                {specialties === sk ? (
                  <AppIcon name="check_circle" size={18} color={colors.goldAccent} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </SheetContainer>
      </BottomSheet>

      {/* Withdraw Funds Modal */}
      <Dialog visible={showWithdrawModal} onClose={() => setShowWithdrawModal(false)}>
        <View style={{ alignItems: 'center' }}>
          <AppIcon name="account_balance" size={38} color={colors.goldAccent} />
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800', marginTop: 10 }}>
            {cms.withdrawModalTitle || 'Withdraw Earnings'}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
            {`${cms.availableBalanceLabel || 'Available Balance'}: `}
            <Text style={{ color: colors.goldAccent, fontWeight: '800' }}>
              ₹{availableBalance.toLocaleString()}
            </Text>
            {`. ${cms.withdrawModalNote || 'Funds will be transferred via NEFT/IMPS to your verified KYC bank account.'}`}
          </Text>
          <ElevatedButton
            label={cms.withdrawConfirmBtn || 'Confirm Withdrawal Request'}
            loading={withdrawing}
            disabled={withdrawing || availableBalance <= 0}
            onPress={handleConfirmWithdrawal}
            style={{ marginTop: 18, width: '100%' }}
            paddingV={13}
          />
        </View>
      </Dialog>

      {/* Peer Disconnected Call Ended Notice */}
      <Dialog visible={peerEndedNotice !== null} onClose={() => setPeerEndedNotice(null)}>
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              backgroundColor: 'rgba(217, 119, 6, 0.14)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 12,
            }}
          >
            <AppIcon name="call_end" size={28} color="#D97706" />
          </View>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
            Call Disconnected
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 }}>
            {peerEndedNotice?.message || 'The customer ended the consultation call. Session saved to History & Earnings.'}
          </Text>
          <ElevatedButton
            label="OK"
            onPress={() => setPeerEndedNotice(null)}
            style={{ marginTop: 18, width: '100%' }}
            paddingV={12}
          />
        </View>
      </Dialog>

      {/* Name Edit Modal (Available once every 60 days) */}
      <Dialog
        visible={showNameEditModal}
        onClose={() => {
          if (!isSavingName) setShowNameEditModal(false);
        }}
      >
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                backgroundColor: withAlpha(colors.goldAccent, 28),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon name="badge" size={22} color={colors.goldAccent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                Edit Display Name
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 1 }}>
                Allowed once every 60 days
              </Text>
            </View>
          </View>

          <View
            style={{
              padding: 11,
              borderRadius: 12,
              backgroundColor: withAlpha(colors.goldAccent, 22),
              borderWidth: 1,
              borderColor: withAlpha(colors.goldAccent, 80),
              marginBottom: 12,
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 12, lineHeight: 18 }}>
              You can change your display name only once every <Text style={{ fontWeight: '800' }}>60 days</Text>. After saving, it will be locked for 60 days. For urgent changes before 60 days, please contact Admin ({adminSupportEmail}).
            </Text>
          </View>

          <Text style={[styles.fieldLabel, { color: colors.textSecondary, marginTop: 0 }]}>
            New Display Name
          </Text>
          <TextInput
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder="Enter your full display name"
            placeholderTextColor={colors.textMuted}
            maxLength={60}
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceVariant,
                borderColor: colors.cardBorder,
                color: colors.textPrimary,
              },
            ]}
          />

          <Pressable
            onPress={handleContactAdminForNameChange}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              marginTop: 10,
              alignSelf: 'flex-start',
            }}
          >
            <AppIcon name="mail_outline" size={14} color={colors.goldAccent} />
            <Text style={{ color: colors.goldAccent, fontSize: 12, fontWeight: '700' }}>
              Need help? Contact Admin ({adminSupportEmail})
            </Text>
          </Pressable>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <OutlinedButton
              label="Cancel"
              onPress={() => setShowNameEditModal(false)}
              color={colors.textSecondary}
              borderColor={colors.cardBorder}
              style={{ flex: 1 }}
              paddingV={12}
            />
            <ElevatedButton
              label="Save Name"
              onPress={handleProceedToNameConfirm}
              style={{ flex: 1 }}
              paddingV={12}
            />
          </View>
        </View>
      </Dialog>

      {/* Confirmation Popup While Saving Name */}
      <Dialog
        visible={showNameConfirmModal}
        onClose={() => {
          if (!isSavingName) setShowNameConfirmModal(false);
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 18,
              backgroundColor: withAlpha(colors.goldAccent, 30),
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 12,
            }}
          >
            <AppIcon name="info_outline" size={28} color={colors.goldAccent} />
          </View>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
            Confirm Display Name Change
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 8, lineHeight: 19 }}>
            Are you sure you want to update your name to{' '}
            <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>&ldquo;{nameDraft.trim()}&rdquo;</Text>?
          </Text>
          <View
            style={{
              width: '100%',
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors.surfaceVariant,
              borderWidth: 1,
              borderColor: colors.cardBorder,
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 12, lineHeight: 18, textAlign: 'center' }}>
              Once saved, you can only change your name again after <Text style={{ fontWeight: '800' }}>60 days</Text>. For any urgent corrections during the lock period, please contact Admin at{' '}
              <Text style={{ fontWeight: '800', color: colors.goldAccent }}>{adminSupportEmail}</Text>.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' }}>
            <OutlinedButton
              label="Cancel"
              onPress={() => !isSavingName && setShowNameConfirmModal(false)}
              color={colors.textSecondary}
              borderColor={colors.cardBorder}
              style={{ flex: 1 }}
              paddingV={12}
            />
            <ElevatedButton
              label={isSavingName ? 'Saving...' : 'Yes, Save Name'}
              loading={isSavingName}
              onPress={handleConfirmSaveName}
              style={{ flex: 1 }}
              paddingV={12}
            />
          </View>
        </View>
      </Dialog>

      {/* 60-Day Name Change Cooldown Popup */}
      <Dialog visible={showNameLockedModal} onClose={() => setShowNameLockedModal(false)}>
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 18,
              backgroundColor: 'rgba(217, 119, 6, 0.14)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 12,
            }}
          >
            <AppIcon name="lock_clock" size={28} color="#D97706" />
          </View>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
            Name Edit Locked (60-Day Policy)
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19 }}>
            You can change your display name only once every <Text style={{ fontWeight: '800', color: colors.textPrimary }}>60 days</Text>.
          </Text>
          <View
            style={{
              width: '100%',
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors.surfaceVariant,
              borderWidth: 1,
              borderColor: colors.cardBorder,
              gap: 4,
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 12.5, fontWeight: '700', textAlign: 'center' }}>
              {nameChangePolicy.daysRemaining} day(s) remaining
            </Text>
            {nameChangePolicy.nextAllowedStr ? (
              <Text style={{ color: colors.textMuted, fontSize: 11.5, textAlign: 'center' }}>
                Last updated: {nameChangePolicy.lastUpdatedStr} · Unlocks on {nameChangePolicy.nextAllowedStr}
              </Text>
            ) : null}
            <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 17 }}>
              To change your name urgently before 60 days, please contact Admin ({adminSupportEmail}).
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' }}>
            <OutlinedButton
              label="Close"
              onPress={() => setShowNameLockedModal(false)}
              color={colors.textSecondary}
              borderColor={colors.cardBorder}
              style={{ flex: 1 }}
              paddingV={12}
            />
            <ElevatedButton
              label="Contact Admin"
              icon="mail_outline"
              onPress={() => {
                setShowNameLockedModal(false);
                handleContactAdminForNameChange();
              }}
              style={{ flex: 1 }}
              paddingV={12}
            />
          </View>
        </View>
      </Dialog>

      {/* Confirm Sign Out Modal (Matches `AstrologerSidebar.tsx` lines 128-186) */}
      <Dialog visible={showLogoutModal} onClose={() => setShowLogoutModal(false)}>
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              backgroundColor: 'rgba(207, 68, 68, 0.14)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 12,
            }}
          >
            <AppIcon name="logout_rounded" size={28} color={AppColors.error} />
          </View>
          <Text style={{ color: colors.textPrimary, fontSize: 19, fontWeight: '800' }}>
            {cms.logoutModalTitle || 'Confirm Sign Out'}
          </Text>
          <Text
            style={{
              color: colors.textSecondary,
              textAlign: 'center',
              marginTop: 6,
              ...lh(13, 1.45),
            }}
          >
            {cms.logoutModalMessage || 'Are you sure you want to sign out of your Astrologer Dashboard? You will need to log in again to manage customer consultations.'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' }}>
            <OutlinedButton
              label={cms.logoutCancelBtn || 'Cancel'}
              onPress={() => setShowLogoutModal(false)}
              color={colors.textSecondary}
              borderColor={colors.cardBorder}
              style={{ flex: 1 }}
              paddingV={13}
            />
            <ElevatedButton
              label={cms.logoutConfirmBtn || 'Yes, Sign Out'}
              bg={AppColors.error}
              onPress={confirmSignOut}
              style={{ flex: 1 }}
              paddingV={13}
            />
          </View>
        </View>
      </Dialog>
      {activeCallSession === null ? (
        <LanguagePickerModal
          visible={langModalVisible}
          onClose={() => setLangModalVisible(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topTabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  topTabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  tabBadge: {
    marginLeft: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 100,
  },
  incomingAlertBanner: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 16,
  },
  callActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  probationExpiredCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 16,
  },
  probationActiveBar: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  metricCard: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  sectionCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    fontWeight: '600',
  },
  textArea: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '500',
    minHeight: 78,
    textAlignVertical: 'top',
  },
  previewCard: {
    marginTop: 16,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  subTabPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  callTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.15)',
  },
  customerReportsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 100,
    backgroundColor: '#C9952B',
  },
  endCallHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 100,
    backgroundColor: '#DC2626',
  },
  callControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.3)',
  },
  callControlCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
