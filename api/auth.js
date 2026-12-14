// api/auth.js
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export default async function handler(req, res) {
    const { action } = req.query;

    // ==========================================
    // 1. REGISTER
    // ==========================================
    if (action === 'register') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const { nama, email, password } = req.body;
        if (!email || !password) return res.status(400).json({ success: false, message: 'Email dan password wajib diisi.' });
        if (password.length < 8) return res.status(400).json({ success: false, message: 'Password minimal 8 karakter.' });

        try {
            const existing = await prisma.user.findUnique({ where: { email } });
            if (existing) return res.status(409).json({ success: false, message: 'Email sudah terdaftar.' });

            const passwordHash = await bcrypt.hash(password, 10);
            const user = await prisma.user.create({
                data: { email, name: nama || email.split('@')[0], passwordHash }
            });

            const token = jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '365d' });
            return res.status(201).json({
                success: true, message: 'Registrasi berhasil.', token,
                user: { email: user.email, name: user.name, tier: user.tier, balance: user.balance }
            });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Gagal mendaftar.' });
        }
    }

    // ==========================================
    // 2. LOGIN
    // ==========================================
    if (action === 'login') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ success: false, message: 'Email dan password wajib diisi.' });

        try {
            const user = await prisma.user.findUnique({ where: { email } });
            if (!user || !user.passwordHash) return res.status(401).json({ success: false, message: 'Email atau password salah.' });

            const valid = await bcrypt.compare(password, user.passwordHash);
            if (!valid) return res.status(401).json({ success: false, message: 'Email atau password salah.' });

            const token = jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '365d' });
            return res.status(200).json({
                success: true, message: 'Login berhasil.', token,
                user: { email: user.email, name: user.name, tier: user.tier, balance: user.balance }
            });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Gagal login.' });
        }
    }

    // ==========================================
    // 3. GOOGLE LOGIN
    // ==========================================
    if (action === 'google') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const { token } = req.body;
        if (!token) return res.status(400).json({ success: false, message: 'Token Google tidak ada.' });

        try {
            const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${token}`);
            if (!verifyRes.ok) return res.status(401).json({ success: false, message: 'Token Google tidak valid.' });
            const payload = await verifyRes.json();

            if (payload.aud !== process.env.GOOGLE_CLIENT_ID) {
                return res.status(401).json({ success: false, message: 'Client ID tidak cocok.' });
            }

            const { email, name, picture } = payload;
            let user = await prisma.user.findUnique({ where: { email } });
            
            if (!user) {
                user = await prisma.user.create({ data: { email, name, image: picture } });
            }

            const appToken = jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
            return res.status(200).json({
                success: true, message: 'Login Google berhasil.', token: appToken,
                user: { email: user.email, name: user.name, tier: user.tier, balance: user.balance },
                needsPassword: !user.passwordHash // <--- Tanda kalau belum punya password
            });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Gagal verifikasi Google.' });
        }
    }

    // ==========================================
    // 4. SET PASSWORD (Buat akun Google baru)
    // ==========================================
    if (action === 'set-password') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const token = (req.headers.authorization || '').replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const { newPassword } = req.body;
            if (!newPassword || newPassword.length < 8) return res.status(400).json({ success: false, message: 'Password minimal 8 karakter.' });

            const passwordHash = await bcrypt.hash(newPassword, 10);
            await prisma.user.update({
                where: { id: decoded.userId },
                data: { passwordHash }
            });

            return res.json({ success: true, message: 'Password berhasil dibuat.' });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Server error.' });
        }
    }

    // ==========================================
    // 5. ME (Cek Status User)
    // ==========================================
    if (action === 'me') {
        if (req.method !== 'GET') return res.status(405).json({ message: 'Method not allowed' });
        const token = (req.headers.authorization || '').replace('Bearer ', '');
        if (!token) return res.status(401).json({ message: 'No token' });

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            let user = await prisma.user.findUnique({
                where: { id: decoded.userId },
                select: { email: true, name: true, tier: true, balance: true, trialStartedAt: true, hasUsedTrial: true }
            });
            if (!user) return res.status(404).json({ message: 'User not found' });

            let trialInfo = null;
            if (user.tier === 'vvip' && user.trialStartedAt) {
                const now = new Date();
                const trialEnd = new Date(user.trialStartedAt);
                trialEnd.setDate(trialEnd.getDate() + 3);

                if (now > trialEnd) {
                    await prisma.user.update({ where: { id: decoded.userId }, data: { tier: 'free' } });
                    user.tier = 'free';
                } else {
                    trialInfo = { expiresIn: trialEnd - now, endAt: trialEnd };
                }
            }
            return res.status(200).json({ ...user, trialInfo });
        } catch {
            return res.status(401).json({ message: 'Invalid token' });
        }
    }

    // ==========================================
    // 6. TRIAL
    // ==========================================
    if (action === 'trial') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const token = (req.headers.authorization || '').replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
            if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
            if (user.hasUsedTrial) return res.status(400).json({ success: false, message: 'Kamu sudah pernah menggunakan masa trial.' });

            await prisma.user.update({
                where: { id: user.id },
                data: { tier: 'vvip', trialStartedAt: new Date(), hasUsedTrial: true }
            });

            return res.json({ success: true, message: 'Trial 3 hari diaktifkan!' });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Server error.' });
        }
    }

    // ==========================================
    // 7. CHANGE PASSWORD
    // ==========================================
    if (action === 'change-password') {
        if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
        const token = (req.headers.authorization || '').replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, message: 'Missing token' });

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const { oldPassword, newPassword } = req.body;

            if (!oldPassword || !newPassword) return res.status(400).json({ success: false, message: 'Isi semua kolom.' });
            if (newPassword.length < 8) return res.status(400).json({ success: false, message: 'Password baru minimal 8 karakter.' });

            const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
            if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
            
            if (!user.passwordHash) {
                const newHash = await bcrypt.hash(newPassword, 10);
                await prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
                return res.json({ success: true, message: 'Password berhasil dibuat.' });
            }

            const valid = await bcrypt.compare(oldPassword, user.passwordHash);
            if (!valid) return res.status(401).json({ success: false, message: 'Password lama salah.' });

            const newHash = await bcrypt.hash(newPassword, 10);
            await prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });

            return res.json({ success: true, message: 'Password berhasil diubah.' });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Server error.' });
        }
    }

    return res.status(404).json({ success: false, message: 'Auth action not found' });
}