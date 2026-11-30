import { marked } from 'marked';

// Render instructor and learner markdown as written. Do not paraphrase,
// drop, or reorder the source text. Presentation-only additions are ids,
// classes, and link attributes.

marked.setOptions({ gfm: true, breaks: false });

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBasic(value) {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function slugify(value) {
  const base = decodeBasic(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return base || 'section';
}

function uniqueId(base, used) {
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

function demoteHeadings(html) {
  return html.replace(/<(\/?)h([1-6])\b[^>]*>/g, (_, slash, level) => {
    const next = Math.min(Number(level) + 1, 6);
    return `<${slash}h${next}>`;
  });
}

function addHeadingIds(html, prefix, used, headings) {
  return html.replace(/<h([2-6])>([\s\S]*?)<\/h\1>/g, (_, level, inner) => {
    const label = decodeBasic(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!label) return `<h${level}>${inner}</h${level}>`;
    const id = uniqueId(`${prefix}-${slugify(label)}`, used);
    headings.push({ id, label, level: Number(level) });
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
}

function addSectionIds(html, prefix, used, headings) {
  return html.replace(/<p>(<strong>([\s\S]*?)<\/strong>([\s\S]*?))<\/p>/g, (full, inner, strongInner, after) => {
    const label = decodeBasic(strongInner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const afterText = decodeBasic(after.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const eligible = label.length > 1 && label.length <= 80 && (label.endsWith(':') || afterText === '');
    if (!eligible) return full;
    const id = uniqueId(`${prefix}-${slugify(label)}`, used);
    const bare = label.replace(/:$/, '').trim();
    const key = bare.toLowerCase();
    let kind = '';
    if (key.startsWith('exam trap')) kind = 'trap';
    else if (key.startsWith('check question')) kind = 'check';
    headings.push({ id, label: bare, level: 2 });
    const attr = kind ? ` data-kind="${kind}"` : '';
    return `<p id="${id}" class="section"${attr}>${inner}</p>`;
  });
}

function enhanceHtml(html) {
  let next = html.replace(/<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g, (_, code) => {
    return `<div class="diagram"><pre class="mermaid">${code}</pre></div>`;
  });
  next = next.replace(/<a href="(https?:\/\/[^"]+)"/g, (_, dest) => {
    return `<a href="${dest}" target="_blank" rel="noopener noreferrer"`;
  });
  return next;
}

export function renderMarkdown(markdown, idPrefix, used = new Set()) {
  const headings = [];
  let html = marked.parse(markdown ?? '');
  html = demoteHeadings(html);
  html = addHeadingIds(html, idPrefix, used, headings);
  html = addSectionIds(html, idPrefix, used, headings);
  html = enhanceHtml(html);
  return { html: html.trim(), headings };
}

export function renderTopic(topic) {
  const used = new Set();
  const messages = topic.messages.map((message, index) => {
    const rendered = renderMarkdown(message.markdown, `m${index}`, used);
    return {
      ...message,
      index,
      html: rendered.html,
      headings: rendered.headings,
      card: message.markdown.trimStart().startsWith('[question card]'),
    };
  });
  return {
    messages,
    headings: messages.flatMap((message) => message.headings),
  };
}

export function plainText(markdown) {
  return String(markdown ?? '')
    .replace(/```[\w-]*\n?/g, ' ')
    .replace(/```/g, ' ')
    .replace(/\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/[#>*_`[\]]/g, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
