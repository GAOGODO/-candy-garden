// Shared allowlist for the static build and the local preview server.
module.exports = Object.freeze([
  'index.html', 'styles.css', 'engine.js', 'visuals.js', 'profile-store.js',
  'feedback.js', 'app.js', 'flowers.js', 'PHOTOS.md', 'favicon.svg',
  ...Array.from({ length: 50 }, (_, i) => `bloom-${String(i + 1).padStart(2, '0')}.jpg`)
]);
