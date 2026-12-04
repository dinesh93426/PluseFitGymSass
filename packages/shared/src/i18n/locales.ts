export const SUPPORTED_LOCALES = ['en', 'hi', 'ml', 'ta', 'ar'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleMeta {
  code: SupportedLocale;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const LOCALES: Record<SupportedLocale, LocaleMeta> = {
  en: { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr' },
  ml: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', dir: 'ltr' },
  ta: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', dir: 'ltr' },
  ar: { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
};

export const COMMON_STRINGS: Record<SupportedLocale, Record<string, string>> = {
  en: {
    'app.tagline': 'Collect fees on time, know who is still training, and run every branch from your phone.',
    'action.save': 'Save',
    'action.cancel': 'Cancel',
    'action.renew': 'Renew',
    'action.checkin': 'Check in',
    'status.active': 'Active',
    'status.expired': 'Expired',
    'status.frozen': 'Frozen',
  },
  hi: {
    'app.tagline': 'समय पर फीस लें, जानें कौन अभी भी ट्रेनिंग कर रहा है, और फोन से हर ब्रांच चलाएं।',
    'action.save': 'सहेजें',
    'action.cancel': 'रद्द करें',
    'action.renew': 'रिन्यू करें',
    'action.checkin': 'चेक-इन',
    'status.active': 'सक्रिय',
    'status.expired': 'समाप्त',
    'status.frozen': 'फ़्रीज़',
  },
  ml: {
    'app.tagline': 'സമയബന്ധിതമായി ഫീസ് ശേഖരിക്കുക, ആരൊക്കെ പരിശീലിക്കുന്നു എന്ന് അറിയുക, ഫോണിൽ നിന്ന് എല്ലാ ബ്രാഞ്ചും നിയന്ത്രിക്കുക.',
    'action.save': 'സേവ് ചെയ്യുക',
    'action.cancel': 'റദ്ദാക്കുക',
    'action.renew': 'പുതുക്കുക',
    'action.checkin': 'ചെക്ക്-ഇൻ',
    'status.active': 'സജീവം',
    'status.expired': 'കാലാവധി കഴിഞ്ഞു',
    'status.frozen': 'മരവിപ്പിച്ചു',
  },
  ta: {
    'app.tagline': 'நேரத்தில் கட்டணம் வசூலிக்கவும், யார் பயிற்சி செய்கிறார்கள் என்பதை அறியவும், தொலைபேசியிலிருந்து அனைத்து கிளைகளையும் இயக்கவும்.',
    'action.save': 'சேமி',
    'action.cancel': 'ரத்து செய்',
    'action.renew': 'புதுப்பிக்கவும்',
    'action.checkin': 'செக்-இன்',
    'status.active': 'செயலில்',
    'status.expired': 'காலாவதியானது',
    'status.frozen': 'நிறுத்தப்பட்டது',
  },
  ar: {
    'app.tagline': 'حصّل الرسوم في وقتها، وتابع من لا يزال يتدرب، وأدر كل فرع من هاتفك.',
    'action.save': 'حفظ',
    'action.cancel': 'إلغاء',
    'action.renew': 'تجديد',
    'action.checkin': 'تسجيل الدخول',
    'status.active': 'نشط',
    'status.expired': 'منتهي',
    'status.frozen': 'مجمد',
  },
};

