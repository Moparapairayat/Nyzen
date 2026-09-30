# NyZen — পূর্ণ Full-Stack Debug রিপোর্ট

**তারিখ:** ২০২৬-০৯-৩০ · **পরীক্ষিত কোড:** `origin/master` (commit `688ea41`, "Bug Fixed")
**পরিধি:** Laravel backend · ইউজার অ্যাপ (React Native, web-এ চালিয়ে) · ল্যান্ডিং সাইট (Next.js) · `wa-gateway` · CI
**অবস্থা:** শুধু পরীক্ষা ও বিশ্লেষণ। আপনার repo-র কোনো ফাইল বদলানো হয়নি।

> **একটা জরুরি কথা আগে।** ২৫ সেপ্টেম্বরের পর `master`-এ প্রায় ১০০টা নতুন commit এসেছে (৭৫৮টা ফাইল বদলেছে: backend-এর নিরাপত্তা, নতুন login, controller ভাঙা, পুরো ফোল্ডার-কাঠামো)। আমার আগের audit আর ফিক্সগুলো পুরনো কাঠামোর ওপর ছিল। এই রিপোর্ট **সম্পূর্ণ নতুন করে, সর্বশেষ `master`-এর ওপর**।

---

## ১. এক নজরে ফল

| ক্ষেত্র | অবস্থা |
|---|---|
| ইউজার অ্যাপ: compile, ১১৭টা স্ক্রিন খোলা, hooks | ✅ ০টা crash · ০টা type error · আসল backend-এ ৭৮টা API কলের একটাও ৪xx/৫xx নয় |
| Backend: ২৬০টা test | ⚠️ **২৫১টা পাস, ৯টা ব্যর্থ** *(দুটো test-অবকাঠামোর ভুল ঠিক করলে ২৬০/২৬০)* |
| Backend: নিরাপত্তার মূল ব্যবস্থা | ✅ রেট-লিমিট, PIN-lock, webhook fail-closed, অন্যের data পড়া বন্ধ *(SQLite-এ পরীক্ষিত)* |
| **CI (GitHub Actions)** | 🔴 **শেষ ৮টা push-এর সবগুলো `startup_failure`: কোনো job-ই চালু হয়নি** |
| টাকার হিসাব-প্রদর্শন | 🔴 **নতুন ব্যবহারকারী সাধারণ "Convert" করলেই Home ভুল ব্যালেন্স দেখায়** |
| ল্যান্ডিং সাইট | ✅ lint ও build পাস, backend-এর সাথে সংযোগ ঠিক, XSS নিরাপদ |

**সবচেয়ে গুরুতর তিনটা:** (১) ভুল মুদ্রার ব্যালেন্স দেখানো, (২) CI-র সুরক্ষা-জাল কার্যত বন্ধ, (৩) KYC না করা ব্যবহারকারীও টাকা পাঠাতে পারে।

---

## ২. কী কী চালিয়ে দেখা হয়েছে

| পরীক্ষা | ফল |
|---|---|
| ইউজার অ্যাপ typecheck (shared + app + test) | ✅ পাস |
| shared unit test (`test:shared`) | ✅ ১২৩/১২৩ |
| React Hooks lint | ✅ ০ error, ১৮টা সতর্কতা |
| `wa-gateway` test | ✅ ৬/৬ |
| ল্যান্ডিং lint + production build | ✅ পাস (২৭টা পেজ) |
| **Backend `vendor/bin/pest`** | ⚠️ ২৬০-এ ২৫১ পাস, ৯ ব্যর্থ (কারণ নিচে ৪.২) |
| Backend Pint (style) | ⚠️ ১টা ফাইল ব্যর্থ (`AuthLegacyController.php`) |
| Backend PHPStan (level 5) | 🔴 ৭১৫টা error (৭১০টা `app/`-এ) |
| `composer audit` | ✅ কোনো দুর্বলতা নেই |
| ৮৪টা migration নতুন DB-তে | ✅ সব সফল (SQLite) |
| **আসল Laravel server চালিয়ে ৮০-র বেশি API অনুরোধ** | নিচে |
| **আসল backend-এ ফ্রন্টএন্ড:** ১১৭ স্ক্রিন crawl + UI দিয়ে টাকা পাঠানো, convert, ভুল-PIN | নিচে |
| GitHub Actions-এর ইতিহাস | নিচে ৪.২ |

### পরীক্ষার সীমা: এগুলো এখানে যাচাই করা যায়নি

- **MySQL নয়, SQLite:** production-এর DB MySQL। `lockForUpdate`-এর আসল আচরণ, migration-এর MySQL-নির্দিষ্ট সমস্যা যাচাই হয়নি। (SQLite সব লেখা একটা একটা করে চালায়, তাই concurrency পরীক্ষার ফল "ভালো" আসা মানেই MySQL-এ নিরাপদ নয়।)
- **কোনো আসল provider নেই:** Resend (email), WhatsApp gateway, Didit (KYC), bKash, Strowallet (card), OneSignal, Google/Apple sign-in। এগুলোর আসল আচরণ অপরীক্ষিত।
- **আসল ফোন নয়, browser (web):** native Android/iOS, আঙুলের ছাপ, app lock, push, camera অপরীক্ষিত।
- **`bcmath` extension এই sandbox-এ ছিল না** (apt-এ ৪০৩, নীতি-নিষেধ, ঘোরার চেষ্টা করিনি)। test চালাতে scratch-এ pure-PHP polyfill ব্যবহার করেছি। আসল bcmath-এ সামান্য ভিন্ন হতে পারে।
- **লোড/পারফরম্যান্স পরীক্ষা হয়নি।**

---

## ৩. আগের audit-এর অবস্থা (২৫ সেপ্টেম্বর → আজ)

### `master`-এ ঠিক হয়ে গেছে ✅

| আগের সমস্যা | এখন |
|---|---|
| add-money webhook secret ছাড়াই টাকা বানানো যেত | ✅ secret না থাকলে ৫০৩ (fail-closed); live পরীক্ষা করেছি |
| login/OTP/PIN-এ কোনো rate limit ছিল না | ✅ ১০টা ভুল password-এর পর ৪২৯; PIN ৫ ভুলের পর ১৫ মিনিট lock |
| ৬টা আলাদা `assertPin()` | ✅ একটাই `TransactionPin::verify()` |
| Sanctum token কখনো মেয়াদ শেষ হত না | ✅ `expiration` = ৬০ মিনিট + refresh token |
| শুধু password দিয়ে login | ✅ এখন password → email code → PIN (UI-তে ৩ ধাপ দেখেছি; `/auth/login` ৪০৪ হওয়া test-এ নিশ্চিত) |
| ৬,০০০ লাইনের controller | ✅ ভাঙা হয়েছে (সবচেয়ে বড় ২,১৪৪ লাইন) |
| PIN না থাকলে টাকা পাঠানো | ✅ PIN ছাড়া পাঠানো যায় না |
| অ্যাপ background থেকে ফিরলে lock নেই | ✅ `AppLockHost` যোগ হয়েছে *(কোডে আছে, ফোনে পরীক্ষা হয়নি)* |
| ল্যান্ডিং lint ভাঙা | ✅ পাস |

### `master`-এ এখনো আছে 🔴 (আমার আগের ফিক্সগুলো `master`-এ নেই)

আমার আগের চারটা 🔴 সমস্যা `master`-এ **হুবহু থেকে গেছে**, এবার আসল backend-এ UI দিয়ে প্রমাণ করা:

| আগের সমস্যা | `master`-এ প্রমাণ |
|---|---|
| টাকা পাঠানোর পর Home পুরনো ব্যালেন্স | Nora $৫০০ থেকে $২০ পাঠাল → রসিদ এলো → **Home: $৫০০.০০, server: $৪৮০** |
| ভুল PIN-এর পর সঠিক PIN ব্যর্থ | UI-তে দেখা গেল: **"Idempotency key has already been used with a different request payload."**; টাকা যায়নি |
| Logout-এর পর cache থাকে | logout-এর পরও cache-এ ৯টা query |
| Error Boundary নেই | স্ক্রিনে render error → **পুরো অ্যাপ ফাঁকা (লেখা: ০ অক্ষর)** |

> আপনার branch (`claude/funny-edison-fxx50j`)-এ ওই চারটার ফিক্স আছে, কিন্তু `master`-এর নতুন কাঠামোর সাথে সরাসরি merge করলে **২১টা ফাইলে সংঘর্ষ** হবে। সুপারিশ: merge না করে `master`-এর নতুন ফাইল-কাঠামোয় ফিক্সগুলো নতুন করে বসানো (একই কৌশল, নতুন পথ)।

---

## ৪. সমস্যার তালিকা

### 🔴 ক্রিটিক্যাল

#### ৪.১ ভুল মুদ্রার ব্যালেন্স দেখানো (নতুন, সবচেয়ে গুরুতর)

**ঘটনা (আসল backend + UI দিয়ে প্রমাণিত):** নতুন ব্যবহারকারী Yuki-র $৫০০ আছে। সে অ্যাপের নিজের "Convert" দিয়ে $১০০ ইউরোতে বদলাল ("Converted €91.54")। "Done" চেপে Home-এ ফিরে দেখে:

```
USD balance   $91.54          ← আসলে এটা EUR-এর অঙ্ক
≈ $459.54 in all currencies    ← এটাও EUR-এর হিসাব
আসল USD wallet: $400.00
```

মনে হয় $৪০৮ হারিয়ে গেছে। একই কারণে অন্য একটা ব্যবহারকারীতে "USD balance $757.50" দেখাল, অথচ USD wallet-এ $২,৫০০।

**মূল কারণ (কোডে নিশ্চিত):** `WalletCurrencyService::activeWalletCurrency()` (`:122`):
1. অ্যাপ মুদ্রা না পাঠালে server "সংরক্ষিত পছন্দ" খোঁজে;
2. না থাকলে নেয় **সর্বশেষ *তৈরি হওয়া* wallet**-এর মুদ্রা (`orderByDesc('id')`), *সবচেয়ে বেশি ব্যবহৃত বা প্রথম* নয়।

Convert করলে EUR wallet সদ্য তৈরি হয়, তাই server ভাবে ব্যবহারকারীর মুদ্রা এখন EUR। অ্যাপ `/wallet/summary` ও `/dashboard`-এ কোনো মুদ্রা পাঠায় না, আবার নিজে "USD" লেবেল দেয়। ফল: EUR-এর অঙ্ক `$` চিহ্নে।

**একই মূল কারণের আরও ফল (সবগুলো পরীক্ষা করে দেখা):**

| ফল | প্রমাণ |
|---|---|
| **আসা টাকাও না-চাওয়া মুদ্রায় জমা হয়** | Pia convert করার পর তাকে পাঠানো তিনটা USD লেনদেন `transfer_receive 0.14 EUR`, `2.47 EUR` হয়ে EUR wallet-এ গেল; USD wallet অপরিবর্তিত |
| **অসমর্থিত মুদ্রা চুপচাপ অন্য মুদ্রায় বদলে যায়** | "1 XXX" পাঠালে ৪২২ নয়, **২০০** — $১ USD কাটল। `JPY`, `BHD`, `XXX`, `ZZZ` দিয়ে "fund" করলে ২০০, টাকা আরেক wallet-এ |
| **ব্যর্থ অনুরোধ, এমনকি শুধু GET-ও, active মুদ্রা বদলায়** | `currency=EUR` দিয়ে ব্যর্থ transfer → active USD থেকে EUR। `GET /wallet/transfer/preview?currency=GBP` → active GBP (একটা *পড়ার* অনুরোধ অ্যাকাউন্টের অবস্থা বদলাল) |
| অসঙ্গতি | payment link-এ মুদ্রা ঠিকমতো যাচাই হয় (`XXX` → ৪২২), transfer-এ হয় না |

**কখন দেখা যায় না:** যেসব ব্যবহারকারীর কোনো স্ক্রিন "preference" সেভ করেছে (আমার crawl-এ এক স্ক্রিন করেছিল, তখন ঠিক দেখাল)। মানে নতুন ফোন/নতুন install/নতুন অ্যাকাউন্ট সবচেয়ে ঝুঁকিতে; বাংলাদেশের ব্যবহারকারী যাঁরা প্রথমে BDT-তে টাকা ভরেন, তাঁরাও।

**সমাধান:**
1. server: "সর্বশেষ wallet" নিয়ম বাদ। সংরক্ষিত পছন্দ, না থাকলে দেশ/নির্দিষ্ট default (`USD`)। wallet তৈরি ও active মুদ্রা বদলানো আলাদা করা। GET/ব্যর্থ অনুরোধে wallet তৈরি নয়।
2. server: `currency` যাচাই (`in:supported`)। অসমর্থিত হলে ৪২২, চুপচাপ বদল নয়।
3. অ্যাপ: `/wallet/summary`, `/dashboard`, `/wallet/transactions`-এ নিজের active মুদ্রা `?currency=` হিসেবে পাঠানো। লগইনের পর সংরক্ষিত পছন্দ server-এর সাথে মেলানো।
4. মুদ্রা-বিভ্রাট ধরার একটা test।

#### ৪.২ CI (GitHub Actions) কার্যত বন্ধ, তাই সুরক্ষা-জাল কাজ করছে না

- `master`-এর **শেষ ৮টা push-এর সবগুলো** (run ২০–২৭, ২৬ সেপ্টেম্বর থেকে আজ) `startup_failure`: workflow-এর কোনো job-ই শুরু হয়নি।
- workflow YAML নিজে বৈধ। সাধারণত এর কারণ Actions-এর repo/সংস্থার নীতি (যেমন তৃতীয়-পক্ষের action নিষিদ্ধ) বা billing সীমা। **এটা আমি এখান থেকে দেখতে পারি না।** আপনাকে https://github.com/Moparapairayat/Nyzen/actions/runs/36659198068 পেজে বার্তাটা দেখতে হবে।
- **পরিণতি:** নিচের সব ভাঙা জিনিস কেউ টের পায়নি।

CI চালু হলে আজ যা লাল হবে (আমি নিজে চালিয়ে নিশ্চিত করেছি):

| ধাপ | সমস্যা |
|---|---|
| `Tests (Pest)` | `vendor/bin/pest --ci`: **`--ci` flag এই Pest 3.8-এ নেই**, ধাপটা সবসময় ব্যর্থ |
| Pest, ৬টা test | `SocialSignInTest`: `tests/Fixtures/social-signing-key.pem` **কখনো commit হয়নি**, কারণ `.gitignore`-এর `*.pem` আর CI-র hygiene চেক `.pem` ট্র্যাক করতে নিষেধ করে। test শুধু মালিকের নিজের কম্পিউটারে পাস করে। *(সমাধান: test-এ key `openssl_pkey_new()` দিয়ে বানানো)* |
| Pest, ৩টা test | `SignInHardeningTest`: `ResendMailService` `RESEND_API_KEY` ফাঁকা থাকলে exception দেয়, `Http::fake()` সত্ত্বেও। শুধু ডেভেলপারের `.env`-এ আসল key থাকলে পাস (আসল email-ও চলে যেতে পারে!)। *(সমাধান: `phpunit.xml`-এ dummy `RESEND_API_KEY`)* |
| Pint | `AuthLegacyController.php` style ভুল |
| PHPStan level 5 | ৭১৫ error *(২৫ সেপ্টেম্বরের নথিতে ০ ছিল; কেন বাড়ল তা আমি যাচাই করিনি)*। বেশিরভাগ (৩৯৩) অপ্রয়োজনীয় `??`; সত্যিকারের bug পেয়েছি একটা: অনুপস্থিত QR class (৪.৬) |
| ঘোষণাহীন `ext-bcmath` | নিচে ৫.১ |

দুটো test-অবকাঠামোর ভুল ঠিক করে চালালে **২৬০/২৬০ পাস (৯৯৬ assertion)**। অর্থাৎ অ্যাপের লজিক ভালো, ভাঙা শুধু চারপাশের কাঠামো।

#### ৪.৩ KYC না করা ব্যবহারকারীও টাকা পাঠাতে পারে

- অ্যাপ KYC-না-করা ব্যবহারকারীকে "Verify your identity" স্ক্রিনে আটকায়, কিন্তু **server কিছু আটকায় না।** `kv=0` ব্যবহারকারী API দিয়ে $২৫০ পাঠাল (২০০), convert (২০০), payment link বানাল (২০১)।
- অ্যাপের নিজের লেখা: "Once you're verified you can … send money and use higher limits."
- **সমাধান:** KYC-স্তর অনুযায়ী পাঠানোর সীমা server-এ (middleware বা `TransferRiskService`-এ)। শুধু UI-তে আটকানো bypass করা যায়। *(আসল নীতি কী হবে, সেটা আপনার সিদ্ধান্ত: KYC ছাড়া কত পর্যন্ত?)*

#### ৪.৪ টাকা পাঠানোর পর Home আর পুরনো ব্যালেন্স দেখায়

`master`-এ আসল backend-এ UI দিয়ে প্রমাণিত: রসিদ আসে, কিন্তু Home **$৫০০.০০**, server **$৪৮০**। কারণ `refetchOnMount: false` আর লেনদেনের পর কোনো cache refresh নেই। (`master`-এ ঠিক করার পথ আমার branch-এ দেখানো আছে: `refreshMoneyData()`।)

#### ৪.৫ ভুল PIN-এর পর সঠিক PIN ব্যর্থ; ব্যবহারকারী কাঁচা বার্তা দেখেন

UI-তে (touch gesture-এ, ফোনের মতো) প্রমাণিত। `Something went wrong / Idempotency key has already been used with a different request payload.` টাকা যায় না; স্ক্রিন ছেড়ে নতুন করে শুরু করতে হয়। কারণ: প্রতিটা স্ক্রিনে একটাই `Idempotency-Key`, আর backend key-র সাথে request-এর সব তথ্য (PIN সহ) মনে রাখে। *(সমাধান: key-কে body-র hash-এর সাথে বাঁধা; আমার branch-এ আছে)*

#### ৪.৬ QR কোড ডাউনলোড ভাঙা

`POST /qr-code/download` → **৫০০** `Class "chillerlan\QRCode\QRCode" not found` (svg ও png দুটোতেই)। `chillerlan/php-qrcode` `composer.json`/`composer.lock` কোনোটাতেই নেই। মালিকের কম্পিউটারে হয়তো পুরনো vendor থেকে কাজ করছে। `GET /qr-code` আর scan ঠিক। *(সমাধান: `composer require chillerlan/php-qrcode` আর একটা test)*

#### ৪.৭ `amount = 1e309` দিলে ৫০০, আর কোনো সর্বোচ্চ সীমা নেই

`"1e309"` `numeric` যাচাই পার করে, PHP-তে `INF` হয়, তারপর JSON encode ব্যর্থ, তাই ৫০০ (`Inf and NaN cannot be JSON encoded`)। `amount`-এ `max` নেই। *(সমাধান: `max` আর `finite` যাচাই)*

#### ৪.৮ Error Boundary নেই, logout-এ cache মোছে না

উপরে ৩-এর টেবিল দেখুন। `master`-এ একটা স্ক্রিনের render error পুরো অ্যাপ ফাঁকা করে; logout-এর পরও cache থাকে (একই ফোনে পরের ব্যবহারকারী আগের জনের data দেখতে পারেন)।

---

### 🟠 উচ্চ / মাঝারি

| # | সমস্যা | বিস্তারিত |
|---|---|---|
| ৫.১ | `ext-bcmath` ঘোষিত নেই | `Money.php`, `FxService.php` ১৪টা `bc*` ফাংশন ব্যবহার করে, কিন্তু `composer.json`-এ `ext-bcmath` নেই। bcmath ছাড়া সার্ভারে টাকার হিসাবের সময়ই fatal error (`Call to undefined function bccomp()`), install-এর সময় কোনো সতর্কতা নয়। আমার sandbox-এ ঠিক এটাই ঘটেছিল (৯৪টা test error) |
| ৫.২ | `/api/health` সবার জন্য খোলা, আর কনফিগের ঘাটতি বলে দেয় | `"Didit webhook secret is not configured."` অনুরোধকারীকে জানিয়ে দিচ্ছে কোন সুরক্ষা বন্ধ। শুধু `status: ok/warning` রাখুন, বিবরণ ভেতরে |
| ৫.৩ | `.env.example` ডিফল্ট `APP_ENV=local`, `APP_DEBUG=true` | production-এ না বদলালে ত্রুটিতে stack trace, ফাইল-পথ ফাঁস (আমার local-এ ৪০৪/৫০০-তে trace এল)। `db:production-readiness` `APP_DEBUG` দেখেই না। *(সমাধান: production-এ debug চালু থাকলে boot করতে না দেওয়া)* |
| ৫.৪ | Idempotency-Key ঐচ্ছিক | key ছাড়া একই transfer দুবার পাঠালে **দুবারই টাকা কাটে** (পরীক্ষা: ৩+৩ = ৬)। টাকার route-এ বাধ্যতামূলক করুন |
| ৫.৫ | নিরাপত্তা header নেই | API-তে `X-Content-Type-Options`, HSTS, `Referrer-Policy` কিছু নেই; `X-Powered-By: PHP/8.4.19` সংস্করণ বলছে। ওগুলো শুধু ল্যান্ডিং-এ (`next.config.ts`) আছে। CORS `*` (Bearer token বলে CSRF ঝুঁকি কম, তবু সংকুচিত করা ভালো) |
| ৫.৬ | migration-এর নাম **ভবিষ্যতের তারিখে** | `2026_10_01…`, `_10_02…`, `_10_03…` অথচ আজ ৩০ সেপ্টেম্বর। আজ `make:migration` করলে নতুনটা ওগুলোর *আগে* চলবে, নির্ভরশীল হলে ভাঙবে |
| ৫.৭ | Account-lockout দিয়ে অন্যকে আটকানো যায় | login-এর সীমা শুধু email-ভিত্তিক (১০ বার/১০ মিনিট)। যে-কেউ কারো email দিয়ে ১০টা ভুল চেষ্টা করলে তার login ১০ মিনিট বন্ধ (সঠিক password-ও ৪২৯)। ডিভাইস/IP-সহ যৌথ কী ভাবা যায় |
| ৫.৮ | `/auth/email/check` ইমেইল আছে কিনা বলে | sign-up-এর সুবিধার জন্য ইচ্ছাকৃত হতে পারে, তবে account enumeration (৪০/মিনিট/IP সীমা আছে)। login নিজে কিছু ফাঁস করে না ✅ |
| ৫.৯ | transfer-এর cooldown খুব কম হতে পারে | ২ মিনিটে ৩টার বেশি transfer ৪২২ ("Too many transfers…")। নিরাপত্তার জন্য ভালো, কিন্তু আসল ব্যবহারকারীর (যেমন বন্ধুদের মধ্যে বিল ভাগ) কাছে বিরক্তিকর হতে পারে। সীমাটা ইচ্ছাকৃত কিনা দেখুন |
| ৫.১০ | সব migration শুধু SQLite-এ পরীক্ষিত | production MySQL-এ CI বা staging-এ চালানো হয়নি (`2026_09_26_…add_constraints` DB-স্তরের CHECK যোগ করে; MySQL সংস্করণ-নির্ভর) |
| ৫.১১ | বার্তায় কাঁচা প্রযুক্তিগত লেখা | "Idempotency key…" ব্যবহারকারীকে দেখানো হয়। ব্যর্থতার শিরোনাম সবসময় "Something went wrong", এমনকি ভুল PIN-এও |

### 🟡 নিম্ন

| # | সমস্যা |
|---|---|
| ৬.১ | ৪৪টা মৃত route-ধ্রুবক (`sendMoney.create`, `billPay.*`, `requestMoney.*`, `payment.*` …): পুরনো backend-এর অবশেষ, কোথাও ব্যবহৃত নয় |
| ৬.২ | `BankTransferReviewScreen` params ছাড়া খুললে "Arrives tomorrow · **undefined**" |
| ৬.৩ | `MfsAmountScreen`, `MfsReviewScreen` `draft` না থাকলে ফাঁকা (`return null`): শুধু deep link/পুরনো route-এ, আসল flow-এ `draft` সবসময় আসে |
| ৬.৪ | রিভিউ স্ক্রিনে একই মুদ্রার জন্য "Exchange rate 1 USD = 1.000000 USD" (অপ্রয়োজনীয়) |
| ৬.৫ | ১৮টা `exhaustive-deps` সতর্কতা |
| ৬.৬ | web-এ `BackHandler is not supported` (ফোনে নয়), `collapsable` DOM সতর্কতা; শুধু browser demo-তে |
| ৬.৭ | `devFund` আর transfer-এ `(float)` টাকা। ledger নিজে integer minor-unit ব্যবহার করে, তাই প্রভাব কম; ভগ্নাংশ (`1.005`, `2.675`) পরীক্ষায় ledger আর লেনদেনের রেকর্ড মিলেছে ✅ |
| ৬.৮ | ভুয়া ব্যাংক অ্যাকাউন্ট (`generateBankAccountIdentity`) এখনো কোডে আছে *(আপনি বলেছিলেন পরে দেখবেন; এখানে শুধু নোট)* |
| ৬.৯ | `apps/merchant` এখন শুধু একটা README (ইচ্ছাকৃত, আবার বানানো হবে) |

---

## ৫. যা পরীক্ষা করে ভালো পাওয়া গেছে ✅

**Backend (আসল server, ~৮০টা অনুরোধ):**
- কোনো token/ভুয়া token → ৪০১; logout করলে token সঙ্গে সঙ্গে বাতিল
- একই key + একই body আবার পাঠালে আগের উত্তর ফেরে, **টাকা একবারই কাটে**; ৬টা একসাথে (double tap) পাঠালেও একবার
- ৮টা একসাথে $৩০০ পাঠানো ($৭০০ থেকে): **ঠিক ২টা সফল**, বাকিগুলো "Insufficient balance"; মোট টাকা অপরিবর্তিত *(SQLite-এ; MySQL-এ আলাদা যাচাই দরকার)*
- ২ মিনিটে ৩ transfer-এর সীমা parallel অনুরোধেও ঠিক ৩ ধরে রাখে
- PIN ৫ ভুলের পর lock, সঠিক PIN-ও তখন আটকায়
- অন্যের লেনদেন, রসিদ, status পড়া → ৪০৪ (isolation ঠিক)
- অন্যের currency quote চুরি → ৪২২; একই quote দুবার → একবারই convert
- webhook secret না থাকলে সব webhook ৫০৩ (fail-closed); ভুল secret-ও প্রবেশ পায় না
- `/auth/me`-এ `password`, `transaction_pin` লুকানো
- বেঢপ input (ভাঙা JSON, ২ MB নোট, লম্বা path, emoji/HTML): কোনো ৫০০ নেই
- প্রাপক খোঁজা `=` দিয়ে (`LIKE` নয়), wildcard-ইনজেকশন নেই
- `dev/fund` দুই স্তরে সুরক্ষিত (local **এবং** `ALLOW_DEV_MONEY=true`), test আছে

**ফ্রন্টএন্ড (আসল backend-এ):** ১১৭টা স্ক্রিনে ০টা crash, ০টা ৪xx/৫xx; সম্পূর্ণ "টাকা পাঠানো" যাত্রা (প্রাপক খোঁজা → পরিমাণ → পর্যালোচনা → checkbox → স্লাইড → PIN → রসিদ) কাজ করে; অ্যাপের ২০৯টা route-ধ্রুবকের মধ্যে যেগুলো সত্যিই ব্যবহৃত, সবগুলো backend-এ আছে।

**ল্যান্ডিং:** পেজ backend-এর আসল ডেটা দেখায়; payment link-এর নোটে `<img onerror=…>` দিলেও পেজে escape হয়; অজানা link ৪০৪।

**Repo:** কোনো `.env`, `.pem`, key বা scratch ফাইল ট্র্যাক হচ্ছে না; ইতিহাসের `.env`-এ শুধু দুটো `EXPO_PUBLIC_API…` URL ছিল (গোপন কিছু নয়)।

---

## ৬. সুপারিশকৃত কাজের ক্রম

| ধাপ | কাজ | আনুমানিক |
|---|---|---|
| **১** | **৪.২ CI চালু করা** (রান-পেজে কারণ দেখুন), `--ci` সরানো, `.pem` fixture ও `RESEND_API_KEY` ঠিক, Pint চালানো। বাকি সব কাজের আগে এটা, নইলে আর কোনো ফিক্স যাচাই হবে না | ½ দিন |
| **২** | **৪.১ মুদ্রা-ত্রুটি:** server-এর "সর্বশেষ wallet" নিয়ম, `currency` যাচাই, অ্যাপ থেকে মুদ্রা পাঠানো, একটা test | ১–২ দিন |
| **৩** | ৪.৪, ৪.৫, ৪.৮ ফ্রন্টএন্ডের চারটা ফিক্স `master`-এর নতুন কাঠামোয় নতুন করে বসানো (আমার branch-এর কৌশল ব্যবহার করে) | ১ দিন |
| **৪** | ৪.৩ KYC-স্তর অনুযায়ী server-এ সীমা *(আগে নীতি ঠিক করুন)* | ১ দিন |
| **৫** | ৪.৬ QR package, ৪.৭ `amount` সীমা, ৫.১ `ext-bcmath`, ৫.২ health, ৫.৩ debug-গার্ড, ৫.৪ Idempotency বাধ্যতামূলক | ১ দিন |
| **৬** | ৫.৬ migration-এর তারিখ ঠিক, ৫.৫ header, ৫.১০ MySQL-এ CI | ½–১ দিন |
| **৭** | PHPStan-এর ৭১৫ ধাপে কমানো (baseline দিয়ে শুরু), ৬.x পরিষ্কার | চলমান |

**প্রথম পাঁচ ধাপ (~৪–৫ দিন) শেষ হলে সবচেয়ে বড় ঝুঁকিগুলো (মুদ্রা, নিরাপত্তা-জাল, KYC, টাকার প্রদর্শন) দূর হবে।**
