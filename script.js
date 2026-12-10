/* =========================================================================
   LAYLATNA — wedding invitation logic
   -------------------------------------------------------------------------
   1. CONFIG ............ every editable wedding setting lives here
   2. Helpers ........... time-zone maths, DOM utilities
   3. Page features ..... bindings, reveal, countdown, calendar, ICS, venue,
                          music, RSVP
   4. Opening ........... curtains -> envelope -> seal -> light bloom
   5. Couple scene ...... layered SVG puppet + procedural dress + particles
   ========================================================================= */
(function () {
  'use strict';

  /* ======================================================================
     1. CONFIG — change wedding details here (nothing else needs editing)
     ====================================================================== */
  const CONFIG = {
    groom: 'محمد',
    bride: 'سارة',

    // Event date/time are wall-clock values in `timezone`.
    date: { year: 2026, month: 12, day: 15 },
    time: { hour: 16, minute: 0 },
    timezone: 'Asia/Gaza',
    fallbackUtcOffsetMinutes: 120,   // used only if the browser lacks Intl time-zone data
    
    venue: 'صالة الجزيرة',
    displayTime: 'الساعة الرابعة عصراً',
    displayDate: null,               // null = built automatically from `date`

    // Telegram bot: every RSVP is sent to this chat. NOTE: anything in this file is
    // public once the site is online, so anyone can read the token.
    telegram: { token: '9018743635:AAEmN2BKbuholXo8yWaZIYIORAdPTaQqV9k', chatId: '5584780867' },

    // Optional: URL of a backend that accepts the RSVP as a JSON POST
    // (e.g. a Google Apps Script web app). Empty = responses stay on the device.
    rsvpEndpoint: '',

    music: { src: 'love-story.mp3', volume: 0.55 },

    text: {
      countdownDone: 'اليوم يوم فرحتنا',
      eventNote: 'موعد ليلة العمر',
      musicError: 'تعذّر تشغيل الموسيقى',
      heart: '❤️'
    }
  };

  /* ======================================================================
     2. HELPERS
     ====================================================================== */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad2 = n => String(n).padStart(2, '0');
  const heartHTML = '<span class="emoji" role="img" aria-label="قلب">' + CONFIG.text.heart + '</span>';

  const WEEKDAYS_SAT_FIRST = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
  const WEEKDAYS_BY_JS_DAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /** Offset (ms) of `timeZone` from UTC at the UTC instant `utcMs`. */
  function tzOffsetMs(utcMs, timeZone) {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric'
    });
    const p = {};
    dtf.formatToParts(new Date(Math.floor(utcMs / 1000) * 1000)).forEach(x => { p[x.type] = x.value; });
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return asUtc - Math.floor(utcMs / 1000) * 1000;
  }

  /** Convert a wall-clock time in an IANA zone to a UTC timestamp (ms). */
  function zonedTimeToUtcMs(y, mo, d, h, mi, timeZone) {
    const naive = Date.UTC(y, mo - 1, d, h, mi);
    try {
      let t = naive - tzOffsetMs(naive, timeZone);
      const off2 = tzOffsetMs(t, timeZone);       // second pass handles DST edges
      t = naive - off2;
      return t;
    } catch (e) {
      return naive - CONFIG.fallbackUtcOffsetMinutes * 60000;
    }
  }

  const TARGET_MS = zonedTimeToUtcMs(CONFIG.date.year, CONFIG.date.month, CONFIG.date.day,
    CONFIG.time.hour, CONFIG.time.minute, CONFIG.timezone);

  function weekdayOfDate(y, m, d) { return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }

  const displayDate = CONFIG.displayDate ||
    (WEEKDAYS_BY_JS_DAY[weekdayOfDate(CONFIG.date.year, CONFIG.date.month, CONFIG.date.day)] + ' ' +
     CONFIG.date.day + ' ' + MONTHS[CONFIG.date.month - 1] + ' ' + CONFIG.date.year);
  const namesText = CONFIG.groom + ' & ' + CONFIG.bride;

  let toastTimer;
  function toast(msg) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  /* ======================================================================
     3. PAGE FEATURES
     ====================================================================== */

  /* ---- 3.1 Bind CONFIG values into the markup ---- */
  function bindConfig() {
    const map = {
      groom: CONFIG.groom, bride: CONFIG.bride, names: namesText, venue: CONFIG.venue,
      displayDate, displayTime: CONFIG.displayTime,
      shortDate: CONFIG.date.day + ' · ' + pad2(CONFIG.date.month) + ' · ' + CONFIG.date.year
    };
    $$('[data-bind]').forEach(el => { const v = map[el.dataset.bind]; if (v != null) el.textContent = v; });
    document.title = 'ليلتنا | دعوة زفاف ' + CONFIG.groom + ' و' + CONFIG.bride;
    const mt = $('.section--calendar .section__title');
    if (mt) mt.textContent = MONTHS[CONFIG.date.month - 1] + ' ' + CONFIG.date.year;
  }

  /* ---- 3.3 Word-by-word reveal for the invitation message ---- */
  function splitMessageWords() {
    const root = $('#message-text'); if (!root) return;
    let i = 0;
    $$('p', root).forEach(p => {
      Array.from(p.childNodes).forEach(node => {
        if (node.nodeType === 3) {
          const frag = document.createDocumentFragment();
          node.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w'; w.style.setProperty('--i', i++); w.textContent = part; frag.appendChild(w);
          });
          p.replaceChild(frag, node);
        } else if (node.nodeType === 1) {
          node.classList.add('w'); node.style.setProperty('--i', i++);
        }
      });
    });
  }

  let revealStarted = false;
  function startReveals() {
    if (revealStarted) return; revealStarted = true;
    const targets = $$('.reveal, #message-text');
    if (!('IntersectionObserver' in window)) { targets.forEach(t => t.classList.add('in')); return; }
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
    targets.forEach(t => io.observe(t));
  }

  /* ---- 3.4 Live countdown ---- */
  function initCountdown() {
    const els = { d: $('#cd-days'), h: $('#cd-hours'), m: $('#cd-minutes'), s: $('#cd-seconds') };
    const last = {};
    function set(k, val) {
      const txt = pad2(val);
      if (last[k] === txt) return; last[k] = txt;
      els[k].textContent = txt;
      if (!reduceMotion && k !== 'd') { els[k].classList.remove('tick'); void els[k].offsetWidth; els[k].classList.add('tick'); }
    }
    function done() {
      const sec = $('#countdown-section'); sec.classList.add('is-celebrating');
      const msg = $('#countdown-done'); msg.innerHTML = CONFIG.text.countdownDone + ' ' + heartHTML; msg.hidden = false;
    }
    function tick() {
      const diff = TARGET_MS - Date.now();
      if (diff <= 0) { set('d', 0); set('h', 0); set('m', 0); set('s', 0); done(); return; }
      const s = Math.floor(diff / 1000);
      set('d', Math.floor(s / 86400)); set('h', Math.floor(s % 86400 / 3600));
      set('m', Math.floor(s % 3600 / 60)); set('s', s % 60);
      setTimeout(tick, 1000 - (Date.now() % 1000) + 5);   // stay aligned to real seconds
    }
    tick();
  }

  /* ---- 3.5 Calendar (month of the event) ---- */
  function initCalendar() {
    const { year, month, day } = CONFIG.date;
    const root = $('#calendar'); if (!root) return;
    const grid = document.createElement('div'); grid.className = 'cal-grid';
    WEEKDAYS_SAT_FIRST.forEach(n => { const c = document.createElement('div'); c.className = 'cal-dow'; c.textContent = n; grid.appendChild(c); });
    const offset = (weekdayOfDate(year, month, 1) + 1) % 7;          // Saturday-first week
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let i = 0; i < offset; i++) grid.appendChild(document.createElement('div'));
    const note = $('#calendar-note');
    for (let d = 1; d <= count; d++) {
      if (d === day) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'cal-day cal-day--event'; b.textContent = d;
        b.setAttribute('aria-label', d + ' ' + MONTHS[month - 1] + ' ' + year + ' — ' + CONFIG.text.eventNote);
        b.addEventListener('click', () => {
          note.classList.remove('is-plain'); note.innerHTML = CONFIG.text.eventNote + ' ' + heartHTML;
          note.classList.remove('show'); void note.offsetWidth; note.classList.add('show');
        });
        grid.appendChild(b);
      } else {
        const s = document.createElement('div'); s.className = 'cal-day'; s.textContent = d; grid.appendChild(s);
      }
    }
    root.appendChild(grid);
  }

  /* ---- 3.8 Background music (starts at once, or on the first touch if the browser blocks autoplay) ---- */
  function initMusic() {
    const audio = $('#bgm'); if (!audio) return;
    audio.volume = CONFIG.music.volume;
    audio.src = CONFIG.music.src;
    let resumeAfterHidden = false;
    const tryPlay = () => { const p = audio.play(); return p && p.then ? p.then(() => true, () => false) : Promise.resolve(true); };
    // 1) try immediately; 2) if the browser blocks it, retry on the first real gesture (touch/click/key).
    tryPlay().then(ok => {
      if (ok) return;
      const evs = ['touchend', 'pointerup', 'click', 'keydown'];
      const off = () => evs.forEach(n => window.removeEventListener(n, retry, true));
      function retry() { tryPlay().then(done => { if (done) off(); }); }
      evs.forEach(n => window.addEventListener(n, retry, { capture: true, passive: true }));
    });
    document.addEventListener('visibilitychange', () => {   // pause in background, resume on return
      if (document.hidden && !audio.paused) { resumeAfterHidden = true; audio.pause(); }
      else if (!document.hidden && resumeAfterHidden) { resumeAfterHidden = false; audio.play().catch(() => {}); }
    });
  }

  /* ---- 3.9 RSVP ---- */
  function initRSVP() {
    const form = $('#rsvp-form'); if (!form) return;
    const nameEl = $('#rsvp-name');
    const errs = { name: $('#err-name'), attendance: $('#err-attendance') };
    const setErr = (k, msg) => { errs[k].textContent = msg; const f = errs[k].closest('.field'); if (f) f.classList.toggle('has-error', !!msg); };
    const attendance = () => { const c = form.querySelector('input[name="attendance"]:checked'); return c ? c.value : ''; };

    form.addEventListener('change', e => {
      if (e.target.name === 'attendance') {
        setErr('attendance', '');
      }
    });
    nameEl.addEventListener('input', () => setErr('name', ''));

    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = nameEl.value.trim().replace(/\s+/g, ' ');
      const att = attendance();
      let ok = true, first = null;
      if (name.length < 2) { setErr('name', 'يرجى كتابة الاسم'); ok = false; first = first || nameEl; } else setErr('name', '');
      if (!att) { setErr('attendance', 'يرجى اختيار تأكيد الحضور'); ok = false; first = first || form.querySelector('input[name="attendance"]'); } else setErr('attendance', '');
      if (!ok) { first && first.focus(); return; }

      const record = { name, attending: att === 'yes', submittedAt: new Date().toISOString() };
      try {                                                        // device-local copy only
        const all = JSON.parse(localStorage.getItem('laylatna:rsvp') || '[]'); all.push(record);
        localStorage.setItem('laylatna:rsvp', JSON.stringify(all));
      } catch (err) { /* storage unavailable: ignore */ }
      if (CONFIG.rsvpEndpoint) {
        fetch(CONFIG.rsvpEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(record) }).catch(() => {});
      }
      sendToTelegram(record);
      showConfirmation(record);
    });
  }

  function sendToTelegram(r) {
    const t = CONFIG.telegram; if (!t || !t.token || !t.chatId) return;
    const when = new Date(r.submittedAt).toLocaleString('ar-EG', { timeZone: CONFIG.timezone, dateStyle: 'medium', timeStyle: 'short' });
    const text = (r.attending ? '✅ تأكيد حضور' : '❌ اعتذار عن الحضور') + '\n👤 الاسم: ' + r.name + '\n🕒 ' + when + '\n💍 زفاف ' + CONFIG.groom + ' و' + CONFIG.bride;
    try {
      fetch('https://api.telegram.org/bot' + t.token + '/sendMessage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: t.chatId, text }), keepalive: true
      }).catch(() => {});
    } catch (err) { /* never block the guest's confirmation */ }
  }

  function showConfirmation(r) {
    const form = $('#rsvp-form'), box = $('#rsvp-confirm');
    const title = $('#confirm-title'); title.textContent = 'شكراً لكم يا ' + r.name;
    const text = $('#confirm-text');
    if (r.attending) {
      text.innerHTML = 'تم استلام تأكيد حضوركم بكل سرور. بانتظاركم في ليلة العمر ' + heartHTML;
    } else {
      text.innerHTML = 'وصلنا اعتذاركم، ونتمنى لكم كل الخير ' + heartHTML;
    }
    form.hidden = true; box.hidden = false; box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }

  /* ======================================================================
     4. OPENING SEQUENCE
     ====================================================================== */
  let sceneApi = null;
  let openingFinished = false;
  function finishOpening(fast) {
    if (openingFinished) return; openingFinished = true;
    const op = $('#opening');
    document.documentElement.classList.remove('is-locked'); document.body.classList.remove('is-locked');
    window.scrollTo(0, 0);
    if (fast) op.style.transitionDuration = '.5s';
    op.classList.add('is-leaving');
    op.classList.add('is-done');
    startReveals();
    // Staged entrance: overlay fades -> scene glides in -> particles/animation start (never all at once)
    setTimeout(() => { const pg = $('#invitation'); pg && pg.classList.add('is-entered'); }, fast ? 120 : 450);
    if (sceneApi) sceneApi.arm();
    setTimeout(() => { op.setAttribute('aria-hidden', 'true'); op.style.display = 'none'; const fxc = $('#opening-fx'); if (fxc) { fxc.width = 0; fxc.height = 0; } }, fast ? 800 : 1700);   // hide (cheap) instead of removing a large subtree mid-animation
  }

  function initOpening() {
    const op = $('#opening'), seal = $('#seal'), env = $('#envelope'), hint = $('#envelope-hint');
    const k = reduceMotion ? 0.02 : 1;
    const OPEN_MS = 3900;                      // must match the .curtain transition (3.9s)

    // Build the fabric: 9 fold strips + a gold trim on the inner edge of each curtain.
    $$('.curtain', op).forEach(cu => {
      for (let i = 0; i < 9; i++) { const f = document.createElement('i'); f.style.setProperty('--n', i); cu.appendChild(f); }
      const trim = document.createElement('b'); trim.className = 'trim'; cu.appendChild(trim);
    });
    const fx = makeFx($('#opening-fx'), op, { sparks: 26, petals: 12, seed: 11, ramp: [0.5, 1, 4] });

    function run() {
      // 1) curtains stay closed ~1.5s, 2) golden glow on the seam, 3) curtains part, 4) envelope after they finish
      setTimeout(() => { op.classList.add('is-glow'); fx.start(); }, 1500 * k);
      setTimeout(() => op.classList.add('is-open'), 2400 * k);
      setTimeout(() => {
        op.classList.add('is-revealed');
        setTimeout(() => { seal.disabled = false; env.classList.add('is-ready'); seal.focus({ preventScroll: true }); }, 1600 * k);
      }, (2400 + OPEN_MS) * k);
    }
    // Start once the custom font is ready, so the names never flash in a fallback face.
    const root = document.documentElement;
    if (root.classList.contains('fonts-ready')) run();
    else new MutationObserver((m, o) => { if (root.classList.contains('fonts-ready')) { o.disconnect(); run(); } }).observe(root, { attributes: true, attributeFilter: ['class'] });

    seal.addEventListener('click', () => {
      if (seal.disabled || env.classList.contains('is-open')) return;
      seal.disabled = true; hint.classList.add('is-hidden');
      env.classList.add('is-open');                                   // flap opens, letter rises
      setTimeout(() => env.classList.add('is-out'), 2500 * k);        // envelope sinks away, letter stays in light
      setTimeout(() => { op.classList.add('is-bloom'); if (sceneApi) sceneApi.arm(); }, 3000 * k);   // golden light blooms; scene warms up hidden beneath it
      setTimeout(() => { fx.stop(); finishOpening(false); }, 3900 * k);
    });
  }

  /* ======================================================================
     5. PARTICLES (golden sparkles + rose petals) AND THE COUPLE SCENE
     ====================================================================== */
  function makeFx(canvas, host, o) {
    const ctx = canvas.getContext('2d');
    const low = (navigator.hardwareConcurrency || 4) <= 4;
    const mkSprite = (draw, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
    const glow = mkSprite((c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(.25, 'rgba(240,208,140,.65)'); g.addColorStop(1, 'rgba(235,195,120,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); }, 64, 64);
    const star = mkSprite((c, w) => {
      const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,246,220,.9)'); g.addColorStop(.3, 'rgba(240,208,140,.3)'); g.addColorStop(1, 'rgba(235,195,120,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w);
      c.fillStyle = '#fff6d8'; c.beginPath(); const m = w / 2, a = w * .46, b = w * .05;
      c.moveTo(m, m - a); c.quadraticCurveTo(m + b, m - b, m + a, m); c.quadraticCurveTo(m + b, m + b, m, m + a); c.quadraticCurveTo(m - b, m + b, m - a, m); c.quadraticCurveTo(m - b, m - b, m, m - a); c.fill();
    }, 64, 64);
    const petal = mkSprite((c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ffe0ea'); g.addColorStop(.6, '#f7a1bd'); g.addColorStop(1, '#e0668f');
      c.fillStyle = g; c.beginPath(); c.moveTo(2, h / 2); c.quadraticCurveTo(w * .3, -h * .2, w - 2, h * .45); c.quadraticCurveTo(w * .35, h * 1.15, 2, h / 2); c.fill();
    }, 48, 32);
    let seed = o.seed || 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const parts = [];
    for (let i = 0; i < (low ? Math.round(o.sparks * .7) : o.sparks); i++) parts.push({ k: i % 4 === 0 ? 'star' : 'glow', x: rnd(), y: rnd(), r: .006 + rnd() * .016, v: .008 + rnd() * .022, sw: .01 + rnd() * .03, ph: rnd() * 6.28, tw: .8 + rnd() * 2, a: .35 + rnd() * .65 });
    for (let i = 0; i < (low ? Math.round(o.petals * .6) : o.petals); i++) parts.push({ k: 'petal', x: rnd(), y: rnd(), r: .02 + rnd() * .018, v: .018 + rnd() * .03, sw: .04 + rnd() * .06, ph: rnd() * 6.28, rot: .6 + rnd() * 1.6, a: .75 + rnd() * .25 });
    const ramp = o.ramp || [0.4, 1, 8];
    let W = 0, H = 0, dpr = 1, raf = 0, running = false, t0 = 0;
    function resize() { dpr = Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2); W = host.clientWidth; H = host.clientHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    function draw(now, animate) {
      const t = animate ? (now - t0) / 1000 : 6, inten = ramp[0] + (ramp[1] - ramp[0]) * Math.min(1, t / ramp[2]);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      const unit = Math.min(canvas.width, canvas.height * .8);
      for (const p of parts) {
        const falling = p.k === 'petal';
        const y = falling ? ((p.y + p.v * t) % 1) : (((p.y - p.v * t) % 1) + 1) % 1;
        const x = p.x + Math.sin(t * (falling ? .6 : .7) + p.ph) * p.sw;
        const fade = Math.min(1, y * 6, (1 - y) * 6);
        const alpha = p.a * fade * inten * (falling ? 1 : .55 + .45 * Math.sin(t * p.tw + p.ph));
        if (alpha <= .01) continue;
        ctx.globalAlpha = Math.min(1, alpha);
        if (falling) {
          const sz = p.r * unit * 1.6; ctx.save(); ctx.translate(x * canvas.width, y * canvas.height); ctx.rotate(t * p.rot + p.ph); ctx.scale(1, .55 + .45 * Math.cos(t * p.rot * 1.3 + p.ph));
          ctx.drawImage(petal, -sz / 2, -sz / 3, sz, sz * .66); ctx.restore();
        } else {
          const sz = p.r * unit * (p.k === 'star' ? 3.2 : 2.4); ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(p.k === 'star' ? star : glow, x * canvas.width - sz / 2, y * canvas.height - sz / 2, sz, sz); ctx.globalCompositeOperation = 'source-over';
        }
      }
      ctx.globalAlpha = 1;
    }
    function frame(now) { raf = 0; if (!running) return; draw(now, true); raf = requestAnimationFrame(frame); }
    resize();
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host); else window.addEventListener('resize', resize);
    return {
      start() { if (running) return; running = true; if (!t0) t0 = performance.now(); if (reduceMotion) { draw(t0, false); return; } raf = requestAnimationFrame(frame); },
      stop() { running = false; cancelAnimationFrame(raf); raf = 0; ctx.setTransform(1, 0, 0, 1, 0, 0); if (o.clearOnStop !== false) ctx.clearRect(0, 0, canvas.width, canvas.height); },
      pause() { running = false; cancelAnimationFrame(raf); raf = 0; }
    };
  }

  /** The couple picture is animated with layered CSS (push-in, breathing, fluttering gown, travelling light)
      plus a particle layer. It only runs while the scene is on screen. */
  function initScene() {
    const stage = $('#stage'), canvas = $('#particles'); if (!stage || !canvas) return null;
    stage.querySelectorAll('img').forEach(i => { if (i.decode) i.decode().catch(() => {}); });   // decode before it is shown: no hitch
    const fx = makeFx(canvas, stage, { sparks: 34, petals: 9, seed: 7, ramp: [0.4, 1, 8], clearOnStop: false });
    let armed = false, visible = false;
    function update() {
      if (armed && visible) { stage.classList.add('is-live'); fx.start(); } else if (armed) fx.pause();
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; update(); }, { threshold: 0.2 }).observe(stage); else visible = true;
    document.addEventListener('visibilitychange', () => { if (document.hidden) fx.pause(); else update(); });
    return { arm() { armed = true; update(); } };
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    bindConfig(); splitMessageWords();
    initCountdown(); initCalendar(); initMusic(); initRSVP();
    sceneApi = initScene();
    initOpening();
    const fontsOk = () => document.documentElement.classList.add('fonts-ready');
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('1em Amiri'), document.fonts.load('700 1em Amiri')]).then(fontsOk, fontsOk); else fontsOk();
    setTimeout(fontsOk, 2500);
    // Handy for QA / debugging in the browser console.
    window.Laylatna = { CONFIG, TARGET_MS, scene: sceneApi, zonedTimeToUtcMs, finishOpening };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
