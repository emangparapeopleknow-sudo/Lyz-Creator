// api/bot/status.js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    // Ambil riwayat request bot (misal 20 terakhir)
    const requests = await prisma.botRequest.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        type: true,
        description: true,
        createdAt: true
        // guide sengaja nggak diambil di sini biar response ringan
      }
    });

    // Cek tipe bot apa aja yang udah pernah di-request
    const hasWa = requests.some(r => r.type === 'wa');
    const hasTg = requests.some(r => r.type === 'tg');

    return res.json({
      success: true,
      tier: user.tier,
      stats: { hasWa, hasTg, total: requests.length },
      requests
    });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Sesi habis, login ulang.' });
    }
    console.error('[bot/status]', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
}