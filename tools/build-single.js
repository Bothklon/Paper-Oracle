// Builds dist/paper-oracle.html: one self-contained file (CSS, JS, data inlined)
// that opens anywhere, even straight from disk with no web server.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const safeScript = (s) => s.replace(/<\/script/gi, '<\\/script');

const stripIndent = (s) => s.replace(/^[ \t]+/gm, ''); // safe: index.html/style.css hold no <pre>/<textarea>/multiline strings
let html = stripIndent(read('index.html')).replace(/(\.(?:js|css))\?v=[\w.]+/g, '$1'); // strip cache-busting ?v= for the single file
html = html.replace('<link rel="stylesheet" href="css/style.css">',
  () => `<style>\n${stripIndent(read('css/style.css'))}\n</style>`);
const data = JSON.stringify(JSON.parse(read('data/game_data.json')));
html = html.replace('<script src="js/engine.js"></script>',
  () => `<script>window.__GAME_DATA__ = ${safeScript(data)};</script>\n  <script src="js/engine.js"></script>`);
for (const f of ['engine', 'audio', 'ui', 'main']) {
  html = html.replace(`<script src="js/${f}.js"></script>`,
    () => `<script>\n${safeScript(read(`js/${f}.js`))}\n</script>`);
}
if (/(src|href)="(css|js|data)\//.test(html)) throw new Error('unresolved local reference left');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/paper-oracle.html'), html);
console.log('wrote dist/paper-oracle.html', html.length, 'bytes');
