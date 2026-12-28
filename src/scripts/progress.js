const KEY = 'azure-trail-v1';
export const DAILY_GOAL = 40;

export const BADGES = [
  { id: 'first-step', name: 'First stop', houseName: 'First footstep', hint: 'Finish one step' },
  { id: 'first-check', name: 'Checked', houseName: 'Sealed answer', hint: 'Answer a check before peeking' },
  { id: 'first-topic', name: 'Trailblazer', houseName: 'Corridor cleared', hint: 'Clear a whole topic' },
  { id: 'week', name: 'Week cleared', houseName: 'Week of house points', hint: 'Clear every topic in a week' },
  { id: 'streak-3', name: '3-day spark', houseName: 'Three-night watch', hint: 'Hit the daily goal 3 days running' },
  { id: 'streak-7', name: 'Week streak', houseName: 'Week of vigil', hint: 'Hit the daily goal 7 days running' },
  { id: 'notebook', name: '错题本', houseName: 'House notebook', hint: 'Review a card you missed' },
];

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function daysBetween(from, to) {
  const start = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  return Math.round((end - start) / 86400000);
}

function shiftDay(iso, days) {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function blank() {
  return {
    xp: 0,
    seen: {},
    topics: {},
    cards: {},
    answers: {},
    badges: [],
    daily: { day: today(), xp: 0 },
    streak: { count: 0, goalDay: '', freezes: 1, usedFreeze: '' },
  };
}

export function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved || typeof saved !== 'object') return blank();
    const state = { ...blank(), ...saved };
    state.seen = saved.seen || {};
    state.topics = saved.topics || {};
    state.cards = saved.cards || {};
    state.answers = saved.answers || {};
    state.badges = Array.isArray(saved.badges) ? saved.badges : [];
    state.daily = saved.daily || { day: today(), xp: 0 };
    state.streak = { ...blank().streak, ...(saved.streak || {}) };
    if (state.daily.day !== today()) state.daily = { day: today(), xp: 0 };
    return state;
  } catch {
    return blank();
  }
}

function persist(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
  window.dispatchEvent(new CustomEvent('azure-progress'));
  return state;
}

function earn(state, id) {
  if (state.badges.includes(id)) return null;
  state.badges.push(id);
  return BADGES.find((badge) => badge.id === id) || null;
}

function addXp(state, amount) {
  state.xp += amount;
  if (state.daily.day !== today()) state.daily = { day: today(), xp: 0 };
  state.daily.xp += amount;
  const earned = [];
  if (state.xp > 0) {
    const badge = earn(state, 'first-step');
    if (badge) earned.push(badge);
  }
  const day = today();
  if (state.daily.xp >= DAILY_GOAL && state.streak.goalDay !== day) {
    const last = state.streak.goalDay;
    if (!last) state.streak.count = 1;
    else {
      const gap = daysBetween(last, day);
      if (gap === 1) state.streak.count += 1;
      else if (gap === 2 && state.streak.freezes > 0) {
        state.streak.freezes -= 1;
        state.streak.count += 1;
        state.streak.usedFreeze = day;
      } else state.streak.count = 1;
    }
    state.streak.goalDay = day;
    if (state.streak.count >= 3) {
      const badge = earn(state, 'streak-3');
      if (badge) earned.push(badge);
    }
    if (state.streak.count >= 7) {
      const badge = earn(state, 'streak-7');
      if (badge) earned.push(badge);
    }
  }
  return earned;
}

export function recordStep(slug, index, total, kind) {
  const state = loadProgress();
  const key = `${slug}:${index}`;
  let xp = 0;
  const badges = [];
  if (kind !== 'check' && !state.seen[key]) {
    state.seen[key] = true;
    xp = 10;
    badges.push(...addXp(state, xp));
  }
  const topic = state.topics[slug] || { step: 0, total, done: false, updated: 0 };
  topic.step = index;
  topic.total = total;
  topic.updated = Date.now();
  state.topics[slug] = topic;
  persist(state);
  return { xp, badges, state };
}

export function recordCheck(slug, index, cardId, answer) {
  const state = loadProgress();
  const key = `${slug}:${index}`;
  let xp = 0;
  const badges = [];
  if (!state.seen[key]) {
    state.seen[key] = true;
    xp = 25;
    badges.push(...addXp(state, xp));
  }
  if (answer) state.answers[cardId] = answer;
  const badge = earn(state, 'first-check');
  if (badge) badges.push(badge);
  const topic = state.topics[slug] || { step: index, total: 0, done: false, updated: 0 };
  topic.step = index;
  topic.updated = Date.now();
  state.topics[slug] = topic;
  persist(state);
  return { xp, badges, state };
}

export function finishTopic(slug, total, weekSlugs) {
  const state = loadProgress();
  const topic = state.topics[slug] || { step: total - 1, total, done: false, updated: 0 };
  let xp = 0;
  const badges = [];
  if (!topic.done) {
    topic.done = true;
    xp = 20;
    badges.push(...addXp(state, xp));
    const badge = earn(state, 'first-topic');
    if (badge) badges.push(badge);
    const siblings = String(weekSlugs || '').split(/\s+/).filter(Boolean);
    if (siblings.length && siblings.every((id) => state.topics[id]?.done || id === slug)) {
      const weekBadge = earn(state, 'week');
      if (weekBadge) badges.push(weekBadge);
    }
  }
  topic.total = total;
  topic.step = total - 1;
  topic.updated = Date.now();
  state.topics[slug] = topic;
  persist(state);
  return { xp, badges, state };
}

export function scheduleCard(cardId, rating) {
  const state = loadProgress();
  const card = state.cards[cardId] || { interval: 0, ease: 2.5, reps: 0, lapses: 0, due: today() };
  const badges = [];
  if (rating === 'miss') {
    card.lapses += 1;
    card.reps = 0;
    card.interval = 1;
    card.ease = Math.max(1.5, card.ease - 0.2);
    card.due = shiftDay(today(), 1);
  } else {
    card.reps += 1;
    card.interval = card.reps === 1 ? 1 : Math.max(1, Math.round(card.interval * card.ease));
    card.due = shiftDay(today(), card.interval);
    const badge = earn(state, 'notebook');
    if (badge) badges.push(badge);
  }
  card.updated = Date.now();
  state.cards[cardId] = card;
  persist(state);
  return { card, badges, state };
}

export function paintProgress() {
  const state = loadProgress();
  const streak = document.getElementById('hud-streak');
  const xp = document.getElementById('hud-xp');
  const bar = document.getElementById('hud-goal-bar');
  const label = document.getElementById('hud-goal-label');
  const freeze = document.getElementById('hud-freeze');
  if (streak) streak.textContent = String(state.streak.count);
  if (xp) xp.textContent = String(state.xp);
  if (bar) bar.style.width = `${Math.min(100, Math.round((state.daily.xp / DAILY_GOAL) * 100))}%`;
  if (label) {
    const points = document.documentElement.dataset.skin === 'hogwarts' ? 'house points' : 'XP';
    label.textContent = state.daily.xp >= DAILY_GOAL
      ? 'Daily goal met'
      : `${Math.min(state.daily.xp, DAILY_GOAL)}/${DAILY_GOAL} ${points} today`;
  }
  if (freeze) freeze.hidden = state.streak.freezes < 1;

  const nodes = [...document.querySelectorAll('.node, .toc a[data-slug]')];
  const studyNodes = [...document.querySelectorAll('.node')].filter((node) => node.dataset.other !== '1');
  const started = studyNodes
    .filter((node) => state.topics[node.dataset.slug] && !state.topics[node.dataset.slug].done)
    .sort((a, b) => (state.topics[b.dataset.slug].updated || 0) - (state.topics[a.dataset.slug].updated || 0));
  const next = started[0] || studyNodes.find((node) => !state.topics[node.dataset.slug]?.done) || document.querySelector('.node');
  const here = next?.dataset.slug || '';
  nodes.forEach((node) => {
    const record = state.topics[node.dataset.slug];
    node.classList.toggle('is-done', Boolean(record?.done));
    node.classList.toggle('is-started', Boolean(record && !record.done));
    node.classList.toggle('is-here', node.dataset.slug === here && node.classList.contains('node'));
  });

  const resumes = [document.getElementById('resume'), document.getElementById('resume-hp')].filter(Boolean);
  if (next) {
    resumes.forEach((resume) => {
      resume.hidden = false;
      resume.href = next.getAttribute('href');
      const title = resume.querySelector('strong');
      if (title) title.textContent = next.querySelector('.node-title')?.textContent || 'the trail';
    });
  }

  const badgeRow = document.getElementById('badge-row');
  if (badgeRow) {
    badgeRow.querySelectorAll('[data-badge]').forEach((item) => {
      item.classList.toggle('is-earned', state.badges.includes(item.dataset.badge));
    });
  }

  document.querySelectorAll('[data-deck-card]').forEach((card) => {
    const saved = state.cards[card.dataset.deckCard];
    const flag = card.querySelector('[data-card-state]');
    if (!flag) return;
    if (!saved) {
      flag.textContent = 'New';
      card.dataset.due = '0';
      return;
    }
    const day = today();
    card.dataset.due = saved.due <= day ? '1' : '0';
    flag.textContent = saved.due <= day ? 'Due' : (saved.due === shiftDay(day, 1) ? 'Tomorrow' : saved.due);
  });

  const dueCount = document.getElementById('due-count');
  if (dueCount) {
    const due = Object.values(state.cards).filter((card) => card.due <= today()).length;
    dueCount.textContent = due ? `${due} due` : 'None due';
  }
  return state;
}

export function savedStep(slug) {
  const topic = loadProgress().topics[slug];
  return Number.isInteger(topic?.step) ? topic.step : 0;
}
