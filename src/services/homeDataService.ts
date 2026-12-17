import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_ENDPOINTS, resolveMediaUrl } from '@/config/api';
import { useCurrencyStore } from '@/services/currencyStore';

export interface CosmicInsight {
  id: string;
  order?: number;
  tag: string;
  title: string;
  description: string;
  imageUrl: string;
  active: boolean;
  ctaText: string;
  ctaAction: string;
  badgeColor?: string;
  planetTags?: string[];
}

export interface LiveAstrologer {
  id: string;
  name: string;
  specialty: string;
  experience: string;
  rating: number;
  reviews: string;
  consultations?: string;
  price: number;
  isOnline: boolean;
  isAi: boolean;
  voiceGender?: 'male' | 'female';
  voiceId?: string;
  imageUrl: string;
  languages: string;
  semanticLabel?: string;
  bio?: string;
  about?: string;
  education?: string;
  certifications?: string[];
  learningSource?: string;
  dailyHours?: string;
  city?: string;
  badge?: string;
  status?: string;
  showOnWebsite?: boolean;
  isPublished?: boolean;
}

const STORAGE_INSIGHTS_KEY = 'astroparihar_cosmic_insights_cache';
export const STORAGE_REAL_ASTROLOGERS_KEY = 'astroparihar_real_astrologers_cache';
export const STORAGE_AI_ASTROLOGERS_KEY = 'astroparihar_ai_astrologers_cache';
const STORAGE_ASTROLOGERS_KEY = 'astroparihar_home_astrologers_cache';

export const DEFAULT_COSMIC_INSIGHTS: CosmicInsight[] = [
  {
    id: 'insight-1',
    order: 1,
    tag: '✦ Your Cosmic Insight Today',
    title: 'Scorpio — Moon in Punarvasu Nakshatra',
    description: "Jupiter's transit brings divine clarity to your career path and financial growth today.",
    imageUrl: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800&auto=format&fit=crop',
    active: true,
    ctaText: "View Today's Horoscope",
    ctaAction: '/horoscope-screen',
    badgeColor: '#C9A84C',
    planetTags: ['♃ Jupiter', '♏ Scorpio', 'Punarvasu'],
  },
  {
    id: 'insight-2',
    order: 2,
    tag: '★ Rahu-Ketu Axis Transit',
    title: 'Transformative Soul Shifts Ahead',
    description: 'Auspicious Venus-Mercury harmony favors strategic contracts, spiritual sadhana, and emotional peace.',
    imageUrl: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800&auto=format&fit=crop',
    active: true,
    ctaText: 'Explore Remedies',
    ctaAction: '/remedies-screen',
    badgeColor: '#713B32',
    planetTags: ['♀ Venus', '☿ Mercury', 'Harmony'],
  },
  {
    id: 'insight-3',
    order: 3,
    tag: '❋ Auspicious Shubh Muhurat',
    title: 'Abhijit Muhurat: 11:48 AM – 12:36 PM',
    description: 'Optimal celestial alignment for launching initiatives, closing deals, or beginning sacred remedies.',
    imageUrl: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=800&auto=format&fit=crop',
    active: true,
    ctaText: 'Explore Panchang',
    ctaAction: '/panchang-screen',
    badgeColor: '#3DCB7A',
    planetTags: ['Abhijit', 'Amrit Kaal', 'Vijay Yoga'],
  },
];

export const DEFAULT_AI_ASTROLOGERS: LiveAstrologer[] = [
  {
    id: 'ai-acharya-devavrat',
    name: 'Acharya Devavrat (AI)',
    specialty: 'Parashara Vedic Astrology, Dasha Analysis & Remedies',
    experience: '32+ Yrs',
    rating: 4.99,
    reviews: '38.4k',
    price: 25,
    isOnline: true,
    isAi: true,
    voiceGender: 'male',
    voiceId: 'ash',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/acharya-devavrat.png',
    languages: 'English, Hindi, Telugu, Tamil, Kannada',
    semanticLabel: 'Revered Vedic Acharya with sacred saffron robes',
  },
  {
    id: 'ai-acharya-joshi-remedies',
    name: 'Acharya Joshi Dosh Nivaran (AI)',
    specialty: 'Navagraha Shanti, Dosh Nivaran & Vedic Rituals',
    experience: '34+ Yrs',
    rating: 4.98,
    reviews: '25.2k',
    price: 25,
    isOnline: true,
    isAi: true,
    voiceGender: 'male',
    voiceId: 'onyx',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/acharya-joshi.png',
    languages: 'Hindi, English, Marathi, Sanskrit',
    semanticLabel: 'Authority on Vedic Dosh Nivaran from Ujjain',
  },
  {
    id: 'ai-ananya',
    name: 'Astro Ananya (AI)',
    specialty: 'Love, Marriage Compatibility & Nadi Dosha',
    experience: '18+ Yrs',
    rating: 4.97,
    reviews: '24.6k',
    price: 25,
    isOnline: true,
    isAi: true,
    voiceGender: 'female',
    voiceId: 'coral',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/astro-ananya.png',
    languages: 'English, Hindi, Telugu, Tamil',
    semanticLabel: 'Nadi & Kundli Seer, Relationship Expert',
  },
  {
    id: 'ai-arjun',
    name: 'Arjun Pandit (AI)',
    specialty: 'Career Growth, Business Timing & Wealth Astrology',
    experience: '20+ Yrs',
    rating: 4.96,
    reviews: '18.9k',
    price: 25,
    isOnline: true,
    isAi: true,
    voiceGender: 'male',
    voiceId: 'echo',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/arjun-pandit.png',
    languages: 'English, Hindi, Gujarati, Marathi',
    semanticLabel: 'Vedic Kundli Prodigy & Financial Strategist',
  },
  {
    id: 'ai-swami-shankarananda',
    name: 'Swami Shankarananda Giri (AI)',
    specialty: 'Vedic Astrologer & Dasha Expert',
    experience: '40+ Yrs',
    rating: 4.99,
    reviews: '52.1k',
    price: 25,
    isOnline: true,
    isAi: true,
    voiceGender: 'male',
    voiceId: 'onyx',
    imageUrl: 'https://astroparihar.com/assets/images/ai-astrologers/swami-ji.png',
    languages: 'English, Hindi, Telugu, Sanskrit',
    semanticLabel: 'Elderly Indian sage with white beard and traditional orange robes',
  },
];

export interface DynamicPromotion {
  id: string;
  badge: string;
  discount: string;
  title: string;
  subtitle: string;
  code: string;
  gradientColors: [string, string];
  borderColor: string;
  btnBg: string;
  btnText: string;
  btnLabel: string;
  route: string;
  icon: string;
  active: boolean;
  order?: number;
  imageUrl?: string;
}

const STORAGE_PROMOTIONS_KEY = 'astroparihar_promotions_v2';

export const DEFAULT_DYNAMIC_PROMOTIONS: DynamicPromotion[] = [
  {
    id: 'promo-1',
    badge: 'FIRST CONSULTATION',
    discount: '50% OFF',
    title: '50% OFF Your First Session',
    subtitle: 'Connect with verified Vedic Astrologers or AI Jyotish. Use coupon at checkout.',
    code: 'FIRST50',
    gradientColors: ['#552B24', '#351B17'],
    borderColor: '#713B32',
    btnBg: '#C9A84C',
    btnText: '#FFFFFF',
    btnLabel: 'Claim 50% Off',
    route: '/live-astrologers-screen',
    icon: 'local_offer',
    active: true,
  },
  {
    id: 'promo-2',
    badge: 'FREE LIFE REPORT',
    discount: 'WORTH ₹499',
    title: 'Free Kundli Life Prediction',
    subtitle: 'Get a 40+ page comprehensive Kundli dossier free with any 10-minute session.',
    code: 'FREEKUNDLI',
    gradientColors: ['#0A1D37', '#06101E'],
    borderColor: '#4FC3F7',
    btnBg: '#4FC3F7',
    btnText: '#FFFFFF',
    btnLabel: 'Get Free Report',
    route: '/kundli-reports-screen',
    icon: 'auto_stories',
    active: true,
  },
  {
    id: 'promo-3',
    badge: 'SPECIAL PARIHARA',
    discount: 'FLAT ₹199',
    title: '48-Day Navagraha Shanti',
    subtitle: 'Alleviate active Dasha malefic effects with customized daily Vedic remedies.',
    code: 'PARIHAR199',
    gradientColors: ['#2E1805', '#140A00'],
    borderColor: '#FFB347',
    btnBg: '#FFB347',
    btnText: '#FFFFFF',
    btnLabel: 'Explore Parihar',
    route: '/remedies-screen',
    icon: 'local_fire_department',
    active: true,
  },
];

/**
 * Fetch dynamic Promotions & Offers with turn off/on support
 */
export async function getDynamicPromotions(): Promise<DynamicPromotion[]> {
  try {
    // 1. Try local cache first for instant render
    const cached = await AsyncStorage.getItem(STORAGE_PROMOTIONS_KEY);
    let parsedCache: DynamicPromotion[] | null = null;
    if (cached) {
      try {
        parsedCache = JSON.parse(cached);
      } catch {}
    }

    // 2. Fetch live banners from dashboard API
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(`${API_ENDPOINTS.banners}?_t=${Date.now()}`, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.banners)) {
          // If turned off (active === false), exclude it
          const activeBanners = data.banners.filter((b: any) => b.active !== false);

          const palettes: Array<{ gradient: [string, string]; border: string; btnBg: string; btnText: string; icon: string }> = [
            { gradient: ['#552B24', '#351B17'], border: '#713B32', btnBg: '#C9A84C', btnText: '#FFFFFF', icon: 'local_offer' },
            { gradient: ['#0A1D37', '#06101E'], border: '#4FC3F7', btnBg: '#4FC3F7', btnText: '#FFFFFF', icon: 'auto_stories' },
            { gradient: ['#2E1805', '#140A00'], border: '#FFB347', btnBg: '#FFB347', btnText: '#FFFFFF', icon: 'local_fire_department' },
            { gradient: ['#1B0F2E', '#0D0518'], border: '#9370DB', btnBg: '#9370DB', btnText: '#FFFFFF', icon: 'stars' },
          ];

          const mapped: DynamicPromotion[] = activeBanners.map((b: any, idx: number) => {
            const style = palettes[idx % palettes.length];
            return {
              id: b.id || `promo-${idx}`,
              badge: (b.badge || 'PROMO OFFER').toUpperCase(),
              discount: b.discount || b.badge || 'SPECIAL',
              title: b.title || 'Special Vedic Offer',
              subtitle: b.subtitle || '',
              code: b.code || 'ASTRO',
              gradientColors: style.gradient,
              borderColor: style.border,
              btnBg: style.btnBg,
              btnText: style.btnText,
              btnLabel: b.ctaText || 'Claim Offer',
              route: b.ctaAction || '/live-astrologers-screen',
              icon: style.icon,
              imageUrl: b.imageUrl,
              active: b.active !== false,
              order: b.order || idx + 1,
            };
          });

          await AsyncStorage.setItem(STORAGE_PROMOTIONS_KEY, JSON.stringify(mapped));
          return mapped;
        }
      }
    } catch {}

    // Fallback to cache if available
    if (parsedCache !== null) return parsedCache;
  } catch (err) {
    console.warn('Error reading dynamic promotions:', err);
  }

  return DEFAULT_DYNAMIC_PROMOTIONS;
}

/**
 * Fetch dynamic Cosmic Insights from API or Firestore, with cache & fallbacks
 */
export async function getDynamicCosmicInsights(): Promise<CosmicInsight[]> {
  try {
    // 1. Try local cache first for instant render
    const cached = await AsyncStorage.getItem(STORAGE_INSIGHTS_KEY);
    let parsedCache: CosmicInsight[] | null = null;
    if (cached) {
      try {
        parsedCache = JSON.parse(cached);
      } catch {}
    }

    // 2. Try Next.js API endpoint
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(`${API_ENDPOINTS.cosmicInsights}?_t=${Date.now()}`, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.insights)) {
          // Accurately respect turned off cards (active === false) and map routes properly
          const active = data.insights
            .filter((c: CosmicInsight) => c.active !== false)
            .map((c: CosmicInsight, idx: number) => {
              let action = c.ctaAction;
              if (!action || action === '/ai-chat-screen') {
                const combined = `${c.tag || ''} ${c.title || ''} ${c.description || ''}`.toLowerCase();
                if (combined.includes('muhurat') || combined.includes('panchang')) action = '/panchang-screen';
                else if (combined.includes('rahu') || combined.includes('ketu') || combined.includes('remed')) action = '/remedies-screen';
                else if (combined.includes('moon') || combined.includes('scorpio') || combined.includes('horoscope')) action = '/horoscope-screen';
                else action = idx === 0 ? '/horoscope-screen' : idx === 1 ? '/remedies-screen' : '/panchang-screen';
              }
              return { ...c, ctaAction: action };
            });
          await AsyncStorage.setItem(STORAGE_INSIGHTS_KEY, JSON.stringify(active));
          return active;
        }
      }
    } catch {}

    // 3. Fallback to direct Firestore REST API
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const fsRes = await fetch(
        'https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/app_dynamic_content/cosmic_insights',
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (fsRes.ok) {
        const fsData = await fsRes.json();
        if (fsData.fields?.insights?.arrayValue?.values) {
          const list = fsData.fields.insights.arrayValue.values.map((v: any, idx: number) => {
            const m = v.mapValue?.fields || {};
            const tag = m.tag?.stringValue || '✦ Cosmic Transit';
            const title = m.title?.stringValue || 'Planetary Shift';
            const desc = m.description?.stringValue || '';
            let action = m.ctaAction?.stringValue;
            if (!action || action === '/ai-chat-screen') {
              const combined = `${tag} ${title} ${desc}`.toLowerCase();
              if (combined.includes('muhurat') || combined.includes('panchang')) action = '/panchang-screen';
              else if (combined.includes('rahu') || combined.includes('ketu') || combined.includes('remed')) action = '/remedies-screen';
              else if (combined.includes('moon') || combined.includes('scorpio') || combined.includes('horoscope')) action = '/horoscope-screen';
              else action = idx === 0 ? '/horoscope-screen' : idx === 1 ? '/remedies-screen' : '/panchang-screen';
            }
            return {
              id: m.id?.stringValue || `insight-${Date.now()}`,
              tag,
              title,
              description: desc,
              imageUrl: m.imageUrl?.stringValue || 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800&auto=format&fit=crop',
              active: m.active?.booleanValue !== false,
              ctaText: m.ctaText?.stringValue || (idx === 0 ? "View Today's Horoscope" : idx === 1 ? "Explore Remedies" : "Explore Panchang"),
              ctaAction: action,
              planetTags: m.planetTags?.arrayValue?.values?.map((p: any) => p.stringValue) || ['Jupiter', 'Vedic'],
            };
          });
          const active = list.filter((c: CosmicInsight) => c.active !== false);
          await AsyncStorage.setItem(STORAGE_INSIGHTS_KEY, JSON.stringify(active));
          return active;
        }
      }
    } catch {}

    if (parsedCache !== null) return parsedCache;
  } catch (err) {
    console.warn('Error reading cosmic insights:', err);
  }

  return DEFAULT_COSMIC_INSIGHTS;
}

const ALLOWED_PUBLIC_ASTROLOGER_STATUSES = [
  'approved',
  'active',
  'probation',
  'verified',
  'full_time',
  'full-time active',
];

async function fetchDirectFirestoreRealAstrologers(): Promise<{
  ok: boolean;
  items: LiveAstrologer[];
}> {
  try {
    // IMPORTANT: Do NOT append custom query params like `&_t=...` to Firestore REST API
    // because Google Firestore rejects unknown query parameters with HTTP 400 INVALID_ARGUMENT.
    const rawDocs: any[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 5; page++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const url = pageToken
        ? `https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/astrologers?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
        : 'https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/astrologers?pageSize=100';
      const res = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, items: [] };
      const json = await res.json();
      if (Array.isArray(json.documents)) {
        rawDocs.push(...json.documents);
      }
      if (json.nextPageToken) {
        pageToken = String(json.nextPageToken);
      } else {
        break;
      }
    }
    if (rawDocs.length === 0) return { ok: true, items: [] };

    const allVerified: LiveAstrologer[] = [];
    for (const doc of rawDocs) {
      const id = doc.name ? doc.name.split('/').pop() : '';
      const f = doc.fields || {};
      const status = String(f.status?.stringValue || '').toLowerCase().trim();
      if (!ALLOWED_PUBLIC_ASTROLOGER_STATUSES.includes(status)) continue;

      // Strictly hide suspended, deactivated, or dashboard-locked astrologers
      if (f.isSuspended?.booleanValue === true) continue;
      if (f.isActive?.booleanValue === false) continue;
      if (f.dashboardDisabled?.booleanValue === true) continue;
      if (f.showOnWebsite?.booleanValue === false || f.isPublished?.booleanValue === false) continue;

      const rawName = f.name?.stringValue || 'Astrologer';
      const cleanName = rawName
        .split(' ')
        .map((w: string) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ')
        .trim();

      let skillsArr: string[] = [];
      if (f.skills?.arrayValue?.values) {
        skillsArr = f.skills.arrayValue.values.map((v: any) => v.stringValue).filter(Boolean);
      } else if (f.skills?.stringValue) {
        skillsArr = f.skills.stringValue.split(',').map((s: string) => s.trim()).filter(Boolean);
      } else if (f.specialisations?.arrayValue?.values) {
        skillsArr = f.specialisations.arrayValue.values.map((v: any) => v.stringValue).filter(Boolean);
      } else if (f.speciality?.stringValue || f.specialization?.stringValue) {
        skillsArr = [f.speciality?.stringValue || f.specialization?.stringValue];
      }

      const specialty = skillsArr.length > 0 ? skillsArr.join(', ') : 'Vedic Astrology';

      let expNum = f.experienceYears?.integerValue
        ? parseInt(f.experienceYears.integerValue, 10)
        : f.experienceYears?.doubleValue
        ? Math.round(f.experienceYears.doubleValue)
        : 0;
      if (!expNum && f.experience?.stringValue) {
        const parsed = parseInt(f.experience.stringValue.replace(/[^0-9]/g, ''), 10);
        if (!isNaN(parsed) && parsed > 0) expNum = parsed;
      }

      const isOnline = f.isOnline?.booleanValue === true;
      const rawPrice =
        f.amount?.integerValue ||
        f.amount?.stringValue ||
        f.pricePerMinute?.integerValue ||
        f.pricePerMinute?.stringValue ||
        f.pricePerMin?.integerValue ||
        f.price?.integerValue;
      const price = rawPrice ? parseInt(String(rawPrice), 10) || 25 : 25;

      const rating =
        f.rating?.doubleValue ||
        (f.rating?.integerValue ? parseFloat(f.rating.integerValue) : 4.9);

      const reviewsCount =
        f.reviewsCount?.integerValue ||
        f.reviews?.integerValue ||
        f.reviews?.stringValue ||
        '0';

      const totalConsultations =
        f.totalConsultations?.integerValue ||
        f.consultations?.integerValue ||
        f.completedConsultations?.integerValue ||
        '0';

      let languages = 'English, Hindi';
      if (f.languages?.stringValue) {
        languages = f.languages.stringValue;
      } else if (f.languages?.arrayValue?.values) {
        languages = f.languages.arrayValue.values
          .map((v: any) => v.stringValue)
          .filter(Boolean)
          .join(', ');
      }

      const photo =
        f.profileImageUrl?.stringValue ||
        f.photoURL?.stringValue ||
        f.avatar?.stringValue ||
        f.imageUrl?.stringValue ||
        f.profilePic?.stringValue ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=713B32&color=fff&size=512`;

      const bio = f.bio?.stringValue || f.about?.stringValue || '';
      const education = f.education?.stringValue || '';
      const learningSource = f.learningSource?.stringValue || '';
      const dailyHours = f.dailyHours?.stringValue || '';
      const city = f.city?.stringValue || f.location?.stringValue || '';
      const badge = f.badge?.stringValue || (status === 'probation' ? 'PROBATION' : 'VERIFIED');

      let certifications: string[] = [];
      if (f.certifications?.arrayValue?.values) {
        certifications = f.certifications.arrayValue.values
          .map((v: any) => v.stringValue)
          .filter(Boolean);
      } else if (f.certifications?.stringValue) {
        certifications = f.certifications.stringValue
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);
      }

      allVerified.push({
        id: id || cleanName.toLowerCase(),
        name: cleanName,
        specialty,
        experience: expNum > 0 ? `${expNum}+ Yrs` : '10+ Yrs',
        rating: rating > 0 ? Number(rating.toFixed(2)) : 4.9,
        reviews: String(reviewsCount),
        consultations: String(totalConsultations),
        price,
        isOnline,
        isAi: false,
        imageUrl: resolveMediaUrl(photo),
        languages,
        semanticLabel: `${cleanName} - Verified Astrologer`,
        bio,
        about: bio,
        education,
        certifications,
        learningSource,
        dailyHours,
        city,
        badge,
        status,
        showOnWebsite: true,
        isPublished: true,
      });
    }

    // Sort online astrologers first so live status changes immediately reflect at the top
    return {
      ok: true,
      items: allVerified.sort((a, b) => Number(b.isOnline) - Number(a.isOnline)),
    };
  } catch {
    return { ok: false, items: [] };
  }
}

async function fetchBackendRealAstrologers(): Promise<{
  ok: boolean;
  items: LiveAstrologer[];
}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`${API_ENDPOINTS.astrologers}?type=real`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, items: [] };
    const data = await res.json();
    if (!data?.success) return { ok: false, items: [] };

    const rawList: any[] = Array.isArray(data.realAstrologers)
      ? data.realAstrologers
      : Array.isArray(data.astrologers)
      ? data.astrologers
      : [];

    const mapped: LiveAstrologer[] = rawList
      .filter((a) => a && !a.isAi && a.isSuspended !== true && a.isActive !== false)
      .map((a) => ({
        id: String(a.id || a.name),
        name: String(a.name || 'Astrologer'),
        specialty: String(a.specialty || 'Vedic Astrology'),
        experience: String(a.experience || '10+ Yrs'),
        rating: Number(a.rating) || 4.9,
        reviews: String(a.reviews ?? '0'),
        consultations: String(a.consultations ?? a.reviews ?? '0'),
        price: Number(a.price) || 25,
        isOnline: Boolean(a.isOnline),
        isAi: false,
        imageUrl: resolveMediaUrl(a.imageUrl),
        languages: String(a.languages || 'English, Hindi'),
        semanticLabel: `${a.name || 'Astrologer'} - Verified Astrologer`,
        bio: a.bio || a.about || '',
        about: a.about || a.bio || '',
        education: a.education || '',
        certifications: Array.isArray(a.certifications) ? a.certifications : [],
        learningSource: a.learningSource || '',
        dailyHours: a.dailyHours || '',
        city: a.city || '',
        badge: a.badge || 'VERIFIED',
        status: a.status || 'approved',
        showOnWebsite: true,
        isPublished: true,
      }))
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline));

    return { ok: true, items: mapped };
  } catch {
    return { ok: false, items: [] };
  }
}

// In-memory cache & request coalescing for high concurrency
let memoryCachedRealAstrologers: LiveAstrologer[] | null = null;
let lastRealFetchTime = 0;
let inFlightRealPromise: Promise<LiveAstrologer[]> | null = null;
const realStatusListeners = new Set<(items: LiveAstrologer[]) => void>();

export function subscribeRealAstrologerUpdates(
  listener: (items: LiveAstrologer[]) => void
): () => void {
  realStatusListeners.add(listener);
  return () => {
    realStatusListeners.delete(listener);
  };
}

function notifyRealListeners(items: LiveAstrologer[]) {
  for (const fn of realStatusListeners) {
    try {
      fn(items);
    } catch {}
  }
}

/**
 * Immediately reflect a local Online/Offline toggle into in-memory & AsyncStorage
 * customer lists while forcing the next fetchRealAstrologers call to bypass TTL.
 */
export function patchCachedRealAstrologerOnline(astrologerId: string, isOnline: boolean): void {
  if (!astrologerId) return;
  lastRealFetchTime = 0;
  const applyPatch = (list: LiveAstrologer[]): LiveAstrologer[] =>
    list
      .map((a) => (a.id === astrologerId ? { ...a, isOnline } : a))
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline));

  if (memoryCachedRealAstrologers && memoryCachedRealAstrologers.length > 0) {
    memoryCachedRealAstrologers = applyPatch(memoryCachedRealAstrologers);
    AsyncStorage.setItem(
      STORAGE_REAL_ASTROLOGERS_KEY,
      JSON.stringify(memoryCachedRealAstrologers)
    ).catch(() => {});
    notifyRealListeners(memoryCachedRealAstrologers);
    return;
  }

  AsyncStorage.getItem(STORAGE_REAL_ASTROLOGERS_KEY)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const updated = applyPatch(parsed);
        memoryCachedRealAstrologers = updated;
        AsyncStorage.setItem(STORAGE_REAL_ASTROLOGERS_KEY, JSON.stringify(updated)).catch(() => {});
        notifyRealListeners(updated);
      }
    })
    .catch(() => {});
}

let memoryCachedAiAstrologers: LiveAstrologer[] | null = null;
let lastAiFetchTime = 0;
let inFlightAiPromise: Promise<LiveAstrologer[]> | null = null;

async function fetchDirectFirestoreAiAstrologers(): Promise<LiveAstrologer[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/ai_astrologers?pageSize=200`,
      {
        signal: controller.signal,
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = await res.json();
    if (!Array.isArray(json.documents)) return [];

    const dynamicAiRate = useCurrencyStore.getState().pricingSettings.aiChatPricePerMinute || 25;
    const aiList: LiveAstrologer[] = [];

    for (const doc of json.documents) {
      const id = doc.name ? doc.name.split('/').pop() : '';
      const f = doc.fields || {};
      const isActive = f.isActive?.booleanValue !== false;
      if (!isActive) continue;

      const name = f.name?.stringValue || 'AI Astrologer';
      const specialty =
        f.primaryDiscipline?.stringValue ||
        f.tagline?.stringValue ||
        (f.specialities?.arrayValue?.values ? f.specialities.arrayValue.values.map((v: any) => v.stringValue).join(', ') : 'Vedic Astrology');

      const expNum = f.experienceYears?.integerValue ? parseInt(f.experienceYears.integerValue, 10) : 20;
      const rating = f.rating?.doubleValue || (f.rating?.integerValue ? parseFloat(f.rating.integerValue) : 4.95);
      const totalConsultations = f.totalConsultations?.integerValue || '15k';

      let languages = 'English, Hindi';
      if (f.languages?.arrayValue?.values) {
        languages = f.languages.arrayValue.values.map((v: any) => v.stringValue).filter(Boolean).join(', ');
      } else if (f.languages?.stringValue) {
        languages = f.languages.stringValue;
      }

      const rawAvatar = f.avatar?.stringValue || '/assets/images/ai-astrologers/acharya-devavrat.png';
      const imageUrl = resolveMediaUrl(rawAvatar);
      const isOnline = f.availability?.stringValue !== 'offline';
      const rawVoiceGender = String(f.voiceGender?.stringValue || '').toLowerCase().trim();
      const voiceGender: 'male' | 'female' = rawVoiceGender === 'female' ? 'female' : 'male';
      const voiceId =
        f.voiceId?.stringValue || (voiceGender === 'female' ? 'coral' : 'ash');

      aiList.push({
        id: id || name.toLowerCase().replace(/\s+/g, '-'),
        name,
        specialty,
        experience: `${expNum}+ Yrs`,
        rating: Number(rating.toFixed(2)),
        reviews: String(totalConsultations),
        consultations: `${totalConsultations}+`,
        price: dynamicAiRate,
        isOnline,
        isAi: true,
        voiceGender,
        voiceId,
        imageUrl,
        languages,
        semanticLabel: `${name} - AI Vedic Astrologer`,
        bio: f.bio?.stringValue || f.systemPersonaPrompt?.stringValue || '',
        about: f.bio?.stringValue || f.systemPersonaPrompt?.stringValue || '',
      });
    }

    return aiList.length > 0 ? aiList : DEFAULT_AI_ASTROLOGERS;
  } catch {
    return [];
  }
}

/**
 * Fetch strictly REAL human astrologers directly from live Firestore.
 * Zero static fallback data — reflects live Online/Offline status and profile fields.
 */
export async function fetchRealAstrologers(forceFresh = false): Promise<LiveAstrologer[]> {
  const now = Date.now();
  if (!forceFresh && memoryCachedRealAstrologers && (now - lastRealFetchTime < 3000)) {
    return memoryCachedRealAstrologers;
  }

  if (inFlightRealPromise) {
    return inFlightRealPromise;
  }

  inFlightRealPromise = (async () => {
    try {
      // 1. If memory cache empty, check AsyncStorage cache first
      if (!memoryCachedRealAstrologers) {
        try {
          const cached = await AsyncStorage.getItem(STORAGE_REAL_ASTROLOGERS_KEY);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              memoryCachedRealAstrologers = parsed;
            }
          }
        } catch {}
      }

      // 2. Direct Firestore REST dynamic sync (with backend API fallback)
      const directRes = await fetchDirectFirestoreRealAstrologers();
      if (directRes.ok) {
        memoryCachedRealAstrologers = directRes.items;
        lastRealFetchTime = Date.now();
        await AsyncStorage.setItem(
          STORAGE_REAL_ASTROLOGERS_KEY,
          JSON.stringify(directRes.items)
        ).catch(() => {});
        notifyRealListeners(directRes.items);
        return directRes.items;
      }

      // 3. Fallback to AstroParihar backend API if direct Firestore REST failed
      const apiRes = await fetchBackendRealAstrologers();
      if (apiRes.ok) {
        memoryCachedRealAstrologers = apiRes.items;
        lastRealFetchTime = Date.now();
        await AsyncStorage.setItem(
          STORAGE_REAL_ASTROLOGERS_KEY,
          JSON.stringify(apiRes.items)
        ).catch(() => {});
        notifyRealListeners(apiRes.items);
        return apiRes.items;
      }

      if (memoryCachedRealAstrologers && memoryCachedRealAstrologers.length > 0) {
        return memoryCachedRealAstrologers;
      }
    } catch (err) {
      console.warn('Error fetching real astrologers:', err);
    } finally {
      inFlightRealPromise = null;
    }

    return memoryCachedRealAstrologers || [];
  })();

  return inFlightRealPromise;
}

/**
 * Fetch strictly AI Astrologers.
 * Never mixed with real astrologers!
 */
export async function fetchAiAstrologers(forceFresh = false): Promise<LiveAstrologer[]> {
  const dynamicAiRate = useCurrencyStore.getState().pricingSettings.aiChatPricePerMinute || 25;
  const now = Date.now();

  if (!forceFresh && memoryCachedAiAstrologers && (now - lastAiFetchTime < 30000)) {
    return memoryCachedAiAstrologers.map((a) => ({ ...a, price: dynamicAiRate }));
  }

  if (inFlightAiPromise) {
    return inFlightAiPromise;
  }

  inFlightAiPromise = (async () => {
    try {
      // 1. If memory cache empty, load from AsyncStorage first
      if (!memoryCachedAiAstrologers) {
        try {
          const cached = await AsyncStorage.getItem(STORAGE_AI_ASTROLOGERS_KEY);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              memoryCachedAiAstrologers = parsed;
            }
          }
        } catch {}
      }

      // 2. Direct Firestore query for ai_astrologers collection
      const firestoreAi = await fetchDirectFirestoreAiAstrologers();
      if (firestoreAi.length > 0) {
        const resolved = firestoreAi.map((a) => ({ ...a, price: dynamicAiRate, isAi: true }));
        memoryCachedAiAstrologers = resolved;
        lastAiFetchTime = Date.now();
        await AsyncStorage.setItem(STORAGE_AI_ASTROLOGERS_KEY, JSON.stringify(resolved));
        return resolved;
      }

      if (memoryCachedAiAstrologers && memoryCachedAiAstrologers.length > 0) {
        return memoryCachedAiAstrologers.map((a) => ({ ...a, price: dynamicAiRate }));
      }
    } catch (err) {
      console.warn('Error fetching AI astrologers:', err);
    } finally {
      inFlightAiPromise = null;
    }

    return DEFAULT_AI_ASTROLOGERS.map((a) => ({ ...a, price: dynamicAiRate }));
  })();

  return inFlightAiPromise;
}

/**
 * Default home astrologers query returns strictly Real Astrologers.
 */
export async function getLiveHomeAstrologers(): Promise<LiveAstrologer[]> {
  return fetchRealAstrologers();
}
