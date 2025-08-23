const MESSAGE = {
    ENTER_SELECT_MODE: 'QUICKSHOT_ENTER_SELECT_MODE',
    GET_METADATA: 'QUICKSHOT_GET_METADATA',
    GET_VIDEO_RECT: 'QUICKSHOT_GET_VIDEO_RECT',
    CAPTURE_RECT: 'QUICKSHOT_CAPTURE_RECT',
    REQUEST_SELECT: 'QUICKSHOT_REQUEST_SELECT',
    CAPTURE_VIEWPORT: 'QUICKSHOT_CAPTURE_VIEWPORT',
    CAPTURE_VIDEO: 'QUICKSHOT_CAPTURE_VIDEO'
};

// Make a very safe filename segment: strips emojis and unsafe chars, collapses spaces
function sanitizeSegment(input) {
    if (!input || typeof input !== 'string') return 'untitled';
    // Normalize and strip combining marks (accents)
    let s = input.normalize ? input.normalize('NFKD') : input;
    try { s = s.replace(/\p{Diacritic}/gu, ''); } catch (_) { /* older engines */ }
    // Remove path separators and reserved characters and non-printable
    s = s.replace(/[\\/:*?"<>|\x00-\x1F]/g, ' ');
    // Remove emojis and other symbols outside BMP
    try { s = s.replace(/[\p{Extended_Pictographic}\p{So}]/gu, ' '); } catch (_) { /* optional */ }
    // Allow only letters, numbers, spaces, dashes, underscores, dots
    s = s.replace(/[^A-Za-z0-9 _.-]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    // Avoid trailing dots/spaces which are invalid on some OSes
    s = s.replace(/[ .]+$/g, '');
    if (!s) s = 'untitled';
    return s.slice(0, 80);
}

function nowDateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

async function getActiveTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0];
}

async function requestMetadata(tabId) {
    try {
        return await chrome.tabs.sendMessage(tabId, { type: MESSAGE.GET_METADATA });
    } catch (e) {
        return { platform: 'Web', folder: 'Page', title: 'Page' };
    }
}

async function requestVideoRect(tabId) {
    try {
        return await chrome.tabs.sendMessage(tabId, { type: MESSAGE.GET_VIDEO_RECT });
    } catch (e) {
        return null;
    }
}

async function captureVisibleTab(windowId) {
    return new Promise((resolve, reject) => {
        chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
            if (chrome.runtime.lastError || !dataUrl) {
                reject(chrome.runtime.lastError || new Error('Failed to capture visible tab'));
                return;
            }
            resolve(dataUrl);
        });
    });
}

async function cropDataUrlPng(dataUrl, sx, sy, sw, sh) {
    const res = await fetch(dataUrl);
    const srcBlob = await res.blob();
    const bitmap = await createImageBitmap(srcBlob);
    const canvas = new OffscreenCanvas(Math.max(1, Math.floor(sw)), Math.max(1, Math.floor(sh)));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const outBlob = await canvas.convertToBlob({ type: 'image/png' });
    const arrayBuffer = await outBlob.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
    return `data:image/png;base64,${base64}`;
}

async function saveImageDataUrl(dataUrl, meta, modeLabel) {
    const platform = sanitizeSegment(meta?.platform || 'Web');
    const folder = sanitizeSegment(meta?.folder || meta?.title || 'Page');
    const dateStr = nowDateStamp();
    const filename = `QuickShot/${platform}/${folder}/${dateStr}${modeLabel ? '_' + modeLabel : ''}.png`;
    await chrome.downloads.download({ url: dataUrl, filename, saveAs: false, conflictAction: 'uniquify' });
    return filename;
}

async function handleCaptureViewport() {
    const tab = await getActiveTab();
    if (!tab) return { ok: false, error: 'No active tab' };
    const meta = await requestMetadata(tab.id);
    const dataUrl = await captureVisibleTab(tab.windowId);
    const filename = await saveImageDataUrl(dataUrl, meta, 'viewport');
    return { ok: true, filename };
}

async function handleCaptureRect(rect, meta, windowId) {
    const dataUrl = await captureVisibleTab(windowId);
    const cropped = await cropDataUrlPng(dataUrl, rect.x, rect.y, rect.width, rect.height);
    const filename = await saveImageDataUrl(cropped, meta, 'selection');
    return { ok: true, filename };
}

async function handleCaptureVideo(tab) {
    const rect = await requestVideoRect(tab.id);
    const meta = await requestMetadata(tab.id);
    if (rect && rect.width > 0 && rect.height > 0) {
        const dataUrl = await captureVisibleTab(tab.windowId);
        const cropped = await cropDataUrlPng(dataUrl, rect.x, rect.y, rect.width, rect.height);
        const filename = await saveImageDataUrl(cropped, meta, 'video');
        return { ok: true, filename };
    }
    const dataUrl = await captureVisibleTab(tab.windowId);
    const filename = await saveImageDataUrl(dataUrl, meta, 'viewport');
    return { ok: true, filename };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        try {
            if (message?.type === MESSAGE.CAPTURE_VIEWPORT) {
                const res = await handleCaptureViewport();
                sendResponse(res);
                return;
            }
            if (message?.type === MESSAGE.REQUEST_SELECT) {
                const tab = await getActiveTab();
                if (!tab) {
                    sendResponse({ ok: false, error: 'No active tab' });
                    return;
                }
                await chrome.tabs.sendMessage(tab.id, { type: MESSAGE.ENTER_SELECT_MODE });
                sendResponse({ ok: true });
                return;
            }
            if (message?.type === MESSAGE.CAPTURE_VIDEO) {
                const tab = await getActiveTab();
                if (!tab) {
                    sendResponse({ ok: false, error: 'No active tab' });
                    return;
                }
                const res = await handleCaptureVideo(tab);
                sendResponse(res);
                return;
            }
            if (message?.type === MESSAGE.CAPTURE_RECT) {
                const tab = await getActiveTab();
                if (!tab) {
                    sendResponse({ ok: false, error: 'No active tab' });
                    return;
                }
                const res = await handleCaptureRect(message.rect, message.meta, tab.windowId);
                sendResponse(res);
                return;
            }
        } catch (err) {
            sendResponse({ ok: false, error: String(err?.message || err) });
        }
    })();
    return true; // keep channel open for async
});

chrome.commands.onCommand.addListener(async (command) => {
    try {
        const tab = await getActiveTab();
        if (!tab) return;
        if (command === 'quickshot_select_element') {
            try { await chrome.tabs.sendMessage(tab.id, { type: MESSAGE.ENTER_SELECT_MODE }); } catch (_) { /* ignore if not available */ }
            return;
        }
        if (command === 'quickshot_capture_viewport') {
            await handleCaptureViewport();
            return;
        }
        if (command === 'quickshot_capture_video') {
            await handleCaptureVideo(tab);
            return;
        }
    } catch (err) {
        console.warn('QuickShot command error:', err);
    }
});


