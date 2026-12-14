// api/premium/buy.js — beli tier pakai saldo web
// POST { tier, price } + Authorization: Bearer <token>
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

// Harga resmi di server. Harga dari frontend hanya dicek, tidak dipakai.
const TIER_PRICES = { pro: 17000, vip: 24000, vvip: 40000, king_vvip: 87000 };
const TIER_LABEL = {
  pro: 'Akses Premium',
  vip: 'Akses VIP',
  vvip: 'Akses VVIP',
  king_vvip: 'Akses King VVIP',
};
const TIER_DAYS = 30;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const { tier, price } = req.body || {};
  const expected = TIER_PRICES[tier];
  if (!expected) return res.status(400).json({ success: false, message: 'Tier tidak valid.' });
  if (parseInt(price, 10) !== expected) {
    return res.status(400).json({ success: false, message: 'Harga tidak valid.' });
  }

  const userId = decoded.userId;

  try {
    const result = await prisma.$transaction(async (p) => {
      // Potong saldo hanya kalau cukup (atomic, tidak bisa minus).
      // FILL bila nama field saldo di model user beda.
      const pay = await p.user.updateMany({
        where: { id: userId, balance: { gte: expected } },
        data: { balance: { decrement: expected } },
      });
      if (pay.count === 0) return { ok: false };

      // Perpanjangan dihitung dari tanggal habis kalau masih aktif.
      const u = await p.user.findUnique({ where: { id: userId }, select: { tierExpiresAt: true } });
      const now = new Date();
      const current = u?.tierExpiresAt ? new Date(u.tierExpiresAt) : null;
      const base = current && current > now ? current : now;
      const expiresAt = new Date(base.getTime() + TIER_DAYS * 24 * 60 * 60 * 1000);

      await p.user.update({
        where: { id: userId },
        data: { tier, tierExpiresAt: expiresAt }, // FILL bila nama field beda / tier enum
      });

      await p.transaction.create({
        data: {
          userId,
          amount: expected,
          status: 'success',
          provider: 'saldo',
          packageName: `${TIER_LABEL[tier]} 1 Bulan`,
        },
      });

      return { ok: true, expiresAt };
    });

    if (!result.ok) {
      return res.json({ success: false, needTopup: true, message: 'Saldo kamu kurang. Top up dulu ya.' });
    }
    return res.json({
      success: true,
      message: `${TIER_LABEL[tier]} aktif sampai ${result.expiresAt.toLocaleDateString('id-ID')}.`,
    });
  } catch (err) {
    console.error('[premium/buy]', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}