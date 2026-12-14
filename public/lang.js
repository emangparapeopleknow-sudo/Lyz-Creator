// public/lang.js
const TRANSLATIONS = {
    id: {
        // Umum
        home: "Home", riwayat: "Riwayat", deposit: "Deposit", cs: "CS", profil: "Profil",
        kembali: "Kembali", keluar: "Keluar", simpan: "Simpan", batal: "Batal",
        
        // Profil
        riwayatSaldo: "Riwayat & Saldo", ubahPassword: "Ubah Password", pengaturan: "Pengaturan",
        kebijakanPrivasi: "Kebijakan Privasi", keluarAkun: "Keluar Akun", tema: "Tema",
        bahasa: "Bahasa", versiWebsite: "Versi Website", tentang: "Tentang", tutup: "Tutup",
        memuat: "Memuat...", tentangTeks: "LyzCreator adalah platform AI chat, analisis data, dan asisten teknis untuk kebutuhan belajar dan bisnis. Dibuat oleh Lyz. © 2026.",
        alertErrorProfil: "Gagal memuat profil.", alertTentang: "Tentang LyzCreator",

        // Creator
        selamatDatang: "Selamat Datang di", lyzCreator: "LyzCreator",
        deskripsiCreator: "Jasa pembuatan web, analisis data, dan asisten AI. Proses otomatis, cepat, dan harga terjangkau.",
        mulaiChat: "Mulai Chat AI", pelajari: "Pelajari Selengkapnya",
        transaksiAman: "Transaksi Aman", prosesInstan: "Proses Instan",
        support: "Support 24/7", ratusanPengguna: "Ratusan Pengguna",
        layananKami: "Layanan Kami", semuaYangKamuButuhkan: "Semua yang Kamu Butuhkan",
        pembuatanWeb: "Pembuatan Web", asistenAI: "Asisten AI Chat",
        depositSaldo: "Deposit Saldo", bantuanSkripsi: "Bantuan Skripsi",
        lihatDetail: "Lihat Detail →", tersediaSekarang: "• Tersedia Sekarang", depositSekarang: "Deposit Sekarang →",
        produk: "Produk", bantuan: "Bantuan", hubungiKami: "Hubungi Kami", faq: "FAQ", cekTransaksi: "Cek Transaksi",
        allRightsReserved: "© 2026 LyzCreator. All rights reserved.",

        // Chat
        modeFree: "Lyz AI - Free", modePro: "Lyz AI - Pro", modeVip: "Lyz AI - VIP", modeVvip: "Lyz AI - VVIP", modeKing: "Lyz AI - KING",
        ketikPesan: "Ketik pesan...", riwayatChat: "Riwayat Chat",
        info: "Info", infoText: "1. Basa-basi: Memotong limit (maks 20x).<br>2. Minta Buatkan: Bebas (∞).<br>3. Upload: Maks 3x sehari.<br><i>Upgrade ke Premium untuk tanpa batas!</i>",
        mengerti: "Mengerti",

        // Premium
        premiumStore: "Premium Store", beliSekarang: "Beli Sekarang",
        
        // Deposit
        depositSaldoTitle: "Deposit Saldo", pilihNominal: "Pilih Nominal Deposit", saldoKamu: "Saldo Kamu", nominalLain: "Nominal lain (min 1000)"
    },
    en: {
        // Umum
        home: "Home", riwayat: "History", deposit: "Deposit", cs: "CS", profil: "Profile",
        kembali: "Back", keluar: "Exit", simpan: "Save", batal: "Cancel",

        // Profil
        riwayatSaldo: "History & Balance", ubahPassword: "Change Password", pengaturan: "Settings",
        kebijakanPrivasi: "Privacy Policy", keluarAkun: "Log Out", tema: "Theme",
        bahasa: "Language", versiWebsite: "Website Version", tentang: "About", tutup: "Close",
        memuat: "Loading...", tentangTeks: "LyzCreator is an AI chat platform, data analysis, and technical assistant for learning and business needs. Created by Lyz. © 2026.",
        alertErrorProfil: "Failed to load profile.", alertTentang: "About LyzCreator",

        // Creator
        selamatDatang: "Welcome to", lyzCreator: "LyzCreator",
        deskripsiCreator: "Web development services, data analysis, and AI assistants. Automated, fast, and affordable.",
        mulaiChat: "Start AI Chat", pelajari: "Learn More",
        transaksiAman: "Secure Transactions", prosesInstan: "Instant Process",
        support: "24/7 Support", ratusanPengguna: "Hundreds of Users",
        layananKami: "Our Services", semuaYangKamuButuhkan: "Everything You Need",
        pembuatanWeb: "Web Development", asistenAI: "AI Chat Assistant",
        depositSaldo: "Deposit Balance", bantuanSkripsi: "Thesis Assistance",
        lihatDetail: "View Detail →", tersediaSekarang: "• Available Now", depositSekarang: "Deposit Now →",
        produk: "Products", bantuan: "Help", hubungiKami: "Contact Us", faq: "FAQ", cekTransaksi: "Check Transaction",
        allRightsReserved: "© 2026 LyzCreator. All rights reserved.",

        // Chat
        modeFree: "Lyz AI - Free", modePro: "Lyz AI - Pro", modeVip: "Lyz AI - VIP", modeVvip: "Lyz AI - VVIP", modeKing: "Lyz AI - KING",
        ketikPesan: "Type a message...", riwayatChat: "Chat History",
        info: "Info", infoText: "1. Small talk: Consumes limit (max 20x).<br>2. Request Build: Unlimited (∞).<br>3. Upload: Max 3x/day.<br><i>Upgrade to Premium for unlimited!</i>",
        mengerti: "Understood",

        // Premium
        premiumStore: "Premium Store", beliSekarang: "Buy Now",
        
        // Deposit
        depositSaldoTitle: "Deposit Balance", pilihNominal: "Choose Deposit Amount", saldoKamu: "Your Balance", nominalLain: "Other amount (min 1000)"
    }
};

function applyLanguage(lang) {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.id;
    document.querySelectorAll('[data-lang]').forEach(el => {
        const key = el.getAttribute('data-lang');
        if (dict[key]) {
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                el.placeholder = dict[key];
            } else {
                el.innerHTML = dict[key];
            }
        }
    });
    localStorage.setItem('lyz_lang', lang);
}

function getTranslation(key) {
    const lang = localStorage.getItem('lyz_lang') || 'id';
    return TRANSLATIONS[lang][key] || key;
}

// Auto-apply saat halaman dimuat
document.addEventListener('DOMContentLoaded', () => {
    const savedLang = localStorage.getItem('lyz_lang') || 'id';
    applyLanguage(savedLang);
});