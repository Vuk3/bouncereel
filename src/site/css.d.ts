// A few of the public pages' scripts import the sheet only they need (game-story.css, viewer.css),
// so Vite loads it with them and never with the page (docs/website.md §6). Such an import has no value.
declare module '*.css';
