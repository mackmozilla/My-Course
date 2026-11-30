const base = import.meta.env.BASE_URL || '/';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

async function renderDiagrams() {
  const blocks = [...document.querySelectorAll('.diagram')];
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
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'neutral',
    fontFamily: 'Outfit, sans-serif',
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

document.body.classList.add('js');
initTheme();
initNav();
initContinue();
initView();
initSearch();
highlightQuery();
renderDiagrams();
