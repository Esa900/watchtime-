import type { PlanDefinition, PlanId, ScreenCount } from '../types';

export const ADMIN_EMAIL = 'mdesaali391@gmail.com';
export const PAYMENT_NUMBER = '01750721835';

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const SENDER_NUMBER_REGEX = /^01[3-9][0-9]{8}$/;
export const TRX_ID_REGEX = /^[A-Za-z0-9]{6,20}$/;
export const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
export const DOC_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const MAX_ADMIN_NOTE_LENGTH = 300;
export const MAX_TITLE_LENGTH = 120;
export const MAX_URL_LENGTH = 300;

export const IMAGES = {
  heroStudio: '/src/assets/images/hero_studio_screens_1798351602481.jpg',
  creatorDesk: '/src/assets/images/thumb_membership_growth_1798351602189.jpg',
  vpnHardware: '/src/assets/images/thumb_vpn_privacy_1798351602724.jpg',
  multiWall: '/src/assets/images/thumb_multiscreen_wall_1798351604637.jpg',
} as const;

export const PLANS: PlanDefinition[] = [
  {
    id: '6_months',
    nameBn: '৬ মাস মেম্বারশিপ',
    nameEn: '6 Months Access',
    priceBdt: 2250,
    durationDays: 180,
    durationLabelBn: '১৮০ দিন আনলক',
    durationLabelEn: '180 days active',
    audience: 'নতুন ও মাঝারি চ্যানেলের জন্য',
    maxScreens: 20,
    features: [
      'একসাথে ১০ বা ২০টি স্ক্রিনে প্লেব্যাক',
      'VPN চেকলিস্ট ও সেভড ভিডিও লাইব্রেরি',
      '১৫+ মিনিটের লম্বা ভিডিওর জন্য অপ্টিমাইজড',
      'bKash / Nagad অনুমোদনের সাথে সাথে আনলক',
    ],
  },
  {
    id: '1_year',
    nameBn: '১ বছর মেম্বারশিপ',
    nameEn: '1 Year Access',
    priceBdt: 3900,
    durationDays: 365,
    durationLabelBn: '৩৬৫ দিন আনলক',
    durationLabelEn: '365 days active',
    audience: 'নিয়মিত ইউটিউব ক্রিয়েটরদের সেরা পছন্দ',
    maxScreens: 20,
    recommended: true,
    features: [
      'সব ১০ ও ২০ স্ক্রিন গ্রিড আনলক',
      'প্রতি মাসে খরচ মাত্র ৳৩২৫',
      'অসীম ভিডিও লিংক সেভ ও রি-লঞ্চ',
      'স্ট্যাগার্ড লঞ্চ, মিউট ও লুপ কন্ট্রোল',
    ],
  },
  {
    id: 'lifetime',
    nameBn: 'লাইফটাইম আনলক',
    nameEn: 'Lifetime Unlock',
    priceBdt: 6500,
    durationDays: null,
    durationLabelBn: 'আজীবন আনলক',
    durationLabelEn: 'Never expires',
    audience: 'একাধিক চ্যানেল ও এজেন্সির জন্য',
    maxScreens: 20,
    features: [
      'একবার পেমেন্টে স্থায়ী ফুল অ্যাক্সেস',
      'কোনো মাসিক বা বাৎসরিক রিনিউয়াল নেই',
      '১০ / ২০ স্ক্রিন মাল্টি-প্লেয়ার ও সব আপডেট',
      'অগ্রাধিকার ভিত্তিক পেমেন্ট অ্যাপ্রুভাল',
    ],
  },
];

export const PLAN_MAP: Record<PlanId, PlanDefinition> = {
  '6_months': PLANS[0],
  '1_year': PLANS[1],
  lifetime: PLANS[2],
};

export const SCREEN_OPTIONS: { count: ScreenCount; labelBn: string; noteBn: string; primary?: boolean }[] = [
  { count: 10, labelBn: '১০ স্ক্রিন', noteBn: 'স্ট্যান্ডার্ড সেটআপ', primary: true },
  { count: 20, labelBn: '২০ স্ক্রিন', noteBn: 'ম্যাক্সিমাম ওয়াচটাইম', primary: true },
  { count: 4, labelBn: '৪ স্ক্রিন', noteBn: 'হালকা ডিভাইস' },
  { count: 6, labelBn: '৬ স্ক্রিন', noteBn: 'ব্যালেন্সড' },
];

export const RECOMMENDED_VPN_REGIONS = [
  'United States (US East / West)',
  'United Kingdom (London)',
  'Singapore',
  'Germany (Frankfurt)',
  'Canada (Toronto)',
];

export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString('en-US')}`;
}

export function formatDateTime(ts: { toDate?: () => Date } | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  const d = ts.toDate();
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(ts: { toDate?: () => Date } | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Lifetime';
  const d = ts.toDate();
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
