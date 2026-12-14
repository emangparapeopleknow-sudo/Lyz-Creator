// public/config-tier.js
const TIER_CONFIG = {
    free: {
        label: 'Free',
        maxFiles: 3,
        allowTTS: false,
        allowVoice: false,
        allowedModels: ['Lyz AI - Free'],
        themes: ['dark'],
        discount: 0
    },
    pro: {
        label: 'Pro',
        maxFiles: 5,
        allowTTS: true,
        allowVoice: true,
        allowedModels: ['Lyz AI - Free', 'Lyz AI - Pro'],
        themes: ['dark', 'light', 'blue'],
        discount: 0
    },
    vip: {
        label: 'VIP',
        maxFiles: 10,
        allowTTS: true,
        allowVoice: true,
        allowedModels: ['Lyz AI - Free', 'Lyz AI - Pro', 'Lyz AI - VIP'],
        themes: ['dark', 'light', 'blue', 'purple', 'green'],
        discount: 0.05,
        botWA: true
    },
    vvip: {
        label: 'VVIP',
        maxFiles: 12,
        allowTTS: true,
        allowVoice: true,
        allowedModels: ['Lyz AI - Free', 'Lyz AI - Pro', 'Lyz AI - VIP', 'Lyz AI - VVIP'],
        themes: ['dark', 'light', 'blue', 'purple', 'green', 'red', 'rainbow'],
        discount: 0.14,
        botWA: true,
        botTG: true
    },
    king: {
        label: 'KING',
        maxFiles: 20,
        allowTTS: true,
        allowVoice: true,
        allowedModels: ['Lyz AI - Free', 'Lyz AI - Pro', 'Lyz AI - VIP', 'Lyz AI - VVIP', 'Lyz AI - KING'],
        themes: ['dark', 'light', 'blue', 'purple', 'green', 'red', 'rainbow', 'custom'],
        discount: 0.20,
        botWA: true,
        botTG: true,
        freePanel: true
    }
};

function getTierConfig() {
    const user = JSON.parse(localStorage.getItem('lyz_user') || '{}');
    const tier = (user.tier || 'free').toLowerCase();
    return TIER_CONFIG[tier] || TIER_CONFIG.free;
}