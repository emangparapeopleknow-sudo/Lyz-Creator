// api/otp/code.js — cek kode SMS & batalkan nomor (langkah 7 & 8)
// GET  ?ref=<invoiceId | orderId>   → status + kode
// POST { ref, action: 'cancel' }    → batalkan, saldo dikembalikan
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

const RS = 'https://republicsms.com/api/v1';
const rsKey = () => process.env.REPUBLIC_SMS_API_KEY;
const TERMINAL_FAIL = ['cancelled', 'canceled', 'expired', 'failed', 'refunded'];

function parseMeta(packageName) {
  if (!packageName || packageName[0] !== '{') return null;
  try { return JSON.parse(packageName); } catch { return null; }
}

async function rsOrder(orderId) {
  const r = await axios.get(`${RS}/orders/${encodeURIComponent(orderId)}`, {
    headers: { 'X-API-Key': rsKey() }, timeout: 10000,
  });
  const o = r.data?.data ?? r.data ?? {};
  return {
    status: String(o.status ?? '').toLowerCase(),
    code: o.latest_code ?? null,
    phone: o.phone ?? o.number ?? null,
  };
}

async function rsCancel(orderId) {
  await axios.post(`${RS}/orders/${encodeURIComponent(orderId)}/cancel`, null, {
    headers: { 'X-API-Key': rsKey() }, timeout: 10000,
  });
}

// Kembalikan saldo sekali saja (aman dipanggil berulang).
async function refund(tx) {
  const upd = await prisma.transaction.updateMany({
    where: { id: tx.id, status: { in: ['processing', 'pending'] } },
    data: { status: 'refunded' },
  });
  if (upd.count === 1) {
    await prisma.user.update({ where: { id: tx.userId }, data: { balance: { increment: tx.amount } } });
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Login dulu.' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Login dulu.' });
  }

  const ref = String((req.method === 'GET' ? req.query.ref : req.body?.ref) || '');
  if (!ref) return res.status(400).json({ success: false, message: 'ref kosong.' });

  const tx = await prisma.transaction.findFirst({
    where: { userId: decoded.userId, providerRef: ref },
  });
  if (!tx) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });

  const meta = parseMeta(tx.packageName);

  // Belum ada nomor dibeli (masih nunggu bayar, atau sudah di-refund)
  const orderId = tx.provider === 'republic' ? tx.providerRef : meta?.orderId;
  if (!orderId) {
    if (['refunded', 'failed'].includes(tx.status)) {
      return res.json({ status: 'failed', message: 'Pesanan dibatalkan dan saldo sudah dikembalikan.' });
    }
    return res.json({ status: 'pending', message: 'Menunggu pembayaran.' });
  }

  // Kode sudah pernah diterima
  if (meta?.result?.code) {
    return res.json({ status: 'success', phone: meta.result.phone, code: meta.result.code });
  }

  if (req.method === 'POST') {
    if (req.body?.action !== 'cancel') return res.status(400).json({ success: false, message: 'Action tidak valid.' });
    try {
      await rsCancel(orderId);
    } catch (err) {
      console.error('[otp/code] cancel', err.response?.data || err.message);
      return res.status(502).json({ success: false, message: 'Gagal membatalkan, coba lagi.' });
    }
    await refund(tx);
    return res.json({ status: 'refunded', message: 'Nomor dibatalkan, saldo sudah dikembalikan.' });
  }

  let o;
  try {
    o = await rsOrder(orderId);
  } catch (err) {
    return res.json({ status: 'waiting', message: 'Menunggu SMS...' });
  }

  if (o.code) {
    const newMeta = { ...(meta || {}), result: { phone: o.phone, code: o.code } };
    await prisma.transaction.update({
      where: { id: tx.id },
      data: { status: 'success', packageName: JSON.stringify(newMeta) },
    });
    return res.json({ status: 'success', phone: o.phone, code: o.code });
  }

  if (TERMINAL_FAIL.includes(o.status)) {
    await refund(tx);
    return res.json({ status: 'failed', message: 'Nomor gagal dipakai, saldo sudah dikembalikan.' });
  }

  return res.json({ status: 'waiting', phone: o.phone, message: 'Menunggu SMS...' });
}