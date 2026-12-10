/* Sign-in screen: email + password and mobile one-time code. Demo auth: accounts and codes stay on this device. */
'use strict';
(function () {
  const E = window.Engine, $ = (id) => document.getElementById(id);
  const USERS = 'fetch.users', SESSION = 'fetch.session', COOLDOWN = 30;
  const MSG = { none: 'Send a code first.', expired: 'That code expired. Send a new code.', locked: 'Too many wrong codes. Send a new code.' };
  const st = { signup: false, otp: null, phone: null, fails: 0, lockUntil: 0, timer: 0 };
  let memSession = null, memUsers = null;
  const loadUsers = () => getJSON('localStorage', USERS, null) || memUsers || {};
  const saveUsers = (u) => { memUsers = u; setJSON('localStorage', USERS, u); };
  const getJSON = (area, key, fb) => { try { const v = JSON.parse(window[area].getItem(key)); return v == null ? fb : v; } catch (e) { return fb; } };
  const setJSON = (area, key, v) => { try { window[area].setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const clearKey = (area, key) => { try { window[area].removeItem(key); } catch (e) { /* storage may be blocked */ } };
  const err = (m) => { $('auth-err').textContent = m || ''; };
  const readSession = () => { const s = getJSON('sessionStorage', SESSION, null) || getJSON('localStorage', SESSION, null) || memSession; return E.validSession(s) ? s : null; };

  function showApp(s) {
    $('auth').hidden = true; $('shell').hidden = false;
    $('who').textContent = E.maskId(s.id);
    window.scrollTo(0, 0); $('hero-h').tabIndex = -1; $('hero-h').focus();
  }
  function signIn(id, method) {
    const s = { id, method, ts: Date.now() };
    memSession = s;
    setJSON($('keep').checked ? 'localStorage' : 'sessionStorage', SESSION, s);
    showApp(s);
  }
  function signOut() {
    memSession = null; clearKey('sessionStorage', SESSION); clearKey('localStorage', SESSION);
    resetPhone(); ['em', 'pw', 'ph', 'otp'].forEach((i) => { $(i).value = ''; });
    err(''); $('shell').hidden = true; $('auth').hidden = false; $('auth-h').focus();
  }

  function setTab(t) {
    err('');
    document.querySelectorAll('[data-auth-tab]').forEach((b) => { const on = b.dataset.authTab === t; b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); });
    $('p-email').hidden = t !== 'email'; $('p-phone').hidden = t !== 'phone';
    $(t === 'email' ? 'em' : 'ph').focus();
  }
  function setSignup(on) {
    st.signup = on; err('');
    $('emailGo').textContent = on ? 'Create account' : 'Sign in';
    $('toggleSignup').textContent = on ? 'Have an account? Sign in' : 'New to FETCH? Sign up';
    $('formTitle').textContent = on ? 'Create your account' : 'Sign in with email';
    $('em').focus();
    $('pw').autocomplete = on ? 'new-password' : 'current-password';
    $('pwHint').hidden = !on;
  }

  async function onEmail(e) {
    e.preventDefault(); err('');
    const wait = Math.ceil((st.lockUntil - Date.now()) / 1000);
    if (wait > 0) return err(`Too many attempts. Try again in ${wait} seconds.`);
    const email = E.validateEmail($('em').value), pw = $('pw').value;
    if (!email) return err('Enter a valid email address.');
    const go = $('emailGo'); go.disabled = true;
    try {
      const users = loadUsers();
      if (st.signup) {
        const issue = E.passwordIssues(pw);
        if (issue) return err(issue);
        if (users[email]) return err('That email already has an account. Try signing in.');
        const salt = E.randomSalt();
        users[email] = { salt, hash: await E.hashPassword(pw, salt) };
        saveUsers(users);
        return signIn(email, 'email');
      }
      const u = users[email];
      const stored = u && (/^(p2|js):/.test(u.hash) ? u.hash : 'p2:' + u.hash);
      const ok = !!u && E.safeEqual(await E.hashPassword(pw, u.salt, undefined, stored.slice(0, 2) === 'js' ? 'js' : 'p2'), stored);
      if (!ok) {
        if (++st.fails >= 5) { st.lockUntil = Date.now() + 30000; st.fails = 0; }
        return err('Email or password is incorrect.');
      }
      st.fails = 0; signIn(email, 'email');
    } catch (x) { console.error(x); err('Something went wrong. Please try again.'); } finally { go.disabled = false; }
  }

  function resetPhone() { st.otp = null; st.phone = null; clearInterval(st.timer); $('ph-step1').hidden = false; $('ph-step2').hidden = true; }
  function cooldown() {
    let n = COOLDOWN; const b = $('resend'); b.disabled = true; clearInterval(st.timer);
    const tick = () => { b.textContent = n > 0 ? `Resend code in ${n}s` : 'Resend code'; if (n-- <= 0) { b.disabled = false; clearInterval(st.timer); } };
    tick(); st.timer = setInterval(tick, 1000);
  }
  function issueOtp() {
    st.otp = E.newOtp(E.makeCode(), Date.now());
    $('demoOtp').textContent = st.otp.code; $('otp').value = ''; $('otp').focus(); cooldown();
  }
  function sendOtp() {
    const p = E.validatePhone($('ph').value);
    if (!p) return err('Enter a valid 10-digit Indian mobile number.');
    err(''); st.phone = p;
    $('ph-step1').hidden = true; $('ph-step2').hidden = false; $('sentTo').textContent = E.maskId(p);
    issueOtp();
  }
  function onOtp(e) {
    e.preventDefault();
    const r = E.checkOtp(st.otp, $('otp').value, Date.now());
    st.otp = r.state;
    if (r.ok) return signIn(st.phone, 'phone');
    err(r.reason === 'wrong' ? `That code is not right. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` : MSG[r.reason]);
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.authTab) setTab(b.dataset.authTab);
    else if (b.id === 'toggleSignup') setSignup(!st.signup);
    else if (b.id === 'resend') { err(''); issueOtp(); }
    else if (b.id === 'changeNum') { resetPhone(); $('ph').focus(); }
    else if (b.id === 'signout') signOut();
  });
  $('emailForm').addEventListener('submit', onEmail);
  $('phoneForm').addEventListener('submit', (e) => { e.preventDefault(); sendOtp(); });
  $('otpForm').addEventListener('submit', onOtp);
  $('showpw').addEventListener('change', (e) => { $('pw').type = e.target.checked ? 'text' : 'password'; });
  const s = readSession(); if (s) showApp(s);
})();
