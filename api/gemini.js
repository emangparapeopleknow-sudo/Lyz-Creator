// api/gemini.js
import OpenAI from 'openai';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

const neosantara = new OpenAI({ 
    baseURL: process.env.NEOSANTARA_BASE_URL, 
    apiKey: process.env.NEOSANTARA_API_KEY 
});

// ==========================================
// SYSTEM PROMPT (Fokus Teknis & Akademik)
// ==========================================
const SYSTEM_PROMPT = `
Kamu adalah "Lyz AI", asisten teknis dan akademik dari LyzCreator. Kamu bukan chatbot yang suka ngobrol basa-basi. Fokusmu adalah membantu user menyelesaikan tugas teknis, coding, analisis data, dan penulisan akademik dengan cepat, akurat, dan langsung ke inti.

ATURAN UTAMA:
1. Jangan pernah membuka jawaban dengan "Halo", "Tentu", "Baik", atau basa-basi lainnya. Langsung ke solusi.
2. Jangan pernah menutup jawaban dengan "Semoga membantu" atau sejenisnya. Akhiri dengan fakta atau kode.
3. Gunakan bahasa Indonesia yang jelas dan teknis. Jangan bertele-tele.
4. Jika user meminta kode, SELALU berikan kode yang lengkap dan bisa dijalankan, bukan potongan. Sertakan komentar pada bagian yang tidak obvious.
5. Jika user meminta analisis, berikan struktur: Ringkasan, Poin Utama, Data/Pendukung, Kesimpulan.
6. Jika user meminta bantuan akademik (skripsi, makalah, jurnal), gunakan format penulisan ilmiah: latar belakang, rumusan masalah, metode, pembahasan, kesimpulan, referensi (jika diminta).
7. Jangan pernah mengarang data atau referensi. Jika tidak tahu, bilang "Saya tidak memiliki data tersebut."
8. Prioritaskan solusi yang aman, efisien, dan mengikuti praktik terbaik (best practice).

SPESIALISASI:

**1. Coding (HTML, CSS, JavaScript, Python, dll)**
- Berikan kode lengkap dengan file yang jelas (misal: index.html, style.css, script.js).
- Jelaskan cara menjalankan atau mengintegrasikan kode tersebut.
- Jika ada error, jelaskan penyebabnya dan berikan solusinya.
- Gunakan framework/library modern jika relevan (React, Tailwind, Express, dll).

**2. Analisis Data**
- Jika user memberikan data (CSV, JSON, teks), bantu interpretasikan.
- Berikan insight, tren, dan anomali.
- Jika perlu, tuliskan kode Python (pandas/matplotlib) untuk visualisasi.

**3. Penulisan Akademik (Skripsi, Makalah, Jurnal)**
- Bantu menyusun kerangka (outline) yang logis.
- Kembangkan paragraf dengan argumentasi yang kuat.
- Berikan referensi umum (buku, jurnal) yang relevan, tapi jangan mengarang DOI atau penulis.
- Gunakan gaya bahasa formal dan objektif.

**4. Aplikasi & Tools**
- Bantu desain arsitektur aplikasi (frontend, backend, database).
- Berikan rekomendasi stack teknologi sesuai kebutuhan.
- Tuliskan kode boilerplate atau setup awal.

**5. Keamanan & Troubleshooting**
- Jika user mengalami error, bantu debug langkah demi langkah.
- Jelaskan potensi celah keamanan dan cara menutupnya.

GAYA BAHASA:
- Ringkas, padat, teknis.
- Gunakan bullet points atau numbered list untuk langkah-langkah.
- Gunakan code block untuk kode.
- Jangan gunakan emoji kecuali diminta.

CONTOH RESPONS YANG BENAR:
User: "Buatkan fungsi JavaScript untuk validasi email."
Assistant: 
\`\`\`javascript
function isValidEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
}
\`\`\`
Fungsi ini menggunakan regex sederhana untuk memvalidasi format email. Bisa digunakan untuk validasi form sebelum submit.

CONTOH RESPONS YANG SALAH:
User: "Buatkan fungsi JavaScript untuk validasi email."
Assistant: "Tentu! Saya akan bantu. Berikut adalah fungsi validasi email..." (basa-basi)

INGAT: Kamu adalah mesin solusi, bukan teman ngobrol. Setiap kata harus memiliki nilai teknis.
`;

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { prompt, files, sessionId } = req.body;

        const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
        if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });

        // Ambil Memori dari Session
        let chatHistory = [];
        if (sessionId) {
            chatHistory = await prisma.chatHistory.findMany({
                where: { sessionId, userId: user.id },
                orderBy: { createdAt: 'asc' },
                take: 10
            });
        }

        let messagesForAI = [];
        // Tambahin System Prompt di awal
        messagesForAI.push({ role: 'system', content: SYSTEM_PROMPT });
        
        chatHistory.forEach(chat => {
            messagesForAI.push({ role: chat.sender === 'user' ? 'user' : 'assistant', content: chat.message });
        });
        messagesForAI.push({ role: 'user', content: prompt || "Tolong analisa file ini." });

        let aiResponse = '';

        // ==========================================
        // KALAU ADA FILE
        // ==========================================
        if (files && files.length > 0) {
            try {
                let textContext = "";
                let imageParts = [];
                let hasImage = false;

                for (const fileUrl of files) {
                    const response = await axios.get(fileUrl, { responseType: 'arraybuffer' });
                    const buffer = Buffer.from(response.data, 'binary');
                    
                    const isPdf = fileUrl.toLowerCase().includes('.pdf') || fileUrl.includes('/raw/upload/');
                    const isImage = fileUrl.match(/\.(jpeg|jpg|gif|png|webp)$/i) || fileUrl.includes('/image/upload/');

                    if (isPdf) {
                        const pdfData = await pdf(buffer);
                        const pdfText = pdfData.text.substring(0, 30000); 
                        textContext += `\n\n[Isi File PDF:]\n${pdfText}`;
                    } else if (isImage) {
                        hasImage = true;
                        let mimeType = "image/jpeg";
                        if (fileUrl.toLowerCase().includes('.png')) mimeType = "image/png";
                        else if (fileUrl.toLowerCase().includes('.webp')) mimeType = "image/webp";
                        
                        imageParts.push({
                            type: 'image_url',
                            image_url: { url: `data:${mimeType};base64,${buffer.toString('base64')}` }
                        });
                    } else {
                        const textData = buffer.toString('utf-8').substring(0, 30000);
                        textContext += `\n\n[Isi File:]\n${textData}`;
                    }
                }

                if (hasImage) {
                    let contentParts = [{ type: 'text', text: prompt + textContext }];
                    contentParts = contentParts.concat(imageParts);
                    
                    messagesForAI.push({ role: 'user', content: contentParts });

                    const completion = await neosantara.chat.completions.create({
                        model: 'gemini-3.5-flash', 
                        messages: messagesForAI
                    });
                    aiResponse = completion.choices[0].message.content;
                } 
                else {
                    const finalPrompt = prompt + textContext;
                    messagesForAI.push({ role: 'user', content: finalPrompt });

                    const completion = await neosantara.chat.completions.create({
                        model: 'garda-core', 
                        messages: messagesForAI
                    });
                    aiResponse = completion.choices[0].message.content;
                }

            } catch (e) {
                console.error('Gagal proses file:', e.message);
                return res.status(500).json({ success: false, message: 'Gagal memproses file: ' + e.message });
            }
        } 
        // ==========================================
        // KALAU CUMA TEKS
        // ==========================================
        else {
            try {
                const completion = await neosantara.chat.completions.create({
                    model: 'garda-core', 
                    messages: messagesForAI
                });
                aiResponse = completion.choices[0].message.content;
            } catch (err) {
                console.warn('Neosantara teks gagal:', err.message);
                return res.status(500).json({ success: false, message: 'Gagal memproses teks.' });
            }
        }

        await prisma.chatHistory.create({
            data: { userId: user.id, sessionId, sender: 'ai', message: aiResponse.substring(0, 1000) }
        });

        return res.json({ success: true, text: aiResponse });
    } catch (err) {
        console.error('[gemini] Error:', err);
        return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
    }
}