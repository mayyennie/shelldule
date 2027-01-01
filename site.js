// Top bar: if the tabs don't fit beside the name and buttons, give them their own row.
(function () {
  const nav = document.querySelector('.nav');
  const tabs = nav && nav.querySelector('.tabs');
  if (!tabs) return;
  function fit() {
    nav.classList.remove('stacked');
    if (tabs.scrollWidth > tabs.clientWidth + 1) nav.classList.add('stacked');
  }
  window.addEventListener('resize', fit);
  if (document.fonts) document.fonts.ready.then(fit);
  fit();
})();

// The welcome row: each friend waves and says hello in turn. Tap one to say hi back.
(function () {
  const friends = Array.from(document.querySelectorAll('.friend'));
  if (!friends.length) return;
  let turn = Math.max(0, friends.findIndex((f) => f.classList.contains('star')));
  let timer = null;

  function greet(f, ms) {
    friends.forEach((x) => { if (x !== f) x.classList.remove('talking'); });
    f.querySelector('.bubble').textContent = f.dataset.line;
    f.classList.remove('waving');
    void f.offsetWidth; // restart the hop
    f.classList.add('waving', 'talking');
    clearTimeout(f._wave); clearTimeout(f._talk);
    f._wave = setTimeout(() => f.classList.remove('waving'), 900);
    f._talk = setTimeout(() => f.classList.remove('talking'), ms);
  }

  function next() {
    greet(friends[turn], 2200);
    turn = (turn + 1) % friends.length;
  }

  function loop() { clearInterval(timer); timer = setInterval(next, 2600); }

  friends.forEach((f) => f.addEventListener('click', () => {
    turn = (friends.indexOf(f) + 1) % friends.length;
    greet(f, 2600);
    loop();
  }));

  setTimeout(() => { next(); loop(); }, 500);
})();

// Tabs: the page shows one part at a time (Home, Features, Companions, Browser version,
// Install & FAQ), picked from the top bar. Links like #install or #browser open the right part.
// Without scripts, every part simply shows one after another.
(function () {
  const panels = Array.from(document.querySelectorAll('.panel'));
  if (!panels.length) return;
  const links = Array.from(document.querySelectorAll('.tabs a'));
  document.documentElement.classList.add('tabbed');

  function show(jump) {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id && document.getElementById(id);
    const panel = (target && target.closest('.panel')) || panels[0];
    panels.forEach((p) => { p.hidden = p !== panel; });
    links.forEach((a) => {
      if (a.getAttribute('href') === '#' + panel.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (!jump) return;
    if (target && target !== panel) target.scrollIntoView({ behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }

  window.addEventListener('hashchange', () => show(true));
  show(false);
  // Let the browser finish its own jump to #something first, then put the page right.
  if (location.hash) requestAnimationFrame(() => show(true));
})();

// Take a look inside: small tabs that show one screenshot of the app at a time.
(function () {
  const tabs = Array.from(document.querySelectorAll('.tour-tabs [role="tab"]'));
  if (!tabs.length) return;

  function pick(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      pick(tabs[(to + tabs.length) % tabs.length], true);
    });
  });
  pick(tabs[0]);
})();
