/* Visit-and-click counter for PostHog. No SDK, no cookies, no storage.
 *
 * What it sends: an event name from a fixed list, the site name, the page name,
 * and (for a few events) one short label from a fixed list. Nothing else.
 * What it never reads: browser location, search text, typed case details, or any
 * form field. It does not look at any input's value.
 *
 * Off when: the key below is still the placeholder, Do Not Track or Global Privacy
 * Control is on, or the browser blocks the request. The page works the same either way.
 *
 * ONE PLACE TO EDIT: the CONFIG block. The PostHog project key (phc_...) is public
 * by design. It can only add events to the project, not read them.
 */
(function () {
  'use strict';

  /* ===== CONFIG (edit here only) ===== */
  var CONFIG = {
    key: 'phc_zt7xzu22fPbbxm7VkB6HNKqj3zTVJQM9MnWVzHhpPxFR',
    host: 'https://us.i.posthog.com',
    site: 'dnr',
    // Visit count only. No click labels, so nothing a visitor types or picks is sent.
    clicks: {},
    submits: {},
    demo: [],
    sampleAttr: 'data-none',
    samples: [],
    filePicker: null,
    result: null
  };
  /* ===== end CONFIG ===== */

  var EVENTS = { page_view: 1, demo_started: 1, sample_loaded: 1, file_chosen: 1,
                 result_shown: 1, cta_click: 1, waitlist_submit: 1 };
  var PROP_KEYS = { cta: 1, sample: 1, kind: 1 };
  var LABEL = /^[a-z0-9_]{1,24}$/;
  var MAX_EVENTS = 30;

  var off = !/^phc_[A-Za-z0-9]{20,}$/.test(CONFIG.key) ||
    navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.msDoNotTrack === '1' ||
    navigator.globalPrivacyControl === true;

  // Memory only. A new random id on every page load, so nothing links visits together.
  var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() :
    String(Math.random()).slice(2) + String(Date.now());
  var sent = 0, once = {}, interacted = false;

  function page() {
    var p = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');
    return /^[a-z0-9_-]{1,40}$/i.test(p) ? p.toLowerCase() : 'other';
  }

  function track(name, props) {
    if (off || !EVENTS[name] || sent >= MAX_EVENTS) return;
    var p = { site: CONFIG.site, page: page() };
    for (var k in (props || {})) {
      if (PROP_KEYS[k] && typeof props[k] === 'string' && LABEL.test(props[k])) p[k] = props[k];
    }
    // Person profiles stay off: events are anonymous. URL is origin + path only (no hash, no query).
    p.$process_person_profile = false;
    p.$current_url = location.origin + location.pathname;
    p.$host = location.host;
    p.$pathname = location.pathname;
    p.$lib = 'min-counter';
    sent++;
    var body = JSON.stringify({ api_key: CONFIG.key, event: name, distinct_id: id,
                                properties: p, timestamp: new Date().toISOString() });
    var url = CONFIG.host + '/i/v0/e/?ip=0';
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return;
    } catch (e) { /* fall through */ }
    try { fetch(url, { method: 'POST', body: body, keepalive: true, mode: 'no-cors',
                       credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(function () {}); } catch (e) {}
  }

  function firstOnly(key, fn) { if (!once[key]) { once[key] = 1; fn(); } }

  function closestMatch(el, map) {
    for (var sel in map) { var m = el.closest && el.closest(sel); if (m) return { el: m, sel: sel }; }
    return null;
  }

  // Delegated, passive listeners. They read an element's id/attribute, never a value.
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    interacted = true;
    if (CONFIG.demo.some(function (s) { return t.closest(s); })) firstOnly('demo', function () { track('demo_started'); });
    var s = t.closest('[' + CONFIG.sampleAttr + ']');
    if (s) {
      var raw = (s.getAttribute(CONFIG.sampleAttr) || '').toLowerCase(), label = 'other';
      CONFIG.samples.forEach(function (n) { if (raw.indexOf(n) !== -1) label = n; });
      track('sample_loaded', { sample: label });
    }
    var hit = closestMatch(t, CONFIG.clicks);
    if (hit) track('cta_click', { cta: CONFIG.clicks[hit.sel] });
  }, true);

  document.addEventListener('submit', function (e) {
    interacted = true;
    var f = e.target, lab = f && f.id && CONFIG.submits['#' + f.id];
    if (lab) track('cta_click', { cta: lab });
  }, true);

  if (CONFIG.filePicker) {
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.matches && t.matches(CONFIG.filePicker.input)) { interacted = true; track('file_chosen', { kind: 'picker' }); }
    }, true);
    document.addEventListener('drop', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest(CONFIG.filePicker.drop)) { interacted = true; track('file_chosen', { kind: 'drop' }); }
    }, true);
  }

  function watchResult() {
    var r = CONFIG.result; if (!r || !window.MutationObserver) return;
    var el = document.querySelector(r.selector); if (!el) return;
    var timer = 0;
    new MutationObserver(function () {
      if (r.attr) { if (el.hasAttribute(r.attr)) return; }
      else if (!interacted) return;               // text changes only count after a click or file
      clearTimeout(timer);
      timer = setTimeout(function () { track('result_shown'); }, 400);
    }).observe(el, r.attr ? { attributes: true, attributeFilter: [r.attr] }
                          : { childList: true, characterData: true, subtree: true });
  }

  window.siteAnalytics = Object.freeze({ track: track });

  function start() { track('page_view'); watchResult(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
