const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const F = (id) => E.FOUND.find((f) => f.id === id);

test('sanitize strips markup and caps length', () => {
  assert.equal(E.sanitize('<b>hi</b>\n  there'), 'b hi /b there');
  assert.equal(E.sanitize('x'.repeat(500)).length, 300);
  assert.equal(E.sanitize(null), '');
});
test('esc escapes HTML', () => assert.equal(E.esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;'));
test('intake extracts category, colour and brand', () => {
  const r = E.intake('White Apple AirPods case', 'Library', 14);
  assert.deepEqual([r.cat, r.color, r.brand], ['airpods', 'white', 'apple']);
});
test('intake reports uncertainty and defaults for bad input', () => {
  const r = E.intake('something shiny', 'Nowhere', NaN);
  assert.equal(r.cat, null);
  assert.equal(r.loc, 'Library');
  assert.ok(r.conf.category < 0.5);
});
test('obvious match scores high and ranks first', () => {
  const top = E.match(E.intake('White Apple AirPods case with panda sticker', 'Library', 14), E.FOUND)[0];
  assert.equal(top.f.id, 'F1');
  assert.ok(top.s >= 80);
});
test('near-match: same-place bottle beats the one at another location', () => {
  const res = E.match(E.intake('Blue steel water bottle with a dent', 'Cafeteria', 13.5), E.FOUND);
  assert.equal(res[0].f.id, 'F3');
  assert.ok(res[0].s > res[1].s);
});
test('different category is capped as unlikely', () => {
  const res = E.match(E.intake('black wallet', 'Cafeteria', 13), E.FOUND);
  assert.ok(res.find((r) => r.f.cat !== 'wallet').s <= 25);
});
test('verify: owner passes, tolerates typo and plural', () => {
  assert.equal(E.verify(F('F1'), ['panda', 'R', 'red'], 1).verdict, 'verified');
  assert.equal(E.verify(F('F1'), ['pandas', 'r', 'rd'], 1).ok >= 2, true);
});
test('verify: impostor fails with high fraud risk', () => {
  const v = E.verify(F('F1'), ['not sure', 'probably blue', 'maybe'], 1);
  assert.equal(v.verdict, 'failed');
  assert.ok(v.fraud >= 80);
});
test('verify: repeat claims raise fraud risk', () => {
  assert.ok(E.verify(F('F1'), ['panda', 'r', 'red'], 2).fraud >= 30);
});
test('normalizeAI drops values outside the allowed vocabulary', () => {
  const n = E.normalizeAI({ category: 'spaceship', color: 'purple', brand: '<script>x', marks: ['Sticker', 7] });
  assert.equal(n.cat, null);
  assert.equal(n.color, null);
  assert.ok(!n.brand.includes('<'));
});
test('mergeIntake keeps offline fields and fills gaps from AI', () => {
  const m = E.mergeIntake(E.intake('my bag', 'Library', 10), { category: 'wallet', color: 'black', marks: ['scratch'] });
  assert.deepEqual([m.cat, m.color], ['wallet', 'black']);
});
test('makeCode returns six digits', () => assert.match(E.makeCode(), /^\d{6}$/));
test('askGemini retries on malformed JSON then succeeds', async () => {
  let n = 0;
  const fetchFn = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: ++n === 1 ? 'oops' : '{"category":"wallet"}' }] } }] }) });
  assert.deepEqual(await E.askGemini({ key: 'k', model: 'm', prompt: 'p', fetchFn }), { category: 'wallet' });
});
test('askGemini errors never leak the key and require one', async () => {
  const fetchFn = async () => ({ ok: false, status: 403 });
  await assert.rejects(E.askGemini({ key: 'SECRET', model: 'm', prompt: 'p', fetchFn, retries: 0 }), (e) => !e.message.includes('SECRET'));
  await assert.rejects(E.askGemini({ key: '', model: 'm', prompt: 'p' }), /Missing/);
});
test('short genuine answers are not treated as vague', () => assert.equal(E.verify(F('F1'), ['panda', 'R', 'red'], 1).fraud, 0));

test('alerts carry only category, place and time, never the free-text description', () => {
  const r = E.intake('black wallet, my phone number is 99999 99999', 'Cafeteria', 13.5);
  const a = E.buildAlert('lost', r, null, 1);
  assert.equal(a.kind, 'lost');
  assert.match(a.body, /black wallet near Cafeteria around 1:30 pm/);
  assert.ok(!a.body.includes('99999'));
});
test('found and match alerts read correctly', () => {
  assert.match(E.buildAlert('found', E.intake('white airpods', 'Library', 14), null, 1).title, /found/i);
  assert.match(E.buildAlert('match', E.intake('x', 'Library', 14), F('F1'), 1).body, /white airpods.*Library/);
});
test('cleanAlert rejects bad kinds and strips markup', () => {
  assert.equal(E.cleanAlert({ id: 'a', kind: 'evil', title: 't', body: 'b', ts: 1 }), null);
  assert.equal(E.cleanAlert('nope'), null);
  assert.ok(!E.cleanAlert({ id: 'a', kind: 'lost', title: '<img src=x>', body: 'b', ts: 1 }).title.includes('<'));
});
test('mergeAlerts dedupes and caps the feed', () => {
  const a = { id: '1', kind: 'lost', title: 't', body: 'b', ts: 1 };
  assert.equal(E.mergeAlerts([a], a).length, 1);
  assert.equal(E.mergeAlerts(Array.from({ length: 30 }, (_, i) => ({ ...a, id: 'x' + i })), a).length, 30);
});

test('validateEmail normalises and rejects bad addresses', () => {
  assert.equal(E.validateEmail('  Varun@Example.COM '), 'varun@example.com');
  assert.equal(E.validateEmail('not-an-email'), null);
  assert.equal(E.validateEmail('a@b'), null);
});
test('validatePhone accepts Indian mobiles in common formats', () => {
  assert.equal(E.validatePhone('98765 43210'), '+919876543210');
  assert.equal(E.validatePhone('+91-98765-43210'), '+919876543210');
  assert.equal(E.validatePhone('12345'), null);
  assert.equal(E.validatePhone('5876543210'), null);
});
test('passwordIssues enforces length, letter and number', () => {
  assert.ok(E.passwordIssues('short1'));
  assert.ok(E.passwordIssues('onlyletters'));
  assert.equal(E.passwordIssues('goodpass123'), null);
});
test('maskId hides most of an email or phone', () => {
  assert.equal(E.maskId('varun@example.com'), 'v***@example.com');
  assert.equal(E.maskId('+919876543210'), '+91 ******3210');
});
test('hashPassword is salted and repeatable', async () => {
  const s1 = E.randomSalt(), s2 = E.randomSalt();
  const h = await E.hashPassword('secret123', s1);
  assert.equal(h, await E.hashPassword('secret123', s1));
  assert.notEqual(h, await E.hashPassword('secret123', s2));
  assert.notEqual(h, await E.hashPassword('secret124', s1));
  assert.ok(E.safeEqual(h, h) && !E.safeEqual(h, 'x'));
});
test('OTP: correct code passes, wrong codes lock after three tries', () => {
  let s = E.newOtp('123456', 0);
  assert.equal(E.checkOtp(s, '123456', 1000).ok, true);
  let r = E.checkOtp(s, '000000', 1000); assert.equal(r.reason, 'wrong'); assert.equal(r.left, 2);
  r = E.checkOtp(r.state, '111111', 1000); r = E.checkOtp(r.state, '222222', 1000);
  assert.equal(r.reason, 'locked');
  assert.equal(E.checkOtp(r.state, '123456', 1000).ok, false);
});
test('OTP expires after five minutes', () => assert.equal(E.checkOtp(E.newOtp('123456', 0), '123456', 6 * 60 * 1000).reason, 'expired'));
test('validSession rejects bad, future and expired sessions', () => {
  const now = 10 ** 9;
  assert.equal(E.validSession({ id: 'a@b.co', method: 'email', ts: now - 1000 }, now), true);
  assert.equal(E.validSession({ id: 'a@b.co', method: 'email', ts: now - 25 * 3600 * 1000 }, now), false);
  assert.equal(E.validSession({ id: 'a@b.co', method: 'admin', ts: now }, now), false);
  assert.equal(E.validSession(null, now), false);
});

test('sha256 matches Node crypto, including multi-block input', () => {
  const nc = require('node:crypto');
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'long message '.repeat(40)])
    assert.equal(Buffer.from(E.sha256(new TextEncoder().encode(s))).toString('hex'), nc.createHash('sha256').update(s).digest('hex'));
});
test('hashPassword falls back to a salted JS hash when Web Crypto is missing', async () => {
  const salt = E.randomSalt();
  const a = await E.hashPassword('secret123', salt, {});
  assert.ok(a.startsWith('js:'));
  assert.equal(a, await E.hashPassword('secret123', salt, {}));
  assert.notEqual(a, await E.hashPassword('secret124', salt, {}));
  assert.ok((await E.hashPassword('secret123', salt)).startsWith('p2:'));
});
