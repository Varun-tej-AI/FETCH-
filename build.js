/* Bundles src/ into one self-contained index.html and writes matching CSP hashes. Usage: npm run build (or: node build.js teal for a themed preview) */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const read = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const hash = (s) => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', f)).toString('base64');
const theme = process.argv[2];
const css = read('style.css') + (theme ? read(`theme-${theme}.css`) : ''), scripts = [read('engine.js'), read('app.js'), read('auth.js')];
const html = read('index.src.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace(/<script src="engine.js"><\/script>\s*<script src="app.js"><\/script>\s*<script src="auth.js"><\/script>/, () => scripts.map((s) => `<script>${s}</script>`).join('\n'))
  .replace(/\{\{LOGO\}\}/g, () => uri('logo-128.png')).replace('{{FAVICON}}', () => uri('favicon.png'))
  .replace('{{STYLE_HASH}}', hash(css)).replace('{{SCRIPT_HASHES}}', scripts.map(hash).join(' '));
const out = theme ? `preview-${theme}.html` : 'index.html';
fs.writeFileSync(path.join(__dirname, out), html);
console.log('Built ' + out + ' (' + Math.round(html.length / 1024) + ' KB)');
