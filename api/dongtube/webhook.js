// api/dongtube/webhook.js
// POST : webhook Dongtube (https://lyzcreator-v2.vercel.app/api/dongtube/webhook)
// GET  : cek status invoice milik user yang login (?invoiceId=...)
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export const config = { api: { bodyParser: false } };

const DT = 'https://dongtube.us.ci';
const PREM = `${DT}/api/prem`;
const dtHeaders = () => ({ 'X-API-Key': process.env.DONGTUBE_API_KEY });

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

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Cari product_id di katalog premium Dongtube berdasarkan nama produk.
async function findPremProductId(name) {
  const r = await axios.get(`${PREM}/products`, { headers: dtHeaders() });
  const list = r.data?.products || [];
  const n = norm(name);
  const hit =
    list.find((p) => norm(p.name) === n) ||
    list.find((p) => norm(p.name).includes(n) || (n && n.includes(norm(p.name))));
  if (!hit) throw new Error('Produk tidak ada di katalog Dongtube: ' + name);
  return hit.id;
}

// Tier (premium/vip/vvip/king): upgrade di database, 1 bulan.
// Kalau masih aktif, perpanjangan dihitung dari tanggal habis, bukan dari sekarang.
// FILL bila nama field di model user beda (tier, tierExpiresAt).
const TIER_DAYS = 30;
async function upgradeTier(userId, tier) {
  return prisma.$transaction(async (p) => {
    const u = await p.user.findUnique({ where: { id: userId }, select: { tierExpiresAt: true } });
    const now = new Date();
    const current = u?.tierExpiresAt ? new Date(u.tierExpiresAt) : null;
    const base = current && current > now ? current : now;
    const expiresAt = new Date(base.getTime() + TIER_DAYS * 24 * 60 * 60 * 1000);
    await p.user.update({ where: { id: userId }, data: { tier, tierExpiresAt: expiresAt } });
    return expiresAt;
  });
}

// Pesan produk pakai saldo akun Dongtube (dari hasil QRIS).
// Return { done, orderId, accounts } — done=false berarti masih diproses Dongtube.
// ---- Republic SMS (OTP WhatsApp) ----
const RS = 'https://republicsms.com/api/v1';
const RS_SERVICE_WA = 1276;
const rsKey = () => process.env.REPUBLIC_SMS_API_KEY;
const rsNorm = (c) => ({
  id: c.id ?? c.country_id ?? c.country ?? null,
  name: c.name ?? c.country_name ?? c.title ?? '-',
  price: Number(c.price ?? c.cost ?? 0),
  stock: Number(c.stock ?? c.count ?? c.available ?? c.quantity ?? 0),
});

async function rsCountry(countryId) {
  const r = await axios.get(`${RS}/services/${RS_SERVICE_WA}/countries`, {
    headers: { 'X-API-Key': rsKey() }, timeout: 10000,
  });
  const raw = r.data?.data ?? r.data;
  const list = Array.isArray(raw) ? raw : (raw?.countries ?? []);
  return list.map(rsNorm).find((c) => String(c.id) === String(countryId)) || null;
}

async function rsBuy(countryId, idemKey) {
  const body = new URLSearchParams({ service_id: String(RS_SERVICE_WA), country: String(countryId) });
  const r = await axios.post(`${RS}/orders`, body.toString(), {
    headers: { 'X-API-Key': rsKey(), 'Idempotency-Key': idemKey, 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });
  const o = r.data?.data ?? r.data;
  const id = o?.uuid ?? o?.id ?? o?.order_id;
  if (!id) throw new Error('Respons order Republic tidak punya id');
  return String(id);
}

// Dipanggil setelah QRIS lunas. Kalau gagal beli nomor, saldo dikembalikan.
async function fulfillOtp(tx, meta) {
  try {
    const c = await rsCountry(meta.country);
    if (!c || !(c.stock > 0)) throw new Error('stok habis');
    const orderId = await rsBuy(meta.country, 'tx-' + tx.id);
    return { done: false, orderId, productId: null, accounts: null };
  } catch (err) {
    console.error('[otp/fulfill]', err.message);
    await prisma.user.update({ where: { id: tx.userId }, data: { balance: { increment: tx.amount } } });
    return { done: true, orderId: null, productId: null, accounts: { refunded: true, reason: err.message } };
  }
}

async function fulfillPurchase(tx, meta) {
  if (meta.kind === 'otp') return fulfillOtp(tx, meta);
  // Tier: cukup upgrade di database, tidak perlu order ke Dongtube.
  if (meta.kind === 'tier') {
    const expiresAt = await upgradeTier(tx.userId, meta.tier);
    return { done: true, orderId: null, productId: null, accounts: { tier: meta.tier, expiresAt } };
  }

  const productId = meta.productId || (await findPremProductId(meta.name));
  const r = await axios.post(
    `${PREM}/order`,
    { product_id: productId, qty: 1 },
    { headers: dtHeaders() }
  );
  const order = r.data?.order;
  if (!order) throw new Error('Respons order Dongtube kosong');

  if (order.status === 'success' && Array.isArray(order.accounts) && order.accounts.length) {
    return { done: true, orderId: order._id, productId, accounts: order.accounts };
  }
  if (['failed', 'cancelled'].includes(order.status)) {
    throw new Error('Order Dongtube gagal: ' + order.status);
  }
  return { done: false, orderId: order._id, productId };
}

// Cek order yang masih diproses. Path status order: verifikasi di dokumentasi /docs.
async function checkPremOrder(orderId) {
  const r = await axios.get(`${PREM}/order/${encodeURIComponent(orderId)}`, { headers: dtHeaders() });
  return r.data?.order || null;
}

async function markInvoicePaid(invoiceId) {
  const tx = await prisma.transaction.findFirst({
    where: { provider: 'dongtube', providerRef: invoiceId },
  });
  if (!tx) return { found: false };

  const meta = parsePurchase(tx.packageName);

  // 1. Deposit: tambah saldo user sekali saja.
  if (!meta) {
    const credited = await prisma.$transaction(async (p) => {
      const upd = await p.transaction.updateMany({
        where: { id: tx.id, status: 'pending' },
        data: { status: 'success' },
      });
      if (upd.count === 0) return false;
      await p.user.update({ where: { id: tx.userId }, data: { balance: { increment: tx.amount } } }); // FILL bila nama field beda
      return true;
    });
    return { found: true, credited };
  }

  // 2. Pembelian langsung via QRIS: pesan produk ke Dongtube.
  const claim = await prisma.transaction.updateMany({
    where: { id: tx.id, status: 'pending' },
    data: { status: 'processing' },
  });
  if (claim.count === 0) return { found: true, credited: false };

  try {
    const res = await fulfillPurchase(tx, meta);
    const newMeta = { ...meta, productId: res.productId, orderId: res.orderId, result: res.accounts || null };
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: res.done ? 'success' : 'processing',
        packageName: JSON.stringify(newMeta),
      },
    });
    return { found: true, credited: res.done };
  } catch (err) {
    console.error('[dongtube/fulfill]', err.response?.data || err.message);
    await prisma.transaction.update({ where: { id: tx.id }, data: { status: 'failed' } });
    throw err;
  }
}

// Dipakai GET status: kalau masih processing, cek ulang order Dongtube.
async function refreshProcessing(tx) {
  const meta = parsePurchase(tx.packageName);
  if (!meta || !meta.orderId || meta.kind === 'otp') return tx;
  const order = await checkPremOrder(meta.orderId);
  if (order && order.status === 'success' && Array.isArray(order.accounts) && order.accounts.length) {
    const newMeta = { ...meta, result: order.accounts };
    return prisma.transaction.update({
      where: { id: tx.id },
      data: { status: 'success', packageName: JSON.stringify(newMeta) },
    });
  }
  if (order && ['failed', 'cancelled'].includes(order.status)) {
    return prisma.transaction.update({ where: { id: tx.id }, data: { status: 'failed' } });
  }
  return tx;
}

async function syncInvoice(invoiceId) {
  const r = await axios.get(`${DT}/api/v1/invoice/status`, {
    params: { invoice_id: invoiceId },
    headers: dtHeaders(),
  });
  if (r.data?.status === 'paid') await markInvoicePaid(invoiceId);
  return r.data?.status;
}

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

  let tx = await prisma.transaction.findFirst({
    where: { provider: 'dongtube', providerRef: invoiceId, userId: decoded.userId },
  });
  if (!tx) return res.status(404).json({ status: 'unknown' });

  if (tx.status === 'pending') {
    try { await syncInvoice(invoiceId); } catch (e) { /* biarkan pending */ }
    tx = await prisma.transaction.findUnique({ where: { id: tx.id } });
  }
  if (tx.status === 'processing') {
    try { tx = await refreshProcessing(tx); } catch (e) { /* biarkan processing */ }
  }

  const toClient = { success: 'paid', failed: 'failed', processing: 'pending', pending: 'pending' };
  const meta = parsePurchase(tx.packageName);
  return res.json({
    status: toClient[tx.status] || 'pending',
    result: tx.status === 'success' && meta ? meta.result : null,
  });
}

async function readRawBody(req) {
  // Di VPS, express.raw() sudah membaca body. Di Vercel, body masih di stream.
  if (Buffer.isBuffer(req.body)) return req.body;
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