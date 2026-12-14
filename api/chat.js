// api/chat.js
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

export default async function handler(req, res) {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Missing token' });
    
    let decoded;
    try { decoded = jwt.verify(token, process.env.JWT_SECRET); } 
    catch { return res.status(401).json({ success: false, message: 'Invalid token' }); }

    const { action } = req.query;

    try {
        if (action === 'create' && req.method === 'POST') {
            const { title } = req.body;
            const session = await prisma.chatSession.create({
                data: { userId: decoded.userId, title: title || 'Obrolan Baru' }
            });
            return res.json({ success: true, sessionId: session.id });
        }

        if (action === 'sessions' && req.method === 'GET') {
            const sessions = await prisma.chatSession.findMany({
                where: { userId: decoded.userId },
                orderBy: { updatedAt: 'desc' }
            });
            return res.json({ success: true, sessions });
        }

        if (action === 'messages' && req.method === 'GET') {
            const { sessionId } = req.query;
            if (!sessionId) return res.status(400).json({ success: false });
            
            const messages = await prisma.chatHistory.findMany({
                where: { sessionId, userId: decoded.userId },
                orderBy: { createdAt: 'asc' }
            });
            return res.json({ success: true, messages });
        }

        if (action === 'save' && req.method === 'POST') {
            const { sessionId, sender, message } = req.body;
            if (!sessionId || !sender || !message) return res.status(400).json({ success: false });

            await prisma.chatHistory.create({
                data: { userId: decoded.userId, sessionId, sender, message: message.substring(0, 2000) }
            });
            
            await prisma.chatSession.update({
                where: { id: sessionId },
                data: { updatedAt: new Date() }
            });

            return res.json({ success: true });
        }

        return res.status(404).json({ success: false, message: 'Route not found' });
    } catch (err) {
        console.error('[api/chat]', err);
        return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
    }
}