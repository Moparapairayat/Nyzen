# ইউজার অ্যাপ (Frontend) — পূর্ণাঙ্গ Audit রিপোর্ট

**তারিখ:** ২০২৬-০৯-২৫ · **পরিধি:** `apps/user` + `packages/mobile-shared` (অ্যাপের সব স্ক্রিন, UI আর API স্তর)
**অবস্থা:** শুধু audit করা হয়েছে, কোনো কোড বদলানো হয়নি।
**নোট:** অ্যাপ এখন demo mode-এ চলে, তাই ভুয়া ব্যাংক অ্যাকাউন্ট আর backend-এর নিরাপত্তার বিষয়গুলো এই রিপোর্টে নেই।

---

## ১. কীভাবে পরীক্ষা করা হয়েছে

| পদ্ধতি | ফল |
|---|---|
| TypeScript typecheck (shared package + user app) | ✅ **০টা error** |
| React Hooks-এর নিয়ম (ESLint `rules-of-hooks`) | ✅ **০টা লঙ্ঘন**, অর্থাৎ hook-এর কারণে crash-এর ঝুঁকি নেই |
| Navigation যাচাই: কোডে যত স্ক্রিনের নাম আছে, সবগুলো registered কিনা | ✅ **কোনো ভাঙা route নেই** |
| **অ্যাপ চালিয়ে পরীক্ষা:** demo mode-এ web-এ চালিয়ে, login করে, **১৭১টা স্ক্রিনের প্রতিটা** খুলে error ধরা | ✅ **একটা স্ক্রিনও crash করেনি** (params ছাড়া খুললেও না) |
| End-to-end পরীক্ষা: টাকা পাঠিয়ে Home আর History আপডেট হয় কিনা | ❌ **হয় না** (নিচে ১ নম্বর সমস্যা) |
| কোড পড়ে বিশ্লেষণ: auth, session, API client, cache, টাকার flow, নিরাপত্তা | নিচে বিস্তারিত |

**সারসংক্ষেপ:** অ্যাপের কাঠামো মজবুত। crash, compile error বা ভাঙা navigation নেই। আসল সমস্যাগুলো **data সতেজ রাখা (cache)**, **দুবার টাকা কাটার ঝুঁকি**, **multi-currency হিসাব** আর **কিছু নিরাপত্তা ও UX ফাঁক**-এ।

---

## সংশোধনের অবস্থা (২০২৬-০৯-২৫)

চারটা 🔴 সমস্যা ঠিক করা হয়েছে। প্রতিটা demo mode-এ অ্যাপ চালিয়ে যাচাই করা হয়েছে:

| # | কী করা হলো | যাচাইয়ের ফল |
|---|---|---|
| 1 | কেন্দ্রীয় `refreshMoneyData()` (`services/ui/queryClient.ts`): Processing স্ক্রিন আর বাকি ৭টা সরাসরি flow (Add Money, Convert, Payment Link, Request Money, Rewards, কার্ডে টাকা ভরা/তোলা, নতুন কার্ড) টাকা নড়ার পর এটা ডাকে। `refetchOnMount: true` | $77 পাঠানোর পর Home $12,000 → **$11,923**, History-তে $77 এসেছে |
| 2 | `signOut`-এ `queryClient.clear()`। login-এর পরের KYC রিফ্রেশ দেরিতে ফিরলে logout হওয়া ব্যবহারকারীকে আর আবার সাইন-ইন করায় না | Logout-এর আগে cache-এ ৮টা query, পরে **০** |
| 3 | `services/ui/idempotency.ts`: key-এর সাথে request body-র hash জোড়া হয় (দুই request পথেই)। ৯টা বাকি জায়গায় key যোগ: Loan (২), কার্ডে টাকা ভরা/তোলা, কার্ডের limit, নতুন কার্ড, Payment Link, Investment (৩) | একই body → একই key; PIN বা amount বদলালে → নতুন key |
| 4 | `ErrorBoundary`: প্রতিটা স্ক্রিনে আলাদা (`screenLayout`, "Try again" / "Go back") আর অ্যাপের বাইরের স্তরে একটা | ইচ্ছাকৃত error-এ শুধু সেই স্ক্রিনে fallback; "Go back" চাপলে Home-এ ফেরে |

১৭১টা স্ক্রিন আবার crawl করা হয়েছে: কোনো নতুন সমস্যা নেই। TypeScript typecheck পাস।

**সংশোধনের সময় পাওয়া নতুন bug (৩ নম্বরের সাথে ঠিক হয়েছে):** backend idempotency key-এর সাথে request body-র hash (PIN সহ) রাখে। আগের নিয়মে একটা স্ক্রিনে একটাই key থাকত, তাই কেউ **একবার ভুল PIN দিলে, সঠিক PIN দিয়ে আবার চেষ্টা করলেও "different request payload" error আসত।** সেই স্ক্রিন থেকে আর লেনদেন করা যেত না। এখন key body-র সাথে বাঁধা, তাই সব ১৫টা flow-তে এটা ঠিক হয়ে গেছে।

**এখনো বাকি:** crash reporting (যেমন Sentry) যোগ করা হয়নি। Error Boundary এখন শুধু ব্যবহারকারীকে বের হওয়ার পথ দেখায়, error কোথাও পাঠায় না।

---

## ২. সমস্যার তালিকা (গুরুত্ব অনুযায়ী)

| # | গুরুত্ব | সমস্যা | যাচাই |
|---|---|---|---|
| 1 | ✅ ঠিক করা হয়েছে | টাকা পাঠানোর পর Home-এ পুরনো ব্যালেন্স, History-তে নতুন লেনদেন নেই | ✅ অ্যাপ চালিয়ে প্রমাণিত |
| 2 | ✅ ঠিক করা হয়েছে | Logout-এর পর আগের ইউজারের data cache-এ থেকে যায় | কোড পড়ে |
| 3 | ✅ ঠিক করা হয়েছে | কয়েকটা লেনদেনে idempotency key নেই, তাই দুবার টাকা কাটতে পারে | কোড পড়ে |
| 4 | ✅ ঠিক করা হয়েছে | পুরো অ্যাপে কোনো Error Boundary নেই | কোড পড়ে |
| 5 | 🟠 মাঝারি | Airtime-এ ভুল মুদ্রার ব্যালেন্স দিয়ে "টাকা কম আছে" হিসাব | কোড পড়ে |
| 6 | 🟠 মাঝারি | Bank Transfer-এ amount ঘরে "1,000" লিখলে বোতাম চালু থাকে, কিন্তু amount ভুল যায় | কোড পড়ে |
| 7 | 🟠 মাঝারি | একবার Logout করলে আঙুলের ছাপ দিয়ে login আর কাজ করে না | কোড পড়ে |
| 8 | 🟠 মাঝারি | ইন্টারনেট না থাকলে কোনো বার্তা দেখায় না (`NoInternetScreen` কখনো খোলে না) | কোড পড়ে |
| 9 | 🟠 মাঝারি | ভিন্ন ID-র data লোড হওয়ার সময় আগের data দেখায় (`placeholderData`) | কোড পড়ে |
| 10 | 🟠 মাঝারি | অ্যাপ background থেকে ফিরলে কোনো lock নেই, screenshot-ও আটকানো নেই | কোড পড়ে |
| 11 | 🟠 মাঝারি | বাংলা ভাষা বাছাই করলেও প্রায় কিছুই অনুবাদ হয় না | কোড পড়ে |
| 12 | 🟡 নিম্ন | Login-এ OTP আর PIN ধাপ নেই; স্ক্রিন আছে কিন্তু ব্যবহার হয় না | কোড পড়ে |
| 13 | 🟡 নিম্ন | KYC gating অসামঞ্জস্যপূর্ণ | কোড পড়ে |
| 14 | 🟡 নিম্ন | Processing চলাকালীন iOS-এ swipe করে পেছনে যাওয়া যায় | কোড পড়ে |
| 15 | 🟡 নিম্ন | Session-এ পুরো user object রাখা হয়; বড় হলে ফোনে সেভ ব্যর্থ হতে পারে | মাপা হয়েছে |
| 16 | 🟡 নিম্ন | Auth context-এ পুরনো `session` ধরে রাখা (stale closure) | ESLint |
| 17 | 🟡 নিম্ন | অব্যবহৃত (dead) কোড আর ফাইল | কোড পড়ে |
| 18 | 🟡 নিম্ন | Web demo-তে BackHandler error, আর nested button সতর্কতা | অ্যাপ চালিয়ে |
| 19 | 🟡 নিম্ন | Design system, accessibility আর RTL ঋণ | মাপা হয়েছে |

---

## ৩. বিস্তারিত

### 🔴 ১. টাকা পাঠানোর পর Home আর History পুরনো থাকে

**অ্যাপ চালিয়ে প্রমাণ:**

```
Home-এ ব্যালেন্স আগে:                    $12,000.00
$77 পাঠানো হলো → server বলছে new_balance: 11923
সরাসরি API থেকে ব্যালেন্স:              11923   ✅
Home-এ দেখাচ্ছে (৪০ সেকেন্ড পরেও):       $12,000.00   ❌
History খুললে $77-এর লেনদেন:              নেই   ❌ (API-তে আছে)
```

**কারণ:**
- `services/ui/queryClient.ts`-এ `refetchOnMount: false` দেওয়া আছে। তাই cache-এ data থাকলে স্ক্রিন আবার খুললেও নতুন করে আনে না, data যত পুরনোই হোক।
- Home-এ স্ক্রিনে ফেরার সময় (focus হলে) refetch করার ব্যবস্থা নেই (`HomeScreen.tsx:166-201`)।
- সফল লেনদেনের পর **এই স্ক্রিনগুলো কোনো cache invalidate করে না:** Send Money, Bank Transfer, Payment (QR), Loan, Savings, Investment, Education Fee, Micro-finance, Gift success, Donation success।
- Home ব্যালেন্স নেয় `walletSummaryData`-র পুরনো মান থেকে (`HomeScreen.tsx:234`)। তাই `updateSession`-এ নতুন ব্যালেন্স লেখা হলেও তা দেখা যায় না।

**প্রভাব:** ব্যবহারকারী টাকা পাঠিয়ে ভাববে টাকা কাটেনি, আবার পাঠাবে। একটা wallet অ্যাপের জন্য এটাই সবচেয়ে বড় আস্থার সমস্যা।

**সমাধান:** প্রতিটা লেনদেন সফল হলে একটা কেন্দ্রীয় `refreshWalletData(queryClient)` ডাকা (wallet-summary, dashboard, transactions, history key)। আর Home-এ `useFocusEffect` দিয়ে refetch করা।

---

### 🔴 ২. Logout-এর পর আগের ইউজারের data থেকে যায়

- `AuthProvider.signOut()` React Query-র cache খালি করে না। পুরো কোডে `queryClient.clear()` কোথাও নেই।
- ১৭৫টা `queryKey`-এর মধ্যে **১৬৬টায় user ID নেই** (শুধু Home-এর keyগুলোতে আছে)।
- `gcTime` ৫ মিনিট আর `refetchOnMount: false`।

**ফল:** একই ফোনে ব্যবহারকারী A logout করলো, ব্যবহারকারী B ৫ মিনিটের মধ্যে login করলো। B তখন History, Cards, Statement, Profile ইত্যাদিতে **A-এর লেনদেন আর তথ্য দেখতে পারে।** এটা গোপনীয়তার গুরুতর ত্রুটি।

**সমাধান:** `signOut`-এ `queryClient.clear()` ডাকা (এক লাইনের কাজ)। সাথে ১ নম্বর সমাধান।

---

### 🔴 ৩. দুবার টাকা কাটার ঝুঁকি (idempotency key নেই)

বেশিরভাগ flow ঠিক আছে: Send Money, Bill Pay, Airtime, Remittance, MFS ইত্যাদিতে key একবার `useRef`-এ তৈরি হয়, তাই retry নিরাপদ। কিন্তু এগুলোতে নেই:

| জায়গা | সমস্যা |
|---|---|
| `CardMoveMoneyScreen.tsx:58-59` | কার্ডে টাকা ভরা/তোলা। API key নিতে পারে, কিন্তু পাঠানো হয় না |
| `VirtualCardReviewScreen.tsx:72` | নতুন কার্ড তৈরি (issue fee + prefund কাটে)। key নেই |
| `LoanRepaymentScreen.tsx:172, 220` | Loan নেওয়া ও পরিশোধ। API key নেয়, পাঠানো হয় না |
| `PayLinkScreen.tsx:67` | Payment link-এ টাকা দেওয়া। key নেই |
| `services/ui/user.ts:1710, 1730` | Investment। key না দিলে প্রতি কলে **নতুন** key তৈরি হয়, ফলে retry-তে কোনো সুরক্ষা থাকে না |

**প্রভাব:** ধীর নেটে timeout (১৫ সেকেন্ড) হলো, অথচ server-এ লেনদেন হয়ে গেছে। ব্যবহারকারী আবার চাপলে **দুবার টাকা কাটবে।**

**সমাধান:** অন্য স্ক্রিনের মতোই প্রতিটা review স্ক্রিনে `useRef` দিয়ে একটা key রেখে পাঠানো।

---

### 🔴 ৪. কোনো Error Boundary নেই

পুরো অ্যাপে `ErrorBoundary` বা `componentDidCatch` নেই। release build-এ কোনো একটা স্ক্রিনে render error হলে **পুরো অ্যাপ সাদা হয়ে যাবে বা বন্ধ হয়ে যাবে।** ব্যবহারকারীকে "আবার চেষ্টা করুন" দেখানোর কোনো উপায় নেই। crawl-এ কোনো crash পাওয়া যায়নি ঠিকই, কিন্তু আসল backend-এর অপ্রত্যাশিত data-তে crash হতেই পারে।

**সমাধান:** Root আর প্রতিটা স্ক্রিনের চারপাশে একটা ErrorBoundary বসানো, যেটা "কিছু ভুল হয়েছে, Home-এ ফিরুন" দেখাবে। সাথে Sentry-র মতো crash reporting যোগ করা।

---

### 🟠 ৫. Airtime-এ ভুল মুদ্রার ব্যালেন্স দিয়ে হিসাব

`AirtimeReviewScreen.tsx:39`:
```ts
const available = Number(session?.user?.balance ?? 0);   // একটাই সংখ্যা, মুদ্রা জানা নেই
const shortOf = amount > 0 && available + 0.00001 < amount;   // amount আছে walletCurrency-তে
```
`session.user.balance` একটা মাত্র সংখ্যা। আবার যেকোনো লেনদেনের পর যে মুদ্রায় লেনদেন হলো, সেই মুদ্রার `new_balance` এখানে লেখা হয়ে যায় (যেমন `SendMoneyReviewScreen.tsx:229`, `LoanRepaymentScreen.tsx:181`)।

**ফল:** কারো BDT ৯৮,৪০০ আছে, কিন্তু session balance-এ আছে ১২,০০০ (USD)। তিনি ৳২০,০০০ recharge করতে গেলে ভুলভাবে **"টাকা কম আছে"** দেখাবে। উল্টো ক্ষেত্রে টাকা না থাকলেও অনুমতি দেবে।

**সমাধান:** যে মুদ্রায় লেনদেন হচ্ছে, সেই মুদ্রার ব্যালেন্স wallet-summary থেকে নেওয়া। `session.user.balance`-এর ওপর নির্ভরতা পুরোপুরি সরানো।

---

### 🟠 ৬. Bank Transfer-এ amount যাচাই দুর্বল

`BankTransferDetailsScreen.tsx:178-184`-এ সাধারণ `TextInput` আছে, কোনো পরিষ্কারকরণ নেই (অন্য স্ক্রিনে `AmountKeypad` আছে)। বোতাম চালু-বন্ধের শর্ত (`:236`):
```ts
disabled={... || !amount || Number(amount) <= 0}
```
"1,000" বা "1.2.3" লিখলে `Number(...)` হয় `NaN`, আর `NaN <= 0` হয় `false`। ফলে **বোতাম চালু থাকে।** পরের স্ক্রিনে `amount: Number(amount)` মানে `NaN` যায়, যা JSON-এ হয়ে যায় `null`। এছাড়া min/max শুধু লেখা হিসেবে দেখানো হয়, যাচাই করা হয় না।

**সমাধান:** এখানেও `AmountKeypad`/`applyAmountKey` ব্যবহার করা, অথবা ইনপুট পরিষ্কার করে min/max যাচাই করা।

---

### 🟠 ৭. Logout-এর পর আঙুলের ছাপে login কাজ করে না

`signOut()` → `biometricStore.clearSession()` চালায়, ফলে সংরক্ষিত session মুছে যায়। এরপর Login স্ক্রিনে আঙুলের ছাপের বোতাম চাপলে (`LoginScreen.tsx:108`) দেখায় **"Fingerprint login is not turned on yet"**, যদিও ব্যবহারকারী Settings-এ এটা চালু করেছিলেন।

অর্থাৎ এই ফিচার শুধু token-এর মেয়াদ শেষ হলে কাজ করে, স্বাভাবিক logout-এর পরে করে না। বার্তাটাও বিভ্রান্তিকর।

**সমাধান:** Logout-এ biometric-এর জন্য refresh token রেখে দেওয়া, অথবা বার্তা বদলে "একবার password দিয়ে login করুন" লেখা।

---

### 🟠 ৮. ইন্টারনেট না থাকার অবস্থা সামলানো হয় না

- `NoInternetScreen` register করা আছে, কিন্তু **কোথাও থেকে সেখানে যাওয়া হয় না।**
- `NetInfo` বা সংযোগ পরীক্ষা নেই।
- Web-এ network error-এর বার্তা "Failed to fetch"। `client.ts` শুধু `/network request failed/` ধরে, তাই কাঁচা ইংরেজি error দেখায়।

**সমাধান:** `@react-native-community/netinfo` দিয়ে উপরে একটা "No internet" ব্যানার দেখানো, আর React Query-র `onlineManager`-এর সাথে যুক্ত করা।

---

### 🟠 ৯. ভুল data ক্ষণিকের জন্য দেখানো (`placeholderData`)

`queryClient.ts`-এ সব query-র জন্য `placeholderData: (previousData) => previousData` দেওয়া আছে। ফলে query key বদলালেও নতুন data আসা পর্যন্ত **আগের key-র data** দেখায়। যেমন:
- লেনদেন ১-এর details থেকে লেনদেন ২-এ গেলে কিছুক্ষণ লেনদেন ১-এর তথ্য দেখায়
- USD থেকে EUR-এ গেলে কিছুক্ষণ USD-এর তালিকা দেখায়

টাকার অ্যাপে ভুল সংখ্যা এক সেকেন্ডের জন্য দেখানোও বিভ্রান্তিকর।

**সমাধান:** global থেকে এটা সরানো, শুধু list/pagination-এ রাখা।

---

### 🟠 ১০. অ্যাপ lock আর screenshot সুরক্ষা নেই

- অ্যাপ background-এ গিয়ে ফিরলে কোনো PIN বা আঙুলের ছাপ চায় না (`AppState` শুধু Notification Settings-এ ব্যবহৃত)। ফোন অন্য কারো হাতে গেলে সরাসরি wallet খোলা যায়।
- কোথাও `expo-screen-capture` নেই। PIN, কার্ড নম্বর আর CVV-এর স্ক্রিনে screenshot বা screen recording আটকানো হয় না। Android-এর recent apps preview-তেও ব্যালেন্স দেখা যায়।

(ভালো দিক: কার্ডের তথ্য দেখতে PIN লাগে, আর ৬০ সেকেন্ড পর তথ্য লুকিয়ে যায়।)

**সমাধান:** ধরা যাক ৫ মিনিট background-এ থাকার পর lock screen দেখানো, আর সংবেদনশীল স্ক্রিনে `preventScreenCaptureAsync` ব্যবহার করা।

---

### 🟠 ১১. ভাষা বাছাই কাজ করে না বললেই চলে

Language স্ক্রিনে English আর বাংলা দুটোই দেওয়া আছে, কিন্তু পুরো অ্যাপে মাত্র **১৪টা `t()` কল** আছে, আর `i18n.ts`-এ ~৮০টা অনুবাদ। বাংলা বাছাই করলে প্রায় সব লেখা ইংরেজিই থাকে। ব্যবহারকারী ভাববেন ফিচারটা নষ্ট।

**সমাধান:** অনুবাদ সম্পূর্ণ না হওয়া পর্যন্ত বাংলা বিকল্প লুকিয়ে রাখা, অথবা "Beta" লেখা।

---

### 🟡 ১২. Login-এ দ্বিতীয় ধাপের যাচাই নেই

`LoginScreen` সরাসরি `/auth/login` (email + password) ডাকে, আর সাথে সাথে `signIn(..., 'ready')` করে। `LoginEmailOtpScreen` আর `LoginSecurityPinScreen` AuthStack-এ register করা আছে, কিন্তু **কোথাও থেকে সেখানে যাওয়া হয় না।** মানে backend-এর `/auth/login/start → verify-email-otp → verify-pin` flow ব্যবহারই হয় না। একটা ব্যাংকিং অ্যাপে শুধু password দিয়ে login দুর্বল। আসল লঞ্চের আগে সিদ্ধান্ত নিতে হবে।

### 🟡 ১৩. KYC gating অসামঞ্জস্যপূর্ণ

- Password দিয়ে login করলে সবসময় `stage: 'ready'` হয়, তাই KYC স্ক্রিন আসে না।
- কিন্তু অ্যাপ বন্ধ করে আবার খুললে `inferAuthStage` (`kv !== 1`) KYC স্ক্রিন দেখায়।
- KYC স্ক্রিনে "Maybe later" / "Not now" চাপলে ঢুকতে দেয়।

একই ব্যবহারকারী কখনো KYC স্ক্রিন দেখেন, কখনো দেখেন না। নিয়মটা একটাই হওয়া উচিত।

### 🟡 ১৪. Processing চলাকালীন iOS-এ swipe back সম্ভব

`TransactionProcessingScreen` Android-এর back বোতাম আটকায়, কিন্তু iOS-এর swipe gesture (`gestureEnabled`) বন্ধ করে না। তাই request চলার মধ্যেই ব্যবহারকারী বের হয়ে যেতে পারেন, আর সফল হলেও success স্ক্রিন দেখবেন না। key থাকা flow-তে নিরাপদ, কিন্তু ৩ নম্বরের flow-গুলোতে ঝুঁকিপূর্ণ।

### 🟡 ১৫. Session-এ পুরো user object রাখা

SecureStore-এ session হিসেবে পুরো `user` object রাখা হয়। Demo-তে এটা **১৩,৪৫৪ bytes** (প্রোফাইল ছবি base64 হিসেবে)। expo-secure-store ২০৪৮ bytes-এর বেশি মান সেভ করতে ব্যর্থ হতে পারে বলে সতর্ক করে। ব্যর্থ হলে error চুপচাপ ধরা হয় (`secureStore.ts:56`), ফলে **পরের বার অ্যাপ খুললে ব্যবহারকারী logout অবস্থায় থাকবেন।** আসল backend-এ ছবি URL হিসেবে এলে আকার ছোট থাকবে, তবু শুধু token আর user id রাখাই নিরাপদ।

### 🟡 ১৬. Auth context-এ stale closure

`AuthProvider.tsx:228, 236`: `useMemo`-এর dependency-তে `signOut`, `updateSession` আর `updateStage` নেই, আর `updateSession`/`updateStage` পুরনো `session` ধরে রাখে। একই মুহূর্তে দুবার ডাকলে দ্বিতীয় কল প্রথমটার পরিবর্তন মুছে দিতে পারে। এছাড়া `signIn`-এর KYC refresh async চলে; এর মধ্যে logout করলে পরে আবার `signedIn` করে ফেলতে পারে। ESLint আরও ৩০টা এমন dependency সতর্কতা দিয়েছে; বেশিরভাগই শুধু অপ্রয়োজনীয় re-render ঘটায়।

### 🟡 ১৭. অব্যবহৃত কোড

| ফাইল/route | অবস্থা |
|---|---|
| `packages/mobile-shared/old-mock.tmp.ts` (২,৬৯৮ লাইন) | git-এ আছে; CI-এর scratch-ফাইল চেক এটা ধরে না |
| `LoginEmailOtpScreen`, `LoginSecurityPinScreen` | register করা, কিন্তু সেখানে যাওয়ার পথ নেই |
| `KycDocumentScreen`, `BankAccountOpeningScreen`, `DrawerScreen`, `NoInternetScreen` | route আছে, কিন্তু কোথাও থেকে যাওয়া হয় না |
| `screens/shared/payment/MyWebViewScreen.tsx` | `add-money/MyWebViewScreen.tsx`-এর পুরনো কপি |
| `services/locationCountry.ts`, `media/nyzenSplashBase64.ts` | কোথাও import হয় না |
| `apps/merchant` | এখনো `MerchantStack` import করে, যেটা নেই; অ্যাপ চালু হবে না |

### 🟡 ১৮. Web demo-র ছোট সমস্যা

(এগুলো শুধু web-এ ঘটে, ফোনে না। কিন্তু ক্লায়েন্টকে web-এ demo দেখালে console-এ লাল error দেখা যাবে।)
- ১১টা স্ক্রিনে `BackHandler is not supported on web` error (সব success স্ক্রিন আর Processing)
- `RequestMoneyScreen`: বোতামের ভেতরে বোতাম (nested Pressable)। ফোনে স্পর্শে দ্বন্দ্ব হতে পারে।
- কিছু জায়গায় কাঁচা JS error ব্যবহারকারীকে দেখানো হয় (যেমন "Cannot read properties of undefined")। `extractApiErrorMessage` শেষ বিকল্প হিসেবে `error.message` দেখিয়ে দেয়।

### 🟡 ১৯. Design system, accessibility আর RTL ঋণ (মাপা হয়েছে)

| মাপ | সংখ্যা |
|---|---|
| স্ক্রিনে সরাসরি লেখা hex রং | ৪২২ |
| `fontSize` সংখ্যা সরাসরি লেখা | ২,০৪৮ |
| `accessibilityLabel` | ২০৬ (বোতাম/Pressable আছে ৪৯৯টা) |
| `marginLeft/Right`, `left/right` (RTL-এ উল্টাবে না) | ১৮০ |
| `FlatList` | ১টা; বাকি ৪৫৯টা তালিকা `.map()` দিয়ে (লম্বা তালিকায় ধীর) |
| `any` | ~১,২১৫ (`noImplicitAny: false`) |
| `toFixed()` দিয়ে টাকা | ৩৫টা (যেমন `ConvertScreen.tsx:314`-এ কমা ছাড়া অঙ্ক) |

এগুলো `UI-UX-PLAN.md`-এর ধাপ ১–৪-এ আগেই পরিকল্পনা করা আছে।

---

## ৪. যেগুলো ভালো অবস্থায় আছে ✅

- Compile error নেই, hooks-এর নিয়মভঙ্গ নেই, ভাঙা navigation নেই
- ১৭১টা স্ক্রিনের সব params ছাড়াও crash না করে খোলে (defensive কোড ভালো)
- বেশিরভাগ টাকার flow-তে idempotency key সঠিকভাবে `useRef`-এ রাখা
- Session corrupt হলে অ্যাপ আটকে যায় না (`secureStore.ts`)
- Token global object-এ না রেখে module-এ রাখা (`sessionHolder.ts`)
- কার্ডের তথ্য দেখতে PIN লাগে, আর ৬০ সেকেন্ড পর তথ্য লুকিয়ে যায়
- PIN vault আসল PIN-কে আঙুলের ছাপের আড়ালে keystore-এ রাখে; server "fingerprint yes" flag-এ বিশ্বাস করে না
- Release build-এ demo mode কখনো চালু হবে না (`__DEV__` শর্ত)
- `console.log` নেই, আর timer-এর leak প্রায় নেই

---

## ৫. কাজের ক্রম (প্রস্তাব)

| ধাপ | কাজ | সময় |
|---|---|---|
| **১** | #২ logout-এ `queryClient.clear()` · #১ লেনদেনের পর কেন্দ্রীয় refresh আর Home-এ focus refetch · #৯ global `placeholderData` সরানো | ½–১ দিন |
| **২** | #৩ বাকি ৫টা flow-তে idempotency key · #১৪ Processing-এ `gestureEnabled: false` | ½ দিন |
| **৩** | #৪ ErrorBoundary + crash reporting · #৮ offline ব্যানার | ১ দিন |
| **৪** | #৫ মুদ্রা অনুযায়ী ব্যালেন্স (`session.user.balance` সরানো) · #৬ Bank Transfer amount যাচাই | ১ দিন |
| **৫** | #৭ biometric login · #১০ app lock আর screenshot সুরক্ষা · #১১ বাংলা লুকানো বা সম্পূর্ণ করা | ১–২ দিন |
| **৬** | #১২–১৩ login আর KYC নীতি ঠিক করা (সিদ্ধান্ত লাগবে) · #১৫–১৮ পরিষ্কার করা | ১ দিন |
| পরে | #১৯ `UI-UX-PLAN.md` অনুযায়ী | চলমান |

**প্রথম তিন ধাপ (~২–৩ দিন) শেষ হলেই সবচেয়ে বড় ঝুঁকিগুলো দূর হবে।**
