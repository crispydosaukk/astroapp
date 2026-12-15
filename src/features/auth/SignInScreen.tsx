/**
 * Customer Sign In Screen (Phone + OTP Verification)
 * Connected to same Firebase database & APIs as the website (astroparihar).
 * - Existing User: Direct login to Home Dashboard with saved profile.
 * - New User: Seamless transition to Birth Profile Setup ("Who is this profile for?").
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton } from '@/components/common';
import { showSnackBar } from '@/components/overlays';
import { lh, Text, TextInput } from '@/components/Text';
import { API_ENDPOINTS, resolveMediaUrl } from '@/config/api';
import { useAuthStore } from '@/features/auth/authStore';
import { AppRoutes, go, pop, push } from '@/navigation/routes';
import { isPhoneNumberDeleted, recordDeletedPhoneNumberLocally } from '@/services/accountDeletionService';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { useOtpAutoFetch } from '@/services/otpAutoFillService';
import { argb } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';

const API_BASE = API_ENDPOINTS.auth;

const COUNTRY_CODES = [
  { code: '+91', country: 'India', flag: '🇮🇳' },
  { code: '+1', country: 'USA / Canada', flag: '🇺🇸' },
  { code: '+44', country: 'United Kingdom', flag: '🇬🇧' },
  { code: '+971', country: 'United Arab Emirates', flag: '🇦🇪' },
  { code: '+61', country: 'Australia', flag: '🇦🇺' },
  { code: '+65', country: 'Singapore', flag: '🇸🇬' },
  { code: '+977', country: 'Nepal', flag: '🇳🇵' },
  { code: '+60', country: 'Malaysia', flag: '🇲🇾' },
  { code: '+966', country: 'Saudi Arabia', flag: '🇸🇦' },
  { code: '+974', country: 'Qatar', flag: '🇶🇦' },
  { code: '+965', country: 'Kuwait', flag: '🇰🇼' },
  { code: '+968', country: 'Oman', flag: '🇴🇲' },
  { code: '+973', country: 'Bahrain', flag: '🇧🇭' },
  { code: '+94', country: 'Sri Lanka', flag: '🇱🇰' },
  { code: '+880', country: 'Bangladesh', flag: '🇧🇩' },
  { code: '+49', country: 'Germany', flag: '🇩🇪' },
  { code: '+33', country: 'France', flag: '🇫🇷' },
  { code: '+39', country: 'Italy', flag: '🇮🇹' },
  { code: '+34', country: 'Spain', flag: '🇪🇸' },
  { code: '+41', country: 'Switzerland', flag: '🇨🇭' },
  { code: '+31', country: 'Netherlands', flag: '🇳🇱' },
  { code: '+46', country: 'Sweden', flag: '🇸🇪' },
  { code: '+47', country: 'Norway', flag: '🇳🇴' },
  { code: '+45', country: 'Denmark', flag: '🇩🇰' },
  { code: '+353', country: 'Ireland', flag: '🇮🇪' },
  { code: '+64', country: 'New Zealand', flag: '🇳🇿' },
  { code: '+27', country: 'South Africa', flag: '🇿🇦' },
  { code: '+81', country: 'Japan', flag: '🇯🇵' },
  { code: '+82', country: 'South Korea', flag: '🇰🇷' },
  { code: '+852', country: 'Hong Kong', flag: '🇭🇰' },
  { code: '+62', country: 'Indonesia', flag: '🇮🇩' },
  { code: '+66', country: 'Thailand', flag: '🇹🇭' },
  { code: '+63', country: 'Philippines', flag: '🇵🇭' },
  { code: '+230', country: 'Mauritius', flag: '🇲🇺' },
  { code: '+254', country: 'Kenya', flag: '🇰🇪' },
  { code: '+55', country: 'Brazil', flag: '🇧🇷' },
  { code: '+52', country: 'Mexico', flag: '🇲🇽' },
  { code: '+20', country: 'Egypt', flag: '🇪🇬' },
  { code: '+90', country: 'Turkey', flag: '🇹🇷' },
  { code: '+30', country: 'Greece', flag: '🇬🇷' },
  { code: '+351', country: 'Portugal', flag: '🇵🇹' },
  { code: '+43', country: 'Austria', flag: '🇦🇹' },
  { code: '+32', country: 'Belgium', flag: '🇧🇪' },
  { code: '+48', country: 'Poland', flag: '🇵🇱' },
  { code: '+7', country: 'Russia / Kazakhstan', flag: '🇷🇺' },
];

export default function SignInScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const setUser = useAuthStore((s) => s.setUser);
  const setPendingAuth = useAuthStore((s) => s.setPendingAuth);
  const signInCms = useAppScreensCmsStore((s) => s.config.signIn);
  const countryList = signInCms.countryCodes?.length ? signInCms.countryCodes : COUNTRY_CODES;

  const navigateAfterLogin = () => {
    const redirect = useAuthStore.getState().postLoginRedirect;
    if (redirect) {
      useAuthStore.getState().setPostLoginRedirect(null);
      if (redirect.popOnSuccess) {
        pop();
        return;
      }
      if (redirect.route) {
        go(AppRoutes.homeDashboardScreen);
        setTimeout(() => push(redirect.route, redirect.extra), 80);
        return;
      }
    }
    go(AppRoutes.homeDashboardScreen);
  };

  const [step, setStep] = useState<1 | 2>(1);
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES[0]);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [countdown, setCountdown] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [otpAutoFetchKey, setOtpAutoFetchKey] = useState(0);
  const otpInputRef = useRef<RNTextInput>(null);

  const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
  const otpBoxCount = cleanOtp.length > 4 ? 6 : 4;
  const isOtpReady = cleanOtp.length >= 4;

  const { isListening: isOtpListening, autoFilled: isOtpAutoFilled } = useOtpAutoFetch({
    enabled: step === 2,
    resetKey: otpAutoFetchKey,
    onOtpReceived: (code) => {
      const digits = code.replace(/\D/g, '').slice(0, 6);
      if (digits.length >= 4) {
        setOtp(digits);
        Keyboard.dismiss();
      }
    },
  });

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates.height;
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setKeyboardHeight((prev) => (prev === h ? prev : h));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setKeyboardHeight((prev) => (prev === 0 ? prev : 0));
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Timer for OTP resend countdown
  useEffect(() => {
    if (step !== 2) return;
    setCountdown(30);
    setCanResend(false);

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [step]);

  const fullPhoneNumber = `${selectedCountry.code}${phone.replace(/\D/g, '')}`;

  const openTerms = () => {
    push(AppRoutes.termsScreen);
  };

  const openPrivacy = () => {
    push(AppRoutes.privacyPolicyScreen);
  };

  const handleSendOTP = async () => {
    const rawNumber = phone.replace(/\D/g, '');
    if (rawNumber.length < 8) {
      showSnackBar(signInCms.invalidPhoneToast || 'Please enter a valid mobile number', '#CF4444');
      return;
    }

    // Check if this phone number account has already been permanently deleted
    const isDeletedLocally =
      (await isPhoneNumberDeleted(rawNumber)) || (await isPhoneNumberDeleted(fullPhoneNumber));
    if (isDeletedLocally) {
      showSnackBar(signInCms.deletedAccountToast, '#CF4444');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: fullPhoneNumber }),
      });
      const data = await res.json();

      if (res.status === 403 || data.isDeleted || (data.error && data.error.includes('already deleted'))) {
        await recordDeletedPhoneNumberLocally(rawNumber);
        await recordDeletedPhoneNumberLocally(fullPhoneNumber);
        showSnackBar(signInCms.deletedAccountToast, '#CF4444');
        return;
      }

      if (res.ok && data.success) {
        if (step === 2) {
          setOtp('');
          setOtpAutoFetchKey((k) => k + 1);
        }
        setStep(2);
        showSnackBar(data.isTest ? 'OTP sent (Dev OTP: 1234)' : signInCms.otpSentToast);
      } else {
        showSnackBar(data.error || 'Failed to send OTP. Please check number.', '#CF4444');
      }
    } catch (err: any) {
      // Fallback in case of local network error
      console.warn('Send OTP network error:', err.message);
      if (step === 2) {
        setOtp('');
        setOtpAutoFetchKey((k) => k + 1);
      }
      setStep(2);
      showSnackBar('Entered offline verification mode (Dev OTP: 1234)');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    if (otp.trim().length < 4) {
      showSnackBar('Please enter the 4 or 6-digit OTP', '#CF4444');
      return;
    }

    // Check if this phone number account was deleted
    const rawNumber = phone.replace(/\D/g, '');
    const isDeletedLocally =
      (await isPhoneNumberDeleted(rawNumber)) || (await isPhoneNumberDeleted(fullPhoneNumber));
    if (isDeletedLocally) {
      showSnackBar('This number account is already deleted. Please try with another number.', '#CF4444');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: fullPhoneNumber, otp: otp.trim() }),
      });
      const data = await res.json();

      if (res.status === 403 || data.isDeleted || (data.error && data.error.includes('already deleted'))) {
        await recordDeletedPhoneNumberLocally(rawNumber);
        await recordDeletedPhoneNumberLocally(fullPhoneNumber);
        showSnackBar('This number account is already deleted. Please try with another number.', '#CF4444');
        return;
      }

      if (res.ok && data.success) {
        const cleanPhone = fullPhoneNumber.replace(/\D/g, '');
        const localProfileRaw =
          (await AsyncStorage.getItem(`astroparihar_user_birth_details_${cleanPhone}`)) ||
          (data.uid ? await AsyncStorage.getItem(`astroparihar_user_birth_details_${data.uid}`) : null);
        const localProfile = localProfileRaw ? JSON.parse(localProfileRaw) : null;

        if (data.isNewUser && !localProfile?.name) {
          // Genuinely new user with no profile on backend or device
          setPendingAuth({
            uid: data.uid,
            phone: data.phone || fullPhoneNumber,
            isNewUser: true,
            token: data.token,
          });
          showSnackBar(signInCms.verifiedNewUserToast);
          go(AppRoutes.birthProfileSetupScreen);
        } else {
          // Existing user (found in backend or saved on device)
          const mergedUser = {
            uid: data.uid || localProfile?.uid || `phone_${cleanPhone}`,
            phone: data.phone || fullPhoneNumber,
            ...(localProfile || {}),
            ...(data.user || {}),
          };
          await setUser(mergedUser, data.token || `session_${mergedUser.uid}`);
          showSnackBar(`${signInCms.welcomeBackPrefix} ${mergedUser.name || 'Seeker'}!`);
          navigateAfterLogin();
        }
      } else {
        showSnackBar(data.error || signInCms.otpInvalidToast, '#CF4444');
      }
    } catch (err: any) {
      console.warn('Verify OTP fallback:', err.message);
      // Fallback for offline/test verification (1234 or 9999)
      if (otp === '1234' || otp === '9999') {
        const cleanDigits = phone.replace(/\D/g, '');
        const fallbackUid = `phone_${cleanDigits}`;
        const localProfileRaw =
          (await AsyncStorage.getItem(`astroparihar_user_birth_details_${cleanDigits}`)) ||
          (await AsyncStorage.getItem(`astroparihar_user_birth_details_${fallbackUid}`));

        if (localProfileRaw) {
          const parsed = JSON.parse(localProfileRaw);
          await setUser(parsed, `session_${fallbackUid}`);
          showSnackBar(`Welcome back, ${parsed.name || 'Seeker'}!`);
          navigateAfterLogin();
        } else {
          setPendingAuth({
            uid: fallbackUid,
            phone: fullPhoneNumber,
            isNewUser: true,
            token: `session_${fallbackUid}`,
          });
          showSnackBar('Mobile verified! Set up your cosmic birth profile.');
          go(AppRoutes.birthProfileSetupScreen);
        }
      } else {
        showSnackBar('Verification error. Please try again.', '#CF4444');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: colors.background }]} testID="signIn.screen">
      <StatusBar style={colors.isLight ? 'dark' : 'light'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, paddingBottom: Platform.OS === 'android' ? (keyboardHeight > 0 ? keyboardHeight + Math.max(insets.bottom, 0) : 0) : 0 }}
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 24,
            paddingTop: keyboardHeight > 0 ? 10 : 16,
            paddingBottom: keyboardHeight > 0 ? 16 : insets.bottom + 24,
            flexGrow: 1,
            justifyContent: keyboardHeight > 0 ? 'flex-start' : 'center',
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Logo Header */}
          <View style={{ alignItems: 'center', marginBottom: keyboardHeight > 0 ? 14 : 28 }}>
            <View
              style={{
                width: Math.min(width * 0.7, keyboardHeight > 0 ? 190 : 260),
                height: Math.min(width * 0.7, keyboardHeight > 0 ? 190 : 260) * 0.5,
              }}
            >
              <Image
                source={
                  signInCms.logoImageUrl
                    ? { uri: resolveMediaUrl(signInCms.logoImageUrl) }
                    : require('@/../assets/images/app_logo.png')
                }
                style={{ width: '100%', height: '100%' }}
                contentFit="contain"
                accessibilityLabel="AstroParihar Logo"
              />
            </View>
          </View>

          {/* Card Container */}
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
            {step === 1 ? (
              /* Step 1: Mobile Number Entry */
              <>
                <View style={{ marginBottom: 20 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '800', ...lh(22, 1.2) }}>
                    {signInCms.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, marginTop: 6, ...lh(13, 1.4) }}>
                    {signInCms.subtitle}
                  </Text>
                </View>

                {/* Country Code & Phone Input */}
                <View style={[styles.inputRow, { borderColor: colors.cardBorder, backgroundColor: colors.surfaceVariant }]}>
                  <Pressable
                    onPress={() => setShowCountryModal(!showCountryModal)}
                    style={[styles.countrySelector, { borderRightColor: colors.cardBorder, backgroundColor: colors.surface }]}
                  >
                    <Text style={{ fontSize: 16 }}>{selectedCountry.flag}</Text>
                    <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700', marginHorizontal: 4 }}>
                      {selectedCountry.code}
                    </Text>
                    <AppIcon name="arrow_drop_down_rounded" color={colors.goldAccent} size={18} />
                  </Pressable>

                  <TextInput
                    testID="signIn.phoneInput"
                    value={phone}
                    onChangeText={setPhone}
                    placeholder={signInCms.phonePlaceholder}
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    maxLength={14}
                    style={[styles.phoneInput, { color: colors.textPrimary }]}
                  />
                </View>

                {/* Country Code Dropdown */}
                {showCountryModal && (
                  <View style={[styles.countryDropdown, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
                    <View
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: colors.cardBorder,
                        flexDirection: 'row',
                        alignItems: 'center',
                      }}
                    >
                      <AppIcon name="search" color={colors.goldAccent} size={16} />
                      <TextInput
                        value={countrySearch}
                        onChangeText={setCountrySearch}
                        placeholder={signInCms.countrySearchPlaceholder}
                        placeholderTextColor={colors.textMuted}
                        style={{
                          flex: 1,
                          marginLeft: 8,
                          color: colors.textPrimary,
                          fontSize: 13,
                          paddingVertical: 4,
                        }}
                      />
                      {countrySearch ? (
                        <Pressable onPress={() => setCountrySearch('')}>
                          <AppIcon name="close" color={colors.textMuted} size={14} />
                        </Pressable>
                      ) : null}
                    </View>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                      {countryList.filter((item) => {
                        if (!countrySearch.trim()) return true;
                        const q = countrySearch.trim().toLowerCase();
                        return (
                          item.country.toLowerCase().includes(q) ||
                          item.code.toLowerCase().includes(q)
                        );
                      }).map((item) => (
                        <Pressable
                          key={item.code + item.country}
                          onPress={() => {
                            setSelectedCountry(item);
                            setShowCountryModal(false);
                            setCountrySearch('');
                          }}
                          style={[styles.countryOption, { borderBottomColor: colors.cardBorder }]}
                        >
                          <Text style={{ fontSize: 16 }}>{item.flag}</Text>
                          <Text style={{ color: colors.textPrimary, fontSize: 13, flex: 1, marginLeft: 8 }}>
                            {item.country}
                          </Text>
                          <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700' }}>
                            {item.code}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}

                <ElevatedButton
                  testID="signIn.sendOtpButton"
                  label={loading ? signInCms.sendingOtpLabel : signInCms.sendOtpLabel}
                  onPress={handleSendOTP}
                  disabled={loading}
                  style={{ marginTop: 22 }}
                  paddingV={16}
                  fontSize={15}
                  fontWeight="700"
                />

                {/* Continue as Guest option */}
                <Pressable
                  testID="signIn.guestButton"
                  onPress={() => {
                    showSnackBar(signInCms.guestToast);
                    go(AppRoutes.homeDashboardScreen);
                  }}
                  style={{
                    marginTop: 14,
                    paddingVertical: 12,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: colors.cardBorder,
                    backgroundColor: colors.isLight ? '#F5F2EB' : 'rgba(255,255,255,0.05)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: '600' }}>
                    {signInCms.guestButtonLabel}
                  </Text>
                </Pressable>

                {/* Astrologer Portal Divider & Sign In Button */}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    marginTop: 18,
                    marginBottom: 14,
                  }}
                >
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.divider }} />
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 1,
                      textTransform: 'uppercase',
                      marginHorizontal: 10,
                    }}
                  >
                    {signInCms.astrologerDividerTitle}
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.divider }} />
                </View>

                <View style={{ gap: 10 }}>
                  <Pressable
                    testID="signIn.astrologerLoginButton"
                    onPress={() => push(AppRoutes.astrologerLoginScreen, phone ? { phone } : undefined)}
                    style={({ pressed }) => ({
                      paddingVertical: 13,
                      paddingHorizontal: 16,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: colors.goldAccent,
                      backgroundColor: colors.isLight
                        ? 'rgba(201, 168, 76, 0.14)'
                        : 'rgba(201, 168, 76, 0.16)',
                      opacity: pressed ? 0.85 : 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                    })}
                  >
                    <AppIcon name="login" size={17} color={colors.goldAccent} />
                    <Text
                      style={{
                        color: colors.isLight ? '#713B32' : colors.goldAccent,
                        fontSize: 14,
                        fontWeight: '800',
                        marginLeft: 8,
                      }}
                    >
                      {signInCms.astrologerLoginButton || 'Astrologer Login'}
                    </Text>
                    <AppIcon
                      name="arrow_forward_ios_rounded"
                      size={13}
                      color={colors.isLight ? '#713B32' : colors.goldAccent}
                      style={{ marginLeft: 6 }}
                    />
                  </Pressable>

                  <Pressable
                    testID="signIn.astrologerApplyLink"
                    onPress={() => push(AppRoutes.astrologerApplyScreen, phone ? { phone } : undefined)}
                    style={({ pressed }) => ({
                      paddingVertical: 13,
                      paddingHorizontal: 16,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: colors.isLight ? '#713B32' : 'rgba(240, 234, 214, 0.35)',
                      backgroundColor: colors.isLight ? '#FDF8F0' : colors.surfaceVariant,
                      opacity: pressed ? 0.85 : 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                    })}
                  >
                    <AppIcon
                      name="how_to_reg"
                      size={17}
                      color={colors.isLight ? '#713B32' : colors.textPrimary}
                    />
                    <Text
                      style={{
                        color: colors.isLight ? '#713B32' : colors.textPrimary,
                        fontSize: 14,
                        fontWeight: '800',
                        marginLeft: 8,
                      }}
                    >
                      {signInCms.applyLinkLabel || 'Astrologer Registration'}
                    </Text>
                    <AppIcon
                      name="arrow_forward_ios_rounded"
                      size={13}
                      color={colors.isLight ? '#713B32' : colors.textPrimary}
                      style={{ marginLeft: 6 }}
                    />
                  </Pressable>
                </View>

                <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 16, ...lh(11, 1.4) }}>
                  {signInCms.consentPrefix}{' '}
                  <Text
                    testID="signIn.termsLink"
                    onPress={openTerms}
                    style={{ color: colors.goldAccent, fontWeight: '700', textDecorationLine: 'underline' }}
                  >
                    {signInCms.termsLabel}
                  </Text>{' '}
                  {signInCms.consentAnd}{' '}
                  <Text
                    testID="signIn.privacyLink"
                    onPress={openPrivacy}
                    style={{ color: colors.goldAccent, fontWeight: '700', textDecorationLine: 'underline' }}
                  >
                    {signInCms.privacyLabel}
                  </Text>
                  .
                </Text>
              </>
            ) : (
              /* Step 2: OTP Verification */
              <>
                <View style={{ marginBottom: 20 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '800', ...lh(22, 1.2) }}>
                    {signInCms.verifyTitle}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      {signInCms.codeSentPrefix}{' '}
                      <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{fullPhoneNumber}</Text>
                    </Text>
                    <Pressable onPress={() => setStep(1)} style={{ marginLeft: 8 }}>
                      <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' }}>
                        {signInCms.editLabel}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* OTP Digit Boxes + OS/SMS Auto-Fetch Support */}
                <Pressable
                  onPress={() => otpInputRef.current?.focus()}
                  style={styles.otpBoxesWrapper}
                >
                  <View pointerEvents="none" style={styles.otpBoxesRow}>
                    {Array.from({ length: otpBoxCount }).map((_, idx) => {
                      const char = cleanOtp[idx] || '';
                      const isActiveSlot = idx === Math.min(cleanOtp.length, otpBoxCount - 1);
                      return (
                        <View
                          key={idx}
                          style={[
                            styles.otpDigitBox,
                            otpBoxCount === 6 && styles.otpDigitBoxCompact,
                            {
                              backgroundColor: colors.surfaceVariant,
                              borderColor: char || isActiveSlot ? colors.goldAccent : colors.cardBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.otpDigitText,
                              { color: char ? colors.textPrimary : colors.textMuted },
                            ]}
                          >
                            {char || '•'}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  <TextInput
                    ref={otpInputRef}
                    testID="signIn.otpInput"
                    value={cleanOtp}
                    onChangeText={(val) => setOtp(val.replace(/\D/g, '').slice(0, 6))}
                    placeholder={signInCms.otpPlaceholder}
                    placeholderTextColor="transparent"
                    keyboardType="number-pad"
                    autoComplete="sms-otp"
                    importantForAutofill="yes"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    autoFocus
                    caretHidden
                    style={styles.otpHiddenOverlay}
                  />
                </Pressable>

                {(isOtpAutoFilled || isOtpListening) && (
                  <View style={styles.otpAutoStatusRow}>
                    <AppIcon
                      name={isOtpAutoFilled ? 'check_circle' : 'sms'}
                      size={14}
                      color={isOtpAutoFilled ? '#16A34A' : colors.goldAccent}
                    />
                    <Text
                      style={{
                        color: isOtpAutoFilled ? '#16A34A' : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '600',
                        marginLeft: 6,
                      }}
                    >
                      {isOtpAutoFilled ? 'OTP auto-filled from SMS' : 'Auto-detecting SMS OTP...'}
                    </Text>
                  </View>
                )}

                {/* Resend Controls */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {canResend ? signInCms.didNotReceiveText : `${signInCms.resendCountdownPrefix} ${countdown}s`}
                  </Text>
                  {canResend && (
                    <Pressable onPress={handleSendOTP} disabled={loading}>
                      <Text style={{ color: colors.goldAccent, fontSize: 13, fontWeight: '700' }}>
                        {signInCms.resendOtpLabel}
                      </Text>
                    </Pressable>
                  )}
                </View>

                <ElevatedButton
                  testID="signIn.verifyOtpButton"
                  label={loading ? signInCms.verifyingLabel : signInCms.verifyButtonLabel}
                  onPress={handleVerifyOTP}
                  disabled={loading || !isOtpReady}
                  style={{ marginTop: 22 }}
                  paddingV={16}
                  fontSize={15}
                  fontWeight="700"
                />

                <Pressable
                  onPress={() => setStep(1)}
                  style={{ marginTop: 14, alignSelf: 'center', padding: 4 }}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {signInCms.useDifferentNumberLabel}
                  </Text>
                </Pressable>

                <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 16, ...lh(11, 1.4) }}>
                  {signInCms.consentPrefix}{' '}
                  <Text
                    testID="signIn.otpTermsLink"
                    onPress={openTerms}
                    style={{ color: colors.goldAccent, fontWeight: '700', textDecorationLine: 'underline' }}
                  >
                    {signInCms.termsLabel}
                  </Text>{' '}
                  {signInCms.consentAnd}{' '}
                  <Text
                    testID="signIn.otpPrivacyLink"
                    onPress={openPrivacy}
                    style={{ color: colors.goldAccent, fontWeight: '700', textDecorationLine: 'underline' }}
                  >
                    {signInCms.privacyLabel}
                  </Text>
                  .
                </Text>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#080D1A',
  },
  card: {
    backgroundColor: argb('12FFFFFF'),
    borderRadius: 24,
    borderWidth: 1,
    borderColor: argb('26C9A84C'),
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: argb('14000000'),
    borderRadius: 16,
    borderWidth: 1,
    borderColor: argb('33C9A84C'),
    overflow: 'hidden',
  },
  countrySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRightWidth: 1,
    borderRightColor: argb('26C9A84C'),
    backgroundColor: argb('14FFFFFF'),
  },
  phoneInput: {
    flex: 1,
    color: '#F0EAD6',
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  countryDropdown: {
    marginTop: 8,
    borderRadius: 16,
    backgroundColor: '#121A2E',
    borderWidth: 1,
    borderColor: argb('33C9A84C'),
    overflow: 'hidden',
  },
  countryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: argb('14FFFFFF'),
  },
  otpBoxesWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  otpBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  otpDigitBox: {
    width: 56,
    height: 60,
    borderRadius: 14,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitBoxCompact: {
    width: 44,
    height: 54,
  },
  otpDigitText: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  otpHiddenOverlay: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.02,
    fontSize: 20,
    color: 'transparent',
    backgroundColor: 'transparent',
    textAlign: 'center',
    zIndex: 2,
  },
  otpAutoStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
});
