import archive from '../../content/content.json' with { type: 'json' };

export { archive };

export function basePath() {
  const b = import.meta.env?.BASE_URL || '/';
  return b.endsWith('/') ? b : `${b}/`;
}

export function href(...parts) {
  const tail = parts
    .flat()
    .filter((part) => part != null && part !== '')
    .map((part) => String(part).replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  const base = basePath();
  return tail ? `${base}${tail}/` : base;
}

export function isOtherWeek(week) {
  return week.id === 'other' || /^other\b/i.test(week.title);
}

export function displayWeeks(course) {
  const study = [];
  const other = [];
  for (const week of course.weeks) {
    (isOtherWeek(week) ? other : study).push(week);
  }
  return [...study, ...other];
}

export function orderedTopics(course) {
  const list = [];
  for (const week of displayWeeks(course)) {
    for (const topic of week.topics) {
      list.push({ course, week, topic });
    }
  }
  return list;
}

export function findTopic(courseId, slug) {
  const course = archive.courses.find((item) => item.id === courseId);
  if (!course) return null;
  return orderedTopics(course).find((item) => item.topic.slug === slug) || null;
}

export function neighbors(course, slug) {
  const list = orderedTopics(course);
  const index = list.findIndex((item) => item.topic.slug === slug);
  return {
    index,
    prev: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index < list.length - 1 ? list[index + 1] : null,
  };
}

export function checkOpen(topic) {
  const last = topic.messages.at(-1);
  if (!last || last.role !== 'instructor') return false;
  return /\*\*check question/i.test(last.markdown);
}

export function courseStats(course) {
  const topics = orderedTopics(course);
  let instructor = 0;
  let learner = 0;
  let studyTopics = 0;
  let otherTopics = 0;
  for (const item of topics) {
    if (isOtherWeek(item.week)) otherTopics += 1;
    else studyTopics += 1;
    for (const message of item.topic.messages) {
      if (message.role === 'learner') learner += 1;
      else instructor += 1;
    }
  }
  const studyWeeks = displayWeeks(course).filter((week) => !isOtherWeek(week)).length;
  const openChecks = topics.filter((item) => checkOpen(item.topic)).length;
  return {
    studyWeeks,
    studyTopics,
    otherTopics,
    topics: topics.length,
    messages: instructor + learner,
    instructor,
    learner,
    openChecks,
  };
}

export function topicHref(course, topic) {
  return href(course.id, topic.slug);
}

export function courseHref(course) {
  return href(course.id);
}

export function browseHref(course) {
  return href(course.id, 'browse');
}

export function weekHref(course, week) {
  return `${courseHref(course)}#${week.id}`;
}

export function courseLabel(course) {
  return course.id.toUpperCase();
}
