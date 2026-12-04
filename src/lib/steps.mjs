import { isOtherWeek, orderedTopics } from './content.mjs';
import { renderMarkdown } from './markdown.mjs';

const SECTION = /^(?:\*\*[^*\n]{1,90}\*\*|#{1,6}\s+\S)/;

export function splitMarkdown(markdown) {
  const text = String(markdown ?? '');
  const lines = text.split('\n');
  const breaks = [0];
  for (let i = 1; i < lines.length; i += 1) {
    if (SECTION.test(lines[i].trim())) breaks.push(i);
  }
  const chunks = breaks.map((start, index) => lines.slice(start, breaks[index + 1] ?? lines.length).join('\n'));
  if (chunks.join('\n') !== text) {
    throw new Error('Lesson split dropped or reordered text');
  }
  return chunks;
}

export function stepKind(markdown, role) {
  const trimmed = String(markdown ?? '').trim();
  if (role === 'learner') return 'learner';
  if (trimmed.startsWith('[question card]')) return 'prompt';
  const match = trimmed.match(/^\*\*([^*]{1,90})\*\*/);
  if (match) {
    const label = match[1].replace(/:$/, '').trim().toLowerCase();
    if (label.startsWith('check question')) return 'check';
    if (label.startsWith('exam trap')) return 'trap';
    if (label === 'definition' || label.startsWith('definition')) return 'definition';
    if (label.startsWith('analogy')) return 'analogy';
    if (label.startsWith('az-900')) return 'az900';
    if (label.startsWith('az-104')) return 'az104';
    return 'section';
  }
  if (/^#{1,6}\s/.test(trimmed)) return 'section';
  return 'talk';
}

export function stepLabel(markdown, kind) {
  const match = String(markdown ?? '').trim().match(/^\*\*([^*]{1,90})\*\*/);
  if (match) return match[1].replace(/:$/, '').trim();
  if (kind === 'learner') return 'Class answer';
  if (kind === 'prompt') return 'Question';
  if (kind === 'talk') return 'Lesson';
  return 'Note';
}

function isNewLesson(kind) {
  return kind === 'check' || kind === 'definition' || kind === 'analogy' || kind === 'az900' || kind === 'az104';
}

export function topicSteps(topic) {
  const used = new Set();
  const steps = [];
  topic.messages.forEach((message, messageIndex) => {
    const chunks = splitMarkdown(message.markdown);
    chunks.forEach((markdown, chunkIndex) => {
      const kind = stepKind(markdown, message.role);
      const rendered = renderMarkdown(markdown, `m${messageIndex}c${chunkIndex}`, used);
      steps.push({
        id: `${topic.id}#${messageIndex}#${chunkIndex}`,
        index: steps.length,
        messageIndex,
        chunkIndex,
        role: message.role,
        timestamp: message.timestamp,
        markdown,
        kind,
        label: stepLabel(markdown, kind),
        html: rendered.html,
        card: markdown.trimStart().startsWith('[question card]'),
        parentCheck: '',
      });
    });
  });

  steps.forEach((step, index) => {
    if (step.kind !== 'check') return;
    for (let cursor = index + 1; cursor < steps.length; cursor += 1) {
      const next = steps[cursor];
      if (isNewLesson(next.kind)) break;
      next.parentCheck = step.id;
      if (next.role === 'instructor') break;
    }
  });

  return steps;
}

export function groupSteps(steps) {
  const groups = [];
  for (const step of steps) {
    const last = groups.at(-1);
    if (!last || last.messageIndex !== step.messageIndex) {
      groups.push({
        messageIndex: step.messageIndex,
        role: step.role,
        timestamp: step.timestamp,
        steps: [step],
      });
    } else {
      last.steps.push(step);
    }
  }
  return groups;
}

export function reviewCards(course) {
  const cards = [];
  for (const item of orderedTopics(course)) {
    const steps = topicSteps(item.topic);
    for (const step of steps) {
      if (step.kind !== 'check') continue;
      cards.push({
        id: step.id,
        week: item.week,
        topic: item.topic,
        step,
        reveal: steps.filter((candidate) => candidate.parentCheck === step.id),
        other: isOtherWeek(item.week),
      });
    }
  }
  return cards;
}

export function trailTopics(course) {
  return orderedTopics(course).map((item) => {
    const steps = topicSteps(item.topic);
    return {
      ...item,
      stops: steps.length,
      checks: steps.filter((step) => step.kind === 'check').length,
    };
  });
}
