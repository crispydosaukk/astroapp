/**
 * AstroParihar Production API & Live Domain Configuration.
 * All live API calls across the mobile app connect to the production deployment at https://astroparihar.com.
 */

export const LIVE_BASE_URL = 'https://astroparihar.com';

export const BASE_URL = process.env.EXPO_PUBLIC_API_URL || LIVE_BASE_URL;

export const API_ENDPOINTS = {
  auth: `${BASE_URL}/api/auth`,
  saveProfile: `${BASE_URL}/api/auth/save-profile`,
  birthProfiles: `${BASE_URL}/api/birth-profiles`,
  sendOtp: `${BASE_URL}/api/auth/send-otp`,
  verifyOtp: `${BASE_URL}/api/auth/verify-otp`,
  deleteAccount: `${BASE_URL}/api/auth/delete-account`,
  authSessions: `${BASE_URL}/api/auth/sessions`,
  appDynamic: `${BASE_URL}/api/app-dynamic`,
  onboarding: `${BASE_URL}/api/app-dynamic/onboarding`,
  cosmicInsights: `${BASE_URL}/api/app-dynamic/cosmic-insights`,
  banners: `${BASE_URL}/api/app-dynamic/banners`,
  astrologers: `${BASE_URL}/api/app-dynamic/astrologers`,
  kundliCalculate: `${BASE_URL}/api/app-dynamic/kundli-calculate`,
  matchKundli: `${BASE_URL}/api/app-dynamic/match-kundli`,
  panchang: `${BASE_URL}/api/app-dynamic/panchang`,
  aiChat: `${BASE_URL}/api/app-dynamic/ai-chat`,
  tts: `${BASE_URL}/api/tts`,
  reviews: `${BASE_URL}/api/app-dynamic/reviews`,
  services: `${BASE_URL}/api/app-dynamic/services`,
  serviceDetails: `${BASE_URL}/api/app-dynamic/service-details`,
  remedies: `${BASE_URL}/api/app-dynamic/remedies`,
  profile: `${BASE_URL}/api/app-dynamic/profile`,
  supportLegal: `${BASE_URL}/api/app-dynamic/support-legal`,
  supportTickets: `${BASE_URL}/api/app-dynamic/support-tickets`,
  screensConfig: `${BASE_URL}/api/app-dynamic/screens-config`,
  versionCheck: `${BASE_URL}/api/app-dynamic/version-check`,
  mahadashaGuides: `${BASE_URL}/api/app-dynamic/mahadasha-guides`,
  notifications: `${BASE_URL}/api/app-dynamic/notifications`,
  notifyAstrologer: `${BASE_URL}/api/consultations/notify-astrologer`,
  registerPushToken: `${BASE_URL}/api/app-dynamic/notifications/register-token`,
  notificationPreferences: `${BASE_URL}/api/app-dynamic/notifications/preferences`,
  astrologerSendOtp: `${BASE_URL}/api/astrologer/auth/send-otp`,
  astrologerVerifyOtp: `${BASE_URL}/api/astrologer/auth/verify-otp`,
  candidateApply: `${BASE_URL}/api/candidate/apply`,
  assessmentSettings: `${BASE_URL}/api/settings/assessment`,
  generateQuestions: `${BASE_URL}/api/ai/generate-assignment-questions`,
  generateChartCase: `${BASE_URL}/api/ai/generate-chart-case`,
  evaluateKundali: `${BASE_URL}/api/ai/evaluate-kundali`,
  candidateInterview: `${BASE_URL}/api/ai/candidate-interview`,
} as const;

/**
 * Resolves relative image/media paths to full live production URLs.
 */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('data:') ||
    url.startsWith('file://') ||
    url.startsWith('blob:')
  ) {
    return url;
  }
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}
