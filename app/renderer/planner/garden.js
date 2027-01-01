// The subject garden, up close: every subject's plant in a big flower bed, opened from the bed in the yard.
// Tap a plant to see its subject and what it grew from. "Start a new term" presses this term's flowers into a
// bouquet for the Trophy Shelf and plants fresh seeds; click a bouquet there to see it up close.
// Plants only ever grow: it's meant to feel gentle.
(function () {
  const S = window.LCSprites;
  const A = window.LCActions;
  const P = window.LCPlan;
  const { esc, icon } = window.UI;

  const FLOWER_NAME = { daisy: 'daisy', tulip: 'tulip', bell: 'bellflower', star: 'star flower', poppy: 'poppy', lavender: 'lavender', rose: 'rose', sunny: 'sunflower' };
  const PER_ROW = 6; // plants in each row of the big bed (fewer when the window is narrow)
  const PLOT_W = 86; // garden.css: .gd-plot
  // A kind word for each stage.
  const STAGE_LINE = [
    'A seed, tucked in and waiting. Finish something for this subject to help it sprout.',
    'A tiny sprout! It has started to grow.',
    'New leaves, and getting stronger.',
    'A bud is forming. A flower is on its way.',
    'In bloom! Look how far it has come.',
    'Full bloom. This one is thriving!',
  ];
  // What your companion says, and the toast, when a plant reaches a new stage.
  const GROW_LINE = {
    sprout: (n) => `${n} sprouted in your garden!`,
    leaves: (n) => `${n} has new leaves!`,
    bud: (n) => `${n} has a bud!`,
    bloom: (n) => `${n} is blooming!`,
    full: (n) => `${n} is in full bloom!`,
  };

  const urls = new Map();
  function gridURL(key, make, scale) {
    const k = `${key}@${scale}`;
    if (!urls.has(k)) {
      const g = make();
      const c = document.createElement('canvas');
      c.width = g[0].length * scale;
      c.height = g.length * scale;
      S.drawGrid(c.getContext('2d'), g, 0, 0, scale);
      if (urls.size > 200) urls.clear();
      urls.set(k, c.toDataURL('image/png'));
    }
    return urls.get(k);
  }
  const plantURL = (kind, stage, color, scale) => gridURL(`plant:${kind}:${stage}:${color}`, () => S.plant(kind, stage, color), scale);
  const bouquetURL = (b, scale) => gridURL(`bouquet:${b.id}:${b.flowers.map((f) => f.kind + f.color + f.stage).join()}`, () => S.bouquet(b.flowers), scale);

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const mins = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  const day = (k) => (P.isKey(k) ? P.formatDate(k, { weekday: false }) : '');
  /** "5 to-dos, 1 deadline and 50 min of focus" */
  function grownFrom(p) {
    const bits = [];
    if (p.todos) bits.push(plural(p.todos, 'to-do'));
    if (p.deadlines) bits.push(plural(p.deadlines, 'deadline'));
    if (p.focus) bits.push(`${mins(p.focus)} of focus`);
    return bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0] || '';
  }

  function create(hooks) {
    let box = null; // the open modal, or null
    const ui = { sel: null, step: 'view', pressed: null };
    const state = () => hooks.getState();

    function pips(stage) {
      return `<span class="gd-pips" aria-hidden="true">${A.GARDEN_STAGES.map((_, i) => `<i class="${i <= stage ? 'on' : ''}"></i>`).join('')}</span>`;
    }
    function plot(p) {
      const on = ui.sel === p.tag.id;
      const from = grownFrom(p.plant);
      return `<button type="button" class="gd-plot ${on ? 'on' : ''}" data-g="pick" data-id="${esc(p.tag.id)}" style="--c:${esc(p.tag.color)}" aria-pressed="${on}"
          aria-label="${esc(`${p.tag.name}: ${p.stageName.toLowerCase()}.${from ? ` Grown from ${from}.` : ''}`)}">
          <img class="gd-plant" src="${plantURL(p.plant.kind, p.stage, p.tag.color, 4)}" alt="" width="${S.PLANT_W * 4}" height="${S.PLANT_H * 4}" draggable="false">
          <span class="gd-box"></span>
          <span class="gd-name"><i class="dot"></i>${esc(p.tag.name)}</span>
          ${pips(p.stage)}
        </button>`;
    }
    function land(bed) {
      if (!bed.length) {
        return `<div class="gd-land empty"><div class="gd-row"><div class="gd-plot gd-sign"><span class="gd-signboard">Your first seed goes here</span><span class="gd-box"></span></div></div></div>`;
      }
      const room = box ? box.clientWidth - 64 : PER_ROW * PLOT_W;
      const per = Math.max(2, Math.min(PER_ROW, Math.floor(room / PLOT_W)));
      const rows = [];
      for (let i = 0; i < bed.length; i += per) rows.push(bed.slice(i, i + per));
      return `<div class="gd-land">${rows.map((r) => `<div class="gd-row">${r.map(plot).join('')}</div>`).join('')}</div>`;
    }
    function detail(bed) {
      const p = bed.find((x) => x.tag.id === ui.sel);
      if (!p) return '';
      const pl = p.plant;
      const from = grownFrom(pl);
      const icons = { todo: 'list', deadline: 'flag', focus: 'timer' };
      const pct = p.next ? Math.round(((p.points - p.next.from) / (p.next.to - p.next.from)) * 100) : 100;
      return `<section class="gd-detail" style="--c:${esc(p.tag.color)}" aria-live="polite">
          <img class="gd-detail-pic" src="${plantURL(pl.kind, p.stage, p.tag.color, 3)}" alt="" width="${S.PLANT_W * 3}" height="${S.PLANT_H * 3}">
          <div class="gd-detail-main">
            <h3><i class="dot"></i>${esc(p.tag.name)} <span class="chip gd-stage">${esc(p.stageName)}</span></h3>
            <p class="sub">A ${FLOWER_NAME[pl.kind] || 'flower'}. ${STAGE_LINE[p.stage]}</p>
            <div class="gd-grow">
              <span class="progress thin"><span style="width:${pct}%"></span></span>
              <span class="sub">${p.next ? `${plural(p.next.need, 'more to-do')} until ${esc(p.next.stageName.toLowerCase())}` : 'Fully grown'}</span>
            </div>
            <p class="gd-from">${from ? `<b>Grown from</b> ${esc(from)}` : '<b>Nothing yet.</b> Give a to-do or deadline this subject and tick it off.'}</p>
            ${pl.recent.length ? `<ul class="gd-recent">${pl.recent.slice().reverse().map((r) => `<li>${icon(icons[r.kind])}<span>${esc(r.kind === 'focus' ? `Focus session` : r.title)}</span>${r.at ? `<span class="sub">${esc(day(P.dateKey(new Date(r.at))))}</span>` : ''}</li>`).join('')}</ul>` : ''}
            <button type="button" class="btn small" data-g="todo" data-id="${esc(p.tag.id)}">${icon('plus')} Add a ${esc(p.tag.name)} to-do</button>
          </div>
        </section>`;
    }
    function foot(s, bed) {
      const g = s.garden;
      const grown = bed.some((p) => p.points > 0);
      if (ui.step === 'term') {
        return `<form class="gd-term" data-g-form="term">
            <p><b>Start a new term?</b> This term's flowers are pressed into a bouquet for the Trophy Shelf, and every subject starts again as a seed.</p>
            <label>Name this term<input id="gd-term-name" maxlength="${A.BOUQUET_NAME_MAX}" placeholder="Term ${g.term}" autocomplete="off"></label>
            <div class="modal-btns"><button class="btn primary">${icon('star')} Press my flowers</button><button type="button" class="btn ghost" data-g="term-cancel">Not yet</button></div>
          </form>`;
      }
      if (ui.step === 'pressed' && ui.pressed) {
        const b = g.bouquets.find((x) => x.id === ui.pressed);
        if (b) {
          return `<div class="gd-pressed">
              <img src="${bouquetURL(b, 3)}" alt="" width="${S.BOUQUET_W * 3}" height="${S.BOUQUET_H * 3}">
              <div><p><b>${esc(b.name)} is pressed!</b> ${plural(b.flowers.length, 'flower')} saved on the Trophy Shelf. Fresh seeds are planted for your new term.</p>
              <div class="modal-btns"><button type="button" class="btn primary" data-go="achievements">${icon('trophy')} See the Trophy Shelf</button><button type="button" class="btn ghost" data-g="term-done">Back to the garden</button></div></div>
            </div>`;
        }
      }
      return `<div class="gd-foot">
          <form class="inline-form tight gd-add" data-g-form="add">
            <input id="gd-new" maxlength="40" placeholder="Add a subject, like Maths" autocomplete="off" aria-label="New subject">
            <button class="btn">${icon('plus')} Plant a seed</button>
          </form>
          <button type="button" class="btn ghost" data-g="term" ${grown ? '' : 'disabled title="Grow a flower first"'}>${icon('star')} Start a new term</button>
        </div>`;
    }
    function html() {
      const s = state();
      const bed = A.gardenPlants(s);
      if (!bed.some((p) => p.tag.id === ui.sel)) ui.sel = bed.length ? bed[0].tag.id : null;
      const g = s.garden;
      const blooming = bed.filter((p) => p.stage >= 4).length;
      const done = bed.reduce((n, p) => n + p.plant.todos + p.plant.deadlines, 0);
      const pressed = g.bouquets.reduce((n, b) => n + b.flowers.length, 0);
      const tile = (n, l) => `<div class="tile"><div class="n">${n}</div><div class="l">${l}</div></div>`;
      return `<div class="gd">
          <div class="gd-top">
            <div><h2>${icon('sprout')} Subject garden</h2>
              <p class="sub">Term ${g.term}${day(g.since) ? `, since ${esc(day(g.since))}` : ''}. Finish to-dos and deadlines with a subject, and its flower grows. Flowers never wilt.</p></div>
            <button type="button" class="icon-btn" data-g="close" aria-label="Close the garden">${icon('x')}</button>
          </div>
          <div class="tiles gd-tiles">${tile(bed.length, bed.length === 1 ? 'Flower planted' : 'Flowers planted')}${tile(blooming, 'In bloom')}${tile(done, 'Done this term')}${tile(pressed, pressed === 1 ? 'Flower pressed' : 'Flowers pressed')}</div>
          ${land(bed)}
          ${bed.length ? detail(bed) : '<p class="sub gd-none">No subjects yet. Add one below, like Maths or Biology, and a seed goes into the bed.</p>'}
          ${foot(s, bed)}
          <p class="sub gd-legend">Each to-do helps a flower grow by 1, each deadline by 3, and every 25 minutes of focus on a study session by 1.</p>
        </div>`;
    }
    function draw() {
      if (!box || !box.isConnected) { box = null; return; }
      window.UI.keepInputs(box, () => { box.innerHTML = html(); });
    }

    async function onClick(e) {
      const el = e.target.closest('[data-g]');
      if (!el || el.disabled || !box) return;
      const what = el.dataset.g;
      if (what === 'close') { hooks.close(); return; }
      if (what === 'pick') {
        ui.sel = el.dataset.id;
        draw();
        const again = box.querySelector(`.gd-plot[data-id="${CSS.escape(ui.sel)}"]`);
        if (again) again.focus();
        return;
      }
      if (what === 'todo') { hooks.addTodo(el.dataset.id); return; }
      if (what === 'term') { ui.step = 'term'; draw(); const i = box.querySelector('#gd-term-name'); if (i) i.focus(); return; }
      if (what === 'term-cancel' || what === 'term-done') { ui.step = 'view'; ui.pressed = null; draw(); return; }
    }
    async function onSubmit(e) {
      const form = e.target.closest('[data-g-form]');
      if (!form) return;
      e.preventDefault();
      if (form.dataset.gForm === 'add') {
        const input = box.querySelector('#gd-new');
        const name = input ? input.value.trim() : '';
        if (!name) return;
        input.value = '';
        const before = new Set(state().tags.map((t) => t.id));
        await hooks.act({ type: 'tag/add', name });
        const made = state().tags.find((t) => !before.has(t.id));
        if (made) ui.sel = made.id;
        draw();
      } else if (form.dataset.gForm === 'term') {
        const name = (box.querySelector('#gd-term-name') || {}).value || '';
        const res = await hooks.act({ type: 'garden/new-term', name });
        const fx = ((res && res.effects) || []).find((x) => x.type === 'new-term');
        const bqs = state().garden.bouquets;
        ui.step = fx ? 'pressed' : 'view';
        ui.pressed = fx && bqs.length ? bqs[bqs.length - 1].id : null;
        draw();
      }
    }
    function onKey(e) {
      if (e.key === 'Escape' && !document.querySelector('.modal-back.confirm')) { e.stopPropagation(); hooks.close(); }
    }

    return {
      /** Fill an open modal box with the garden. tagId: a plant to show first. */
      mount(el, tagId) {
        box = el;
        ui.step = 'view';
        ui.pressed = null;
        if (tagId) ui.sel = tagId;
        box.classList.add('garden-modal');
        box.setAttribute('aria-label', 'Subject garden');
        box.addEventListener('click', onClick);
        box.addEventListener('submit', onSubmit);
        box.addEventListener('keydown', onKey);
        draw();
        const first = box.querySelector('.gd-plot.on') || box.querySelector('[data-g="close"]');
        if (first) first.focus();
      },
      /** The saved data changed: draw it again (if it's open). */
      refresh: draw,
      isOpen: () => !!box && box.isConnected,
      closed() { box = null; },
    };
  }

  /** The Trophy Shelf's pressed bouquets, newest first. Empty until your first new term. */
  function shelfHTML(s) {
    const list = ((s.garden && s.garden.bouquets) || []).slice().reverse();
    if (!list.length) return '';
    return `<section class="card pad gd-shelf">
        <h2>${icon('sprout')} Pressed bouquets <span class="count">${list.length}</span></h2>
        <p class="sub">Each term's flowers from your subject garden, pressed and kept.</p>
        <div class="gd-bouquets">${list.map((b) => `<button type="button" class="gd-bq" data-a="bouquet" data-id="${esc(b.id)}" aria-label="${esc(`See ${b.name} up close`)}">
            <img src="${bouquetURL(b, 3)}" alt="" width="${S.BOUQUET_W * 3}" height="${S.BOUQUET_H * 3}">
            <span class="gd-bq-t"><b>${esc(b.name)}</b>
              <span class="sub">${esc(dates(b))}</span>
              <span class="sub">${plural(b.flowers.length, 'flower')}: ${esc(b.flowers.map((f) => f.name).join(', '))}</span></span>
          </button>`).join('')}</div>
      </section>`;
  }

  const dates = (b) => (b.from && b.to && b.from !== b.to ? `${day(b.from)} to ${day(b.to)}` : day(b.to || b.from));
  const stageName = (f) => A.GARDEN_STAGE_NAME[A.GARDEN_STAGES[f.stage]];

  /** A pressed bouquet, up close: opened from the Trophy Shelf. '' if there's no such bouquet. */
  function bouquetHTML(s, id) {
    const all = (s.garden && s.garden.bouquets) || [];
    const i = all.findIndex((b) => b.id === id);
    if (i < 0) return '';
    const b = all[i];
    const sum = (k) => b.flowers.reduce((n, f) => n + f[k], 0);
    const focus = sum('focus');
    const tile = (n, l) => `<div class="tile"><div class="n">${n}</div><div class="l">${l}</div></div>`;
    // Older bouquets are further down the shelf (it shows the newest first).
    const nav = (x, dir) => (x ? `<button type="button" class="btn ghost small" data-a="bouquet" data-id="${esc(x.id)}" data-nav="${dir}">${dir === 'older' ? `${icon('left')} ${esc(x.name)}` : `${esc(x.name)} ${icon('right')}`}</button>` : '<span></span>');
    const flower = (f) => {
      const from = grownFrom(f);
      return `<li style="--c:${esc(f.color)}">
          <img src="${plantURL(f.kind, f.stage, S.mixHex(f.color, '#f6ead8', 0.18), 2)}" alt="" width="${S.PLANT_W * 2}" height="${S.PLANT_H * 2}">
          <div><b><i class="dot"></i>${esc(f.name)} <span class="chip gd-stage">${esc(stageName(f))}</span></b>
            <span class="sub">A ${FLOWER_NAME[f.kind] || 'flower'}.${from ? ` Grown from ${esc(from)}.` : ''}</span></div>
        </li>`;
    };
    return `<div class="gd gd-bqv">
        <div class="gd-top">
          <div><h2>${icon('sprout')} ${esc(b.name)}</h2>
            <p class="sub">${esc(dates(b))}${dates(b) ? '. ' : ''}${plural(b.flowers.length, 'flower')} pressed from your subject garden.</p></div>
          <button type="button" class="icon-btn" data-a="m-cancel" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="gd-bqv-frame"><img src="${bouquetURL(b, 6)}" alt="${esc(`A pressed bouquet of ${b.flowers.map((f) => f.name).join(', ')}`)}" width="${S.BOUQUET_W * 6}" height="${S.BOUQUET_H * 6}"></div>
        <div class="tiles gd-tiles">${tile(b.flowers.length, b.flowers.length === 1 ? 'Flower' : 'Flowers')}${tile(sum('todos'), 'To-dos done')}${tile(sum('deadlines'), 'Deadlines met')}${tile(focus ? mins(focus) : '0', 'Focus time')}</div>
        <ul class="gd-bqv-list">${b.flowers.map(flower).join('')}</ul>
        ${all.length > 1 ? `<div class="gd-bqv-nav">${nav(all[i - 1], 'older')}${nav(all[i + 1], 'newer')}</div>` : ''}
      </div>`;
  }

  /** The words for a plant reaching a new stage (an effect from LCActions: { type: 'grow', name, stage }). */
  const growLine = (fx) => (GROW_LINE[fx.stage] ? GROW_LINE[fx.stage](fx.name) : `${fx.name} grew!`);

  window.Garden = { create, shelfHTML, bouquetHTML, growLine };
})();
