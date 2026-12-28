import {
  finishTopic,
  paintProgress,
  recordCheck,
  recordStep,
  savedStep,
  scheduleCard,
} from './progress.js';

const base = import.meta.env.BASE_URL || '/';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function currentSkin() {
  return document.documentElement.dataset.skin === 'azure' ? 'azure' : 'hogwarts';
}

function paintSkinControls() {
  const skin = currentSkin();
  document.querySelectorAll('[data-skin-choice]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.skinChoice === skin));
  });
  const house = document.documentElement.dataset.house || '';
  document.querySelectorAll('[data-house-choice]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.houseChoice === house));
  });
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) {
    themeColor.setAttribute('content', skin === 'azure'
      ? (document.documentElement.dataset.theme === 'dark' ? '#0c141c' : '#0078d4')
      : (document.documentElement.dataset.theme === 'dark' ? '#16110d' : '#1a120c'));
  }
}

function applySeals() {
  const hogwarts = currentSkin() === 'hogwarts';
  const reading = document.body.classList.contains('is-reading');
  document.querySelectorAll('.step[data-parent-check]').forEach((step) => {
    const sealed = hogwarts && !reading && step.dataset.unsealed !== '1';
    step.classList.toggle('is-sealed', sealed);
  });
  document.querySelectorAll('.deck-card').forEach((card) => {
    const panel = card.querySelector('.deck-reveal');
    const revealed = panel && !panel.hidden;
    card.classList.toggle('is-sealed', hogwarts && !revealed);
  });
}

function initSkin() {
  paintSkinControls();
  document.querySelectorAll('[data-skin-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.skinChoice === 'azure' ? 'azure' : 'hogwarts';
      document.documentElement.dataset.skin = next;
      try { localStorage.setItem('course-skin', next); } catch { /* ignore */ }
      paintSkinControls();
      applySeals();
      paintProgress();
      renderDiagrams();
    });
  });
  document.querySelectorAll('[data-house-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.houseChoice;
      const current = document.documentElement.dataset.house;
      if (current === next) {
        document.documentElement.removeAttribute('data-house');
        try { localStorage.removeItem('course-house'); } catch { /* ignore */ }
      } else {
        document.documentElement.dataset.house = next;
        try { localStorage.setItem('course-house', next); } catch { /* ignore */ }
      }
      paintSkinControls();
    });
  });
}

function initTheme() {
  const button = document.getElementById('theme-btn');
  if (!button) return;
  const label = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  };
  label();
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* ignore */ }
    label();
    paintSkinControls();
    renderDiagrams();
  });
}

function initNav() {
  const sidebar = document.getElementById('sidebar');
  const menu = document.getElementById('menu-btn');
  const scrim = document.getElementById('scrim');
  if (!sidebar || !menu || !scrim) return;

  const setOpen = (open) => {
    sidebar.classList.toggle('is-open', open);
    document.body.classList.toggle('nav-open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.querySelector('.sr-only').textContent = open ? 'Close menu' : 'Open menu';
    scrim.hidden = !open;
  };

  menu.addEventListener('click', () => setOpen(!sidebar.classList.contains('is-open')));
  scrim.addEventListener('click', () => setOpen(false));
  sidebar.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !sidebar.classList.contains('is-open')) return;
    const modal = document.getElementById('search-modal');
    if (modal && !modal.hidden) return;
    setOpen(false);
  });
  const current = document.querySelector('.toc a[aria-current="page"]');
  const scroller = document.querySelector('.side-scroll');
  if (current && scroller) {
    const linkBox = current.getBoundingClientRect();
    const scrollBox = scroller.getBoundingClientRect();
    if (linkBox.top < scrollBox.top || linkBox.bottom > scrollBox.bottom) {
      scroller.scrollTop += linkBox.top - scrollBox.top - 16;
    }
  }
}

function initContinue() {
  const lesson = document.querySelector('[data-topic-title]');
  if (lesson) {
    try {
      localStorage.setItem('azure-last-topic', JSON.stringify({
        href: window.location.pathname,
        title: lesson.getAttribute('data-topic-title'),
      }));
    } catch { /* ignore */ }
  }
  const slot = document.getElementById('continue');
  if (!slot) return;
  try {
    const saved = JSON.parse(localStorage.getItem('azure-last-topic') || 'null');
    if (!saved?.href || !saved?.title) return;
    slot.hidden = false;
    slot.textContent = 'Continue: ';
    const link = document.createElement('a');
    link.href = saved.href;
    link.textContent = saved.title;
    slot.append(link);
  } catch { /* ignore */ }
}

function initView() {
  const index = document.getElementById('topic-index');
  const buttons = [...document.querySelectorAll('[data-view]')];
  if (!index || !buttons.length) return;
  const apply = (view) => {
    index.querySelectorAll('.cards').forEach((list) => {
      list.classList.toggle('is-list', view === 'list');
    });
    buttons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
    try { localStorage.setItem('browse-view', view); } catch { /* ignore */ }
  };
  let stored = 'grid';
  try { stored = localStorage.getItem('browse-view') || 'grid'; } catch { /* ignore */ }
  apply(stored === 'list' ? 'list' : 'grid');
  buttons.forEach((button) => button.addEventListener('click', () => apply(button.dataset.view)));
}

let searchApi;
function loadSearch() {
  if (!searchApi) searchApi = import('../lib/search.mjs');
  return searchApi;
}

function roleLabel(role) {
  if (role === 'learner') return 'Learner';
  if (role === 'instructor') return 'Instructor';
  return 'Title';
}

function withQuery(href, query) {
  const [path, hash] = href.split('#');
  const url = `${path}?q=${encodeURIComponent(query)}`;
  return hash ? `${url}#${hash}` : url;
}

function initSearch() {
  const modal = document.getElementById('search-modal');
  const opener = document.getElementById('search-open');
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  const status = document.getElementById('search-status');
  const hint = document.getElementById('search-hint');
  if (!modal || !opener || !input || !results || !status || !hint) return;

  let lastFocus = null;
  let indexPromise = null;

  const index = () => {
    if (!indexPromise) {
      indexPromise = loadSearch().then(async (mod) => mod.createIndex());
    }
    return indexPromise;
  };

  const close = () => {
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    lastFocus?.focus();
  };

  const open = () => {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    input.focus();
    input.select();
    index();
  };

  const paint = (groups, query) => {
    results.replaceChildren();
    const q = query.trim();
    hint.hidden = q.length > 0;
    if (q.length < 2) {
      status.textContent = '';
      return;
    }
    if (!groups.length) {
      status.textContent = `No lessons match “${q}”.`;
      return;
    }
    status.textContent = groups.length === 1 ? '1 topic' : `${groups.length} topics`;
    for (const group of groups) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = withQuery(group.href, q);
      const where = document.createElement('span');
      where.className = 'result-week';
      where.textContent = `${group.week} · ${roleLabel(group.role)}`;
      const title = document.createElement('span');
      title.className = 'result-title';
      title.innerHTML = group.titleHtml;
      const snippet = document.createElement('span');
      snippet.className = 'result-snippet';
      snippet.innerHTML = group.snippetHtml;
      link.append(where, title, snippet);
      if (group.places > 1) {
        const more = document.createElement('span');
        more.className = 'result-role';
        more.textContent = ` · ${group.places} places in this topic`;
        where.append(more);
      }
      item.append(link);
      results.append(item);
    }
    results.querySelector('a')?.setAttribute('aria-selected', 'true');
  };

  let timer = 0;
  const run = async () => {
    const query = input.value;
    if (query.trim().length < 2) {
      paint([], query);
      return;
    }
    const mod = await loadSearch();
    const mini = await index();
    paint(mod.searchLessons(mini, query), query);
  };

  opener.addEventListener('click', open);
  modal.querySelectorAll('[data-close-search]').forEach((node) => node.addEventListener('click', close));
  hint.querySelectorAll('[data-query]').forEach((button) => {
    button.addEventListener('click', () => {
      input.value = button.dataset.query;
      run();
      input.focus();
    });
  });
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 40);
  });
  input.addEventListener('keydown', (event) => {
    const links = [...results.querySelectorAll('a')];
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!links.length) return;
      const current = links.findIndex((link) => link.getAttribute('aria-selected') === 'true');
      let next = event.key === 'ArrowDown' ? current + 1 : current - 1;
      if (current === -1) next = 0;
      next = Math.max(0, Math.min(links.length - 1, next));
      links.forEach((link) => link.removeAttribute('aria-selected'));
      links[next].setAttribute('aria-selected', 'true');
      links[next].scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      const selected = links.find((link) => link.getAttribute('aria-selected') === 'true') || links[0];
      if (selected) {
        event.preventDefault();
        window.location.href = selected.href;
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    const typing = ['INPUT', 'TEXTAREA'].includes(event.target.tagName) || event.target.isContentEditable;
    if (event.key === 'Escape' && !modal.hidden) {
      close();
      return;
    }
    if (typing) return;
    if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      open();
    }
  });

  const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 300));
  idle(() => { loadSearch(); });
}

function highlightQuery() {
  const query = new URLSearchParams(window.location.search).get('q');
  if (!query) return;
  const terms = query.trim().split(/\s+/).filter((term) => term.length >= 2);
  if (!terms.length) return;
  const root = document.querySelector('.turns') || document.querySelector('main');
  if (!root) return;
  const pattern = terms
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const re = new RegExp(`(${pattern})`, 'gi');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent || parent.closest('pre, script, style, .diagram, .turn-meta')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let first = null;
  for (const node of nodes) {
    re.lastIndex = 0;
    if (!re.test(node.nodeValue)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let match;
    const text = node.nodeValue;
    while ((match = re.exec(text))) {
      if (match.index > last) frag.append(text.slice(last, match.index));
      const mark = document.createElement('mark');
      mark.className = 'query-hit';
      mark.textContent = match[0];
      frag.append(mark);
      if (!first) first = mark;
      last = match.index + match[0].length;
      if (!match[0]) re.lastIndex += 1;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.parentNode.replaceChild(frag, node);
  }
  if (first && !window.location.hash) first.scrollIntoView({ block: 'center' });
}

async function renderDiagrams(root = document) {
  const blocks = [...root.querySelectorAll('.diagram')].filter((block) => !block.querySelector('svg'));
  if (!blocks.length) return;
  blocks.forEach((block) => {
    if (!block.dataset.src) {
      block.dataset.src = block.querySelector('pre')?.textContent || '';
    }
  });
  let mermaid;
  try {
    mermaid = (await import('mermaid')).default;
  } catch {
    return;
  }
  const dark = document.documentElement.dataset.theme === 'dark';
  const hogwarts = currentSkin() === 'hogwarts';
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'neutral',
    fontFamily: hogwarts ? 'EB Garamond, Georgia, serif' : 'Outfit, sans-serif',
  });
  for (const block of blocks) {
    const src = block.dataset.src || '';
    block.innerHTML = `<pre class="mermaid">${escapeHtml(src)}</pre>`;
    try {
      await mermaid.run({ nodes: [block.querySelector('pre')] });
    } catch {
      block.innerHTML = `<pre class="mermaid">${escapeHtml(src)}</pre>`;
    }
  }
}

function toast(text) {
  const note = document.createElement('div');
  note.className = 'toast';
  note.textContent = text;
  document.body.append(note);
  window.setTimeout(() => note.remove(), 1700);
}

function burst() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  const colors = currentSkin() === 'hogwarts'
    ? ['#8d1d1d', '#d7b56a', '#1a472a', '#0e1a40', '#f4e6c4']
    : ['#0078d4', '#f5c451', '#ff8a5b', '#3cba7a', '#ffffff'];
  for (let i = 0; i < 42; i += 1) {
    const bit = document.createElement('i');
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[i % colors.length];
    bit.style.animationDelay = `${Math.random() * 0.2}s`;
    layer.append(bit);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 1700);
}

function announce(result) {
  const hogwarts = currentSkin() === 'hogwarts';
  if (result?.xp) toast(hogwarts ? `+${result.xp} house points` : `+${result.xp} XP`);
  (result?.badges || []).forEach((badge) => toast(hogwarts ? (badge.houseName || badge.name) : badge.name));
}

function initPlayer() {
  const player = document.getElementById('player');
  if (!player) return;
  const steps = [...player.querySelectorAll('.step')];
  if (!steps.length) return;
  const slug = player.dataset.slug;
  const total = steps.length;
  const prev = document.getElementById('step-prev');
  const next = document.getElementById('step-next');
  const count = document.getElementById('step-count');
  const mode = document.getElementById('read-mode');
  const done = document.getElementById('done-card');
  let index = 0;
  let reading = false;

  const hashStep = () => {
    if (location.hash.startsWith('#m-')) {
      const host = document.querySelector(location.hash);
      const step = host?.querySelector('.step') || host?.closest('.step');
      const found = steps.indexOf(step);
      if (found >= 0) return found;
    }
    const hit = player.querySelector('.query-hit');
    if (hit) {
      const found = steps.indexOf(hit.closest('.step'));
      if (found >= 0) return found;
    }
    return savedStep(slug);
  };

  function show(nextIndex) {
    index = Math.max(0, Math.min(total - 1, nextIndex));
    if (reading) return;
    steps.forEach((step, stepIndex) => {
      step.hidden = stepIndex !== index;
      step.classList.toggle('is-current', stepIndex === index);
    });
    applySeals();
    player.querySelectorAll('.turn').forEach((turn) => {
      turn.hidden = !turn.querySelector('.step:not([hidden])');
    });
    if (count) count.textContent = `${index + 1} / ${total}`;
    if (prev) prev.disabled = index === 0;
    if (next) next.textContent = index === total - 1 ? 'Finish stop' : 'Next';
    renderDiagrams(steps[index]);
  }

  function setReading(on) {
    reading = on;
    document.body.classList.toggle('is-reading', on);
    mode?.setAttribute('aria-pressed', String(on));
    if (mode) mode.textContent = on ? 'Step through' : 'Read all';
    if (on) {
      steps.forEach((step) => { step.hidden = false; });
      player.querySelectorAll('.turn').forEach((turn) => { turn.hidden = false; });
      applySeals();
      renderDiagrams(player);
      return;
    }
    show(index);
  }

  prev?.addEventListener('click', () => show(index - 1));
  next?.addEventListener('click', () => {
    const step = steps[index];
    if (step.dataset.kind === 'check' && !step.classList.contains('is-locked')) {
      step.classList.add('needs-answer');
      step.querySelector('textarea')?.focus();
      return;
    }
    if (step.dataset.parentCheck && currentSkin() === 'hogwarts' && step.classList.contains('is-sealed')) {
      step.classList.add('needs-answer');
      step.querySelector('[data-break-seal]')?.focus();
      return;
    }
    announce(recordStep(slug, index, total, step.dataset.kind));
    if (index >= total - 1) {
      const result = finishTopic(slug, total, player.dataset.weekSlugs);
      announce(result);
      if (done) done.hidden = false;
      burst();
      return;
    }
    show(index + 1);
  });
  mode?.addEventListener('click', () => setReading(!reading));

  player.addEventListener('click', (event) => {
    const step = event.target.closest('.step');
    if (!step) return;
    const seal = event.target.closest('[data-break-seal]');
    if (seal) {
      const step = seal.closest('.step');
      if (step) {
        seal.classList.add('is-breaking');
        step.dataset.unsealed = '1';
        window.setTimeout(() => {
          step.classList.remove('is-sealed', 'needs-answer');
          step.querySelector('.rate')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
      }
      return;
    }
    if (event.target.closest('[data-lock], [data-aloud]')) {
      const typed = step.querySelector('textarea')?.value.trim() || '';
      if (event.target.closest('[data-lock]') && typed.length < 4) {
        step.classList.add('needs-answer');
        return;
      }
      step.classList.remove('needs-answer');
      step.classList.add('is-locked');
      const note = step.querySelector('.recall-note');
      if (note) note.hidden = false;
      const result = recordCheck(slug, Number(step.dataset.i), step.dataset.card, typed);
      announce(result);
      return;
    }
    const rate = event.target.closest('[data-rate]');
    if (rate) {
      const result = scheduleCard(rate.dataset.card, rate.dataset.rate);
      announce(result);
      toast(rate.dataset.rate === 'miss' ? 'Saved to the review deck' : 'Marked as got it');
      rate.closest('.rate')?.classList.add('is-set');
    }
  });

  document.addEventListener('keydown', (event) => {
    const typing = ['INPUT', 'TEXTAREA'].includes(event.target.tagName);
    if (typing || reading) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      next?.click();
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      prev?.click();
    }
  });

  index = Math.max(0, Math.min(total - 1, hashStep()));
  show(index, false);
}

function initDeck() {
  const deck = document.getElementById('deck');
  if (!deck) return;
  const cards = [...deck.querySelectorAll('.deck-card')];
  let mode = 'all';
  let cursor = 0;

  const listFor = () => (mode === 'due' ? cards.filter((card) => card.dataset.due === '1') : cards);

  function show(index) {
    const list = listFor();
    cards.forEach((card) => { card.hidden = true; });
    const empty = document.getElementById('deck-empty');
    if (!list.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    cursor = Math.max(0, Math.min(list.length - 1, index));
    list[cursor].hidden = false;
  }

  document.getElementById('study-due')?.addEventListener('click', () => {
    mode = 'due';
    show(0);
  });
  document.getElementById('study-all')?.addEventListener('click', () => {
    mode = 'all';
    show(0);
  });

  deck.addEventListener('click', (event) => {
    const reveal = event.target.closest('[data-deck-reveal]');
    if (reveal || event.target.closest('[data-break-seal]')) {
      const trigger = reveal || event.target.closest('[data-break-seal]');
      const card = trigger.closest('.deck-card');
      const panel = card.querySelector('.deck-reveal');
      if (panel) panel.hidden = false;
      card.querySelector('[data-deck-reveal]')?.setAttribute('hidden', '');
      card.classList.remove('is-sealed');
      card.querySelector('[data-break-seal]')?.setAttribute('hidden', '');
      return;
    }
    const rate = event.target.closest('[data-rate]');
    if (!rate) return;
    const result = scheduleCard(rate.dataset.card, rate.dataset.rate);
    announce(result);
    toast(rate.dataset.rate === 'miss' ? 'Back tomorrow' : 'Spaced out');
    paintProgress();
    show(cursor + 1);
  });

  show(0);
}

document.body.classList.add('js');
initSkin();
initTheme();
applySeals();
initNav();
initContinue();
initView();
initSearch();
highlightQuery();
initPlayer();
initDeck();
paintProgress();
window.addEventListener('azure-progress', paintProgress);
renderDiagrams();
