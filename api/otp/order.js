// api/otp/order.js — beli nomor OTP WhatsApp pakai SALDO (langkah 4 & 6)
// POST { country } + Authorization: Bearer <token>
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

const RS = 'https://republicsms.com/api/v1';
const RS_SERVICE_WA = 1276;
const PAJAK = 500;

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

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Login dulu.' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Login dulu.' });
  }

  const userId = decoded.userId;
  const { country } = req.body || {};
  if (!country) return res.status(400).json({ success: false, message: 'Negara belum dipilih.' });

  let c;
  try {
    c = await rsCountry(country);
  } catch (err) {
    return res.status(502).json({ success: false, message: 'Gagal cek stok, coba lagi.' });
  }
  if (!c || !(c.stock > 0)) {
    return res.status(400).json({ success: false, message: 'Nomor untuk negara ini sedang tidak tersedia.' });
  }

  const price = c.price + PAJAK; // harga dihitung di server
  const charged = await prisma.user.updateMany({
    where: { id: userId, balance: { gte: price } },
    data: { balance: { decrement: price } },
  });
  if (charged.count === 0) {
    return res.json({ success: false, needTopup: true, message: 'Saldo kamu belum cukup. Isi saldo dulu ya.' });
  }

  let orderId;
  try {
    const idem = `saldo-${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    orderId = await rsBuy(country, idem);
  } catch (err) {
    console.error('[otp/order] rsBuy', err.response?.data || err.message);
    await prisma.user.update({ where: { id: userId }, data: { balance: { increment: price } } });
    return res.status(502).json({ success: false, message: 'Gagal membeli nomor. Saldo kamu sudah dikembalikan.' });
  }

  await prisma.transaction.create({
    data: {
      userId,
      amount: price,
      status: 'processing',
      provider: 'republic',
      providerRef: orderId,
      packageName: JSON.stringify({
        type: 'purchase', kind: 'otp', country: String(country),
        name: `OTP WhatsApp ${c.name}`, price: c.price,
      }),
    },
  });

  return res.json({ success: true, orderId });
}