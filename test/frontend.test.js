import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { createApp } from '../backend/app.js';
import { createCoach } from '../backend/ai.js';

const html = await readFile(new URL('../frontend/index.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../frontend/script.js', import.meta.url), 'utf8');
const starters = { reply: '1. Hi\n2. Hello\n3. Hey', starters: ['Hi', 'Hello', 'Hey'], advice: 'Listen first.', demo: true };
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function until(check) {
  for (let i = 0; i < 100; i++) { if (check()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }
  assert.fail('UI did not settle');
}
function boot(t, fetchChat, saved) {
  const dom = new JSDOM(html, { url: 'http://localhost:3000', runScripts: 'outside-only' });
  const { window } = dom;
  window.fetch = (url, options) => url === '/api/health' ? Promise.resolve(response({ demo: true })) : fetchChat(url, options);
  window.AbortSignal = AbortSignal;
  window.AbortController = AbortController;
  if (saved) window.sessionStorage.setItem('convo-coach-session-v1', saved);
  let copied;
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (text) => { copied = text; } } });
  window.eval(script);
  t.after(() => window.close());
  const $ = (selector) => window.document.querySelector(selector);
  const type = (selector, value) => { $(selector).value = value; $(selector).dispatchEvent(new window.Event('input', { bubbles: true })); };
  const submit = () => $('#composer').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  return { window, $, type, submit, copied: () => copied };
}

test('frontend → actual Express routes → demo → three cards, copy, practice, coach, and session restore', async (t) => {
  const app = createApp({ coach: createCoach({ apiKey: '', model: 'unused' }) });
  const calls = [];
  const ui = boot(t, async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    const res = await request(app).post(url).send(body);
    return response(res.body, res.status);
  });
  ui.type('#person', 'Maya'); ui.type('#common', 'drawing'); ui.type('#situation', 'lunch');
  ui.type('#personality', 'shy'); ui.type('#tone', 'gentle');
  ui.submit();
  await until(() => !ui.$('#send').disabled);
  assert.equal(ui.window.document.querySelectorAll('.starter').length, 3);
  assert.match(ui.$('#service-status').textContent, /Demo mode/);
  assert.match(ui.$('.advice').textContent, /pause/);
  ui.$('.starter-actions button').click(); await tick();
  assert.equal(ui.copied(), ui.$('.starter-text').textContent);
  ui.$('.starter-actions button:nth-child(2)').click();
  assert.equal(ui.$('.mode.active').dataset.mode, 'practice');
  assert.equal(ui.$('#message').value, ui.copied());
  ui.submit(); await until(() => !ui.$('#send').disabled);
  ui.type('#message', 'What are you drawing?'); ui.submit(); await until(() => !ui.$('#send').disabled);
  assert.equal(calls.at(-1).body.history.length, 2);
  assert.match(ui.$('#messages').textContent, /sketch/);
  ui.$('[data-mode="coach"]').click();
  ui.type('#message', 'Hey, do you like drawing?'); ui.submit(); await until(() => !ui.$('#send').disabled);
  assert.ok(ui.$('.feedback'));
  assert.equal(calls[0].url, '/api/starters');
  assert.equal(calls[1].url, '/api/chat');
  assert.equal(calls[0].body.context.personality, 'shy');
  const saved = ui.window.sessionStorage.getItem('convo-coach-session-v1');
  const restored = boot(t, async () => response(starters), saved);
  assert.equal(restored.$('#person').value, 'Maya');
  assert.ok(restored.$('.feedback'));
  restored.$('[data-mode="practice"]').click();
  assert.match(restored.$('#messages').textContent, /sketch/);
  restored.$('#clear-session').click();
  assert.equal(restored.$('#person').value, '');
  assert.equal(restored.window.sessionStorage.getItem('convo-coach-session-v1'), null);
  assert.equal(restored.window.localStorage.length, 0);
});

test('duplicate submissions are blocked and reset discards late responses', async (t) => {
  const pending = [];
  const ui = boot(t, (_url, options) => new Promise((resolve) => pending.push({ resolve, options })));
  ui.type('#common', 'anime'); ui.submit(); ui.submit();
  assert.equal(pending.length, 1);
  assert.ok(ui.$('#typing'));
  assert.equal(ui.$('#send').disabled, true);
  ui.$('#reset').click();
  assert.equal(pending[0].options.signal.aborted, true);
  ui.submit();
  pending[0].resolve(response(starters)); await tick();
  assert.equal(ui.$('#send').disabled, true);
  assert.equal(ui.window.document.querySelectorAll('.starter').length, 0);
  pending[1].resolve(response(starters)); await until(() => !ui.$('#send').disabled);
  assert.equal(ui.window.document.querySelectorAll('.starter').length, 3);
  assert.equal(ui.window.document.querySelectorAll('.bubble.user').length, 1);
});

test('retry is bound to the failed request across mode switches and submits only once', async (t) => {
  const calls = [];
  let resolveRetry;
  const ui = boot(t, (url, options) => {
    calls.push({ url, body: options.body });
    if (calls.length === 1) return Promise.resolve(response({ code: 'AI_RATE_LIMIT', error: 'upstream failure' }, 429));
    return new Promise((resolve) => { resolveRetry = resolve; });
  });
  ui.type('#common', 'anime'); ui.submit(); await until(() => !!ui.$('.error'));
  assert.match(ui.$('.error').textContent, /credits/);
  ui.$('[data-mode="coach"]').click(); ui.$('[data-mode="starters"]').click();
  ui.$('.error button').click(); ui.submit();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body, calls[1].body);
  resolveRetry(response(starters)); await until(() => !ui.$('#send').disabled);
  assert.equal(ui.window.document.querySelectorAll('.bubble.user').length, 1);
});

test('switching modes while waiting keeps the response in its original conversation', async (t) => {
  let finish;
  const ui = boot(t, () => new Promise((resolve) => { finish = resolve; }));
  ui.type('#common', 'anime'); ui.submit();
  ui.$('[data-mode="coach"]').click();
  finish(response(starters)); await until(() => !ui.$('#send').disabled);
  assert.equal(ui.$('.starter'), null);
  ui.$('[data-mode="starters"]').click();
  assert.equal(ui.window.document.querySelectorAll('.starter').length, 3);
});

test('network errors can be retried and untrusted content renders as text', async (t) => {
  let calls = 0;
  const malicious = '<img src=x onerror="alert(1)">';
  const ui = boot(t, async () => {
    if (!calls++) throw new TypeError('network failed');
    return response({ ...starters, starters: [malicious, 'Hi', 'Hello'] });
  });
  ui.type('#common', 'anime'); ui.submit(); await until(() => !!ui.$('.error'));
  assert.match(ui.$('.error').textContent, /connection/);
  ui.$('.error button').click(); await until(() => !ui.$('#send').disabled);
  assert.equal(ui.$('.starter-text').textContent, malicious);
  assert.equal(ui.$('#messages img'), null);
});

test('a malformed starter response shows an error instead of incomplete cards', async (t) => {
  const ui = boot(t, async () => response({ ...starters, starters: ['Only one'] }));
  ui.type('#common', 'anime'); ui.submit(); await until(() => !!ui.$('.error'));
  assert.match(ui.$('.error').textContent, /incomplete/);
  assert.equal(ui.$('.starter'), null);
});
