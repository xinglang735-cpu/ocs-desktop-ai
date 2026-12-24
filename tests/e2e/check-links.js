const fs = require('fs');
const path = require('path');

const roots = process.argv.slice(2);
const re = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
let files = 0;
let links = 0;
const missing = [];

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(p, out);
    } else if (entry.name.endsWith('.md')) {
      out.push(p);
    }
  }
}

for (const root of roots) {
  const mdFiles = [];
  walk(root, mdFiles);
  for (const file of mdFiles) {
    files++;
    const text = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = re.exec(text))) {
      let target = m[1].trim();
      if (/^(https?:|mailto:|tel:|#)/i.test(target)) continue;
      target = target.replace(/^<|>$/g, '');
      target = target.split('#')[0].split('?')[0];
      if (!target) continue;
      try {
        target = decodeURIComponent(target);
      } catch {}
      links++;
      const resolved = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) {
        missing.push({ file: path.relative(root, file), target });
      }
    }
  }
}

console.log(`roots=${roots.length} markdown=${files} localLlinks=${links} missing=${missing.length}`);
for (const item of missing.slice(0, 80)) console.log(`MISSING ${item.file} -> ${item.target}`);
