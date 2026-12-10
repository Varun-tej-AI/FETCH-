/* Pure logic for FETCH: no DOM access, so it runs in the browser and in Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LOCS = { Library: [0, 0], Cafeteria: [3, 1], 'Main Gate': [6, 5], 'CS Block': [1, 4], 'Sports Complex': [7, 0], Auditorium: [4, 4] };
  const CATS = { airpods: ['airpods', 'earbuds', 'earphones'], wallet: ['wallet', 'purse'], bottle: ['bottle', 'flask'], calculator: ['calculator', 'casio'], id: ['id card', 'id', 'card'], umbrella: ['umbrella'] };
  const COLORS = ['white', 'black', 'blue', 'red', 'green', 'grey', 'silver', 'brown'];
  const BRANDS = ['apple', 'milton', 'cello', 'casio', 'samsonite'];
  const WEIGHTS = { visual: 0.35, attr: 0.25, loc: 0.2, time: 0.15, uid: 0.05 };
  const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
  const FOUND = [
    { id: 'F1', cat: 'airpods', color: 'white', brand: 'apple', loc: 'Library', t: 14.5, desc: 'white apple airpods case with panda sticker', qa: [['Which sticker is on the case?', 'panda'], ['Which letter is engraved on it?', 'r'], ['What colour is the keychain loop?', 'red']] },
    { id: 'F2', cat: 'wallet', color: 'black', brand: '', loc: 'Cafeteria', t: 13.2, desc: 'black leather wallet', qa: [['Which card is on top inside?', 'metro'], ['Roughly how much cash is in it?', '500'], ['What is in the photo slot?', 'dog']] },
    { id: 'F3', cat: 'bottle', color: 'blue', brand: 'milton', loc: 'Cafeteria', t: 13.6, desc: 'blue steel milton water bottle with dent', qa: [['Where is the dent?', 'bottom'], ['What is stuck on the lid?', 'tape'], ['What name is written on it?', 'sana']] },
    { id: 'F4', cat: 'bottle', color: 'blue', brand: 'cello', loc: 'Sports Complex', t: 16, desc: 'blue plastic cello bottle', qa: [['What is written on the side?', 'gym'], ['Which cap colour?', 'white'], ['Any sticker?', 'star']] },
    { id: 'F5', cat: 'calculator', color: 'black', brand: 'casio', loc: 'CS Block', t: 11, desc: 'black casio fx-991 calculator', qa: [['Whose name is scratched on the back?', 'arjun'], ['Which key is worn out?', 'shift'], ['What colour is the cover?', 'grey']] },
    { id: 'F6', cat: 'id', color: 'blue', brand: '', loc: 'Main Gate', t: 9, desc: 'student id card blue lanyard', qa: [['Which department is printed?', 'mechanical'], ['Last two digits of the roll number?', '42'], ['What colour is the lanyard?', 'blue']] },
    { id: 'F7', cat: 'umbrella', color: 'black', brand: '', loc: 'Auditorium', t: 18, desc: 'black folding umbrella', qa: [['Which handle colour?', 'red'], ['Any tear or repair?', 'stitch'], ['What is the cover pattern?', 'stripes']] }
  ];

  /** Strips control characters and angle brackets, collapses whitespace, caps length. */
  const sanitize = (s, max = 300) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  /** True when an answer contains the key word, tolerating plurals and one typo on longer words. */
  function fuzzyHas(answer, key) {
    return String(answer).toLowerCase().split(/\W+/).filter(Boolean).some((w) => w === key || (key.length >= 4 && (w.includes(key) || lev(w, key) <= 1)));
  }

  /** Intake Agent (offline): extracts category, colour and brand from free text. */
  function intake(text, loc, t) {
    const s = sanitize(text).toLowerCase();
    const cat = Object.keys(CATS).find((k) => CATS[k].some((w) => s.includes(w))) || null;
    const color = COLORS.find((c) => s.includes(c)) || null;
    const brand = BRANDS.find((b) => s.includes(b)) || null;
    return {
      cat, color, brand, marks: [], t: Number.isFinite(t) ? t : 12,
      loc: LOCS[loc] ? loc : 'Library',
      words: s.split(/\W+/).filter((w) => w.length > 3),
      conf: { category: cat ? 0.95 : 0.2, color: color ? 0.9 : 0.3, brand: brand ? 0.9 : 0.4 }
    };
  }

  /** Validates untrusted model output: anything outside the allowed vocabulary is dropped. */
  function normalizeAI(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const cat = Object.keys(CATS).includes(o.category) ? o.category : null;
    const color = COLORS.includes(o.color) ? o.color : null;
    const brand = typeof o.brand === 'string' ? sanitize(o.brand, 30).toLowerCase() || null : null;
    const marks = Array.isArray(o.marks) ? o.marks.slice(0, 5).map((m) => sanitize(m, 40).toLowerCase()).filter(Boolean) : [];
    return { cat, color, brand, marks };
  }

  /** Merges validated AI fields into the offline result; AI fills gaps and the offline parse is kept otherwise. */
  function mergeIntake(base, ai) {
    const a = normalizeAI(ai);
    return {
      ...base,
      cat: base.cat || a.cat, color: base.color || a.color, brand: base.brand || a.brand, marks: a.marks,
      words: base.words.concat(a.marks.flatMap((m) => m.split(/\W+/).filter((w) => w.length > 3))),
      conf: { category: base.cat || a.cat ? Math.max(base.conf.category, a.cat ? 0.9 : 0) : 0.2, color: base.color || a.color ? 0.9 : 0.3, brand: base.brand || a.brand ? 0.9 : 0.4 }
    };
  }

  /** Matching Agent: weighted 0-100 score for each found item; returns the top three. */
  function match(r, pool) {
    return pool.map((f) => {
      const catM = !!r.cat && f.cat === r.cat, colM = !!r.color && f.color === r.color, brM = !!r.brand && f.brand === r.brand;
      const fw = f.desc.split(' ').filter((w) => w.length > 3);
      const ov = r.words.filter((w) => fw.includes(w)).length / Math.max(1, fw.length);
      const vis = (catM ? 0.6 : 0) + (colM ? 0.4 : 0);
      const attr = Math.min(1, (colM ? 0.35 : 0) + (brM ? 0.35 : 0) + ov * 1.2 + (catM ? 0.3 : 0));
      const d = Math.hypot(LOCS[r.loc][0] - LOCS[f.loc][0], LOCS[r.loc][1] - LOCS[f.loc][1]);
      const loc = Math.max(0, 1 - d / 8);
      const dt = f.t - r.t, time = dt < -1 ? 0 : Math.exp(-Math.max(0, dt) / 5), uid = brM ? 1 : 0;
      let s = Math.round(100 * (WEIGHTS.visual * vis + WEIGHTS.attr * attr + WEIGHTS.loc * loc + WEIGHTS.time * time + WEIGHTS.uid * uid));
      if (!catM) s = Math.min(s, 25);
      return {
        f, s, b: { 'Visual match': vis, Description: attr, Location: loc, Time: time, Identifiers: uid },
        why: [catM && `same category (${f.cat})`, colM && `same colour (${f.color})`, brM && `same brand (${f.brand})`, d < 2.5 && 'found close to where it was lost'].filter(Boolean)
      };
    }).sort((a, b) => b.s - a.s).slice(0, 3);
  }

  /** Verification Agent: hidden answers are compared locally and never sent to any API. */
  function verify(f, answers, priorClaims) {
    let ok = 0, vague = 0;
    f.qa.forEach((q, i) => {
      const a = String(answers[i] || '').trim();
      if (fuzzyHas(a, q[1])) ok++;
      if (!a || /idk|not sure|dunno|maybe/i.test(a)) vague++;
    });
    const multi = priorClaims > 1;
    const fraud = Math.min(100, (3 - ok) * 25 + vague * 10 + (multi ? 30 : 0));
    return { ok, fraud, multi, verdict: ok === 3 ? 'verified' : ok === 2 ? 'partial' : 'failed' };
  }

  /** Six-digit one-time handover code from a cryptographic source. */
  function makeCode(c = globalThis.crypto) {
    const a = new Uint32Array(1);
    c.getRandomValues(a);
    return String(100000 + (a[0] % 900000));
  }

  /** Calls the Gemini API with a timeout and one retry on malformed JSON. The key is never logged or stored. */
  async function askGemini({ key, model, prompt, image, fetchFn = globalThis.fetch, retries = 1, timeoutMs = 20000 }) {
    if (!key) throw new Error('Missing API key');
    const parts = [{ text: prompt }];
    if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.data } });
    for (let i = 0; i <= retries; i++) {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const r = await fetchFn(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } })
        });
        if (!r.ok) throw new Error(`Gemini request failed (${r.status})`);
        const j = await r.json();
        const txt = (j.candidates && j.candidates[0] && j.candidates[0].content.parts[0].text) || '';
        return JSON.parse(txt.replace(/```json|```/g, '').trim());
      } catch (e) {
        if (i === retries) throw e;
      } finally { clearTimeout(tm); }
    }
  }

  const ALERT_KINDS = ['lost', 'found', 'match'];
  const fmtTime = (t) => { const h = Math.floor(t), m = Math.round((t - h) * 60); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
  const label = (o) => [o.color, o.cat === 'id' ? 'ID card' : o.cat || 'item'].filter(Boolean).join(' ');

  /** Builds a community alert from validated fields only. The free-text description and hidden details are never included. */
  function buildAlert(kind, r, f, now = Date.now()) {
    const id = `${kind}-${now}-${Math.random().toString(36).slice(2, 7)}`;
    if (kind === 'lost') return { id, kind, ts: now, title: 'Lost item alert', body: `Someone lost a ${label(r)} near ${r.loc} around ${fmtTime(r.t)}. Seen it? Report it as found.` };
    if (kind === 'found') return { id, kind, ts: now, title: 'Item found', body: `A ${label(r)} was found at ${r.loc} around ${fmtTime(r.t)}. Lost something? Check FETCH.` };
    return { id, kind: 'match', ts: now, title: 'Good news: possible match', body: `A ${label(f)} matching your report was found at ${f.loc}. Open your matches to prove it’s yours.` };
  }

  /** Validates an alert from storage or another tab (untrusted input). Returns a clean copy or null. */
  function cleanAlert(o) {
    if (!o || typeof o !== 'object' || !ALERT_KINDS.includes(o.kind)) return null;
    const a = { id: sanitize(o.id, 60), kind: o.kind, title: sanitize(o.title, 60), body: sanitize(o.body, 200), ts: Number(o.ts) };
    return a.id && a.title && a.body && Number.isFinite(a.ts) ? a : null;
  }

  /** Adds an alert to the front of the feed, skipping duplicates and capping the length. */
  function mergeAlerts(list, a, max = 30) {
    return list.some((x) => x.id === a.id) ? list : [a, ...list].slice(0, max);
  }

  // ---- Sign-in helpers (pure and testable) ----
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const OTP_TTL = 5 * 60 * 1000, OTP_TRIES = 3, SESSION_MS = 24 * 3600 * 1000;

  function validateEmail(s) {
    const v = String(s == null ? '' : s).trim().toLowerCase();
    return v.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/.test(v) ? v : null;
  }
  /** Accepts Indian mobile numbers with or without +91 and returns +91XXXXXXXXXX, or null. */
  function validatePhone(s) {
    const m = String(s == null ? '' : s).replace(/[\s-]/g, '').match(/^(?:\+?91|0)?([6-9]\d{9})$/);
    return m ? '+91' + m[1] : null;
  }
  function passwordIssues(p) {
    p = String(p == null ? '' : p);
    if (p.length < 8) return 'Use at least 8 characters.';
    if (p.length > 128) return 'Use 128 characters or fewer.';
    return /[a-z]/i.test(p) && /\d/.test(p) ? null : 'Include at least one letter and one number.';
  }
  function maskId(id) {
    const s = String(id), i = s.indexOf('@');
    return i > 0 ? `${s[0]}***${s.slice(i)}` : `${s.slice(0, 3)} ******${s.slice(-4)}`;
  }
  function randomSalt(c = globalThis.crypto) { const a = new Uint8Array(16); c.getRandomValues(a); return b64(a); }
  const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let k = 0; a.forEach((x) => { o.set(x, k); k += x.length; }); return o; };
  const PRIMES = []; for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
  const SHA_K = PRIMES.map((p) => Math.floor((Math.cbrt(p) % 1) * 2 ** 32)), SHA_H = PRIMES.slice(0, 8).map((p) => Math.floor((Math.sqrt(p) % 1) * 2 ** 32));
  /** Plain-JS SHA-256, used only when the browser has no Web Crypto (for example an insecure http page). */
  function sha256(msg) {
    const l = msg.length, n = ((l + 9 + 63) >> 6) << 6, buf = new Uint8Array(n);
    buf.set(msg); buf[l] = 0x80;
    const dv = new DataView(buf.buffer); dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor((l * 8) / 2 ** 32));
    const h = SHA_H.slice(), w = new Uint32Array(64);
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], c = w[i - 2];
        w[i] = w[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 7] + (((c >>> 17) | (c << 15)) ^ ((c >>> 19) | (c << 13)) ^ (c >>> 10));
      }
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) >>> 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer); h.forEach((v, i) => ov.setUint32(i * 4, v));
    return out;
  }
  function jsHash(pw, saltB64) {
    const salt = Uint8Array.from(atob(saltB64), (ch) => ch.charCodeAt(0)), p = new TextEncoder().encode(pw);
    let h = sha256(concat(salt, p));
    for (let i = 0; i < 20000; i++) h = sha256(concat(h, salt, p));
    return h;
  }
  /** Salted password hash. Uses PBKDF2 when Web Crypto exists, otherwise a salted iterated SHA-256. The prefix records which. */
  async function hashPassword(pw, saltB64, c = globalThis.crypto, algo) {
    const useJs = algo ? algo === 'js' : !(c && c.subtle);
    if (useJs) return 'js:' + b64(jsHash(pw, saltB64));
    if (!c || !c.subtle) throw new Error('Secure context required');
    const salt = Uint8Array.from(atob(saltB64), (ch) => ch.charCodeAt(0));
    const key = await c.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    return 'p2:' + b64(new Uint8Array(await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 120000 }, key, 256)));
  }
  function safeEqual(a, b) {
    a = String(a); b = String(b);
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }
  const newOtp = (code, now) => ({ code, exp: now + OTP_TTL, tries: 0 });
  /** Checks a one-time code: five-minute expiry and at most three wrong tries. */
  function checkOtp(s, input, now) {
    if (!s) return { ok: false, reason: 'none', state: s };
    if (now > s.exp) return { ok: false, reason: 'expired', state: s };
    if (s.tries >= OTP_TRIES) return { ok: false, reason: 'locked', state: s };
    if (safeEqual(String(input).trim(), s.code)) return { ok: true, reason: 'ok', state: s };
    const state = { ...s, tries: s.tries + 1 };
    return { ok: false, reason: state.tries >= OTP_TRIES ? 'locked' : 'wrong', left: OTP_TRIES - state.tries, state };
  }
  function validSession(s, now = Date.now()) {
    return !!s && typeof s === 'object' && typeof s.id === 'string' && ['email', 'phone'].includes(s.method) && Number.isFinite(s.ts) && now >= s.ts && now - s.ts < SESSION_MS;
  }

  return { sha256, validateEmail, validatePhone, passwordIssues, maskId, randomSalt, hashPassword, safeEqual, newOtp, checkOtp, validSession, buildAlert, cleanAlert, mergeAlerts, fmtTime, LOCS, CATS, COLORS, FOUND, WEIGHTS, sanitize, esc, lev, fuzzyHas, intake, normalizeAI, mergeIntake, match, verify, makeCode, askGemini };
});
