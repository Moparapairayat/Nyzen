<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#021A17">
  <meta name="description" content="NyZen — a calmer way to move through money.">
  <title>NyZen — Move with clarity</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap" rel="stylesheet">
  <style>
    :root { --ink:#071817; --jade:#007A6C; --jade-dark:#005A50; --mint:#8DEDD9; --gold:#E8B65A; --mist:#F4F7F6; --line:#DDE6E4; --muted:#66757A; }
    * { box-sizing:border-box; } html { scroll-behavior:smooth; } body { margin:0; color:var(--ink); background:var(--mist); font-family:Manrope,Arial,sans-serif; } a { color:inherit; text-decoration:none; }
    .shell { width:min(1160px, calc(100% - 48px)); margin:auto; } .eyebrow { display:flex; gap:9px; align-items:center; color:#9CEBDC; font:500 11px/1 'DM Mono',monospace; letter-spacing:.14em; text-transform:uppercase; } .eyebrow:before { content:''; width:22px; height:1px; background:currentColor; }
    header { position:absolute; z-index:4; top:0; width:100%; padding:23px 0; color:#f5fffd; } .nav { display:flex; justify-content:space-between; align-items:center; } .brand img { display:block; width:116px; height:auto; filter:brightness(0) invert(1); } .nav-links { display:flex; align-items:center; gap:28px; font-size:13px; font-weight:600; color:rgba(255,255,255,.76); } .nav-links a:not(.nav-cta):hover { color:#fff; } .nav-cta { padding:11px 17px; color:#09211e; background:var(--mint); border-radius:99px; }
    .hero { position:relative; overflow:hidden; min-height:788px; color:#fff; background:#021A17; } .hero:before { content:''; position:absolute; inset:0; background:radial-gradient(circle at 74% 32%, rgba(23,160,138,.28), transparent 23%), radial-gradient(circle at 56% 93%, rgba(0,122,108,.5), transparent 30%), linear-gradient(121deg, #021a17 19%, #063830 62%, #005548 100%); } .grid { position:absolute; inset:0; opacity:.15; background-image:linear-gradient(rgba(203,255,245,.35) 1px,transparent 1px),linear-gradient(90deg,rgba(203,255,245,.35) 1px,transparent 1px); background-size:78px 78px; mask-image:linear-gradient(to bottom,black,transparent 78%); }
    .hero-inner { position:relative; display:grid; grid-template-columns:1fr 1fr; min-height:788px; align-items:center; padding:145px 0 70px; } .hero-copy { max-width:600px; } h1 { margin:19px 0 24px; max-width:610px; font-size:clamp(46px,5.4vw,76px); line-height:1.02; letter-spacing:-.062em; font-weight:600; } h1 em { font-family:'Playfair Display',serif; font-weight:500; color:var(--mint); letter-spacing:-.07em; } .hero-copy>p { max-width:475px; margin:0; color:rgba(232,244,242,.75); font-size:17px; line-height:1.7; } .actions { display:flex; flex-wrap:wrap; gap:12px; margin-top:34px; } .button { display:inline-flex; align-items:center; gap:10px; padding:15px 21px; border-radius:99px; font-size:13px; font-weight:800; transition:transform .2s,background .2s; } .button:hover { transform:translateY(-2px); } .button.primary { background:var(--mint); color:#08211e; } .button.secondary { color:#fff; border:1px solid rgba(255,255,255,.27); } .arrow { font-size:18px; line-height:10px; }
    .proof { display:flex; align-items:center; gap:13px; margin-top:57px; color:rgba(255,255,255,.62); font-size:11px; font-weight:600; } .proof .orbs { display:flex; } .proof i { width:25px; height:25px; margin-right:-7px; border:2px solid #06342e; border-radius:50%; background:linear-gradient(140deg,#E8B65A,#8DEDD9); } .proof i:nth-child(2) { background:linear-gradient(140deg,#E8B65A,#007A6C); } .proof i:nth-child(3) { background:linear-gradient(140deg,#8DEDD9,#cf755e); }
    .device-scene { position:relative; height:570px; } .halo { position:absolute; width:470px; height:470px; right:-12px; top:25px; border:1px solid rgba(141,237,217,.2); border-radius:50%; box-shadow:0 0 0 55px rgba(141,237,217,.035),0 0 0 110px rgba(141,237,217,.025); } .phone { position:absolute; z-index:2; right:69px; top:25px; width:267px; height:540px; padding:8px; border:1px solid rgba(255,255,255,.47); border-radius:39px; background:#081111; transform:rotate(8deg); box-shadow:24px 31px 70px rgba(0,0,0,.38); } .screen { height:100%; overflow:hidden; border-radius:32px; padding:28px 19px; background:linear-gradient(164deg,#092d28,#006053); } .notch { width:88px; height:20px; margin:-22px auto 19px; border-radius:0 0 13px 13px; background:#071514; } .screen-top { display:flex; align-items:center; justify-content:space-between; font-size:9px; font-weight:700; } .screen-logo { display:flex; align-items:center; gap:5px; } .screen-logo img { width:19px; border-radius:5px; } .balance-tag { margin-top:30px; color:rgba(255,255,255,.62); font-size:10px; } .balance { margin:4px 0 22px; font:500 30px/1 'Playfair Display',serif; letter-spacing:-.06em; } .digital-card { position:relative; height:142px; overflow:hidden; padding:17px; border:1px solid rgba(255,255,255,.19); border-radius:18px; background:linear-gradient(140deg,#0B1D1B,#0c7c6b); box-shadow:inset 0 1px rgba(255,255,255,.13); } .digital-card:after { content:''; position:absolute; width:170px; height:170px; right:-45px; bottom:-113px; border:1px solid rgba(141,237,217,.6); border-radius:50%; } .chip { width:24px; height:17px; border-radius:4px; background:linear-gradient(135deg,#F6D792,#C9933A); } .card-number { margin-top:36px; font:500 11px 'DM Mono',monospace; letter-spacing:.15em; }.card-bottom { display:flex; justify-content:space-between; margin-top:9px; color:rgba(255,255,255,.65); font-size:7px; letter-spacing:.08em; } .quick { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-top:19px; } .quick div { display:grid; place-items:center; gap:5px; color:rgba(255,255,255,.75); font-size:7px; text-align:center; } .quick b { display:grid; place-items:center; width:35px; height:35px; border:1px solid rgba(255,255,255,.16); border-radius:12px; background:rgba(255,255,255,.09); font-size:17px; font-weight:400; } .activity { margin-top:20px; padding-top:13px; border-top:1px solid rgba(255,255,255,.14); } .activity small { color:rgba(255,255,255,.53); font-size:8px; } .activity-row { display:flex; align-items:center; justify-content:space-between; margin-top:10px; font-size:8px; } .activity-row span:first-child { display:flex; align-items:center; gap:7px; } .activity-row i { display:grid; place-items:center; width:22px; height:22px; border-radius:8px; background:rgba(141,237,217,.16); font-style:normal; color:var(--mint); }
    .float-note { position:absolute; z-index:3; left:-10px; top:304px; display:flex; gap:9px; align-items:center; padding:11px 13px; color:#163331; border:1px solid rgba(255,255,255,.78); border-radius:14px; background:rgba(248,255,253,.93); box-shadow:0 16px 35px rgba(0,0,0,.18); font-size:10px; font-weight:700; transform:rotate(-5deg); } .float-note strong { color:var(--jade); font-size:16px; } .float-note small { display:block; color:#748683; font-size:8px; font-weight:600; }
    .marquee { position:absolute; bottom:0; width:100%; overflow:hidden; padding:19px 0; border-top:1px solid rgba(255,255,255,.12); color:rgba(255,255,255,.62); white-space:nowrap; font:500 11px 'DM Mono',monospace; letter-spacing:.08em; text-transform:uppercase; } .marquee span { display:inline-block; animation:drift 25s linear infinite; } .marquee b { margin:0 34px; color:var(--gold); } @keyframes drift { to { transform:translateX(-20%); } }
    .intro { display:grid; grid-template-columns:.75fr 1.25fr; gap:110px; padding:130px 0 112px; } .intro .eyebrow { color:var(--jade); } .intro h2,.feature-copy h2,.closing h2 { margin:14px 0 0; font-size:clamp(34px,4vw,53px); line-height:1.07; letter-spacing:-.055em; font-weight:600; } .intro h2 em,.closing h2 em { font-family:'Playfair Display',serif; font-weight:500; } .intro-right { display:grid; grid-template-columns:1fr 1fr; gap:25px; padding-top:5px; } .intro-right p { grid-column:1/-1; max-width:515px; margin:0 0 16px; color:#536764; font-size:16px; line-height:1.7; } .principle { padding-top:22px; border-top:1px solid var(--line); } .principle b { display:block; margin-bottom:6px; font-size:14px; } .principle span { color:var(--muted); font-size:13px; line-height:1.55; }
    .feature { padding:95px 0; background:#e8efed; } .feature-grid { display:grid; grid-template-columns:1fr 1fr; gap:100px; align-items:center; } .feature-copy .eyebrow { color:var(--jade); } .feature-copy p { max-width:460px; color:#536764; line-height:1.7; font-size:15px; } .checklist { display:grid; gap:13px; margin-top:28px; } .check { display:flex; gap:12px; align-items:center; font-size:13px; font-weight:700; } .check i { display:grid; place-items:center; width:20px; height:20px; flex:0 0 auto; border-radius:50%; color:#fff; background:var(--jade); font-style:normal; font-size:11px; }
    .flow-card { position:relative; min-height:412px; padding:25px; overflow:hidden; border-radius:26px; background:#07221e; color:#fff; box-shadow:0 20px 50px rgba(5,49,43,.18); } .flow-card:before { content:''; position:absolute; width:420px; height:420px; right:-145px; top:-145px; border:1px solid rgba(141,237,217,.27); border-radius:50%; box-shadow:0 0 0 50px rgba(141,237,217,.035),0 0 0 100px rgba(141,237,217,.025); } .flow-label { position:relative; display:flex; align-items:center; justify-content:space-between; color:rgba(255,255,255,.56); font:11px 'DM Mono',monospace; } .flow-label b { color:var(--mint); font-weight:500; } .money-path { position:relative; display:grid; grid-template-columns:1fr 38px 1fr; align-items:center; margin-top:84px; } .node { min-height:130px; padding:18px; border:1px solid rgba(255,255,255,.15); border-radius:17px; background:rgba(255,255,255,.075); backdrop-filter:blur(10px); } .node-icon { display:grid; place-items:center; width:31px; height:31px; border-radius:10px; color:#09221e; background:var(--mint); font-size:16px; } .node small { display:block; margin-top:16px; color:rgba(255,255,255,.52); font-size:9px; }.node b { display:block; margin-top:4px; font-size:13px; }.path { height:1px; background:linear-gradient(90deg,var(--mint),rgba(141,237,217,.15)); }.path:after { content:'›'; display:block; width:18px; height:18px; margin:-9px auto; border-radius:50%; color:#09221e; background:var(--mint); text-align:center; line-height:17px; }.flow-foot { position:relative; display:flex; justify-content:space-between; margin-top:57px; padding-top:16px; border-top:1px solid rgba(255,255,255,.12); color:rgba(255,255,255,.58); font-size:10px; }.flow-foot strong { color:var(--gold); }
    .benefits { padding:120px 0; background:var(--mist); } .benefit-head { display:flex; align-items:end; justify-content:space-between; gap:30px; } .benefit-head .eyebrow { color:var(--jade); } .benefit-head h2 { margin:13px 0 0; font-size:clamp(34px,4vw,52px); line-height:1.05; letter-spacing:-.055em; }.benefit-head p { max-width:295px; margin:0 0 4px; color:var(--muted); font-size:14px; line-height:1.65; }.benefit-grid { display:grid; grid-template-columns:repeat(3,1fr); margin-top:51px; border-top:1px solid var(--line); }.benefit { min-height:220px; padding:29px 27px 25px 0; border-bottom:1px solid var(--line); }.benefit:not(:nth-child(3n+1)) { padding-left:27px; border-left:1px solid var(--line); }.benefit-icon { display:grid; place-items:center; width:42px; height:42px; margin-bottom:40px; border-radius:14px; color:var(--jade); background:#dff3ee; font-size:21px; }.benefit b { display:block; margin-bottom:8px; font-size:14px; }.benefit p { margin:0; color:var(--muted); font-size:12px; line-height:1.65; }
    .closing { position:relative; overflow:hidden; padding:107px 0; color:#fff; background:#021A17; text-align:center; }.closing:before { content:''; position:absolute; left:50%; top:-290px; width:800px; height:580px; border:1px solid rgba(141,237,217,.16); border-radius:50%; transform:translateX(-50%); box-shadow:0 0 0 85px rgba(141,237,217,.025),0 0 0 170px rgba(141,237,217,.018); }.closing .eyebrow { position:relative; justify-content:center; }.closing h2 { position:relative; max-width:670px; margin:18px auto 21px; }.closing p { position:relative; max-width:460px; margin:0 auto; color:rgba(255,255,255,.7); line-height:1.7; font-size:15px; }.closing .actions { position:relative; justify-content:center; margin-top:31px; }
    footer { padding:29px 0; color:#697b78; background:#edf2f1; font-size:11px; }.footer-row { display:flex; justify-content:space-between; align-items:center; gap:20px; }.footer-brand { display:flex; align-items:center; gap:9px; color:#18302d; font-weight:800; letter-spacing:-.04em; }.footer-brand img { width:25px; height:25px; border-radius:7px; }.footer-links { display:flex; gap:21px; }.footer-links a:hover { color:var(--jade); }
    @media (max-width:800px) { .shell { width:min(100% - 36px,620px); } .nav-links a:not(.nav-cta) { display:none; }.hero,.hero-inner { min-height:auto; }.hero-inner { display:block; padding:137px 0 104px; }.device-scene { display:none; } .proof { margin-top:43px; }.intro,.feature-grid { grid-template-columns:1fr; gap:44px; }.intro { padding:86px 0; }.intro-right { padding-top:0; }.feature { padding:74px 0; }.feature-grid { gap:45px; }.benefits { padding:80px 0; }.benefit-head { display:block; }.benefit-head p { margin-top:19px; }.benefit-grid { grid-template-columns:1fr; margin-top:35px; }.benefit { min-height:0; padding:25px 0; }.benefit:not(:nth-child(3n+1)) { padding-left:0; border-left:0; }.benefit-icon { margin-bottom:19px; }.closing { padding:85px 0; }.footer-row { align-items:flex-start; flex-direction:column; }.footer-links { flex-wrap:wrap; gap:12px 18px; } }
    .elevate-hero-wrapper {
      position: relative;
      background-color: #030616;
      background-image: 
        radial-gradient(ellipse 65% 55% at 76% 40%, rgba(14, 38, 120, 0.48) 0%, rgba(6, 17, 60, 0.22) 55%, transparent 75%),
        radial-gradient(ellipse 45% 45% at 20% 25%, rgba(10, 22, 60, 0.25) 0%, transparent 65%);
      color: #ffffff;
      min-height: 860px;
      overflow: hidden;
      padding: 0 0 44px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    .elevate-header { position: relative; z-index: 50; width: 100%; padding: 24px 24px 0; }
    .header-container { display: flex; align-items: center; justify-content: space-between; width: min(100%, 1020px); margin: 0 auto; padding: 8px 10px 8px 22px; background: rgba(14, 23, 62, 0.55); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 9999px; box-shadow: 0 12px 35px rgba(0, 0, 0, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.12); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); }
    .brand-link { display: flex; align-items: center; gap: 10px; text-decoration: none; }
    .brand-icon-box { width: 30px; height: 30px; border-radius: 8px; background: #ffffff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .brand-text { font-size: 19px; font-weight: 700; color: #ffffff; letter-spacing: -0.03em; }
    .header-nav-group { display: flex; align-items: center; gap: 28px; }
    .header-nav { display: flex; align-items: center; gap: 26px; }
    .header-nav a { color: #ffffff; font-size: 13.5px; font-weight: 600; text-decoration: none; white-space: nowrap; }
    .header-nav a:hover { opacity: 0.8; }
    .download-app-btn { display: inline-flex; align-items: center; justify-content: center; padding: 10px 22px; border-radius: 9999px; background: linear-gradient(135deg, #3742fa 0%, #2f35d0 100%); color: #ffffff; font-size: 13.5px; font-weight: 700; text-decoration: none; box-shadow: 0 4px 16px rgba(55, 66, 250, 0.4); white-space: nowrap; }
    .download-app-btn:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(55, 66, 250, 0.55); }
    .elevate-grid { position: relative; z-index: 10; display: grid; grid-template-columns: 1.16fr 0.84fr; gap: 64px; align-items: center; width: min(100% - 64px, 1340px); margin: 36px auto 0; min-height: 580px; }
    .elevate-copy { display: flex; flex-direction: column; }
    .elevate-headline { margin: 0; display: flex; flex-direction: column; font-size: clamp(48px, 5.2vw, 76px); font-weight: 900; letter-spacing: -0.045em; line-height: 0.96; text-transform: uppercase; }
    .headline-muted { color: #636e8e; }
    .headline-bright { color: #ffffff; }
    .elevate-subtext { max-width: 490px; margin: 26px 0 34px; color: #929db8; font-size: 18px; line-height: 1.55; }
    .elevate-store-badges { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .store-pill-btn { display: inline-flex; align-items: center; gap: 12px; background: #000000; border: 1.5px solid rgba(255, 255, 255, 0.45); border-radius: 9999px; padding: 8px 24px 8px 18px; color: #ffffff; text-decoration: none; }
    .store-pill-text small { font-size: 8.5px; font-weight: 500; letter-spacing: 0.04em; color: #cbd5e1; line-height: 1.1; text-transform: uppercase; display: block; }
    .store-pill-text b { font-size: 15px; font-weight: 700; color: #ffffff; line-height: 1.15; }
    .elevate-disclaimer { max-width: 480px; margin: 28px 0 0; color: #5e6888; font-size: 11.5px; line-height: 1.55; }
    .elevate-rate-card { width: 100%; max-width: 470px; justify-self: end; background: rgba(18, 28, 68, 0.72); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 24px; padding: 32px 34px; box-shadow: 0 28px 70px rgba(0, 3, 18, 0.55); backdrop-filter: blur(18px); }
    .card-input-group { display: flex; flex-direction: column; }
    .input-group-label { font-size: 13.5px; font-weight: 500; color: #8c98b6; margin-bottom: 9px; }
    .input-row-box { display: flex; align-items: center; justify-content: space-between; background: #172147; border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 13px 18px; }
    .rate-number-input, .rate-number-output { color: #ffffff; font-size: 21px; font-weight: 700; }
    .currency-badge { display: inline-flex; align-items: center; gap: 8px; color: #ffffff; }
    .rate-breakdown { margin: 14px 0 12px; display: flex; flex-direction: column; gap: 7px; }
    .breakdown-line { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
    .calc-val { color: #b8c2db; font-weight: 500; }
    .calc-lbl { color: #7e8aa6; font-weight: 500; }
    .breakdown-separator { height: 1px; background: rgba(255, 255, 255, 0.08); margin: 5px 0; }
    .get-rate-cta-btn { width: 100%; background: #ffffff; color: #070d22; border: none; border-radius: 9999px; padding: 16px; font-size: 15.5px; font-weight: 800; cursor: pointer; margin-top: 24px; }
    .elevate-trust-strip { position: relative; z-index: 10; display: flex; align-items: center; justify-content: space-between; gap: 16px; width: min(100% - 48px, 1380px); margin: 48px auto 0; padding: 24px 0 0; border-top: 1px solid rgba(255, 255, 255, 0.08); flex-wrap: nowrap; }
    .trust-cell { display: flex; align-items: center; gap: 9px; flex-shrink: 0; }
    .gold-stars { color: #fbbf24; letter-spacing: 2px; font-size: 13px; }
    .gold-stars-mini { color: #fbbf24; letter-spacing: 1px; font-size: 10px; }
    .trust-label-bold { color: #d1d5e5; font-size: 11px; font-weight: 600; white-space: nowrap; }
    .trust-detail { display: flex; flex-direction: column; gap: 1px; max-width: 190px; }
    .trust-title { font-size: 11px; font-weight: 700; color: #ffffff; line-height: 1.2; white-space: nowrap; }
    .trust-sub { font-size: 9px; line-height: 1.3; color: #8b97b6; }
    .trust-icon-disc { width: 34px; height: 34px; border-radius: 50%; background: #18234a; border: 1px solid rgba(255, 255, 255, 0.08); display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #ffffff; }
  </style>
</head>
<body>
  <main id="top">
    <section class="elevate-hero-wrapper">
      <header class="elevate-header">
        <div class="header-container">
          <a href="#top" class="brand-link">
            <div class="brand-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 4L3.5 19h5.5l3-5.5 3 5.5h5.5L12 4z" fill="#030616" stroke="#030616" stroke-width="0.5" stroke-linejoin="round"/></svg>
            </div>
            <span class="brand-text">ElevatePay</span>
          </a>
          <div class="header-nav-group">
            <nav class="header-nav">
              <a href="#why">About</a>
              <a href="#experience">Blog</a>
              <a href="#security">Business</a>
              <a href="#join">Feature Roadmap</a>
            </nav>
            <a class="download-app-btn" href="#join">Download App</a>
          </div>
        </div>
      </header>

      <div class="elevate-grid">
        <div class="elevate-copy">
          <h1 class="elevate-headline">
            <span class="headline-muted">YOUR PASSPORT</span>
            <span class="headline-bright">TO U.S. BANKING</span>
          </h1>
          <p class="elevate-subtext">Your talent is global. It's time your income was too – receive, send and save in USD easily, wherever your work takes you.</p>
          <div class="elevate-store-badges">
            <a href="#join" class="store-pill-btn">
              <svg width="22" height="24" viewBox="0 0 170 170" fill="currentColor"><path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.59-7.71-11.66-14.01-6.19-9.61-10.9-20.3-14.13-32.07-3.23-11.77-4.85-23.01-4.85-33.72 0-14.36 3.63-26.24 10.89-35.64 7.26-9.4 16.5-14.18 27.72-14.35 4.9 0 10.45 1.25 16.65 3.76 6.2 2.51 10.23 3.82 12.09 3.93 1.48-.11 5.86-1.54 13.14-4.29 7.28-2.75 13.54-3.93 18.78-3.54 14.59 1.1 26.22 6.66 34.89 16.68-12.85 7.74-19.12 18.57-18.81 32.5.21 10.89 4.29 20.15 12.24 27.78 3.92 3.81 8.38 6.75 13.38 8.81-2.94 8.71-6.32 17.2-10.14 25.46zM119.22 33.15c0-7.39 2.65-14.28 7.95-20.67 5.3-6.39 11.95-10.55 19.95-12.48.54 1.41.81 2.83.81 4.25 0 7.39-2.61 14.39-7.83 21-5.22 6.61-11.97 10.74-20.25 12.39-.11-1.42-.63-2.91-.63-4.49z"/></svg>
              <span class="store-pill-text"><small>Download on the</small><b>App Store</b></span>
            </a>
            <a href="#join" class="store-pill-btn">
              <svg width="21" height="22" viewBox="0 0 24 24" fill="none"><path d="M3.6 1.4c-.4.4-.6 1-.6 1.8v17.6c0 .8.2 1.4.6 1.8l.1.1 9.9-9.9v-.2L3.7 1.3l-.1.1z" fill="#4285F4"/><path d="M16.9 16l-3.3-3.3v-.2l3.3-3.3.1.1 3.9 2.2c1.1.6 1.1 1.7 0 2.3l-4 2.2z" fill="#FBBC04"/><path d="M13.6 12.5L3.6 22.5c.4.4 1.1.5 1.9.1l11.4-6.5-3.3-3.6z" fill="#EA4335"/><path d="M13.6 12.5l3.3-3.6L5.5 2.4c-.8-.4-1.5-.3-1.9.1l10 10z" fill="#34A853"/></svg>
              <span class="store-pill-text"><small>GET IT ON</small><b>Google Play</b></span>
            </a>
          </div>
          <p class="elevate-disclaimer">Elevate Pay is a fintech company, not an FDIC-insured bank. Banking services provided through Merchants Commercial Bank, Member FDIC ⓘ</p>
        </div>

        <div class="elevate-rate-card">
          <div class="card-input-group">
            <label class="input-group-label">You send exactly</label>
            <div class="input-row-box">
              <span class="rate-number-output">500</span>
              <div class="currency-badge">
                <svg width="22" height="15" viewBox="0 0 640 480" style="border-radius:2px;"><path fill="#bd3d44" d="M0 0h640v480H0z"/><path stroke="#fff" stroke-width="37" d="M0 55.4h640M0 129.2h640M0 203.1h640M0 277h640M0 350.8h640M0 424.6h640"/><path fill="#192f5d" d="M0 0h260v258.5H0z"/><circle cx="130" cy="129" r="70" fill="#ffffff" opacity="0.4"/></svg>
                <b>USD</b> <span>⌄</span>
              </div>
            </div>
          </div>
          <div class="rate-breakdown">
            <div class="breakdown-line"><span class="calc-val">− $4.5</span><span class="calc-lbl">Our fee</span></div>
            <div class="breakdown-separator"></div>
            <div class="breakdown-line"><span class="calc-val">− $495.5</span><span class="calc-lbl">Total amount we'll convert</span></div>
            <div class="breakdown-line"><span class="calc-val">× $1.00 = EGP 51.85</span><span class="calc-lbl">Live rate ⓘ</span></div>
          </div>
          <div class="card-input-group">
            <label class="input-group-label">You'll receive</label>
            <div class="input-row-box">
              <span class="rate-number-output">25691.67</span>
              <div class="currency-badge">
                <svg width="22" height="15" viewBox="0 0 900 600" style="border-radius:2px;"><path fill="#c8102e" d="M0 0h900v200H0z"/><path fill="#ffffff" d="M0 200h900v200H0z"/><path fill="#000000" d="M0 400h900v200H0z"/><circle cx="450" cy="300" r="28" fill="#c49a45"/></svg>
                <b>EGP</b> <span>⌄</span>
              </div>
            </div>
          </div>
          <button type="button" class="get-rate-cta-btn">Get this rate</button>
        </div>
      </div>

      <div class="elevate-trust-strip">
        <div class="trust-cell"><div class="gold-stars">★★★★★</div><span class="trust-label-bold">4.8 from 1,600+ ratings</span></div>
        <div class="trust-cell">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M3.6 1.4c-.4.4-.6 1-.6 1.8v17.6c0 .8.2 1.4.6 1.8l.1.1 9.9-9.9v-.2L3.7 1.3l-.1.1z" fill="#4285F4"/><path d="M16.9 16l-3.3-3.3v-.2l3.3-3.3.1.1 3.9 2.2c1.1.6 1.1 1.7 0 2.3l-4 2.2z" fill="#FBBC04"/><path d="M13.6 12.5L3.6 22.5c.4.4 1.1.5 1.9.1l11.4-6.5-3.3-3.6z" fill="#EA4335"/><path d="M13.6 12.5l3.3-3.6L5.5 2.4c-.8-.4-1.5-.3-1.9.1l10 10z" fill="#34A853"/></svg>
          <div class="trust-detail"><div class="gold-stars-mini">★★★★★</div><span class="trust-sub"><b>4.7</b> stars from 5.38K reviews</span></div>
        </div>
        <div class="trust-cell"><div class="trust-icon-disc"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="2" width="4" height="4" rx="1"/><rect x="10" y="2" width="4" height="4" rx="1"/><rect x="18" y="2" width="4" height="4" rx="1"/><rect x="6" y="6" width="4" height="4" rx="1"/><rect x="14" y="6" width="4" height="4" rx="1"/><rect x="2" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="18" y="10" width="4" height="4" rx="1"/><rect x="6" y="14" width="4" height="4" rx="1"/><rect x="14" y="14" width="4" height="4" rx="1"/><rect x="2" y="18" width="4" height="4" rx="1"/><rect x="10" y="18" width="4" height="4" rx="1"/><rect x="18" y="18" width="4" height="4" rx="1"/></svg></div><div class="trust-detail"><span class="trust-title">PLAID Enabled</span><span class="trust-sub">Connect to IBKR, Rocket Money and 12k+ institutions</span></div></div>
        <div class="trust-cell"><span style="font-size:20px;">🥇</span><div class="trust-detail"><span style="font-size:9px;font-weight:700;color:#f59e0b;">PRODUCT HUNT</span><span class="trust-title">#1 Product of the Day</span></div></div>
        <div class="trust-cell"><div class="trust-icon-disc"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="#ffffff"/><path d="M9 12l2 2 4-4" stroke="#172147" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div class="trust-detail"><span class="trust-title">FDIC Insurance Coverage</span><span class="trust-sub">Deposits up to $250K, Member FDIC</span></div></div>
        <div class="trust-cell">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="6" fill="#0071E3"/><path d="M12 5.5l-5.5 10.5h2.4l1.1-2.2h4l1.1 2.2h2.4L12 5.5zm0 4.2l1.3 2.6h-2.6L12 9.7z" fill="#ffffff"/></svg>
          <div class="trust-detail"><div class="gold-stars-mini">★★★★★</div><span class="trust-sub"><b>4.7</b> from 1600+ ratings</span></div>
        </div>
      </div>
    </section>
    <section class="shell intro" id="why"><div><div class="eyebrow">A new money rhythm</div><h2>Less friction.<br><em>More life.</em></h2></div><div class="intro-right"><p>Money should make room for your life, not take it over. NyZen brings the essential moments together in a space that feels calm, clear and entirely yours.</p><div class="principle"><b>Designed to feel obvious</b><span>A considered experience that helps you do what you came to do—then get back to living.</span></div><div class="principle"><b>Made for every day</b><span>From a quick transfer to your longer-term goals, it all moves at your pace.</span></div></div></section>
    <section class="feature" id="experience"><div class="shell feature-grid"><div class="feature-copy"><div class="eyebrow">One flow, not more tabs</div><h2>Your money, finally in <em>flow.</em></h2><p>Keep the essentials close. See what matters, make your next move, and leave the mental clutter behind.</p><div class="checklist"><div class="check"><i>✓</i>Send and receive in a few clear steps</div><div class="check"><i>✓</i>Bring savings goals into view</div><div class="check"><i>✓</i>Stay close to every movement</div></div></div><div class="flow-card"><div class="flow-label"><span>TODAY’S FLOW</span><b>● In motion</b></div><div class="money-path"><div class="node"><div class="node-icon">↓</div><small>INCOMING</small><b>$2,450.00</b></div><div class="path"></div><div class="node"><div class="node-icon">◎</div><small>YOUR SPACE</small><b>$8,420.50</b></div></div><div class="flow-foot"><span>Clear where it counts</span><strong>+</strong></div></div></div></section>
    <section class="benefits" id="security"><div class="shell"><div class="benefit-head"><div><div class="eyebrow">A better baseline</div><h2>Everything essential.<br>Nothing extra.</h2></div><p>NyZen is deliberately quiet, so your decisions can be confident and your attention stays where it belongs.</p></div><div class="benefit-grid"><article class="benefit"><div class="benefit-icon">◌</div><b>Clear by design</b><p>Thoughtful details give every balance, action and next step a clear place.</p></article><article class="benefit"><div class="benefit-icon">↗</div><b>Money that moves</b><p>Move between the moments of your financial life without changing your rhythm.</p></article><article class="benefit"><div class="benefit-icon">✦</div><b>Progress in view</b><p>Make space for what you are building, one intentional decision at a time.</p></article></div></div></section>
    <section class="closing" id="join"><div class="shell"><div class="eyebrow">Your next move, softened</div><h2>Make room for the life you’re <em>moving toward.</em></h2><p>Meet the calmer side of money. NyZen is a place to keep moving, with clarity.</p><div class="actions"><a class="button primary" href="mailto:hello@nyzen.app?subject=I%20want%20to%20join%20NyZen">Join NyZen <span class="arrow">↗</span></a></div></div></section>
  </main>
  <footer><div class="shell footer-row"><div class="footer-brand"><img src="{{ asset('brand/nyzen-mark.png') }}" alt="">NyZen</div><span>© {{ date('Y') }} NyZen. Move with clarity.</span><div class="footer-links"><a href="#top">Top</a><a href="mailto:hello@nyzen.app">Contact</a><a href="#security">Experience</a></div></div></footer>
</body>
</html>
