// api/upload.js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { v2 as cloudinary } from 'cloudinary';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });

    // Limit upload harian (reset jika sudah beda hari)
    const now = new Date();
    const last = new Date(user.lastResetAt);
    if (now.toDateString() !== last.toDateString()) {
      await prisma.user.update({
        where: { id: user.id },
        data: { uploadsToday: 0, chatsUsedToday: 0, lastResetAt: now }
      });
      user.uploadsToday = 0;
    }

    const limit = { free: 3, pro: 10, vip: 50, vvip: 100, king: 9999 }[user.tier] ?? 3;
    if (user.uploadsToday >= limit) {
      return res.status(429).json({ success: false, message: `Limit upload harian habis (${limit}x).` });
    }

    const { fileBase64, resourceType } = req.body;
    if (!fileBase64) return res.status(400).json({ success: false, message: 'File tidak ada.' });

    const result = await cloudinary.uploader.upload(fileBase64, {
      resource_type: resourceType || 'auto',
      folder: 'lyzcreator'
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { uploadsToday: { increment: 1 } }
    });

    return res.json({ success: true, url: result.secure_url });
  } catch (err) {
    console.error('[upload]', err);
    return res.status(500).json({ success: false, message: 'Gagal upload.' });
  }
}