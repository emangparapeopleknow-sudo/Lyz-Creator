// api/buy-panel.js — beli panel pakai saldo web (QRIS dihandle alur Dongtube)
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

// FILL: hitung harga dari paket + durasi + voucher, sama seperti calculatePrice() di panel-1.html.
// Harga HARUS dihitung di server, jangan percaya nilai dari form.
function priceFor({ packageId, days, voucherCode }) {
  throw new Error('FILL: priceFor belum diisi');
}

// FILL: buat server di Pterodactyl (sama dengan kode buy-panel yang sudah ada).
async function provisionPanel({ userId, packageId, days, username, password, serverId }) {
  throw new Error('FILL: provisionPanel belum diisi');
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
    price = priceFor(b);
  } catch (e) {
    return res.status(400).json({ success: false, message: e.message });
  }

  // 1. Potong saldo hanya kalau cukup (atomic).
  const charged = await prisma.user.updateMany({
    where: { id: userId, balance: { gte: price } },
    data: { balance: { decrement: price } },
  });
  if (charged.count === 0) {
    return res.json({ success: false, needTopup: true, message: 'Saldo kamu belum cukup. Isi saldo dulu ya.' });
  }

  // 2. Bikin panel. Kalau gagal, saldo dikembalikan.
  try {
    const panel = await provisionPanel({ userId, ...b });

    await prisma.transaction.create({
      data: {
        userId,
        amount: price,
        status: 'success',
        provider: 'saldo',
        packageName: `Panel ${b.packageId} ${b.days} hari`,
      },
    });

    return res.json({ success: true, panel }); // bentuk panel harus sesuai showOrderSuccessPopup()
  } catch (err) {
    console.error('[buy-panel]', err.message);
    await prisma.user.update({ where: { id: userId }, data: { balance: { increment: price } } });
    return res.status(500).json({ success: false, message: 'Gagal membuat panel. Saldo kamu sudah dikembalikan.' });
  }
}