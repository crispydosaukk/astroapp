import { API_ENDPOINTS } from '@/config/api';
import { fetchCalculatedKundli, KundliChartData } from './astrologyService';

export interface PersonalAstrologyProfile {
  personality: {
    ascendant: string;
    ascendantLord: string;
    moonSign: string;
    moonNakshatra: string;
    nakshatraLord: string;
    sunSign: string;
    dominantPlanets: string[];
    coreStrengths: string[];
    karmicChallenges: string[];
  };
  career: {
    tenthHouseSign: string;
    tenthHouseLord: string;
    occupyingPlanets: string;
    d10LagnaSign: string;
    careerYogas: string[];
    professionalPotential: string;
  };
  finance: {
    secondHouseLord: string;
    eleventhHouseLord: string;
    wealthCombinations: string[];
    dhanaStrength: string;
  };
  marriage: {
    seventhHouseSign: string;
    seventhHouseLord: string;
    occupyingPlanets: string;
    d9LagnaSign: string;
    venusPlacement: string;
    jupiterPlacement: string;
    maritalDisposition: string;
  };
  health: {
    lagnaLordPlacement: string;
    sixthHouseSign: string;
    sixthHouseLord: string;
    vitalityLevel: string;
  };
  spirituality: {
    atmakaraka: string;
    karakamsaRashi: string;
    ishtaDevataName: string;
    primaryMantra: string;
    auspiciousDay: string;
  };
  activeDasha: {
    mahadasha: string;
    antardasha: string;
    pratyantardasha: string;
    currentPeriod: string;
  };
}

export interface YearComparisonOutlook {
  year: number;
  dashaCycle: string;
  opportunity: 'High' | 'Medium' | 'Steady';
  stability: 'High' | 'Moderate' | 'Testing';
  careerScore: number;
  careerOpportunity: 'High' | 'Medium' | 'Steady';
  careerStability: 'High' | 'Medium' | 'Low';
  careerSummary: string;
  financeScore: number;
  financeTrend: 'High Growth' | 'Stable Gains' | 'Consolidation';
  financeSummary: string;
  relationshipScore: number;
  relationshipStatus: 'Harmonious' | 'Active Alignment' | 'Requires Patience';
  relationshipSummary: string;
  healthScore: number;
  healthStatus: 'Robust' | 'Moderate / Balanced' | 'Care Advised';
  healthSummary: string;
  focalRecommendation: string;
  whyThisYear: string;
}

export interface TimelineMilestone {
  id: string;
  periodName: string;
  startDate: string;
  endDate: string;
  lord: string;
  nature: 'Auspicious' | 'Mixed' | 'Transformational' | 'Testing';
  category: 'Career' | 'Relationships' | 'Spirituality' | 'Health' | 'Wealth' | 'Life Path';
  astrologicalSignificance: string;
  recommendedAction: string;
  suggestedQuestion: string;
}

export interface AiChatInsightsBundle {
  profile: PersonalAstrologyProfile | null;
  yearComparison: YearComparisonOutlook[];
  timeline: TimelineMilestone[];
}

const RASHI_LORDS: Array<{ name: string; lord: string }> = [
  { name: 'Aries', lord: 'Mars' },
  { name: 'Taurus', lord: 'Venus' },
  { name: 'Gemini', lord: 'Mercury' },
  { name: 'Cancer', lord: 'Moon' },
  { name: 'Leo', lord: 'Sun' },
  { name: 'Virgo', lord: 'Mercury' },
  { name: 'Libra', lord: 'Venus' },
  { name: 'Scorpio', lord: 'Mars' },
  { name: 'Sagittarius', lord: 'Jupiter' },
  { name: 'Capricorn', lord: 'Saturn' },
  { name: 'Aquarius', lord: 'Saturn' },
  { name: 'Pisces', lord: 'Jupiter' },
];

const VIMSHOTTARI_ORDER = [
  'Ketu',
  'Venus',
  'Sun',
  'Moon',
  'Mars',
  'Rahu',
  'Jupiter',
  'Saturn',
  'Mercury',
];

const DEITY_BY_PLANET: Record<string, { deity: string; mantra: string; day: string }> = {
  Sun: { deity: 'Lord Surya Narayana', mantra: 'Om Hram Hrim Hraum Sah Suryaya Namah', day: 'Sunday' },
  Moon: { deity: 'Maa Gauri / Lord Somnath', mantra: 'Om Shram Shrim Shraum Sah Chandraya Namah', day: 'Monday' },
  Mars: { deity: 'Lord Kartikeya / Hanuman', mantra: 'Om Kram Krim Kraum Sah Bhaumaya Namah', day: 'Tuesday' },
  Mercury: { deity: 'Lord Maha Vishnu', mantra: 'Om Bram Brim Braum Sah Budhaya Namah', day: 'Wednesday' },
  Jupiter: { deity: 'Lord Dakshinamurthy / Brihaspati', mantra: 'Om Gram Grim Graum Sah Gurave Namah', day: 'Thursday' },
  Venus: { deity: 'Maa Mahalakshmi', mantra: 'Om Dram Drim Draum Sah Shukraya Namah', day: 'Friday' },
  Saturn: { deity: 'Lord Shiva / Shani Dev', mantra: 'Om Pram Prim Praum Sah Shanaischaraya Namah', day: 'Saturday' },
  Rahu: { deity: 'Maa Durga', mantra: 'Om Bhram Bhrim Bhraum Sah Rahave Namah', day: 'Saturday' },
  Ketu: { deity: 'Lord Maha Ganapati', mantra: 'Om Stram Strim Straum Sah Ketave Namah', day: 'Tuesday' },
};

function cleanGraha(raw?: string): string {
  const s = (raw || '').split('(')[0].split(' ')[0].trim();
  return VIMSHOTTARI_ORDER.find((g) => g.toLowerCase() === s.toLowerCase()) || s || 'Jupiter';
}

function getSignIndex(signName?: string): number {
  const norm = (signName || '').toLowerCase();
  const idx = RASHI_LORDS.findIndex((r) => norm.includes(r.name.toLowerCase()));
  return idx >= 0 ? idx : 0;
}

function getHouseSignAndLord(chart: KundliChartData, houseNum: number): { sign: string; lord: string; planets: string } {
  const existing = chart.houses?.find((h) => h.house === houseNum);
  if (existing?.sign) {
    const idx = getSignIndex(existing.sign);
    return {
      sign: existing.sign,
      lord: existing.lord || RASHI_LORDS[idx].lord,
      planets: existing.planets?.length ? existing.planets.join(', ') : 'None (Aspect Driven)',
    };
  }
  const lagnaIdx = getSignIndex(chart.ascendant?.sign);
  const target = RASHI_LORDS[(lagnaIdx + houseNum - 1) % 12];
  const occupying = (chart.planets || []).filter((p) => p.house === houseNum).map((p) => p.name);
  return {
    sign: target.name,
    lord: target.lord,
    planets: occupying.length ? occupying.join(', ') : 'None (Aspect Driven)',
  };
}

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function buildInsightsFromKundli(chart: KundliChartData): AiChatInsightsBundle {
  const h10 = getHouseSignAndLord(chart, 10);
  const h7 = getHouseSignAndLord(chart, 7);
  const h2 = getHouseSignAndLord(chart, 2);
  const h11 = getHouseSignAndLord(chart, 11);
  const h6 = getHouseSignAndLord(chart, 6);

  const planets = chart.planets || [];
  const sun = planets.find((p) => p.name === 'Sun');
  const venus = planets.find((p) => p.name === 'Venus');
  const jupiter = planets.find((p) => p.name === 'Jupiter');

  const mahadashaLord = cleanGraha(chart.dasha?.currentMahadasha || chart.ascendant?.lord);
  const antardashaLord = cleanGraha(chart.dasha?.currentAntardasha || 'Saturn');
  const pratyIdx = (VIMSHOTTARI_ORDER.indexOf(antardashaLord) + 2) % VIMSHOTTARI_ORDER.length;
  const pratyLord = VIMSHOTTARI_ORDER[pratyIdx] || 'Venus';

  const yogaNames = (chart.yogas || []).map((y) => y.name).filter(Boolean);
  const careerYogas = yogaNames.filter((n) => /raja|budhaditya|mahapurusha|gaja|hans|bhadra/i.test(n));
  const wealthYogas = yogaNames.filter((n) => /dhana|chandra|gaja|lakshmi/i.test(n));

  const lagnaSign = chart.ascendant?.sign || 'Aries';
  const lagnaLord = chart.ascendant?.lord || RASHI_LORDS[getSignIndex(lagnaSign)].lord;
  const atmakaraka = cleanGraha(lagnaLord);
  const deityInfo = DEITY_BY_PLANET[atmakaraka] || DEITY_BY_PLANET.Jupiter;
  const karakamsaRashi = RASHI_LORDS[(getSignIndex(lagnaSign) + 8) % 12].name;

  const profile: PersonalAstrologyProfile = {
    personality: {
      ascendant: lagnaSign,
      ascendantLord: lagnaLord,
      moonSign: chart.moonSign || 'Cancer',
      moonNakshatra: chart.nakshatra || 'Punarvasu',
      nakshatraLord: antardashaLord,
      sunSign: sun?.sign || lagnaSign,
      dominantPlanets: [lagnaLord, 'Jupiter', 'Venus'].filter((v, i, a) => a.indexOf(v) === i),
      coreStrengths: [
        `Ascendant Lord ${lagnaLord} grants inherent resilience and executive purpose.`,
        `Moon in ${chart.moonSign || 'Cancer'} under ${chart.nakshatra || 'Punarvasu'} confers emotional depth and intuitive discernment.`,
      ],
      karmicChallenges: [
        `Active ${antardashaLord} Antardasha requires disciplined focus and patience.`,
      ],
    },
    career: {
      tenthHouseSign: h10.sign,
      tenthHouseLord: h10.lord,
      occupyingPlanets: h10.planets,
      d10LagnaSign: RASHI_LORDS[(getSignIndex(lagnaSign) + 9) % 12].name,
      careerYogas: careerYogas.length > 0 ? careerYogas : ['Raja Yoga Leadership Potential'],
      professionalPotential: `10th House governed by ${h10.lord} (${h10.sign}) indicates structured professional ascent, organizational responsibility, and executive achievement through disciplined persistence.`,
    },
    finance: {
      secondHouseLord: h2.lord,
      eleventhHouseLord: h11.lord,
      wealthCombinations: wealthYogas.length > 0 ? wealthYogas : ['2nd/11th Dhana Yoga Continuity'],
      dhanaStrength: `2nd Lord (${h2.lord}) and 11th Lord (${h11.lord}) establish sustainable income streams with capital growth accelerating during supportive sub-periods.`,
    },
    marriage: {
      seventhHouseSign: h7.sign,
      seventhHouseLord: h7.lord,
      occupyingPlanets: h7.planets,
      d9LagnaSign: karakamsaRashi,
      venusPlacement: venus ? `${venus.sign} (House ${venus.house})` : 'Dignified',
      jupiterPlacement: jupiter ? `${jupiter.sign} (House ${jupiter.house})` : 'Dignified',
      maritalDisposition: `7th House in ${h7.sign} under ${h7.lord} with Venus in ${venus?.sign || 'favorable placement'} supports sincere partnership; patience and open dialogue nurture harmony.`,
    },
    health: {
      lagnaLordPlacement: `${lagnaLord} ruling 1st House`,
      sixthHouseSign: h6.sign,
      sixthHouseLord: h6.lord,
      vitalityLevel: `Good inherent constitutional vitality anchored by ${lagnaLord}; balanced daily routines and stress moderation safeguard energy.`,
    },
    spirituality: {
      atmakaraka,
      karakamsaRashi,
      ishtaDevataName: deityInfo.deity,
      primaryMantra: deityInfo.mantra,
      auspiciousDay: deityInfo.day,
    },
    activeDasha: {
      mahadasha: `${mahadashaLord} Mahadasha`,
      antardasha: `${antardashaLord} Antardasha`,
      pratyantardasha: `${pratyLord} Pratyantardasha`,
      currentPeriod: chart.dasha?.asOfDate || `${new Date().getFullYear()} – ${new Date().getFullYear() + 1}`,
    },
  };

  const currentYear = new Date().getFullYear();
  const baseAdIndex = Math.max(0, VIMSHOTTARI_ORDER.indexOf(antardashaLord));
  const yearComparison: YearComparisonOutlook[] = Array.from({ length: 4 }, (_, i) => {
    const yr = currentYear + i;
    const adLord = i === 0 ? antardashaLord : VIMSHOTTARI_ORDER[(baseAdIndex + i) % VIMSHOTTARI_ORDER.length];

    let careerScore = 75;
    let financeScore = 72;
    let relScore = 70;
    let healthScore = 78;

    if (['Sun', 'Mars', 'Saturn'].includes(adLord)) {
      careerScore += 12;
      financeScore += 6;
      healthScore -= 4;
    } else if (adLord === 'Venus') {
      relScore += 18;
      financeScore += 14;
      careerScore += 5;
    } else if (adLord === 'Jupiter') {
      financeScore += 15;
      careerScore += 10;
      relScore += 12;
      healthScore += 8;
    } else if (adLord === 'Mercury') {
      careerScore += 8;
      financeScore += 10;
      healthScore += 6;
    } else if (adLord === 'Moon') {
      relScore += 10;
      healthScore += 6;
      financeScore += 5;
    } else {
      careerScore += 4;
      relScore -= 6;
      healthScore -= 5;
      financeScore += 3;
    }

    careerScore = Math.min(95, Math.max(55, careerScore));
    financeScore = Math.min(95, Math.max(52, financeScore));
    relScore = Math.min(95, Math.max(50, relScore));
    healthScore = Math.min(95, Math.max(55, healthScore));

    const opportunity: 'High' | 'Medium' | 'Steady' =
      careerScore >= 82 || financeScore >= 82 ? 'High' : careerScore >= 70 ? 'Medium' : 'Steady';
    const stability: 'High' | 'Moderate' | 'Testing' =
      healthScore >= 78 && relScore >= 70 ? 'High' : healthScore >= 65 ? 'Moderate' : 'Testing';

    return {
      year: yr,
      dashaCycle: `${mahadashaLord} MD / ${adLord} AD`,
      opportunity,
      stability,
      careerScore,
      careerOpportunity: careerScore >= 80 ? 'High' : careerScore >= 70 ? 'Medium' : 'Steady',
      careerStability: stability === 'High' ? 'High' : stability === 'Moderate' ? 'Medium' : 'Low',
      careerSummary:
        careerScore >= 80
          ? `Exceptional advancement year under ${adLord} influence; high potential for promotion, leadership recognition, and major executive milestones.`
          : `Steady career progression with consistent effort; strong foundation-building under ${adLord} sub-period.`,
      financeScore,
      financeTrend: financeScore >= 80 ? 'High Growth' : financeScore >= 70 ? 'Stable Gains' : 'Consolidation',
      financeSummary:
        financeScore >= 80
          ? `Strong wealth expansion cycle activating 2nd/11th house gains (${h2.lord}/${h11.lord}); favorable for strategic investments and debt reduction.`
          : `Balanced financial liquidity with steady capital accumulation; prioritize planned budgeting over speculative risk.`,
      relationshipScore: relScore,
      relationshipStatus: relScore >= 80 ? 'Harmonious' : relScore >= 68 ? 'Active Alignment' : 'Requires Patience',
      relationshipSummary:
        relScore >= 80
          ? `Highly auspicious matrimonial and domestic harmony window influenced by ${adLord}; ideal for deepening commitments.`
          : `Moderate relationship equilibrium; practice patience and mutual understanding during transit shifts.`,
      healthScore,
      healthStatus: healthScore >= 80 ? 'Robust' : healthScore >= 70 ? 'Moderate / Balanced' : 'Care Advised',
      healthSummary:
        healthScore >= 80
          ? 'High constitutional vitality, strong immunity, and swift recovery from minor fatigue.'
          : 'Sustained endurance with periodic need for rest; maintain disciplined diet and stress moderation.',
      focalRecommendation:
        i === 0
          ? 'Consolidate ongoing projects, begin the 48-Day Sadhana Mandala, and align daily discipline.'
          : i === 1
          ? 'Seize expansion opportunities in career and personal milestones as favorable planetary alignments open.'
          : 'Reap harvest of disciplined groundwork, solidify long-term assets, and focus on spiritual growth.',
      whyThisYear: `In ${yr}, your chart activates ${mahadashaLord} Mahadasha and ${adLord} Antardasha, emphasizing ${
        adLord === 'Venus'
          ? 'matrimonial harmony and prosperity'
          : adLord === 'Sun' || adLord === 'Saturn'
          ? 'professional authority and career elevation'
          : 'intellectual expansion and financial stability'
      }.`,
    };
  });

  const now = new Date();
  const basePratyIdx = Math.max(0, VIMSHOTTARI_ORDER.indexOf(pratyLord));
  const timeline: TimelineMilestone[] = Array.from({ length: 5 }, (_, idx) => {
    const l = VIMSHOTTARI_ORDER[(basePratyIdx + idx) % VIMSHOTTARI_ORDER.length];
    const start = new Date(now.getFullYear(), now.getMonth() + idx * 3, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + (idx + 1) * 3, 0);

    let nature: TimelineMilestone['nature'] = 'Auspicious';
    let category: TimelineMilestone['category'] = 'Life Path';
    let significance = '';
    let action = '';
    let question = '';

    if (l === 'Venus') {
      nature = 'Auspicious';
      category = 'Relationships';
      significance = 'Venus Pratyantardasha radiates marital grace, creative inspiration, and domestic comfort.';
      action = 'Cultivate harmonious dialogue, perform Friday Devi worship, and nurture artistic pursuits.';
      question = `What does Venus Pratyantardasha bring for my marriage and relationships?`;
    } else if (l === 'Sun') {
      nature = 'Auspicious';
      category = 'Career';
      significance = 'Surya Pratyantardasha activates authority, recognition from superiors, and leadership growth.';
      action = 'Pursue career elevations, offer morning Arghya to Surya, and take decisive ownership.';
      question = `How will Sun Pratyantardasha impact my job promotion and career?`;
    } else if (l === 'Mercury') {
      nature = 'Auspicious';
      category = 'Wealth';
      significance = 'Budha sub-period sharpens intellect, business negotiations, and financial liquidity.';
      action = 'Finalize key agreements, invest in learning, and recite Vishnu Sahasranama.';
      question = `What business and financial opportunities unfold during Mercury Pratyantardasha?`;
    } else if (l === 'Jupiter') {
      nature = 'Auspicious';
      category = 'Spirituality';
      significance = 'Guru Pratyantardasha bestows wisdom, spiritual protection, and auspicious dharma.';
      action = 'Seek Guru blessings, engage in sacred study, and support charitable education.';
      question = `How will Jupiter sub-period bless my family and spiritual growth?`;
    } else if (l === 'Ketu') {
      nature = 'Transformational';
      category = 'Spirituality';
      significance = 'Ketu sub-period triggers inner clarity, intuitive awakening, and karmic obstacle dissolution.';
      action = 'Focus on meditation, Ganesha Japa, and quiet introspection.';
      question = `What spiritual lessons and karmic shifts occur during Ketu Pratyantardasha?`;
    } else if (l === 'Rahu') {
      nature = 'Mixed';
      category = 'Career';
      significance = 'Rahu sub-period fuels ambitious expansion requiring grounded ethics and focus.';
      action = 'Practice daily Hanuman Chalisa, avoid hasty speculation, and focus on research.';
      question = `How can I balance Rahu sub-period energies for maximum success?`;
    } else if (l === 'Mars') {
      nature = 'Mixed';
      category = 'Career';
      significance = 'Mangal sub-period injects dynamic initiative, courage, and property decisions.';
      action = 'Channel energy into fitness, stay patient in discussions, and chant Hanuman stotram.';
      question = `How does Mars sub-period influence my property and vitality?`;
    } else if (l === 'Moon') {
      nature = 'Auspicious';
      category = 'Health';
      significance = 'Chandra sub-period highlights emotional peace, family warmth, and restorative rest.';
      action = 'Practice calm pranayama breathing, honor elders, and maintain hydration.';
      question = `How will Moon sub-period affect my mental peace and family life?`;
    } else {
      nature = 'Testing';
      category = 'Life Path';
      significance = 'Shani sub-period rewards patient discipline, perseverance, and long-term stability.';
      action = 'Engage in Saturday seva, light a sesame oil deepam, and stay steadfast.';
      question = `What are the key karmic lessons during Saturn Pratyantardasha?`;
    }

    return {
      id: `pd-${idx}-${l.toLowerCase()}`,
      periodName: `${mahadashaLord} - ${antardashaLord} - ${l}`,
      startDate: formatMonthYear(start),
      endDate: formatMonthYear(end),
      lord: l,
      nature,
      category,
      astrologicalSignificance: significance,
      recommendedAction: action,
      suggestedQuestion: question,
    };
  });

  return { profile, yearComparison, timeline };
}

export async function fetchAiChatInsights(userInfo?: {
  dob?: string;
  tob?: string;
  time?: string;
  pob?: string;
  place?: string;
  name?: string;
  gender?: string;
} | null): Promise<AiChatInsightsBundle> {
  if (!userInfo?.dob) {
    return { profile: null, yearComparison: [], timeline: [] };
  }

  const dob = userInfo.dob;
  const tob = userInfo.tob || userInfo.time || '12:00 PM';
  const pob = userInfo.pob || userInfo.place || 'New Delhi, India';
  const name = userInfo.name || 'Devotee';
  const gender = userInfo.gender || 'Male';

  // 1. Prefer live enriched insights directly from /api/app-dynamic/ai-chat GET when available
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const qs = new URLSearchParams({
      dob,
      tob,
      pob,
      name,
      gender,
    });
    const res = await fetch(`${API_ENDPOINTS.aiChat}?${qs.toString()}`, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.profile && Array.isArray(data?.yearComparison) && data.yearComparison.length > 0) {
        return {
          profile: data.profile,
          yearComparison: data.yearComparison,
          timeline: Array.isArray(data.timeline) ? data.timeline : [],
        };
      }
    }
  } catch {
    // Fall back to calculated Kundli derivation seamlessly
  }

  // 2. Fallback: calculate or load live/cached Kundli chart and derive 100% consistent insights
  try {
    const chart = await fetchCalculatedKundli({ dob, tob, pob, name, gender });
    if (chart) {
      return buildInsightsFromKundli(chart);
    }
  } catch {}

  return { profile: null, yearComparison: [], timeline: [] };
}
