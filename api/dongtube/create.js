// api/dongtube/create.js
// Dua mode:
//  - purchase: QRIS langsung bayar produk (nominal = harga server)
//  - deposit : isi saldo (tanpa purchase)
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import axios from 'axios';

const prisma = globalThis.__prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalThis.__prisma = prisma;

const DONG_TUBE_BASE = 'https://dongtube.us.ci';

// Harga resmi di server. Frontend tidak boleh menentukan harga.
const TIER_PRICES = { pro: 17000, vip: 24000, vvip: 40000, king_vvip: 87000 };
const ROUTE_PRICES = {
  'produk/PRD-1794133513612-56295': 22250,
  'produk/PRD-1794133406386-91711': 13350,
  'produk/PRD-1794124623843-31618': 22250,
  'produk/PRD-1794124583256-12480': 1068000,
  'produk/PRD-1790681090532-47583': 445000,
  'produk/PRD-1790677851111-79738': 35600,
  'produk/PRD-1790677792898-20547': 8900,
  'produk/PRD-1789220833240-47724': 534000,
  'produk/PRD-1789220416426-31313': 133500,
  'produk/PRD-1788175851803-30050': 1000,
  'produk/PRD-1784643080017-99112': 71200,
  'produk/PRD-1784643028447-86688': 35600,
  'produk/PRD-1782053679662-23674': 311500,
  'produk/PRD-1782053485724-4422': 178000,
  'produk/PRD-1782053230497-89222': 89000,
  'otp/whatsapp': 860,
  'suntik-sosmed/instagram': 19,
  'suntik-sosmed/tiktok': 153,
  'suntik-sosmed/facebook': 632,
  'suntik-sosmed/youtube': 1252,
  'suntik-sosmed/twitter': 65,
  'suntik-sosmed/telegram': 56,
  'suntik-sosmed/spotify': 3729,
  'suntik-sosmed/whatsapp': 22241,
  'suntik-sosmed/threads': 20733,
  'suntik-sosmed/shopee': 325,
  'suntik-sosmed/snapchat': 109038,
  'suntik-sosmed/linkedin': 187406,
  'suntik-sosmed/discord': 84419,
  'suntik-sosmed/twitch': 1167,
  'suntik-sosmed/soundcloud': 24314,
  'suntik-sosmed/pinterest': 55601,
  'suntik-sosmed/website': 4214,
  'apkprem/capcut': 10668,
  'apkprem/canva': 978,
  'apkprem/netflix': 23573,
  'apkprem/spotify': 20125,
  'apkprem/youtube': 16100,
  'otp/telegram': 650,
  'otp/instagram': 760,
  'otp/facebook': 720,
  'otp/google': 600,
  'otp': 500
};

const RS = 'https://republicsms.com/api/v1';
const RS_SERVICE_WA = 1276;
const rsNorm = (x) => ({
    id: x.id ?? x.country_id ?? x.country ?? null,
    name: x.name ?? x.country_name ?? x.title ?? '-',
    price: Number(x.price ?? x.cost ?? 0),
    stock: Number(x.stock ?? x.count ?? x.available ?? x.quantity ?? 0),
});
async function rsCountry(countryId) {
    const r = await axios.get(`${RS}/services/${RS_SERVICE_WA}/countries`, {
        headers: { 'X-API-Key': process.env.REPUBLIC_SMS_API_KEY }, timeout: 10000,
    });
    const raw = r.data?.data ?? r.data;
    const list = Array.isArray(raw) ? raw : (raw?.countries ?? []);
    return list.map(rsNorm).find((x) => String(x.id) === String(countryId)) || null;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { amount, purchase } = req.body || {};
        const nominal = parseInt(amount, 10);

        if (!nominal || nominal < 1000) {
            return res.status(400).json({ success: false, message: 'Minimal pembayaran Rp 1.000' });
        }

        let packageName = `Deposit Rp ${nominal.toLocaleString('id-ID')}`;

        if (purchase && purchase.kind === 'otp') {
            const cc = await rsCountry(purchase.target);
            if (!cc || !(cc.stock > 0)) {
                return res.status(400).json({ success: false, message: 'Nomor untuk negara ini sedang tidak tersedia.' });
            }
            if (cc.price + 500 !== nominal) {
                return res.status(400).json({ success: false, message: 'Harga tidak valid.' });
            }
            packageName = JSON.stringify({
                type: 'purchase', kind: 'otp', country: String(purchase.target),
                name: `OTP WhatsApp ${cc.name}`, price: cc.price,
            });
        } else if (purchase) {
            const expected = purchase.kind === 'tier'
                ? TIER_PRICES[purchase.tier]
                : ROUTE_PRICES[purchase.target];
            if (!expected || expected !== nominal) {
                return res.status(400).json({ success: false, message: 'Harga produk tidak valid.' });
            }
            packageName = JSON.stringify({
                type: 'purchase',
                kind: purchase.kind,
                tier: purchase.tier || null,
                target: purchase.target || null,
                name: String(purchase.name || '').slice(0, 120),
            });
        }

        const response = await axios.get(`${DONG_TUBE_BASE}/api/v1/invoice`, {
            params: { amount: nominal },
            headers: { 'X-API-Key': process.env.DONGTUBE_API_KEY },
        });
        if (!response.data.success) {
            return res.status(500).json({ success: false, message: 'Gagal membuat invoice.' });
        }

        const { invoice_id, total, qris_image, expired_at } = response.data;

        await prisma.transaction.create({
            data: {
                userId: decoded.userId,
                amount: nominal,
                status: 'pending',
                provider: 'dongtube',
                providerRef: invoice_id,
                packageName,
            },
        });

        return res.json({
            success: true,
            invoiceId: invoice_id,
            total,
            qrisImage: /^(data:|https?:)/.test(qris_image) ? qris_image : `${DONG_TUBE_BASE}${qris_image}`,
            expiredAt: expired_at,
        });
    } catch (err) {
        console.error('[dongtube/create]', err.response?.data || err.message);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
}