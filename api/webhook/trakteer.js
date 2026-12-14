// api/webhook/trakteer.js (Versi HTTP Final)
import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

function extractEmail(text) {
    if (!text) return null;
    const match = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    return match ? match[0] : null;
}

export default async function handler(req, res) {
    // Handle Test URL (GET)
    if (req.method === 'GET') {
        return res.status(200).json({ success: true, message: 'Trakteer webhook is live.' });
    }

    if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed' });

    try {
        const data = req.body;
        
        // Trakteer HTTP ngirim field: supporter_name, message, unit, dll.
        const messageText = data.message || data.supporter_name || '';
        const amount = parseInt(data.unit) || 0;
        
        const email = extractEmail(messageText);

        // Kalau nggak ada email (biasanya pas Test Webhook), balikin 200 OK biar test ijo
        if (!email) {
            console.log('[Trakteer Webhook] Test received (no email). Returning 200 OK.');
            return res.status(200).json({ success: true, message: 'Test payload received.' });
        }

        // Kalau ada email, lanjut cek database
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
            console.warn(`[Trakteer Webhook] User ${email} tidak ada di database.`);
            return res.status(404).json({ message: 'User tidak ditemukan.' });
        }

        // Tentukan tier berdasarkan nominal donasi
        let tier = 'pro';
        if (amount >= 100000) tier = 'king';
        else if (amount >= 50000) tier = 'vvip';
        else if (amount >= 21000) tier = 'vip';
        else if (amount >= 13000) tier = 'pro';

        await prisma.$transaction([
            prisma.user.update({ where: { id: user.id }, data: { tier } }),
            prisma.transaction.create({
                data: {
                    userId: user.id,
                    amount,
                    status: 'paid',
                    provider: 'trakteer',
                    providerRef: data.id || `trakteer_${Date.now()}`,
                    packageName: `Donasi Trakteer (${tier})`,
                    tier,
                    paidAt: new Date()
                }
            })
        ]);

        console.log(`[Trakteer Webhook] Berhasil update tier ${email} ke ${tier}`);
        return res.status(200).json({ success: true, message: 'Tier berhasil diupdate.' });
    } catch (err) {
        console.error('[Trakteer Webhook Error]', err);
        return res.status(500).json({ message: 'Server error.' });
    }
}