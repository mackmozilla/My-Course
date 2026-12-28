import fs from 'node:fs';
import path from 'node:path';
import { archive, orderedTopics } from '../src/lib/content.mjs';
import { createIndex, searchLessons } from '../src/lib/search.mjs';

const dist = path.resolve('dist');
const failures = [];

function fail(message) {
  failures.push(message);
}

function decode(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function sourceParts(markdown) {
  const urls = [];
  let text = String(markdown).replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (_, label, url) => {
    urls.push(url);
    return ` ${label} `;
  });
  // List markers are numbering, not lesson words. The rendered list keeps the item text.
  text = text.replace(/^\s*\d+[.)]\s+/gm, ' ').replace(/^\s*[-*+]\s+/gm, ' ');
  text = text.replace(/```[\w-]*/g, ' ').replace(/[`*_~>#]/g, ' ');
  const words = text.match(/[A-Za-z0-9][A-Za-z0-9'+./:%_-]*/g) || [];
  return { words, urls };
}

function visibleText(html) {
  // Strip real tags first. Decoding first would turn lesson placeholders
  // such as &lt;user&gt; into <user>, which the tag stripper would then drop.
  return decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
}

function firstMissing(haystack, words) {
  let cursor = 0;
  for (const word of words) {
    const at = haystack.indexOf(word, cursor);
    if (at === -1) return word;
    cursor = at + word.length;
  }
  return null;
}

function readPage(...parts) {
  const file = path.join(dist, ...parts, 'index.html');
  if (!fs.existsSync(file)) {
    fail(`missing page ${file}`);
    return '';
  }
  return fs.readFileSync(file, 'utf8');
}

const home = readPage();
if (home && !home.includes('>Azure<')) fail('home page is missing the Azure heading');
if (home && !home.includes('AZ-900 + AZ-104 Integrated Study')) fail('home page is missing the course title');
if (home && !home.includes('/My-Course/az-104/')) fail('home links are missing the /My-Course/ base path');

for (const course of archive.courses) {
  const courseHtml = readPage(course.id);
  const browseHtml = readPage(course.id, 'browse');
  const weekIds = course.weeks.map((week) => week.id);
  if (courseHtml) {
    const otherAt = courseHtml.indexOf('id="other"');
    const week3At = courseHtml.indexOf('id="week-3"');
    if (weekIds.includes('other') && weekIds.includes('week-3') && !(week3At !== -1 && otherAt > week3At)) {
      fail('Other bucket is not after Week 3 on the course page');
    }
  }
  let pages = 0;
  for (const { week, topic } of orderedTopics(course)) {
    pages += 1;
    const html = readPage(course.id, topic.slug);
    if (!html) continue;
    if (!html.includes(`aria-current="page"`)) fail(`${topic.slug} is missing the current topic marker`);
    if (!html.includes(topic.title)) fail(`${topic.slug} is missing its title`);
    const learnerMessages = topic.messages.filter((message) => message.role === 'learner').length;
    const learnerTurns = (html.match(/class="turn learner"/g) || []).length;
    const turns = (html.match(/class="turn /g) || []).length;
    if (turns !== topic.messages.length) {
      fail(`${topic.slug} rendered ${turns} turns, expected ${topic.messages.length}`);
    }
    if (learnerTurns !== learnerMessages) {
      fail(`${topic.slug} rendered ${learnerTurns} learner turns, expected ${learnerMessages}`);
    }
    const badLinks = [...html.matchAll(/\shref="(\/[^"]*)"/g)]
      .map((match) => match[1])
      .filter((href) => !href.startsWith('/My-Course/') && !href.startsWith('/My-Course'));
    if (badLinks.length) fail(`${topic.slug} has links outside the base path: ${badLinks.slice(0, 3).join(', ')}`);

    topic.messages.forEach((message, index) => {
      const start = html.indexOf(`<!--msg:${index}-->`);
      const end = html.indexOf(`<!--/msg:${index}-->`);
      if (start === -1 || end === -1 || end < start) {
        fail(`${topic.slug} message ${index} markers missing`);
        return;
      }
      const chunk = html.slice(start, end);
      const { words, urls } = sourceParts(message.markdown);
      const missing = firstMissing(visibleText(chunk), words);
      if (missing) {
        fail(`${topic.slug} message ${index} (${message.role}) lost or reordered “${missing}”`);
      }
      for (const url of urls) {
        if (!chunk.includes(url) && !chunk.includes(url.replace(/&/g, '&amp;'))) {
          fail(`${topic.slug} message ${index} dropped link ${url}`);
        }
      }
    });
    if (week.id === 'other' && !html.includes('is-other')) {
      fail(`${topic.slug} does not mark the Other bucket`);
    }
  }
  if (pages !== orderedTopics(course).length) fail('topic page count drifted');
  if (browseHtml && !browseHtml.includes('All topics')) fail('browse page missing heading');
}

const mini = createIndex();
function expectHit(query, slugPart) {
  const hits = searchLessons(mini, query);
  if (!hits.some((hit) => hit.slug.includes(slugPart))) {
    fail(`search “${query}” did not find ${slugPart} (got ${hits.slice(0, 3).map((hit) => hit.slug).join(', ') || 'nothing'})`);
  }
  return hits[0];
}
const deallocated = expectHit('deallocated', 'week-1-topic-1');
if (deallocated && !deallocated.snippetHtml.toLowerCase().includes('<mark>')) {
  fail('search snippet did not highlight a match');
}
expectHit('conditional access', 'week-3-topic-3');
expectHit('az group list', 'week-2-topic-3');
expectHit('question card', 'other-onboarding');
expectHit('availability zones', 'week-2-topic-1');

const messages = archive.courses.reduce(
  (sum, course) => sum + orderedTopics(course).reduce((inner, item) => inner + item.topic.messages.length, 0),
  0,
);

if (failures.length) {
  console.error(`Verbatim check failed (${failures.length}):`);
  for (const message of failures) console.error(`- ${message}`);
  process.exit(1);
}

console.log(`Verbatim check ok: ${messages} messages, ${archive.last_position} last_position, search highlights jump to topics.`);
