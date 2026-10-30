// Shared allowlist for the static build and the local preview server.
module.exports = Object.freeze([
  'index.html', 'styles.css', 'level-rules.js', 'engine.js', 'visuals.js', 'profile-store.js',
  'feedback.js', 'app.js', 'flowers.js', 'collections-data.js', 'PHOTOS.md', 'COLLECTION-SOURCES.md', 'favicon.svg',
  ...['bloom','animal','tree'].flatMap(type=>Array.from({ length: 50 }, (_, i) => `${type}-${String(i + 1).padStart(2, '0')}.jpg`))
]);
