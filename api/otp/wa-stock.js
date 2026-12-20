// api/otp/wa-stock.js — GET /api/otp/wa-stock
// Stok nomor OTP WhatsApp dari Republic SMS (service_id 1276).
// Env: REPUBLIC_SMS_API_KEY (taruh di .env di VPS, jangan di GitHub)
import axios from 'axios';

const BASE = 'https://republicsms.com/api/v1';
const SERVICE_ID = 1276; // WhatsApp
const CACHE_MS = 60 * 1000; // cache 1 menit, biar nggak boros rate limit (360/menit)

let cache = { at: 0, data: null };

// CEK: nama field disesuaikan dengan respons asli (lihat log "[wa-stock raw]").
function normalize(c) {
  return {
    id: c.id ?? c.country_id ?? c.country ?? null,
    name: c.name ?? c.country_name ?? c.title ?? '-',
    price: Number(c.price ?? c.cost ?? 0),
    stock: Number(c.stock ?? c.count ?? c.available ?? c.quantity ?? 0),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  if (cache.data && Date.now() - cache.at < CACHE_MS) {
    return res.json(cache.data);
  }

  const key = process.env.REPUBLIC_SMS_API_KEY;
  if (!key) {
    return res.status(500).json({ success: false, message: 'REPUBLIC_SMS_API_KEY belum diset' });
  }

  try {
    const r = await axios.get(`${BASE}/services/${SERVICE_ID}/countries`, {
      headers: { 'X-API-Key': key },
      timeout: 10000,
    });

    const raw = r.data?.data ?? r.data;
    // CEK: hapus log ini setelah format field sudah pasti
    console.log('[wa-stock raw]', JSON.stringify(raw).slice(0, 800));

    const list = Array.isArray(raw) ? raw : (raw?.countries ?? []);
    const countries = list.map(normalize);
    const total = countries.reduce((sum, c) => sum + c.stock, 0);

    const data = { success: true, total, countries };
    cache = { at: Date.now(), data };
    return res.json(data);
  } catch (err) {
    console.error('[wa-stock]', err.response?.data || err.message);
    return res.status(502).json({ success: false, total: 0, countries: [], message: 'Gagal mengambil stok' });
  }
}