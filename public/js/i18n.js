/**
 * PassionforFashionbySanjukta — Internationalization (English & Hindi; extensible)
 * Plus canonical wardrobe taxonomy & formatting helpers.
 */
export const CATEGORIES = [
  'Tops', 'Shirts', 'T-shirts', 'Blouses', 'Bottoms', 'Trousers', 'Jeans', 'Skirts',
  'Dresses', 'Co-ord sets', 'Jackets', 'Cardigans', 'Sweaters', 'Outerwear',
  'Footwear', 'Bags', 'Jewellery', 'Accessories', 'Traditional clothing', 'Other clothing'
];

export const SEASONS = ['Summer', 'Winter', 'Monsoon', 'Spring', 'Autumn', 'All-season'];

export const OCCASIONS = ['Everyday', 'College', 'Office', 'Casual', 'Formal', 'Party', 'Vacation', 'Wedding', 'Festive'];

export const REQUEST_STATUSES = [
  'Submitted', 'Under Review', 'Awaiting Customer Response', 'In Progress',
  'Completed', 'Revision Requested', 'Cancelled'
];

const DICT = {
  en: {
    brand: 'PassionforFashionbySanjukta',
    tagline: 'Your wardrobe. Your style. Your confidence.',
    nav_home: 'Home', nav_about: 'About', nav_how: 'How It Works', nav_services: 'Services',
    nav_plans: 'Recharge Plans', nav_looks: 'Styling Examples', nav_faqs: 'FAQs', nav_contact: 'Contact',
    sign_in: 'Sign In', create_account: 'Create Your Account', dashboard: 'My Studio', founder_studio: 'Founder Dashboard',
    cta_discover: 'Discover Your Style', cta_explore: 'Explore Services', cta_start: 'Start Your Styling Journey',
    human_badge: '100% Human-Led · Zero AI Recommendations',
    privacy_badge: 'Wardrobe Private by Default',
    how_title: 'A calm, personal process designed around you',
    services_title: 'Thoughtful styling services',
    plans_title: 'Flexible recharge plans — no locked-in bills',
    plans_sub: 'Inspired by mobile recharge validity: pick 7, 14, 22, 28, 56, or 84 days. When a plan expires, your lookbooks and saved outfits stay yours forever.',
    looks_title: 'Curated styling examples',
    reviews_title: 'Words from our clients',
    faq_title: 'Frequently asked questions',
    contact_title: 'Speak with the studio',
    privacy_title: 'Privacy Policy',
    terms_title: 'Terms & Conditions',
    country: 'Country', currency: 'Currency', language: 'Language', logout: 'Sign Out',
    overview: 'Overview', style_discovery: 'Style Discovery', wardrobe: 'Digital Wardrobe',
    requests: 'Styling Requests', lookbooks: 'Lookbooks', messages: 'Messages',
    plans: 'Recharge & Plans', reviews: 'Reviews & Feedback', notifications: 'Notifications', settings: 'Account & Privacy'
  },
  hi: {
    brand: 'पैशन फॉर फैशन बाय संयुक्ता',
    tagline: 'आपका वॉर्डरोब। आपकी स्टाइल। आपका आत्मविश्वास।',
    nav_home: 'होम', nav_about: 'परिचय', nav_how: 'कैसे काम करता है', nav_services: 'सेवाएँ',
    nav_plans: 'रिचार्ज प्लान', nav_looks: 'स्टाइलिंग उदाहरण', nav_faqs: 'प्रश्न', nav_contact: 'संपर्क',
    sign_in: 'लॉग इन', create_account: 'अकाउंट बनाएँ', dashboard: 'मेरा स्टूडियो', founder_studio: 'फाउंडर डैशबोर्ड',
    cta_discover: 'अपनी स्टाइल पहचानें', cta_explore: 'सेवाएँ देखें', cta_start: 'स्टाइलिंग यात्रा शुरू करें',
    human_badge: '100% मानव-नेतृत्व · कोई AI सुझाव नहीं',
    privacy_badge: 'आपका वॉर्डरोब डिफ़ॉल्ट रूप से निजी',
    how_title: 'आपके लिए बनाई गई एक शांत और व्यक्तिगत प्रक्रिया',
    services_title: 'सोच-समझकर बनाई गई स्टाइलिंग सेवाएँ',
    plans_title: 'लचीले रिचार्ज प्लान — कोई बंधन नहीं',
    plans_sub: 'मोबाइल रिचार्ज की तरह 7, 14, 22, 28, 56 या 84 दिनों की वैधता चुनें। प्लान समाप्त होने पर भी आपकी लुकबुक और सेव किए गए आउटफिट सुरक्षित रहते हैं।',
    looks_title: 'चुनिंदा स्टाइलिंग उदाहरण',
    reviews_title: 'ग्राहकों के अनुभव',
    faq_title: 'अक्सर पूछे जाने वाले प्रश्न',
    contact_title: 'स्टूडियो से संपर्क करें',
    privacy_title: 'गोपनीयता नीति',
    terms_title: 'नियम एवं शर्तें',
    country: 'देश', currency: 'मुद्रा', language: 'भाषा', logout: 'लॉग आउट',
    overview: 'ओवरव्यू', style_discovery: 'स्टाइल खोज', wardrobe: 'डिजिटल वॉर्डरोब',
    requests: 'स्टाइलिंग अनुरोध', lookbooks: 'लुकबुक', messages: 'संदेश',
    plans: 'रिचार्ज व प्लान', reviews: 'समीक्षा और फ़ीडबैक', notifications: 'सूचनाएँ', settings: 'खाता व गोपनीयता'
  }
};

export function t(key, lang = 'en') {
  return (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
}

export function formatMoney(amount, currencyCode = 'INR', currencies = []) {
  const cur = currencies.find((c) => c.code === currencyCode);
  const decimals = cur ? cur.decimals : 2;
  try {
    return new Intl.NumberFormat(currencyCode === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency: currencyCode, minimumFractionDigits: decimals, maximumFractionDigits: decimals
    }).format(Number(amount || 0));
  } catch {
    return `${cur?.symbol || ''}${amount}`;
  }
}

export function priceFor(entity, countryCode, countries = []) {
  if (!entity || !entity.prices) return { amount: 0, currency: 'INR' };
  if (entity.prices[countryCode]) return entity.prices[countryCode];
  const fallback = countries.find((c) => c.code === countryCode)?.default_currency;
  if (fallback) {
    const match = Object.values(entity.prices).find((p) => p.currency === fallback);
    if (match) return match;
  }
  return entity.prices.US || Object.values(entity.prices)[0] || { amount: 0, currency: 'USD' };
}

export function formatDate(iso, lang = 'en') {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
}

export function formatTime(iso, lang = 'en') {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch { return ''; }
}
