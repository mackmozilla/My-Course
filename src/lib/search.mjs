import MiniSearch from 'minisearch';
import { archive, href, orderedTopics } from './content.mjs';
import { escapeHtml, plainText } from './markdown.mjs';

export function buildDocuments() {
  const docs = [];
  for (const course of archive.courses) {
    for (const item of orderedTopics(course)) {
      const { week, topic } = item;
      const page = href(course.id, topic.slug);
      const first = topic.messages.find((message) => message.role === 'instructor') || topic.messages[0];
      const lead = plainText(first?.markdown || '').slice(0, 320);
      docs.push({
        id: `${course.id}/${topic.slug}#title`,
        title: topic.title,
        week: week.title,
        weekId: week.id,
        slug: topic.slug,
        courseId: course.id,
        page,
        href: page,
        role: 'title',
        text: `${topic.title} ${week.title}`,
        lead,
      });
      topic.messages.forEach((message, index) => {
        docs.push({
          id: `${course.id}/${topic.slug}#${index}`,
          title: topic.title,
          week: week.title,
          weekId: week.id,
          slug: topic.slug,
          courseId: course.id,
          page,
          href: `${page}#m-${index}`,
          role: message.role,
          text: plainText(message.markdown),
          lead,
        });
      });
    }
  }
  return docs;
}

export function createIndex() {
  const mini = new MiniSearch({
    fields: ['title', 'week', 'text'],
    storeFields: ['title', 'week', 'weekId', 'slug', 'courseId', 'page', 'href', 'role', 'text', 'lead'],
    searchOptions: {
      boost: { title: 5, week: 1.4, text: 1 },
      prefix: true,
      combineWith: 'AND',
    },
  });
  mini.addAll(buildDocuments());
  return mini;
}

function queryTerms(query) {
  return query
    .trim()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2);
}

export function highlight(text, terms) {
  const escaped = escapeHtml(text);
  const parts = [...terms]
    .map((term) => term.trim())
    .filter((term) => term.length >= 2)
    .sort((a, b) => b.length - a.length);
  if (!parts.length) return escaped;
  const pattern = parts.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return escaped.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>');
}

function snippet(text, terms, radius = 92) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const found = lower.indexOf(term.toLowerCase());
    if (found !== -1 && (at === -1 || found < at)) at = found;
  }
  if (at < 0) return highlight(clean.slice(0, radius * 2), terms);
  const start = Math.max(0, at - radius);
  const end = Math.min(clean.length, at + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return highlight(`${prefix}${clean.slice(start, end).trim()}${suffix}`, terms);
}

function groupHits(hits) {
  const groups = [];
  const seen = new Map();
  for (const hit of hits) {
    let group = seen.get(hit.slug);
    if (!group) {
      group = {
        slug: hit.slug,
        title: hit.title,
        week: hit.week,
        page: hit.page,
        hits: [],
      };
      seen.set(hit.slug, group);
      groups.push(group);
    }
    group.hits.push(hit);
  }
  return groups;
}

export function searchLessons(mini, query) {
  const q = query.trim();
  const terms = queryTerms(q);
  if (q.length < 2 || !terms.length) return [];
  const base = { boost: { title: 5, week: 1.4, text: 1 }, prefix: true };
  let hits = mini.search(q, { ...base, combineWith: 'AND' });
  if (!hits.length && terms.length > 1) {
    hits = mini.search(q, { ...base, combineWith: 'OR' });
  }
  if (!hits.length && q.length >= 5) {
    hits = mini.search(q, { ...base, fuzzy: 0.2, combineWith: 'AND' });
  }
  return groupHits(hits)
    .slice(0, 24)
    .map((group) => {
      const body = group.hits.find(
        (hit) => hit.role !== 'title' && terms.some((term) => hit.text.toLowerCase().includes(term.toLowerCase())),
      );
      const hit = body || group.hits.find((item) => item.role !== 'title') || group.hits[0];
      const source = hit.role === 'title' ? hit.lead : hit.text;
      const places = group.hits.filter((item) => item.role !== 'title').length;
      return {
        slug: group.slug,
        title: group.title,
        week: group.week,
        page: group.page,
        href: hit.href,
        role: hit.role,
        places,
        titleHtml: highlight(group.title, terms),
        snippetHtml: snippet(source, terms),
      };
    });
}
