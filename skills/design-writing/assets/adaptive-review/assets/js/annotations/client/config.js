// The existing template-owned annotation configuration, with explicit feedback wording.
export default {
  backend: 'api',
  apiBase: '/_annotations',
  overview: 'annotations',
  content: '.sl-markdown-content',
  exclude: ['.review-ui', '.stepped-controls', '.comment-hint', '.comment-rail', '.anim-controls', '.tablist', '.option-buttons', '.matrix-controls', '.mock-nav', '.mock-page', '.op-stage', '.seg', '.howto-dismiss', '.ac-links'],
  longQuote: 400,
  translations: { en: { annotate: 'Comment', notes: 'Comments', allNotes: 'All comments', placeholder: 'Write feedback, not approval…' } },
  storageKey: 'starlight-annotations',
  lang: 'en',
  locales: {},
};
