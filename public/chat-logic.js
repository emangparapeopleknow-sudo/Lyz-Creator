// public/chat-logic.js
const API_BASE = window.location.origin + '/api';
const TIER = (typeof getTierConfig === 'function') ? getTierConfig() : { maxFiles: 3, allowVoice: true, allowTTS: true, allowedModels: ['Lyz AI - Free'] };

let currentSessionId = null;
let ttsEnabled = false, isThinking = false, isSearching = false;
let uploadedFiles = [];

if (typeof window.showAlert !== 'function') {
    window.showAlert = function(title, msg, url) { alert(title + '\n\n' + msg); if (url) window.location.href = url; };
}

function getToken() { return localStorage.getItem('lyz_token'); }
function getUser() { try { return JSON.parse(localStorage.getItem('lyz_user') || '{}'); } catch { return {}; } }
function authHeaders() { return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getToken()}` }; }

// ==========================================
// 1. UNLOCK MODES & AUTO GANTI MODE
// ==========================================
async function unlockModes() {
    const token = getToken(); 
    if (!token) return;
    try {
        const res = await fetch(`${API_BASE}/auth?action=me`, { headers: authHeaders() });
        if (!res.ok) return;
        const { tier } = await res.json();
        const t = (tier || 'free').toLowerCase();
        const levels = { free: 0, pro: 1, vip: 2, vvip: 3, king: 4 };
        const currentLevel = levels[t] ?? 0;

        const map = {
            pro:  ['modePro', 'Pro Mode', "selectModel('Lyz AI - Pro')"],
            vip:  ['modeVip', 'VIP Mode', "selectModel('Lyz AI - VIP')"],
            vvip: ['modeVvip', 'VVIP Mode', "selectModel('Lyz AI - VVIP')"],
            king: ['modeKing', 'KING 👑', "selectModel('Lyz AI - KING')"]
        };

        for (const [key, [id, label, onclick]] of Object.entries(map)) {
            if (currentLevel >= levels[key]) {
                const el = document.getElementById(id);
                if (el) { 
                    el.classList.remove('locked'); 
                    el.innerHTML = `${label} <span>✓</span>`; 
                    el.setAttribute('onclick', onclick); 
                }
            }
        }

        // AUTO GANTI MODE DI HEADER
        let displayMode = 'Lyz AI - Free';
        if (t === 'pro') displayMode = 'Lyz AI - Pro';
        else if (t === 'vip') displayMode = 'Lyz AI - VIP';
        else if (t === 'vvip') displayMode = 'Lyz AI - VVIP';
        else if (t === 'king') displayMode = 'Lyz AI - KING';

        const currentModelEl = document.getElementById('currentModel');
        if (currentModelEl) currentModelEl.innerText = displayMode;

        // Update localStorage
        localStorage.setItem('lyz_user', JSON.stringify({ ...getUser(), tier: t }));

    } catch (e) { console.warn('[unlockModes]', e); }
}

// ==========================================
// 2. SIDEBAR & SESSION
// ==========================================
function toggleSidebar() {
    try {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (sidebar && overlay) {
            sidebar.classList.toggle('active');
            overlay.classList.toggle('active');
            if (sidebar.classList.contains('active')) loadSidebarSessions();
        }
    } catch (e) { console.warn(e); }
}

async function loadSidebarSessions() {
    try {
        const container = document.getElementById('sidebarHistory');
        if (!container) return;
        if (!getToken()) { container.innerHTML = '<p style="padding:10px;text-align:center;">Login dulu.</p>'; return; }
        
        const res = await fetch(`${API_BASE}/chat?action=sessions`, { headers: authHeaders() });
        const data = await res.json();
        container.innerHTML = '';
        
        if (data.success && data.sessions.length > 0) {
            data.sessions.forEach(session => {
                const div = document.createElement('div');
                div.className = 'history-item';
                div.innerText = session.title;
                div.onclick = () => loadChatSession(session.id);
                container.appendChild(div);
            });
        } else {
            container.innerHTML = '<p style="padding:10px;text-align:center;font-size:13px;">Belum ada riwayat.</p>';
        }
    } catch (e) { console.warn(e); }
}

async function loadChatSession(sessionId) {
    currentSessionId = sessionId;
    toggleSidebar(); 
    
    const container = document.getElementById('chatContainer');
    if (!container) return;
    container.innerHTML = ''; 
    container.classList.remove('center');

    try {
        const res = await fetch(`${API_BASE}/chat?action=messages&sessionId=${sessionId}`, { headers: authHeaders() });
        const data = await res.json();
        
        if (data.success && data.messages.length > 0) {
            data.messages.forEach(msg => appendMessageToUI(msg.sender, msg.message));
            container.scrollTop = container.scrollHeight;
        } else {
            container.innerHTML = `<div class="logo-center">L</div><h2 class="greeting" id="greetingText">Ada yang bisa saya bantu?</h2>`;
            container.classList.add('center');
        }
    } catch (e) { console.warn(e); }
}

function appendMessageToUI(sender, text) {
    const container = document.getElementById('chatContainer');
    if (!container) return;
    const bubble = document.createElement('div');
    bubble.className = `message-bubble ${sender}`;
    
    if (sender === 'ai') {
        bubble.innerHTML = marked.parse(text);
        bubble.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
        
        // Tombol Putar TTS
        if (TIER.allowTTS) {
            const ttsBtn = document.createElement('button');
            ttsBtn.innerHTML = '🔊 Putar';
            ttsBtn.style.cssText = 'margin-top: 10px; padding: 5px 10px; border-radius: 8px; background: var(--primary); color: white; border: none; cursor: pointer; font-size: 12px;';
            ttsBtn.onclick = () => speakText(text);
            bubble.appendChild(ttsBtn);
        }
    } else {
        bubble.innerHTML = text; 
    }
    container.appendChild(bubble);
}

async function newChat() {
    currentSessionId = null;
    const container = document.getElementById('chatContainer');
    if (container) {
        container.innerHTML = `<div class="logo-center">L</div><h2 class="greeting" id="greetingText">Ada yang bisa saya bantu?</h2>`;
        container.classList.add('center');
    }
    const input = document.getElementById('chatInput');
    if (input) input.value = '';
    removeAllFiles();
}

// ==========================================
// 3. MODEL DROPDOWN & INFO
// ==========================================
function toggleDropdown() {
    try { document.getElementById('modelDropdown').classList.toggle('active'); } catch (e) {}
}
function selectModel(name) {
    try {
        document.getElementById('currentModel').innerText = name;
        document.getElementById('modelDropdown').classList.remove('active');
    } catch (e) {}
}
function toggleInfo() {
    try { document.getElementById('infoModal').classList.toggle('active'); } catch (e) {}
}

// ==========================================
// 4. UPLOAD FILE (BATAS TIER)
// ==========================================
async function handleFileUpload(input) {
    try {
        const files = Array.from(input.files);
        if (files.length === 0) return;
        if (!getToken()) { window.showAlert('Akses Ditolak', 'Login dulu!', 'login.html'); return; }

        const previewContainer = document.getElementById('filePreviewContainer');
        const uploadBtn = document.getElementById('uploadBtn');
        if (!previewContainer || !uploadBtn) return;
        
        for (let file of files) {
            if (uploadedFiles.length >= TIER.maxFiles) {
                window.showAlert('Batas Maksimal', `Tier ${TIER.label || 'kamu'} maksimal ${TIER.maxFiles} file.`);
                break;
            }
            if (file.size > 100 * 1024 * 1024) {
                window.showAlert('Gagal', `File ${file.name} terlalu besar (maks 100MB).`);
                continue;
            }

            uploadBtn.innerHTML = `<span style="font-size:12px;">...</span>`;
            
            let fileIcon = '📄';
            let isImage = file.type.startsWith('image/');
            let isVideo = file.type.startsWith('video/');
            if (isImage) fileIcon = '🖼️';
            else if (isVideo) fileIcon = '🎥';
            else if (file.name.endsWith('.pdf')) fileIcon = '📕';

            const base64 = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.readAsDataURL(file);
            });

            try {
                const res = await fetch(`${API_BASE}/upload`, {
                    method: 'POST',
                    headers: authHeaders(),
                    body: JSON.stringify({ fileBase64: base64, resourceType: isImage ? 'image' : isVideo ? 'video' : 'auto' })
                });
                const data = await res.json();
                
                if (data.success) {
                    const fileObj = { 
                        id: Date.now() + Math.random(), 
                        name: file.name, 
                        size: file.size, 
                        url: data.url, 
                        isImage: isImage, 
                        icon: fileIcon 
                    };
                    uploadedFiles.push(fileObj);
                    
                    const card = document.createElement('div');
                    card.className = 'file-card';
                    card.id = `file-card-${fileObj.id}`;
                    
                    if (isImage) {
                        card.innerHTML = `<img src="${data.url}"><div class="file-info"><span class="name">${file.name}</span></div><button class="file-remove" onclick="removeSpecificFile(${fileObj.id})">×</button>`;
                    } else {
                        card.innerHTML = `<div class="icon">${fileIcon}</div><div class="file-info"><span class="name">${file.name}</span></div><button class="file-remove" onclick="removeSpecificFile(${fileObj.id})">×</button>`;
                    }
                    previewContainer.appendChild(card);
                    previewContainer.classList.add('active');
                }
            } catch (err) { console.warn(err); }
        }
        
        uploadBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>`;
        input.value = '';
    } catch (e) { console.warn(e); }
}

function removeSpecificFile(id) {
    uploadedFiles = uploadedFiles.filter(f => f.id !== id);
    const card = document.getElementById(`file-card-${id}`);
    if (card) card.remove();
    
    const previewContainer = document.getElementById('filePreviewContainer');
    if (previewContainer && uploadedFiles.length === 0) previewContainer.classList.remove('active');
}

function removeAllFiles() {
    uploadedFiles = [];
    const previewContainer = document.getElementById('filePreviewContainer');
    if (previewContainer) {
        previewContainer.innerHTML = '';
        previewContainer.classList.remove('active');
    }
}

// ==========================================
// 5. VOICE & TTS
// ==========================================
function speakText(text) {
    try {
        if (!window.speechSynthesis) {
            window.showAlert('Gagal', 'Browser tidak mendukung suara.');
            return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'id-ID';
        utterance.rate = 1;
        utterance.pitch = 1;
        window.speechSynthesis.speak(utterance);
    } catch (e) { console.warn(e); }
}

function startVoiceInput() {
    try {
        if (!TIER.allowVoice) {
            window.showAlert('Akses Ditolak', `Fitur suara hanya untuk Pro ke atas. Tier kamu: ${TIER.label || 'Free'}`);
            return;
        }
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            window.showAlert('Gagal', 'Browser lo nggak dukung suara. Pakai Chrome/Edge terbaru.');
            return;
        }
        
        const overlay = document.getElementById('voiceModeOverlay');
        const voiceText = document.getElementById('voiceText');
        if (overlay) overlay.classList.add('active');
        if (voiceText) voiceText.innerText = "Mendengarkan...";

        const recognition = new SpeechRecognition();
        recognition.lang = 'id-ID';
        recognition.interimResults = false;
        
        recognition.onresult = function(event) {
            const text = event.results[0][0].transcript;
            if (voiceText) voiceText.innerText = "Kamu: " + text;
            const input = document.getElementById('chatInput');
            if (input) { input.value = text; }
            
            setTimeout(() => {
                if (overlay) overlay.classList.remove('active');
                sendMessage();
            }, 1000);
        };
        
        recognition.onerror = function(e) {
            console.warn('Voice error:', e.error);
            if (voiceText) voiceText.innerText = "Gagal: " + e.error;
            setTimeout(() => { if (overlay) overlay.classList.remove('active'); }, 2000);
        };
        
        recognition.start();
    } catch (e) { 
        console.warn(e);
        window.showAlert('Gagal', 'Mikrofon nggak bisa diakses. Pastikan lo udah izinin di setting browser.');
    }
}

function closeVoiceMode() { 
    try { 
        const overlay = document.getElementById('voiceModeOverlay');
        if (overlay) overlay.classList.remove('active'); 
    } catch(e){} 
}

function toggleTTS() {
    if (!TIER.allowTTS) {
        window.showAlert('Akses Ditolak', `Fitur TTS hanya untuk Pro ke atas. Tier kamu: ${TIER.label || 'Free'}`);
        return;
    }
    ttsEnabled = !ttsEnabled;
    const btn = document.getElementById('ttsBtn');
    if (btn) btn.style.color = ttsEnabled ? 'var(--primary)' : 'var(--text-main)';
    if (!ttsEnabled && window.speechSynthesis) window.speechSynthesis.cancel();
}

function toggleAction(btnId, type) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.classList.toggle('active');
    const isActive = btn.classList.contains('active');
    if (type === 'berpikir') isThinking = isActive;
    if (type === 'cari') isSearching = isActive;
}

// ==========================================
// 6. SEND MESSAGE
// ==========================================
async function sendMessage() {
    try {
        const input = document.getElementById('chatInput');
        let text = input.value.trim();
        const currentFiles = [...uploadedFiles]; 

        const selectedModel = document.getElementById('currentModel').innerText;
        if (TIER.allowedModels && !TIER.allowedModels.includes(selectedModel)) {
            window.showAlert('Akses Ditolak', `Model ${selectedModel} hanya untuk tier lebih tinggi.`);
            return;
        }

        if (!text && currentFiles.length === 0) return;
        if (!getToken()) { window.showAlert('Akses Ditolak', 'Login dulu!', 'login.html'); return; }

        const container = document.getElementById('chatContainer');
        if (!container) return;
        container.classList.remove('center');

        const greeting = document.getElementById('greetingText'); if (greeting) greeting.style.display = 'none';
        const logo = document.querySelector('.logo-center'); if (logo) logo.style.display = 'none';

        if (!currentSessionId) {
            const title = text.substring(0, 30) || "Analisa File";
            const res = await fetch(`${API_BASE}/chat?action=create`, {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify({ title })
            });
            const data = await res.json();
            if (data.success) currentSessionId = data.sessionId;
        }

        let bubbleContent = '';
        if (currentFiles.length > 0) {
            bubbleContent += `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px;">`;
            currentFiles.forEach(f => {
                if (f.isImage) {
                    bubbleContent += `<img src="${f.url}" style="max-width: 120px; border-radius: 8px;">`;
                } else {
                    bubbleContent += `<div style="background: rgba(0,0,0,0.2); padding: 8px; border-radius: 8px; font-size: 12px; display:flex; align-items:center; gap:5px;">${f.icon} ${f.name}</div>`;
                }
            });
            bubbleContent += `</div>`;
        }
        if (text) bubbleContent += `<span>${text}</span>`;
        
        appendMessageToUI('user', bubbleContent);
        
        await fetch(`${API_BASE}/chat?action=save`, {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ sessionId: currentSessionId, sender: 'user', message: text || "Mengirim file" })
        });

        input.value = '';
        input.style.height = '24px';
        removeAllFiles(); 
        container.scrollTop = container.scrollHeight;

        const loadingBubble = document.createElement('div');
        loadingBubble.id = "loadingBubble";
        loadingBubble.className = 'message-bubble ai';
        loadingBubble.innerText = "Sedang memproses...";
        container.appendChild(loadingBubble);
        container.scrollTop = container.scrollHeight;

        let promptToSend = text || "Tolong analisa file ini.";
        if (isThinking) promptToSend = "Berpikirlah mendalam: " + promptToSend;
        if (isSearching) promptToSend = "Cari referensi: " + promptToSend;

        const res = await fetch(`${API_BASE}/gemini`, {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ 
                prompt: promptToSend, 
                files: currentFiles.map(f => f.url),
                sessionId: currentSessionId
            })
        });
        const data = await res.json();

        if (loadingBubble.parentNode) loadingBubble.remove();

        if (res.ok && data.success) {
            appendMessageToUI('ai', data.text);
            
            await fetch(`${API_BASE}/chat?action=save`, {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify({ sessionId: currentSessionId, sender: 'ai', message: data.text })
            });
        } else {
            appendMessageToUI('ai', `**Gagal:** ${data.message || 'Terjadi kesalahan.'}`);
        }
        container.scrollTop = container.scrollHeight;

    } catch (e) {
        console.warn(e);
        const loadingBubble = document.getElementById('loadingBubble');
        if (loadingBubble) loadingBubble.remove();
        window.showAlert('Error', 'Koneksi terputus.');
    }
}

// ==========================================
// 7. INIT EVENT LISTENER
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
    // Sidebar
    try { document.getElementById('menuBtn')?.addEventListener('click', toggleSidebar); } catch(e){}
    try { document.getElementById('closeSidebarBtn')?.addEventListener('click', toggleSidebar); } catch(e){}
    try { document.getElementById('sidebarOverlay')?.addEventListener('click', toggleSidebar); } catch(e){}
    
    // Header
    try { document.getElementById('modelSelector')?.addEventListener('click', toggleDropdown); } catch(e){}
    try { document.getElementById('infoBtn')?.addEventListener('click', toggleInfo); } catch(e){}
    try { document.getElementById('closeInfoBtn')?.addEventListener('click', toggleInfo); } catch(e){}

    // Chat Controls
    try { document.getElementById('newChatBtn')?.addEventListener('click', newChat); } catch(e){}
    try { document.getElementById('ttsBtn')?.addEventListener('click', toggleTTS); } catch(e){}
    try { document.getElementById('sendBtn')?.addEventListener('click', sendMessage); } catch(e){}
    try { document.getElementById('uploadBtn')?.addEventListener('click', () => document.getElementById('fileInput').click()); } catch(e){}
    try { document.getElementById('fileInput')?.addEventListener('change', function() { handleFileUpload(this); }); } catch(e){}
    
    // Voice & Toggles
    try { document.getElementById('voiceBtn')?.addEventListener('click', startVoiceInput); } catch(e){}
    try { document.getElementById('closeVoiceBtn')?.addEventListener('click', closeVoiceMode); } catch(e){}
    try { document.getElementById('btnThink')?.addEventListener('click', () => toggleAction('btnThink', 'berpikir')); } catch(e){}
    try { document.getElementById('btnSearch')?.addEventListener('click', () => toggleAction('btnSearch', 'cari')); } catch(e){}
    
    // Keyboard & Textarea
    try {
        document.getElementById('chatInput')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
        });
    } catch(e){}
    try {
        document.getElementById('chatInput')?.addEventListener('input', function() {
            this.style.height = '';
            this.style.height = this.scrollHeight + 'px';
        });
    } catch(e){}

    // Panggil fungsi inti
    try { unlockModes(); } catch(e){}
});