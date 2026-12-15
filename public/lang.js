// public/lang.js — kamus terjemahan Indonesia (id) dan English (en)
// Pakai di HTML: <h2 data-i18n="semuaYangKamuButuhkan"></h2>

const TRANSLATIONS = {
    id: {
        // Creator
        selamatDatang: "Selamat Datang di",
        lyzCreator: "LyzCreator",
        deskripsiCreator: "Jasa pembuatan web, analisis data, dan asisten AI. Proses otomatis, cepat, dan terpercaya.", // CEK
        mulaiChat: "Mulai Chat AI",
        pelajari: "Pelajari Selengkapnya",
        transaksiAman: "Transaksi Aman",
        prosesInstan: "Proses Instan",
        support: "Support 24/7",
        ratusanPengguna: "Ratusan Pengguna",
        layananKami: "Layanan Kami",
        semuaYangKamuButuhkan: "Semua yang Kamu Butuhkan",
        pembuatanWeb: "Pembuatan Web",
        asistenAI: "Asisten AI Chat",
        depositSaldo: "Deposit Saldo",
        bantuanSkripsi: "Bantuan Skripsi",
        lihatDetail: "Lihat Detail →",
        tersediaSekarang: "• Tersedia Sekarang",
        depositSekarang: "Deposit Sekarang", // CEK
        produk: "Produk",
        bantuan: "Bantuan",
        hubungiKami: "Hubungi Kami",
        faq: "FAQ",
        cekTransaksi: "Cek Transaksi", // CEK
        allRightsReserved: "© 2026 LyzCreator. All rights reserved.",

        // Chat
        modeFree: "LyzAI - Free",
        modePro: "LyzAI - Pro",
        modeVip: "LyzAI - VIP",
        modeVvip: "LyzAI - VVIP", // CEK
    },

    en: {
        // Creator
        selamatDatang: "Welcome to",
        lyzCreator: "LyzCreator",
        deskripsiCreator: "Web development, data analysis, and AI assistant services. Fast, automated, and reliable.",
        mulaiChat: "Start AI Chat",
        pelajari: "Learn More",
        transaksiAman: "Secure Transactions",
        prosesInstan: "Instant Processing",
        support: "Support 24/7",
        ratusanPengguna: "Hundreds of Users",
        layananKami: "Our Services",
        semuaYangKamuButuhkan: "Everything You Need",
        pembuatanWeb: "Web Development",
        asistenAI: "AI Chat Assistant",
        depositSaldo: "Top Up Balance",
        bantuanSkripsi: "Thesis Assistance",
        lihatDetail: "View Details →",
        tersediaSekarang: "• Available Now",
        depositSekarang: "Top Up Now",
        produk: "Products",
        bantuan: "Help",
        hubungiKami: "Contact Us",
        faq: "FAQ",
        cekTransaksi: "Check Transaction",
        allRightsReserved: "© 2026 LyzCreator. All rights reserved.",

        // Chat
        modeFree: "LyzAI - Free",
        modePro: "LyzAI - Pro",
        modeVip: "LyzAI - VIP",
        modeVvip: "LyzAI - VVIP",
    },
};

const DEFAULT_LANG = 'id';

function getLang() {
    return localStorage.getItem('lyz_lang') || DEFAULT_LANG;
}

// Terapkan terjemahan ke semua elemen data-i18n.
// Pakai textContent (bukan innerHTML +=) supaya teks tidak dobel saat dipanggil ulang.
function applyLang(lang) {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS[DEFAULT_LANG];
    document.documentElement.lang = lang;

    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.dataset.i18n;
        const text = dict[key] ?? TRANSLATIONS[DEFAULT_LANG][key];
        if (text !== undefined) el.textContent = text;
    });

    // Tombol/toggle bahasa kalau ada
    document.querySelectorAll('[data-lang-btn]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.langBtn === lang);
    });
}

function setLang(lang) {
    localStorage.setItem('lyz_lang', lang);
    applyLang(lang);
}

document.addEventListener('DOMContentLoaded', () => applyLang(getLang()));