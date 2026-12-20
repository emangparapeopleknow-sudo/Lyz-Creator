import 'dotenv/config'; // baca file .env di folder ini
// server.js — jalanin semua api/ dan public/ di VPS (Express)
// Jalankan: node server.js   (pakai pm2 untuk jalan terus)
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.join(__dirname, 'api');
// Pterodactyl mengisi SERVER_PORT otomatis (di sini 1770)
const PORT = process.env.PORT || process.env.SERVER_PORT || 3000;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// URL lama (/produk.html) dialihkan ke URL bersih (/produk)
app.get(/^\/([\w\-\/]+)\.html$/, (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect(301, '/' + req.params[0] + qs);
});

// Halaman statis: produk.html, premium.html, panel-1.html, dll.
app.use(express.static(path.join(__dirname, 'public')));

// Cari semua file .js di api/ → route /api/<path>
function listApiFiles(dir, base = '') {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...listApiFiles(full, path.posix.join(base, ent.name)));
    } else if (ent.name.endsWith('.js')) {
      const name = ent.name.replace(/\.js$/, '');
      const route = name === 'index' ? base : path.posix.join(base, name);
      out.push({ file: full, route });
    }
  }
  return out;
}

const files = listApiFiles(API_DIR);

for (const { file, route } of files) {
  const mod = await import(pathToFileURL(file).href);
  const handler = mod.default;
  if (typeof handler !== 'function') {
    console.warn('skip (tidak ada default export):', route);
    continue;
  }

  // Webhook butuh raw body untuk verifikasi tanda tangan.
  const wantsRaw = mod.config?.api?.bodyParser === false;
  const parsers = wantsRaw
    ? [express.raw({ type: '*/*', limit: '1mb' })]
    : [express.json({ limit: '1mb' }), express.urlencoded({ extended: true, limit: '1mb' })];

  // Ubah [param] (gaya Next.js/Vercel) jadi :param (gaya Express)
  const expressRoute = route.replace(/\[([^\]]+)\]/g, ':$1');
  const url = '/api/' + expressRoute;
  app.all(url, ...parsers, async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error('[' + url + ']', err);
      if (!res.headersSent) res.status(500).json({ success: false, message: 'Server error' });
    }
  });
  console.log('route', url);
}


// Alias untuk link lama (href="otp/whatsapp" dari dashboard/otp.html lama)
const PAGE_ALIAS = {
  '/otp': 'otp.html',
  '/otp/whatsapp': 'whatsapp.html',
};
for (const [from, file] of Object.entries(PAGE_ALIAS)) {
  app.get(from, (req, res) => res.sendFile(path.join(__dirname, 'public', file)));
}

// URL tanpa .html (misalnya /produk) → public/produk.html kalau ada
app.get(/^\/([\w-]+(?:\/[\w-]+)*)$/, (req, res, next) => {
  const rel = req.params[0] + '.html';
  const full = path.join(__dirname, 'public', rel);
  if (!full.startsWith(path.join(__dirname, 'public'))) return next();
  fs.access(full, fs.constants.R_OK, (err) => (err ? next() : res.sendFile(full)));
});

// Halaman loading di root
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Route yang nggak ada → JSON 404 (bukan halaman error)
app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'Not found' }));

app.listen(PORT, () => console.log('server jalan di port', PORT));