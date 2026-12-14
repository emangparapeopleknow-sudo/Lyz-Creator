// bridge.js (Versi Manual Pusher Trakteer)
import 'dotenv/config';
import WebSocket from 'ws';
import axios from 'axios';

const CHANNEL_ID = process.env.CHANNEL_ID;
const VERCEL_URL = process.env.VERCEL_URL;
const SECRET = process.env.SECRET_TOKEN;

// URL WebSocket standar Pusher Trakteer
// Ganti app key '2ae25bf7...' dengan yang ada di dokumentasi Trakteer kalau berubah
const WS_URL = `wss://ws.trakteer.id/app/2ae25bf7f9e4a2b0c8a1?protocol=7&client=js&version=8.4.0&flash=false`;

let ws;

function connect() {
    console.log('[bridge] Menghubungkan ke Trakteer...');
    ws = new WebSocket(WS_URL);

    ws.on('open', () => {
        console.log('[bridge] Terhubung. Subscribe ke channel:', CHANNEL_ID);
        // Format subscribe Pusher
        ws.send(JSON.stringify({
            event: 'pusher:subscribe',
            data: { channel: `creator-stream.${CHANNEL_ID}` }
        }));
    });

    ws.on('message', async (data) => {
        try {
            const msg = JSON.parse(data.toString());
            
            // Pusher ngirim event 'donation' atau 'tip'
            if (msg.event === 'donation' || msg.event === 'tip') {
                console.log('[bridge] Donasi masuk:', msg.data);
                
                await axios.post(VERCEL_URL, msg.data, {
                    headers: { 'X-Bridge-Secret': SECRET }
                });
                console.log('[bridge] Sukses forward ke Vercel');
            }
        } catch (e) {
            console.error('[bridge] Gagal proses message:', e.message);
        }
    });

    ws.on('close', () => {
        console.log('[bridge] Koneksi terputus. Reconnect 5 detik...');
        setTimeout(connect, 5000);
    });

    ws.on('error', (err) => console.error('[bridge] Error:', err.message));
}

connect();