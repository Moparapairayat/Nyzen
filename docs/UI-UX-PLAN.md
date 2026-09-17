# NyZen UI/UX — Fix ও Upgrade পরিকল্পনা

**তারিখ:** ২০২৬-০৯-১৭ · **অবস্থা:** শুধু পরিকল্পনা, কোনো কোড বদলানো হয়নি
**লক্ষ্য:** বিশ্বমানের (Revolut / Wise / Monzo / Cash App স্তরের) একটা global fintech অভিজ্ঞতা
**ভিত্তি:** কোড মাপা হয়েছে, আর demo mode-এ আসল ফোনে (Vivo V2120) স্ক্রিন দেখা হয়েছে

---

## ১. বর্তমান অবস্থা — যা পেলাম

### ভালো দিক (এগুলো রাখব)

- একটা **design token ফাইল আছে** (`components/ui/theme.ts`)। এতে রং, spacing, radius, shadow, gradient আছে।
- **Light আর dark mode দুটোই চলে।** `useTheme()` hook ১৭৫টা স্ক্রিনে ব্যবহার হয়, আর রানটাইমে মোড বদলানো যায়। ফোনে পরীক্ষা করে দেখেছি।
- **Brand identity স্পষ্ট:** বেগুনি gradient, কার্ড-ভিত্তিক লেআউট।
- **কিছু flow গোছানো:** Send Money-তে "Step 1 of 3" আছে, balance লুকানোর চোখ-আইকন আছে, Scan QR-এর জন্য নিচে মাঝখানে বোতাম আছে।
- ১৬৭টা স্ক্রিন বানানো আছে। মানে কাজ শূন্য থেকে না, বিদ্যমান স্ক্রিন উন্নত করার।

### মূল সমস্যা — সংখ্যায়

| মাপ | ফল | মানে কী |
|---|---|---|
| স্ক্রিনে সরাসরি লেখা hex রং | **৩৭৮টা (২১৪টা আলাদা রং)** | Token থাকা সত্ত্বেও স্ক্রিনগুলো নিজের মতো রং বসিয়েছে |
| `rgba()` লেখা | **১,০০১টা** | স্বচ্ছতা/ছায়া প্রতিটা জায়গায় আলাদা করে হাতে বসানো |
| `fontSize` সংখ্যা | **১,৮৬২টা, ২৩ রকম সাইজ** | কোনো typography scale নেই (৮ থেকে ৪০, প্রায় সব সংখ্যা ব্যবহৃত) |
| `borderRadius` মান | **৫১ রকম** | Token-এ আছে ৫টা, স্ক্রিনে ব্যবহৃত ৫১টা |
| Accessibility label | **পুরো অ্যাপে ১টা** | Screen reader ব্যবহারকারীর জন্য অ্যাপ প্রায় অচল |
| অনুবাদযোগ্য লেখা (`t()`) | **২৬টা** | বিপরীতে ~৬৯৩টা ইংরেজি লেখা সরাসরি কোডে। "Global" অ্যাপের জন্য এটা বড় বাধা |
| টাকা দেখানো `toFixed(2)` দিয়ে | **৩০ জায়গায়** | ফোনে দেখা গেছে **`$12000.00`**, হাজারের কমা নেই। JPY (০ দশমিক), BHD (৩ দশমিক) ভুল দেখাবে |
| Animation আছে এমন ফাইল | **৭টা** | অ্যাপ স্থির লাগে, "প্রাণ" নেই |
| দুটো আলাদা design system | `components/ui` এবং `onboard/nzen/theme` | Onboarding-এর নিজস্ব রং, spacing, typography |
| Android-এ ব্র্যান্ড ফন্ট বন্ধ | `AlbertSans` বাদ দিয়ে system `sans-serif` | "Clipping" সমস্যার কারণে বাদ। ফলে iOS আর Android দেখতে আলাদা |

### ফোনে যা চোখে পড়ল

**Home (Dashboard)**
- ব্যালেন্স **`$12000.00`**: হাজারের কমা নেই, আর সংখ্যার অঙ্কগুলো সমান চওড়া (tabular) না।
- নিচের menu-তে সক্রিয় "Home" ট্যাবের পটভূমি **সবুজ**। বাকি পুরো অ্যাপ বেগুনি, তাই এটা brand-এর সাথে মেলে না।
- Other Services-এর ১২টা আইকনের border রং অসমান। কয়েকটা (Bank Transfer, Remittance, Savings) বাকিগুলোর চেয়ে ফিকে, বিশেষ করে dark mode-এ।
- "Send money inst…" banner নিচের menu-র পেছনে কাটা পড়েছে। Scan QR বোতাম content ঢেকে দেয়।

**Send Money**
- স্ক্রিনে ঢোকার সাথে সাথেই **Contacts permission চেয়ে বসে**, কেন লাগবে তা না বুঝিয়ে। ব্যবহারকারী আতঙ্কিত হয়ে "Don't allow" চাপে, আর পরে feature কাজ করে না।

**Transaction History**
- উপরে "Search & Filters" কার্ড প্রায় অর্ধেক স্ক্রিন নিয়েছে। আসল লেনদেনের তালিকা স্ক্রিনের নিচে চলে গেছে, মানে content-এর আগে control।
- দুই সারিতে "All" chip আছে, কিন্তু কোন সারি কীসের জন্য তার কোনো লেবেল নেই।
- শিরোনামের বামে অকারণ ফাঁকা জায়গা।
- "History Overview **$0.00**" কিন্তু "**2 transactions**"। সংখ্যা পরস্পরবিরোধী (demo data, তবে ডিজাইনে এই অবস্থা সামলানো নেই)।

**Onboarding / Login**
- Onboarding dark থিমে, কিন্তু Home light থিমে খোলে। প্রথম অভিজ্ঞতায় দুটো আলাদা অ্যাপের মতো লাগে।
- Login ফর্মের উপরের hero অংশে ৬টা badge ("Banking-grade security", "PCI-ready"…)। আস্থা তৈরির চেষ্টা ভালো, কিন্তু একসাথে এতগুলো ভিড় তৈরি করে।

---

## ২. মূল নীতি — কোন দিকে যাব

| নীতি | ব্যাখ্যা |
|---|---|
| **১. টাকা সবার আগে, স্পষ্ট** | ব্যালেন্স, amount, fee: বড়, সমান-চওড়া অঙ্ক, সঠিক locale format। কখনো দ্বিধা থাকবে না টাকা কোথায় যাচ্ছে |
| **২. আস্থা ডিজাইন করা** | নিশ্চিতকরণ screen, পরিষ্কার fee, receipt, নিরাপত্তা বার্তা ঠিক সময়ে (ভিড় করে নয়) |
| **৩. এক স্ক্রিন, এক কাজ** | প্রতিটা স্ক্রিনের একটা প্রধান বোতাম। Content আগে, control পরে |
| **৪. সবার জন্য** | Screen reader, বড় ফন্ট, রং-কানা ব্যবহারকারী, কম দামি ফোন, ধীর নেট |
| **৫. Global থেকেই শুরু** | অনুবাদ, RTL (আরবি), প্রতিটা মুদ্রা আর দেশের সংখ্যা/তারিখ format |
| **৬. দ্রুত আর প্রাণবন্ত** | Skeleton loading, অর্থপূর্ণ animation, haptic। অপেক্ষা যেন "আটকে গেছে" মনে না হয় |
| **৭. একটা system, হাতে বসানো মান না** | রং, সাইজ, ফাঁক সব token থেকে। নতুন screen বানানো মানে component জোড়া দেওয়া |

---

## ৩. সবচেয়ে গুরুত্বপূর্ণ কৌশলগত সিদ্ধান্ত

> **আগে ভিত্তি (design system), তারপর স্ক্রিন।**

২০৯টা স্ক্রিন ফাইলে ২১৪ রকম রং আর ২৩ রকম font size ছড়িয়ে আছে। এখন সরাসরি স্ক্রিন সুন্দর করতে গেলে:

- প্রতিটা স্ক্রিন আলাদাভাবে ঠিক করতে হবে (~১৬০ বার)
- পরে brand রং বা ফন্ট বদলাতে চাইলে আবার ১৬০ জায়গায় হাত দিতে হবে
- ৬ মাস পর আবার অসামঞ্জস্য ফিরে আসবে

উল্টো দিকে, আগে ~২৫টা শক্ত **component** বানালে স্ক্রিন redesign মূলত সেগুলো জোড়া দেওয়ার কাজ হয়ে যায়। Brand বদলালে একটা ফাইল বদলালেই পুরো অ্যাপ বদলে যায়।

**সাথে একটা সংযোগ:** এখন ১৩৪টা স্ক্রিন backend-এর কাঁচা ডাটা (`source_total_debit`, `status_text`…) সরাসরি পড়ে। স্ক্রিন redesign করার সময়ই প্রতিটা feature-এ একটা ছোট **view-model / mapping স্তর** বসাব। এতে backend পুনর্গঠনের (`BACKEND-REBUILD-DECISION.md`) সময় UI আর ভাঙবে না। একই কাজে দুটো লাভ।

---

## ৪. ধাপভিত্তিক পরিকল্পনা

### ধাপ ০ — Design direction ঠিক করা · ২–৩ দিন

কোড লেখার আগে দিক ঠিক করা, নইলে বারবার বদলাতে হবে।

- পছন্দের রেফারেন্স অ্যাপ বাছাই (যেমন Revolut, Wise, Monzo, Nubank, bKash)। কী ভালো লাগে, কী লাগে না।
- Brand সিদ্ধান্ত: বর্তমান বেগুনি রাখা, নাকি পরিমার্জন।
- ফন্ট বাছাই (নিচে ধাপ ১ দেখুন)।
- **মূল ৫টা স্ক্রিনের mockup** (Home, Send Money, Transaction Details, Card, Onboarding), light আর dark দুটোতেই। অনুমোদনের পর বাকি সব এই ভাষায় হবে।

> Mockup-এর জন্য দুটো উপায়: (ক) Figma-তে ডিজাইনার দিয়ে, অথবা (খ) আমি একটা **design canvas** বানাতে পারি, যেখানে আপনি ব্রাউজারে দেখে হাতে এডিট করতে পারবেন। অথবা সরাসরি কোডে বানিয়ে ফোনে দেখতে পারি (demo mode + live reload আছে)।

### ধাপ ১ — Design system v2 (token) · ১ সপ্তাহ

| Token | এখন | নতুন |
|---|---|---|
| **রং** | ২৩টা নাম, স্ক্রিনে ২১৪টা হাতে লেখা | **Semantic token**: `bg.canvas`, `bg.surface`, `text.primary/secondary`, `action.primary`, `feedback.success/warning/danger`, `money.positive/negative`। প্রতিটা light/dark জোড়া **WCAG AA contrast** পরীক্ষা করা |
| **Typography** | ২৩ রকম সাইজ, Android-এ ব্র্যান্ড ফন্ট বন্ধ | **৮ ধাপের scale** (Display, Title L/M/S, Body L/M, Label, Caption) + আলাদা **টাকার ধরন** (tabular numerals)। Android clipping আসলে `includeFontPadding` / `lineHeight`-এর সমস্যা, ঠিক করে ফন্ট ফেরাব |
| **ফন্ট** | Albert Sans (Android-এ বাদ) | বিকল্প: Inter / Plus Jakarta Sans / Manrope। শর্ত: বাংলা, আরবি আর tabular অঙ্ক সমর্থন, অথবা ভালো fallback |
| **Spacing** | টোকেন আছে, স্ক্রিনে ৩৬৯টা হাতে লেখা | ৪-পয়েন্ট grid, স্ক্রিনে কোনো সংখ্যা সরাসরি নয় |
| **Radius** | ৫১ রকম | ৫টা: `sm 8 · md 12 · lg 16 · xl 24 · full` |
| **Elevation** | ২টা shadow | ৪ স্তর, dark mode-এ shadow-এর বদলে surface-রং দিয়ে গভীরতা |
| **Motion** | নেই | সময়কাল (100/200/300ms), easing curve, spring config |
| **Touch target** | অসমান | সর্বনিম্ন **৪৮dp** |

সাথে: `onboard/nzen`-এর দ্বিতীয় design system মুছে এক system-এ আনা, আর থিম সঠিকভাবে সিস্টেম সেটিং অনুসরণ করা (Onboarding dark, Home light অসামঞ্জস্য দূর)।

### ধাপ ২ — Component library · ১.৫–২ সপ্তাহ

প্রায় ২৫টা component, প্রতিটায় light/dark, loading, disabled, error অবস্থা, আর accessibility label থাকবে।

| শ্রেণি | Component |
|---|---|
| ভিত্তি | `Text` (variant ধরে), `Icon`, `Divider`, `Spacer` |
| কাজ | `Button` (primary/secondary/ghost/destructive), `IconButton`, `FAB` |
| ইনপুট | `TextField`, **`AmountInput`** (মুদ্রা-সচেতন), **`PinPad`**, `OtpInput`, `SearchBar`, `Select`/`BottomSheetPicker`, `Toggle` |
| টাকা | **`MoneyText`** (locale + মুদ্রা + tabular), **`BalanceCard`**, **`TransactionRow`**, **`FeeBreakdown`**, `CurrencyChip` |
| কাঠামো | `Screen`, `Header`, `Card`, `ListItem`, `Section`, `BottomSheet` |
| প্রতিক্রিয়া | **`Skeleton`**, `EmptyState`, `ErrorState`, `Toast`, `StatusBadge`, **`SuccessScreen`** (animation সহ) |
| অনুমতি | **`PermissionPrimer`** (কেন লাগবে বুঝিয়ে তারপর সিস্টেম dialog) |

**Component gallery স্ক্রিন:** demo mode-এ একটা লুকানো স্ক্রিন, যেখানে সব component সব অবস্থায় একসাথে দেখা যাবে। ডিজাইন রিভিউ হবে ফোনেই।

### ধাপ ৩ — মূল flow redesign · ৩–৪ সপ্তাহ

ব্যবহারকারী সবচেয়ে বেশি যেখানে যায়, সেখান থেকে শুরু। প্রথম ~২০টা স্ক্রিনে অ্যাপ ব্যবহারের প্রায় ৮০% সময় কাটে।

| অগ্রাধিকার | Flow | নির্দিষ্ট উন্নতি |
|---|---|---|
| **১** | **Home** | Balance-এ locale format আর tabular অঙ্ক; সবুজ active pill বাদ দিয়ে brand রং; banner কাটা পড়া ঠিক; service grid-এ সমান আইকন; সাম্প্রতিক লেনদেন সরাসরি Home-এ |
| **২** | **Send Money** | Contacts permission-এর আগে **primer**; recipient → amount → review → PIN → success: প্রতিটা ধাপ পরিষ্কার; fee আর মোট কাটা টাকা আগেই দেখানো |
| **৩** | **Transaction History + Details** | তালিকা আগে, filter একটা বোতামের পেছনে **bottom sheet**-এ; তারিখ ধরে grouping; receipt শেয়ার |
| **৪** | **Add Money** | পদ্ধতি বাছাই স্পষ্ট; প্রক্রিয়াধীন অবস্থা (pending) ভালোভাবে দেখানো |
| **৫** | **Onboarding + Login + Register** | এক থিম; badge কমানো; KYC ধাপে অগ্রগতি দেখানো |
| **৬** | **Cards** | কার্ড ঘোরানো animation, freeze/unfreeze সহজ, নম্বর দেখাতে biometric |
| **৭** | **Profile / Settings / Security** | ভাষা, মুদ্রা, থিম এক জায়গায়; নিরাপত্তা সেটিং গোছানো |
| পরে | বাকি service (Airtime, Bill Pay, Loan, Savings, Investment…) | একই component দিয়ে, দ্রুত |

### ধাপ ৪ — Global প্রস্তুতি · ২ সপ্তাহ

| কাজ | বিস্তারিত |
|---|---|
| **অনুবাদ (i18n)** | ~৬৯৩টা লেখা বের করে key-তে আনা। শুরুতে **ইংরেজি + বাংলা**, কাঠামো এমন যাতে যেকোনো ভাষা যোগ করা যায় |
| **RTL** | আরবি/উর্দুর জন্য লেআউট উল্টানো (`marginLeft` → `marginStart` ইত্যাদি) |
| **সংখ্যা ও মুদ্রা** | `toFixed(2)`-এর ৩০ জায়গা সরিয়ে `Intl.NumberFormat`। প্রতিটা মুদ্রার সঠিক দশমিক (JPY ০, BHD ৩) |
| **তারিখ ও সময়** | Locale অনুযায়ী, আপেক্ষিক ("২ ঘণ্টা আগে") |
| **Accessibility** | পুরো অ্যাপে label (এখন ১টা); বড় ফন্ট সেটিংয়ে লেআউট না ভাঙা; রং ছাড়াও আইকন/লেখা দিয়ে অবস্থা বোঝানো |
| **কম দামি ফোন আর ধীর নেট** | Offline অবস্থা, retry, হালকা ছবি |

### ধাপ ৫ — Motion ও প্রাণ · ১ সপ্তাহ

- `react-native-reanimated` দিয়ে মসৃণ transition (এখন ৭টা ফাইলে সাধারণ animation)
- **Haptic**: টাকা পাঠানো সফল হলে, PIN ভুল হলে
- **Skeleton loading**: spinner-এর বদলে কাঠামোর আকার
- সফল লেনদেনে ছোট উদযাপনমূলক animation
- লম্বা তালিকায় `FlashList` (দ্রুত scroll)

### ধাপ ৬ — মান নিশ্চিতকরণ · চলমান

- প্রতিটা স্ক্রিনের **light/dark screenshot** তুলনা (demo mode-এ স্বয়ংক্রিয়)
- **Design QA checklist**: token ব্যবহার, contrast, touch target, label, অনুবাদ, RTL
- Lint নিয়ম: স্ক্রিনে সরাসরি hex রং আর `fontSize` সংখ্যা নিষেধ (কোডেই পাহারা), যাতে আবার অগোছালো না হয়

---

## ৫. সময়রেখা

| ধাপ | কাজ | সময় |
|---|---|---|
| ০ | Design direction + ৫টা mockup | ২–৩ দিন |
| ১ | Design system v2 | ১ সপ্তাহ |
| ২ | Component library + gallery | ১.৫–২ সপ্তাহ |
| ৩ | মূল ৭টা flow | ৩–৪ সপ্তাহ |
| ৪ | Global (i18n, RTL, মুদ্রা, a11y) | ২ সপ্তাহ |
| ৫ | Motion ও polish | ১ সপ্তাহ |
| ৬ | QA | চলমান |
| | **মোট** | **~৯–১১ সপ্তাহ** |

ধাপ ৩ আর ৪ আংশিক একসাথে চলতে পারে (নতুন component-এ শুরু থেকেই অনুবাদ key ব্যবহার)।

**প্রতিটা ধাপের পর ফোনে দেখে অনুমোদন**, তারপর পরের ধাপ। Demo mode আর live reload থাকায় এটা দ্রুত।

---

## ৬. আপনার কাছ থেকে যা জানা দরকার

| # | প্রশ্ন | আমার পরামর্শ |
|---|---|---|
| **১** | **Brand রং**: বর্তমান বেগুনি রাখব, নাকি পরিমার্জন? | বেগুনি রাখা, কিন্তু একটা নির্দিষ্ট primary আর semantic palette-এ গোছানো |
| **২** | **রেফারেন্স অ্যাপ**: কোন ২–৩টা অ্যাপের ডিজাইন ভালো লাগে? | Revolut (শক্তি), Wise (স্পষ্টতা), Monzo (বন্ধুত্বপূর্ণ) |
| **৩** | **Mockup কোথায়**: Figma (ডিজাইনার আছে?), আমার design canvas, নাকি সরাসরি কোডে? | ধাপ ০-এ ৫টা স্ক্রিন canvas-এ, তারপর সরাসরি কোডে |
| **৪** | **ভাষা**: শুরুতে কোন কোন ভাষা? আরবি (RTL) লাগবে? | ইংরেজি + বাংলা, RTL-এর কাঠামো তৈরি রাখা |
| **৫** | **ডিফল্ট থিম**: light, dark, নাকি ফোনের সেটিং অনুযায়ী? | ফোনের সেটিং অনুযায়ী |
| **৬** | **শুরু কোথা থেকে**: পুরো ধাপ ০ থেকে, নাকি আগে দ্রুত কিছু দৃশ্যমান উন্নতি? | ধাপ ০ + ১ আগে। দ্রুত জয় চাইলে Home-এর ৩টা ছোট ফিক্স (টাকার format, সবুজ pill, কাটা banner) আজই করা যায় |
