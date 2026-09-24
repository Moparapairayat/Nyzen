module.exports = [
"[externals]/next/dist/compiled/@opentelemetry/api [external] (next/dist/compiled/@opentelemetry/api, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/@opentelemetry/api", () => require("next/dist/compiled/@opentelemetry/api"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/next-server/app-page-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-page-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/next-server/app-route-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-route-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-async-storage.external.js [external] (next/dist/server/app-render/work-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-async-storage.external.js", () => require("next/dist/server/app-render/work-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-unit-async-storage.external.js [external] (next/dist/server/app-render/work-unit-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-unit-async-storage.external.js", () => require("next/dist/server/app-render/work-unit-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/runtime-reacts.external.js [external] (next/dist/server/runtime-reacts.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/runtime-reacts.external.js", () => require("next/dist/server/runtime-reacts.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/shared/lib/no-fallback-error.external.js [external] (next/dist/shared/lib/no-fallback-error.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/shared/lib/no-fallback-error.external.js", () => require("next/dist/shared/lib/no-fallback-error.external.js"));

module.exports = mod;
}),
"[externals]/node:stream [external] (node:stream, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("node:stream", () => require("node:stream"));

module.exports = mod;
}),
"[project]/apps/landing/app/lib/waitlist.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "API",
    ()=>API,
    "DESIGN_KEY",
    ()=>DESIGN_KEY,
    "MOCK",
    ()=>MOCK,
    "PULSE_UNLOCK",
    ()=>PULSE_UNLOCK,
    "REF_KEY",
    ()=>REF_KEY,
    "SITE",
    ()=>SITE,
    "STORE_KEY",
    ()=>STORE_KEY,
    "TIERS",
    ()=>TIERS,
    "WAITLIST_DESIGNS",
    ()=>WAITLIST_DESIGNS,
    "cleanCode",
    ()=>cleanCode,
    "fetchSpot",
    ()=>fetchSpot,
    "fetchStats",
    ()=>fetchStats,
    "fmt",
    ()=>fmt,
    "isDesign",
    ()=>isDesign,
    "joinWaitlist",
    ()=>joinWaitlist,
    "readStore",
    ()=>readStore,
    "resetPreview",
    ()=>resetPreview,
    "shareUrl",
    ()=>shareUrl,
    "writeStore",
    ()=>writeStore
]);
const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'https://api.nyzen.space/api/v1';
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://nyzen.app';
const MOCK = process.env.NEXT_PUBLIC_WAITLIST_LIVE !== '1';
const MOCK_KEY = 'nyzen.waitlist.preview';
const MOCK_STATS = {
    total: 846,
    today: 142,
    founding_spots: 1000,
    founding_left: 154,
    recent: [
        'S',
        'A',
        'N',
        'M',
        'L'
    ]
};
const MOCK_INVITER = 'Sophia';
const wait = (ms)=>new Promise((resolve)=>setTimeout(resolve, ms));
/** In preview, `?mock_refs=3` on the URL pretends that many friends joined, to try the ladder. */ function mockSpot(entry, alreadyJoined) {
    let referrals = 0;
    try {
        referrals = Math.max(0, Math.min(50, Number(new URLSearchParams(window.location.search).get('mock_refs')) || 0));
    } catch  {
        referrals = 0;
    }
    const joinedAs = MOCK_STATS.total + 1;
    return {
        first_name: entry.name ? entry.name.split(' ')[0].slice(0, 24) : null,
        position: Math.max(1, joinedAs - referrals * 10),
        joined_as: joinedAs,
        founding: joinedAs <= MOCK_STATS.founding_spots,
        total: joinedAs,
        referral_code: entry.code,
        referrals,
        places_per_referral: 10,
        already_joined: alreadyJoined
    };
}
function readMock() {
    try {
        const raw = window.localStorage.getItem(MOCK_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch  {
        return null;
    }
}
function resetPreview() {
    try {
        window.localStorage.removeItem(MOCK_KEY);
        window.localStorage.removeItem(STORE_KEY);
    } catch  {
    // Nothing stored, nothing to clear.
    }
}
const STORE_KEY = 'nyzen.waitlist';
const REF_KEY = 'nyzen.ref';
const DESIGN_KEY = 'nyzen.waitlist.design';
const WAITLIST_DESIGNS = [
    'aurora',
    'jade',
    'marble',
    'signature',
    'pulse'
];
const PULSE_UNLOCK = 5;
const TIERS = [
    {
        friends: 1,
        title: 'Jump the line',
        body: 'Every friend moves you up 10 places.'
    },
    {
        friends: 3,
        title: 'Early access',
        body: 'Get in with the very first wave.'
    },
    {
        friends: PULSE_UNLOCK,
        title: 'Pulse card',
        body: 'Unlock the members-only Pulse design.'
    },
    {
        friends: 10,
        title: 'Day one',
        body: 'Your account opens on launch day.'
    }
];
const cleanCode = (value)=>(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
const isDesign = (value)=>!!value && WAITLIST_DESIGNS.includes(value);
const readStore = (key)=>{
    try {
        return window.localStorage.getItem(key);
    } catch  {
        return null;
    }
};
const writeStore = (key, value)=>{
    try {
        window.localStorage.setItem(key, value);
    } catch  {
    // Private windows can refuse storage; everything still works for this visit.
    }
};
const spots = new Map();
function fetchSpot(code) {
    const key = cleanCode(code);
    if (!key) return Promise.resolve(null);
    if (MOCK) {
        const mine = readMock();
        if (mine && mine.code === key) return Promise.resolve(mockSpot(mine));
        return Promise.resolve({
            ...mockSpot({
                email: '',
                name: MOCK_INVITER,
                code: key
            }),
            position: 212,
            joined_as: 212
        });
    }
    if (!spots.has(key)) {
        spots.set(key, fetch(`${API}/waitlist/${key}`, {
            headers: {
                Accept: 'application/json'
            }
        }).then((res)=>res.ok ? res.json() : null).catch(()=>null));
    }
    return spots.get(key);
}
function fetchStats() {
    if (MOCK) return wait(300).then(()=>MOCK_STATS);
    return fetch(`${API}/waitlist/stats`, {
        headers: {
            Accept: 'application/json'
        }
    }).then((res)=>res.ok ? res.json() : null).catch(()=>null);
}
async function joinWaitlist(body) {
    if (MOCK) {
        await wait(700);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return {
            status: 422,
            data: null
        };
        const email = body.email.toLowerCase();
        const existing = readMock();
        if (existing && existing.email === email) return {
            status: 200,
            data: mockSpot(existing, true)
        };
        const entry = {
            email,
            name: body.name?.trim() || null,
            code: Array.from({
                length: 7
            }, ()=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 32)]).join('')
        };
        try {
            window.localStorage.setItem(MOCK_KEY, JSON.stringify(entry));
        } catch  {
        // Preview still shows the card for this visit.
        }
        return {
            status: 201,
            data: mockSpot(entry, false)
        };
    }
    const res = await fetch(`${API}/waitlist`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
        },
        body: JSON.stringify(body)
    });
    const data = await res.json().catch(()=>null);
    return {
        status: res.status,
        data: res.ok ? data : null
    };
}
const shareUrl = (code, design)=>`${SITE}/?ref=${code}${design === 'aurora' ? '' : `&c=${design}`}`;
const fmt = (n)=>n.toLocaleString('en-US');
}),
"[project]/apps/landing/app/og/route.tsx [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "GET",
    ()=>GET
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/server/route-modules/app-page/vendored/rsc/react-jsx-dev-runtime.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$og$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/og.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/apps/landing/app/lib/waitlist.ts [app-route] (ecmascript)");
;
;
;
/**
 * The picture shown when a NyZen link is shared: with a referral code, the sharer's own
 * founding card and place in line; without one, the plain NyZen card. `download=1` serves the
 * same image as a file to save.
 */ const SURFACES = {
    aurora: {
        bg: 'linear-gradient(135deg, #0E9E60, #2AA9B4 55%, #EC3E94)',
        photo: '/brand/aurora.jpg',
        ink: '#fff'
    },
    marble: {
        bg: 'linear-gradient(135deg, #0E5A4C, #072A24)',
        photo: '/brand/marble.jpg',
        ink: '#fff'
    },
    jade: {
        bg: 'linear-gradient(135deg, #0E4A40, #0B3D35 50%, #062A24)',
        ink: '#F6E7BF'
    },
    signature: {
        bg: 'linear-gradient(135deg, #14401F, #11361A 50%, #0C2713)',
        ink: 'rgba(255,255,255,0.85)'
    },
    pulse: {
        bg: 'linear-gradient(135deg, #15191B, #0E1214 50%, #080B0C)',
        ink: 'rgba(255,255,255,0.85)'
    }
};
async function lookup(code) {
    if (!code) return null;
    try {
        const res = await fetch(`${__TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["API"]}/waitlist/${code}`, {
            headers: {
                Accept: 'application/json'
            },
            next: {
                revalidate: 300
            }
        });
        return res.ok ? await res.json() : null;
    } catch  {
        return null;
    }
}
/** Preview mode has no backend, so the card is drawn from what the page passes along. */ function previewSpot(url, code) {
    if (!code) return null;
    const n = Math.max(1, Number(url.searchParams.get('n')) || 847);
    return {
        first_name: url.searchParams.get('name')?.slice(0, 24) || 'Sophia',
        position: Math.max(1, Number(url.searchParams.get('p')) || n),
        joined_as: n,
        founding: n <= 1000,
        total: 847,
        referral_code: code,
        referrals: 0,
        places_per_referral: 10
    };
}
async function GET(request) {
    const url = new URL(request.url);
    const origin = url.origin;
    const code = (0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["cleanCode"])(url.searchParams.get('ref'));
    const design = (0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["isDesign"])(url.searchParams.get('c')) ? url.searchParams.get('c') : 'aurora';
    const surface = SURFACES[design];
    const spot = __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["MOCK"] ? previewSpot(url, code) : await lookup(code);
    const name = spot?.first_name ?? null;
    const holder = (name ?? 'Your name here').toUpperCase();
    const number = spot ? String(spot.joined_as).padStart(4, '0').slice(-4) : '2704';
    const headline = spot ? `${name ?? 'A friend'} saved a spot on NyZen` : 'Money, without the noise.';
    const subline = spot ? `${spot.founding ? 'Founding member' : 'In line'} · #${(0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["fmt"])(spot.position)} of ${(0, __TURBOPACK__imported__module__$5b$project$5d2f$apps$2f$landing$2f$app$2f$lib$2f$waitlist$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["fmt"])(spot.total)}` : 'Send, spend, convert and get paid from one calm app.';
    const image = new __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$og$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["ImageResponse"](/*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
        style: {
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 80px',
            background: 'radial-gradient(ellipse 70% 90% at 80% 50%, #0b5a4f 0%, #021a17 55%, #010c0b 100%)',
            color: '#fff',
            fontFamily: 'sans-serif'
        },
        children: [
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    width: 520
                },
                children: [
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("img", {
                        src: `${origin}/brand/nyzen-white-mark.png`,
                        width: 64,
                        height: 64,
                        alt: ""
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 78,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            marginTop: 36,
                            fontSize: 60,
                            fontWeight: 800,
                            lineHeight: 1.05,
                            letterSpacing: -2
                        },
                        children: headline
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 79,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            marginTop: 22,
                            fontSize: 28,
                            color: '#5eead4'
                        },
                        children: subline
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 84,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            marginTop: 40,
                            fontSize: 24,
                            color: 'rgba(255,255,255,0.7)'
                        },
                        children: spot ? 'Join with my link and we both move up.' : 'Join the waitlist at nyzen.app'
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 85,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/apps/landing/app/og/route.tsx",
                lineNumber: 77,
                columnNumber: 7
            }, this),
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                style: {
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    width: 500,
                    height: 316,
                    padding: 34,
                    borderRadius: 28,
                    overflow: 'hidden',
                    background: surface.bg,
                    color: surface.ink,
                    boxShadow: '0 40px 80px rgba(0,0,0,0.55)',
                    transform: 'rotate(-6deg)'
                },
                children: [
                    surface.photo ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("img", {
                        src: `${origin}${surface.photo}`,
                        width: 500,
                        height: 316,
                        alt: "",
                        style: {
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            objectFit: 'cover'
                        }
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 108,
                        columnNumber: 11
                    }, this) : null,
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        },
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("img", {
                                src: `${origin}/brand/nyzen-wordmark.png`,
                                width: 150,
                                height: 44,
                                alt: ""
                            }, void 0, false, {
                                fileName: "[project]/apps/landing/app/og/route.tsx",
                                lineNumber: 117,
                                columnNumber: 11
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                style: {
                                    fontSize: 16,
                                    letterSpacing: 3
                                },
                                children: spot?.founding ? 'FOUNDER' : 'DEBIT'
                            }, void 0, false, {
                                fileName: "[project]/apps/landing/app/og/route.tsx",
                                lineNumber: 118,
                                columnNumber: 11
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 116,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            fontSize: 34,
                            letterSpacing: 6
                        },
                        children: `••••  ${number}`
                    }, void 0, false, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 120,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        style: {
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-end'
                        },
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                style: {
                                    display: 'flex',
                                    flexDirection: 'column'
                                },
                                children: [
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                        style: {
                                            fontSize: 13,
                                            letterSpacing: 2,
                                            opacity: 0.8
                                        },
                                        children: "CARD HOLDER"
                                    }, void 0, false, {
                                        fileName: "[project]/apps/landing/app/og/route.tsx",
                                        lineNumber: 123,
                                        columnNumber: 13
                                    }, this),
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                        style: {
                                            fontSize: 24,
                                            fontWeight: 700,
                                            marginTop: 4
                                        },
                                        children: holder
                                    }, void 0, false, {
                                        fileName: "[project]/apps/landing/app/og/route.tsx",
                                        lineNumber: 124,
                                        columnNumber: 13
                                    }, this)
                                ]
                            }, void 0, true, {
                                fileName: "[project]/apps/landing/app/og/route.tsx",
                                lineNumber: 122,
                                columnNumber: 11
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                style: {
                                    fontSize: 34,
                                    fontWeight: 800,
                                    fontStyle: 'italic'
                                },
                                children: design === 'aurora' || design === 'pulse' ? 'mastercard' : 'VISA'
                            }, void 0, false, {
                                fileName: "[project]/apps/landing/app/og/route.tsx",
                                lineNumber: 126,
                                columnNumber: 11
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/apps/landing/app/og/route.tsx",
                        lineNumber: 121,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/apps/landing/app/og/route.tsx",
                lineNumber: 90,
                columnNumber: 7
            }, this)
        ]
    }, void 0, true, {
        fileName: "[project]/apps/landing/app/og/route.tsx",
        lineNumber: 64,
        columnNumber: 5
    }, this), {
        width: 1200,
        height: 630
    });
    if (url.searchParams.get('download') === '1') {
        image.headers.set('Content-Disposition', `attachment; filename="nyzen-${code || 'card'}.png"`);
    }
    image.headers.set('Cache-Control', 'public, max-age=300, s-maxage=300');
    return image;
}
}),
];

//# sourceMappingURL=%5Broot-of-the-server%5D__16-ggea._.js.map