# Azure study site

A static study trail for one Azure instructor’s lessons. Every lesson is rendered from [`content/content.json`](content/content.json). Instructor and learner markdown is shown word for word. The site only changes the presentation: short stops, a course map, check questions you answer before the class thread is revealed, and a review deck. Progress (XP, streak, mistake notebook) stays in the browser.

The file is the only content source. Shape: `courses → weeks → topics → messages`, and each message has `role` (`instructor` or `learner`), `timestamp`, and `markdown`.

Live site: https://mackmozilla.github.io/My-Course/

## Update the lessons

1. Replace `content/content.json`, or append new weeks, topics, and messages. Do not rewrite earlier instructor or learner text.
2. Extraction is append-only by transcript position. `last_position` is the last transcript index already included (currently **138**, Azure Instructor `4b29765b-1ee1-4fe2-bdb8-556025b108ec`). On the next refresh, add only messages after that position, set `last_position` to the new end index, and update `extracted_at`.
3. Commit and push to `main`. GitHub Actions builds the site and deploys it with `actions/deploy-pages`. New check questions show up on the trail and in the review deck automatically. Saved progress keys off topic ids, so earlier stops stay put.

Week and topic boundaries follow the instructor’s headings. The `Other` bucket (onboarding and logistics) stays at the end of the course.

## Local preview

```bash
npm ci
npm run dev
```

Open http://localhost:4321/My-Course/ . Links use the project-site base path `/My-Course/`.

```bash
npm run build
npm run preview
```

`npm run build` also checks that every message’s wording is still present, in order, in the generated pages.

## GitHub Pages

The workflow is [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It runs on every push to `main`.

In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The first successful run publishes https://mackmozilla.github.io/My-Course/ .
