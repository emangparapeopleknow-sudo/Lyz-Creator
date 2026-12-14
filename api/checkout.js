// api/checkout.js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { paket, harga, tier } = req.body;
        
        // Logika bisnis lo di sini (misal potong saldo, dll)
        // Ini contoh kalau mau bikin transaksi pending dulu
        const transaction = await prisma.transaction.create({
            data: {
                userId: decoded.userId,
                amount: harga,
                status: 'pending',
                packageName: paket,
                tier: tier
            }
        });

        return res.json({ success: true, message: 'Checkout berhasil', transactionId: transaction.id });
    } catch (err) {
        return res.status(401).json({ success: false, message: 'Invalid token' });
    }
}