// I copy the browser libraries here so I don't need a CDN.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const folder = path.join(root, 'public', 'vendor');
fs.mkdirSync(folder, { recursive: true });
const files = {
    'chart.js/dist/chart.umd.js': 'chart.js',
    'sweetalert2/dist/sweetalert2.all.min.js': 'sweetalert2.js',
    'sweetalert2/dist/sweetalert2.min.css': 'sweetalert2.css'
};
for (const [original, copy] of Object.entries(files)) {
    fs.copyFileSync(path.join(root, 'node_modules', original), path.join(folder, copy));
}
