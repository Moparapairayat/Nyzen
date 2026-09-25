import { LanguageCode } from '../storage/languageStore';

const bnMap: Record<string, string> = {
  'Language': 'ভাষা',
  'Apply Language': 'ভাষা প্রয়োগ করুন',
  'Applying...': 'প্রয়োগ করা হচ্ছে...',
  'Set your preferred app language': 'আপনার পছন্দের অ্যাপ ভাষা সেট করুন',
  'Language Experience': 'ভাষা অভিজ্ঞতা',
  'Select the language that feels natural for your daily use.':
    'প্রতিদিন ব্যবহারের জন্য আপনার স্বাভাবিক ভাষাটি বেছে নিন।',
  'Selected': 'নির্বাচিত',
  'Available Languages': 'উপলভ্য ভাষাসমূহ',
  'Loading language preference...': 'ভাষার পছন্দ লোড হচ্ছে...',
  'Language Saved': 'ভাষা সংরক্ষণ হয়েছে',
  'Failed': 'ব্যর্থ',
  'Could not update language.': 'ভাষা আপডেট করা যায়নি।',
  'is selected for this device.': 'এই ডিভাইসে নির্বাচন করা হয়েছে।',
  'Active': 'সক্রিয়',
  'Select': 'নির্বাচন করুন',
  'English': 'ইংরেজি',
  'Bangla': 'বাংলা',
  'Arabic': 'আরবি',
  'French': 'ফরাসি',
  'Default app language': 'অ্যাপের ডিফল্ট ভাষা',
  'Localized labels and messages': 'লোকালাইজড লেবেল এবং বার্তা',
  'Right-to-left reading support': 'ডান-থেকে-বাম পড়ার সাপোর্ট',
  'Francaise interface support': 'ফরাসি ইন্টারফেস সাপোর্ট',
  'Secure onboarding': 'নিরাপদ অনবোর্ডিং',
  'Protected': 'সুরক্ষিত',
  'Biometric-ready': 'বায়োমেট্রিক প্রস্তুত',
  'Banking-grade security': 'ব্যাংকিং-গ্রেড নিরাপত্তা',
  'Instant setup': 'তাৎক্ষণিক সেটআপ',
  'PCI-ready': 'PCI প্রস্তুত',
  'Biometric': 'বায়োমেট্রিক',
  '24/7 care': '২৪/৭ সহায়তা',
  'Encrypted': 'এনক্রিপ্টেড',
  'Compliant': 'কমপ্লায়েন্ট',
  'Step': 'ধাপ',
  'of': 'এর',
  '3-4 min': '৩-৪ মিনিট',
  'Email': 'ইমেইল',
  'Password': 'পাসওয়ার্ড',
  'Login': 'লগইন',
  'Sign In': 'সাইন ইন',
  'Sign Up': 'সাইন আপ',
  'Register': 'রেজিস্টার',
  'Continue': 'চালিয়ে যান',
  'Back': 'ফিরে যান',
  'Search': 'খুঁজুন',
  'Settings': 'সেটিংস',
  'Profile': 'প্রোফাইল',
  'Notifications': 'নোটিফিকেশন',
  'Home': 'হোম',
  'Wallet': 'ওয়ালেট',
  'Cancel': 'বাতিল',
  'Save': 'সংরক্ষণ',
  'Done': 'সম্পন্ন',
  'Close': 'বন্ধ করুন',
  'No data': 'কোনো ডাটা নেই',
  'No results found': 'কোনো ফলাফল পাওয়া যায়নি',
};

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function translateText(text: string, language: LanguageCode): string {
  const source = String(text ?? '');
  if (!source.trim()) {
    return source;
  }

  if (language !== 'bn') {
    return source;
  }

  const normalized = normalizeText(source);
  const mapped = bnMap[normalized];
  if (!mapped) {
    return source;
  }

  const prefix = source.match(/^\s*/)?.[0] ?? '';
  const suffix = source.match(/\s*$/)?.[0] ?? '';
  return `${prefix}${mapped}${suffix}`;
}
