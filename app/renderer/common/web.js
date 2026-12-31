/*
 * Browser version only (added by scripts/build-web.js).
 * The Windows app has a helper running in the background; in a browser, only this page runs.
 * So this does the one job the page needs while it's open (moving the focus timer on),
 * and shows a note about what the browser version can't do.
 */
(function () {
  const api = window.companion;
  const NOTE_KEY = 'shelldule-web-note';
  const APP_URL = '../../../#install';

  // The focus timer: move on to the break (and back) when the time is up.
  setInterval(async () => {
    const f = (await api.getState()).focus;
    if (f.phase !== 'idle' && !f.paused && f.endsAt && Date.now() >= f.endsAt - 500) api.dispatch({ type: 'focus/tick' });
  }, 1000);

  const missing = [
    'The pet that lives on your desktop',
    'Pop-up reminders, meal check-ins and alerts for events and deadlines',
    'Google Calendar sync, calendar links and public holidays (you can still drop in an .ics file)',
    'The Quick add shortcut from any app, and daily backups',
  ];

  // Things only the Windows app can do stay in view, greyed out. Hover (or tap) for a little bubble.
  // [what to find, the part to grey out: its row, or the thing itself]
  const LOCKS = [
    ['[data-set="showPet"]', '.set-row'],
    ['[data-set="showTodoWidget"]', '.set-row'],
    ['[data-set="showDeadlineWidget"]', '.set-row'],
    ['#set-lead', '.set-row'],
    ['#set-hotkey', '.set-row'],
    ['[data-set="startAtLogin"]', '.set-row'],
    ['[data-a="data-folder"]', null],
    ['[data-a="copy-save"]', '.set-row'],
    ['[data-a="g-signin"]', null],
    ['[data-a="quit"]', '.set-row'],
    ['#set-holidays', '.set-row'],
    ['form[data-form="feed"]', null],
    ['.cal-help', null],
    ['.checkins .nudge-box', null],
    ['[data-a="dl-widget"]', null],
  ];
  const TIP = 'Download the Windows app to use this';
  const CONTROLS = 'button, input, select, textarea, a[href]';

  function lockAll() {
    for (const [find, part] of LOCKS) {
      for (const el of document.querySelectorAll(find)) {
        let box = part ? el.closest(part) : el;
        if (!box || box.closest('.web-locked')) continue;
        // A lone button can't show a bubble while it's switched off, so it gets a little wrapper.
        if (box.matches(CONTROLS)) {
          const wrap = document.createElement('span');
          wrap.className = 'web-wrap';
          box.replaceWith(wrap);
          wrap.append(box);
          box = wrap;
        }
        box.classList.add('web-locked');
        box.setAttribute('aria-disabled', 'true');
        for (const c of box.querySelectorAll(CONTROLS)) { c.disabled = true; c.tabIndex = -1; }
        const sr = document.createElement('span');
        sr.className = 'web-sr';
        sr.textContent = ` (${TIP}.)`;
        box.append(sr);
      }
    }
  }

  const tip = document.createElement('div');
  tip.className = 'web-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.textContent = TIP;
  let tipFor = null;
  let tipTimer = 0;
  function showTip(box) {
    tipFor = box;
    clearTimeout(tipTimer);
    if (!tip.isConnected) document.body.append(tip);
    tip.classList.add('on');
    // Above the part you can't use (the switch or button on the right of a row), or below if there's no room.
    const r = ((box.matches('.set-row') && box.querySelector(':scope > :not(.lbl):not(.web-sr)')) || box).getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    const below = r.top - h - 12 < 8;
    tip.classList.toggle('below', below);
    tip.style.left = x + 'px';
    tip.style.top = (below ? r.bottom + 12 : r.top - h - 12) + 'px';
    tip.style.setProperty('--tail', Math.min(Math.max(14, r.left + r.width / 2 - x), w - 14) + 'px');
  }
  function hideTip() { tipFor = null; tip.classList.remove('on'); }
  document.addEventListener('pointerover', (e) => {
    const box = e.target.closest && e.target.closest('.web-locked');
    if (box && box !== tipFor) showTip(box);
    else if (!box && tipFor) hideTip();
  });
  // Phones have no hover: a tap shows the bubble for a moment.
  document.addEventListener('click', (e) => {
    const box = e.target.closest && e.target.closest('.web-locked');
    if (!box) return;
    e.preventDefault();
    showTip(box);
    tipTimer = setTimeout(hideTip, 2500);
  }, true);
  addEventListener('scroll', hideTip, true);
  addEventListener('resize', hideTip);

  lockAll();
  new MutationObserver(() => {
    lockAll();
    if (tipFor && !tipFor.isConnected) hideTip();
  }).observe(document.body, { childList: true, subtree: true });

  const note = document.createElement('aside');
  note.className = 'web-note';
  note.setAttribute('aria-label', 'About the browser version');
  note.innerHTML = `
    <div class="web-note-full">
      <div class="web-note-text">
        <b>You're using Shelldule in your browser</b>
        <p>Your plans are saved in this browser, on this device only. They don't sync with your phone, other browsers or the Windows app, and clearing your browser data deletes them.</p>
        <p class="web-note-lead">Only in the Windows app:</p>
        <ul>${missing.map((m) => `<li>${m}</li>`).join('')}</ul>
      </div>
      <div class="web-note-btns">
        <a class="btn small primary" href="${APP_URL}" target="_top">Get the Windows app</a>
        <button type="button" class="btn small" data-web-note="small">Got it</button>
      </div>
    </div>
    <button type="button" class="web-note-small" data-web-note="full">
      <b>Browser version</b><span>Plans stay in this browser. What's missing?</span>
    </button>`;
  document.body.prepend(note);

  const show = (size) => {
    note.classList.toggle('small', size === 'small');
    try { localStorage.setItem(NOTE_KEY, size); } catch (e) { /* private mode: it just shows again next time */ }
  };
  let saved = null;
  try { saved = localStorage.getItem(NOTE_KEY); } catch (e) { /* ignore */ }
  show(saved === 'small' ? 'small' : 'full');
  note.addEventListener('click', (e) => {
    const b = e.target.closest('[data-web-note]');
    if (b) show(b.dataset.webNote);
  });
})();
