// api/transactions/[email].js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { email } = req.query;
  if (!email) return res.status(400).json({ error: 'Email parameter required' });

  // 1. Auth check
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;

  if (!token) return res.status(401).json({ error: 'Missing token' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // 2. Proteksi: pastikan email di token sama dengan email di URL
  // User hanya bisa lihat transaksinya sendiri.
  if (decoded.email !== email) {
    return res.status(403).json({ error: 'Forbidden: You can only view your own transactions' });
  }

  // 3. Validasi format email (cegah injection)
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, tier: true, balance: true }
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    const [transactions, activations] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          amount: true,
          status: true,
          provider: true,
          providerRef: true,
          packageName: true,
          tier: true,
          createdAt: true,
          paidAt: true
        }
      }),
      prisma.activation.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          code: true,
          tier: true,
          isUsed: true,
          usedAt: true,
          createdAt: true
        }
      })
    ]);

    return res.status(200).json({
      email: user.email,
      tier: user.tier,
      balance: user.balance,
      transactions,
      activations
    });
  } catch (err) {
    console.error('[transactions]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}