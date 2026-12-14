// api/upgrade-panel.js — upgrade paket panel pakai saldo web
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

// FILL: selisih harga paket lama ke paket baru, sesuai aturan upgrade yang dipakai sekarang.
function upgradePriceFor({ panelId, newPackageId }) {
  throw new Error('FILL: upgradePriceFor belum diisi');
}

// FILL: ganti paket server di Pterodactyl (sama dengan kode upgrade-panel yang sudah ada).
async function upgradePanel({ userId, panelId, newPackageId }) {
  throw new Error('FILL: upgradePanel belum diisi');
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

  const b = req.body || {};
  if (b.paymentMethod !== 'saldo') {
    return res.status(400).json({ success: false, message: 'Metode pembayaran tidak valid.' });
  }

  const userId = decoded.userId;
  let price;
  try {
    price = upgradePriceFor(b);
  } catch (e) {
    return res.status(400).json({ success: false, message: e.message });
  }

  const charged = await prisma.user.updateMany({
    where: { id: userId, balance: { gte: price } },
    data: { balance: { decrement: price } },
  });
  if (charged.count === 0) {
    return res.json({ success: false, needTopup: true, message: 'Saldo kamu belum cukup untuk upgrade.' });
  }

  try {
    await upgradePanel({ userId, ...b });
    await prisma.transaction.create({
      data: { userId, amount: price, status: 'success', provider: 'saldo', packageName: `Upgrade panel ${b.newPackageId}` },
    });
    return res.json({ success: true, message: 'Upgrade panel berhasil.' });
  } catch (err) {
    console.error('[upgrade-panel]', err.message);
    await prisma.user.update({ where: { id: userId }, data: { balance: { increment: price } } });
    return res.status(500).json({ success: false, message: 'Upgrade gagal. Saldo kamu sudah dikembalikan.' });
  }
}