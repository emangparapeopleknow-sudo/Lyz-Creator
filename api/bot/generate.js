// api/bot/generate.js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import OpenAI from 'openai';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

const neosantara = process.env.NEOSANTARA_API_KEY
  ? new OpenAI({ baseURL: process.env.NEOSANTARA_BASE_URL, apiKey: process.env.NEOSANTARA_API_KEY })
  : null;

const VIP_TIERS = ['vip', 'vvip', 'king'];

const SYSTEM_PROMPT = `Kamu adalah Senior Technical Writer untuk developer bot WhatsApp dan Telegram.
Tugasmu: berikan panduan LENGKAP, RINCI, dan LANGKAH-DEMI-LANGKAH untuk menjalankan bot sesuai deskripsi user.
Aturan Output (WAJIB DIIKUTI):
1. Gunakan format Markdown rapi (heading, bullet, code block).
2. Bagi menjadi bagian: "Apa yang Dibutuhkan", "Langkah Instalasi", "Cara Menjalankan", "Alternatif Hosting", "Troubleshooting Umum".
3. Jangan bertele-tele. Langsung ke inti teknis.
4. Untuk WA: jelaskan whatsapp-web.js, scan QR, maintain session. Alternatif: Baileys/API Meta.
5. Untuk Telegram: token via @BotFather, Telegraf/Grammy, deploy.
6. Sebutkan nama package di code block.
7. Sertakan code snippet minimal yang bisa dipakai.
8. Sebutkan hosting gratis (Railway, Render, Oracle) dan murah (VPS 1GB).
9. Sebutkan error umum dan solusinya.
10. Bahasa Indonesia santai tapi teknis.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { type, description } = req.body;

    if (!['wa', 'tg'].includes(type)) return res.status(400).json({ success: false, message: 'Invalid type' });
    if (!description || description.length < 10) return res.status(400).json({ success: false, message: 'Deskripsi terlalu pendek.' });

    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (!VIP_TIERS.includes(user.tier.toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Tier kamu tidak mendukung fitur ini.' });
    }

    const userPrompt = `Tipe Bot: ${type === 'wa' ? 'WhatsApp' : 'Telegram'}\n\nDeskripsi Kebutuhan User:\n${description}\n\nBuatkan panduan instalasi dan operasional yang lengkap.`;
    let guide = '';

    if (neosantara) {
      try {
        const completion = await neosantara.chat.completions.create({
          model: 'garda-core',
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt }
          ]
        });
        guide = completion.choices[0].message.content;
      } catch (err) {
        console.warn('[bot/generate] Neosantara gagal, fallback ke Gemini:', err.message);
      }
    }

    if (!guide) {
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash', systemInstruction: SYSTEM_PROMPT });
      const result = await model.generateContent(userPrompt);
      guide = result.response.text();
    }

    if (!guide) return res.status(500).json({ success: false, message: 'AI gagal memproses.' });

    // Simpan ke DB
    await prisma.botRequest.create({
      data: { userId: user.id, type, description, guide }
    });

    return res.json({ success: true, guide });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Sesi habis, login ulang.' });
    }
    console.error('[bot/generate]', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
}