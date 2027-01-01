/* Loop sent from TAKNAVAZ (same origin, shared IndexedDB). Offers it for the selected pad. */
(() => {
  'use strict';
  window.KH_INBOX_LOAD = file => loadFileOntoPad(S.sel, file); // app.js: decodes, saves, selects
  const SEEN = 'khalturia-inbox-seen-' + location.pathname.split('/')[1];
  let bar = null, shown = 0;
  function read(cb) {
    try {
      const o = indexedDB.open('khalturia-share', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('inbox');
      o.onsuccess = () => { const r = o.result.transaction('inbox').objectStore('inbox').get('latest'); r.onsuccess = () => { o.result.close(); cb(r.result); }; };
    } catch (e) {}
  }
  const seen = () => { try { return +localStorage.getItem(SEEN) || 0; } catch (e) { return 0; } };
  function done(ts) { try { localStorage.setItem(SEEN, ts); } catch (e) {} if (bar) bar.remove(); bar = null; shown = 0; }
  function offer(item) {
    if (!item || item.ts <= seen() || item.ts === shown) return;
    if (bar) bar.remove();
    shown = item.ts;
    bar = document.createElement('div');
    bar.id = 'khInbox'; bar.dir = 'rtl';
    bar.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9999;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;width:max-content;max-width:94vw;padding:9px 12px;background:#0e1822;color:#f3efe4;border:1.5px solid #ffe16b;border-radius:8px;font:700 13px Vazirmatn,Tahoma,sans-serif';
    const text = document.createElement('span'); text.textContent = 'لوپ تازه از تک‌نواز: ' + item.name;
    const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'font:inherit;padding:5px 10px;border-radius:5px;border:1px solid #739ab9;background:#162330;color:inherit;cursor:pointer'; b.onclick = fn; return b; };
    bar.append(text, btn('بگذار روی پد انتخابی', () => { const ts = item.ts; Promise.resolve(window.KH_INBOX_LOAD(new File([item.blob], item.name + '.wav', { type: 'audio/wav' }))).then(() => done(ts)); }), btn('✕', () => done(item.ts)));
    document.body.appendChild(bar);
  }
  const check = () => read(offer);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  check();
})();
