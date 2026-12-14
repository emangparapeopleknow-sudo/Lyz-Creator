// api/dongtube/webhook.js
// POST : webhook dari Dongtube (https://lyzcreator-v2.vercel.app/api/dongtube/webhook)
// GET  : cek status invoice milik user yang login (?invoiceId=...)
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

// Wajib: raw body untuk verifikasi HMAC.
export const config = { api: { bodyParser: false } };

// packageName berisi JSON untuk pembelian langsung; deposit berisi teks biasa.
function parsePurchase(packageName) {
  if (!packageName || packageName[0] !== '{') return null;
  try {
    const m = JSON.parse(packageName);
    return m && m.type === 'purchase' ? m : null;
  } catch {
    return null;
  }
}

// Dipanggil dari webhook dan status. Aman dipanggil berkali-kali.
async function markInvoicePaid(invoiceId) {
  const tx = await prisma.transaction.findFirst({
    where: { provider: 'dongtube', providerRef: invoiceId },
  });
  if (!tx) return { found: false, credited: false };

  const meta = parsePurchase(tx.packageName);

  // 1. Deposit: tambah saldo sekali saja.
  if (!meta) {
    const credited = await prisma.$transaction(async (p) => {
      const upd = await p.transaction.updateMany({
        where: { id: tx.id, status: 'pending' },
        data: { status: 'success' },
      });
      if (upd.count === 0) return false;
      // FILL bila nama model/kolom berbeda.
      await p.user.update({ where: { id: tx.userId }, data: { balance: { increment: tx.amount } } });
      return true;
    });
    return { found: true, credited, tx };
  }

  // 2. Pembelian langsung via QRIS: proses produk, tanpa potong saldo.
  const claim = await prisma.transaction.updateMany({
    where: { id: tx.id, status: 'pending' },
    data: { status: 'processing' },
  });
  if (claim.count === 0) return { found: true, credited: false, tx };

  try {
    await fulfillPurchase(tx, meta);
    await prisma.transaction.update({ where: { id: tx.id }, data: { status: 'success' } });
    return { found: true, credited: true, tx };
  } catch (err) {
    await prisma.transaction.update({ where: { id: tx.id }, data: { status: 'failed' } });
    throw err;
  }
}

// FILL: isi dengan logika pembelian dari /api/premium/buy (untuk tier)
// dan alur pesanan produk dashboard (untuk kind=route), TANPA potong saldo.
async function fulfillPurchase(tx, meta) {
  throw new Error('fulfillPurchase belum diisi: ' + JSON.stringify(meta));
}

// Fallback kalau webhook belum sampai: tanya Dongtube langsung.
async function syncInvoice(invoiceId) {
  const r = await axios.get('https://dongtube.us.ci/api/v1/invoice/status', {
    params: { invoice_id: invoiceId },
    headers: { 'X-API-Key': process.env.DONGTUBE_API_KEY },
  });
  if (r.data?.status === 'paid') await markInvoicePaid(invoiceId);
  return r.data?.status;
}

const toClient = (s) => (s === 'success' ? 'paid' : s === 'failed' ? 'failed' : 'pending');

async function handleStatus(req, res) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ status: 'unauthorized' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ status: 'unauthorized' });
  }

  const invoiceId = String(req.query.invoiceId || '');
  if (!invoiceId) return res.status(400).json({ status: 'unknown' });

  // Hanya invoice milik user yang login.
  const tx = await prisma.transaction.findFirst({
    where: { provider: 'dongtube', providerRef: invoiceId, userId: decoded.userId },
  });
  if (!tx) return res.status(404).json({ status: 'unknown' });

  if (tx.status === 'pending') {
    try { await syncInvoice(invoiceId); } catch (e) { /* biarkan pending */ }
    const fresh = await prisma.transaction.findUnique({ where: { id: tx.id } });
    return res.json({ status: toClient(fresh.status) });
  }
  return res.json({ status: toClient(tx.status) });
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function handlePost(req, res) {
  const key = process.env.DONGTUBE_API_KEY;
  if (!key) return res.status(500).json({ error: 'DONGTUBE_API_KEY belum diset' });

  const raw = await readRawBody(req);
  const expected = 'sha256=' + crypto.createHmac('sha256', key).update(raw).digest('hex');
  const sig = String(req.headers['x-signature'] || '');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  let ev;
  try {
    ev = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Body bukan JSON' });
  }

  if (ev.event === 'invoice.paid' && ev.invoice_id) {
    try {
      await markInvoicePaid(String(ev.invoice_id));
    } catch (err) {
      console.error('[dongtube/webhook]', err);
      return res.status(500).json({ error: 'Gagal memproses' });
    }
  }
  return res.status(200).json({ received: true });
}

export default async function handler(req, res) {
  if (req.method === 'GET') return handleStatus(req, res);
  if (req.method === 'POST') return handlePost(req, res);
  return res.status(405).end();
}