const MESSAGE = {
    ENTER_SELECT_MODE: 'QUICKSHOT_ENTER_SELECT_MODE',
    GET_METADATA: 'QUICKSHOT_GET_METADATA',
    GET_VIDEO_RECT: 'QUICKSHOT_GET_VIDEO_RECT',
    CAPTURE_RECT: 'QUICKSHOT_CAPTURE_RECT'
};

function sanitizeSegment(input) {
    if (!input || typeof input !== 'string') return 'untitled';
    let s = input.normalize ? input.normalize('NFKD') : input;
    try { s = s.replace(/\p{Diacritic}/gu, ''); } catch (_) {}
    s = s.replace(/[\\/:*?"<>|\x00-\x1F]/g, ' ');
    try { s = s.replace(/[\p{Extended_Pictographic}\p{So}]/gu, ' '); } catch (_) {}
    s = s.replace(/[^A-Za-z0-9 _.-]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/[ .]+$/g, '');
    if (!s) s = 'untitled';
    return s.slice(0, 80);
}

function extractMetadata() {
    const hostname = location.hostname || '';
    const lowerHost = hostname.toLowerCase();
    const dTitle = document.title || 'Page';

    if (lowerHost.includes('youtube.com') || lowerHost.includes('youtu.be')) {
        const h1 = document.querySelector('h1.ytd-watch-metadata') || document.querySelector('#title h1');
        const title = (h1?.textContent || dTitle.replace(/\s*-\s*YouTube\s*$/i, '')).trim();
        return { platform: 'YouTube', folder: sanitizeSegment(title), title: sanitizeSegment(title) };
    }

    if (lowerHost.includes('linkedin.com')) {
        const authorEl = document.querySelector('.update-components-actor__name') ||
            document.querySelector('[data-view-name="actor-view"] a') ||
            document.querySelector('a[href*="/in/"][data-field]');
        const headingEl = document.querySelector('.feed-shared-update-v2__description') ||
            document.querySelector('[data-test-id="post-content"]') ||
            document.querySelector('article h1, article h2');
        const author = authorEl?.textContent?.trim();
        const heading = headingEl?.textContent?.trim() || dTitle;
        const folder = [author, heading].filter(Boolean).join(' - ').slice(0, 120);
        return { platform: 'LinkedIn', folder: sanitizeSegment(folder || dTitle), title: sanitizeSegment(heading) };
    }

    return { platform: 'Web', folder: sanitizeSegment(dTitle), title: sanitizeSegment(dTitle) };
}

function createOverlay() {
    const style = document.createElement('style');
    style.textContent = `
      .quickshot-overlay { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; }
      .quickshot-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.08); pointer-events: none; }
      .quickshot-highlight { position: fixed; border: 2px solid #3b82f6; box-shadow: 0 0 0 200vmax rgba(59,130,246,0.15); pointer-events: none; }
      .quickshot-tip { position: fixed; background: #111827; color: #fff; font: 12px system-ui, -apple-system; padding: 6px 8px; border-radius: 6px; z-index: 2147483647; pointer-events: none; }
    `;
    document.documentElement.appendChild(style);

    const mask = document.createElement('div');
    mask.className = 'quickshot-mask';

    const highlight = document.createElement('div');
    highlight.className = 'quickshot-highlight';

    const overlay = document.createElement('div');
    overlay.className = 'quickshot-overlay';
    overlay.appendChild(mask);
    overlay.appendChild(highlight);

    const tip = document.createElement('div');
    tip.className = 'quickshot-tip';
    tip.textContent = 'Hover to highlight, click to capture, Esc to cancel';
    overlay.appendChild(tip);

    return { style, overlay, highlight, tip };
}

function getElementRect(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function toDevicePixelRect(rect) {
    const dpr = window.devicePixelRatio || 1;
    return {
        x: Math.round(rect.left * dpr),
        y: Math.round(rect.top * dpr),
        width: Math.round(rect.width * dpr),
        height: Math.round(rect.height * dpr)
    };
}

let selecting = false;
let overlayParts = null;

function startSelectMode() {
    if (selecting) return;
    selecting = true;

    overlayParts = createOverlay();
    document.documentElement.appendChild(overlayParts.overlay);

    function updateTipPosition(evt) {
        const margin = 12;
        const x = Math.min(window.innerWidth - 200, Math.max(8, evt.clientX + margin));
        const y = Math.min(window.innerHeight - 40, Math.max(8, evt.clientY + margin));
        overlayParts.tip.style.left = `${x}px`;
        overlayParts.tip.style.top = `${y}px`;
    }

    function moveHandler(evt) {
        const target = document.elementFromPoint(evt.clientX, evt.clientY);
        if (!target || overlayParts.overlay.contains(target)) {
            updateTipPosition(evt);
            return;
        }
        const rect = getElementRect(target);
        overlayParts.highlight.style.left = `${rect.left}px`;
        overlayParts.highlight.style.top = `${rect.top}px`;
        overlayParts.highlight.style.width = `${rect.width}px`;
        overlayParts.highlight.style.height = `${rect.height}px`;
        updateTipPosition(evt);
    }

    function cleanup() {
        selecting = false;
        document.removeEventListener('mousemove', moveHandler, true);
        document.removeEventListener('click', clickHandler, true);
        document.removeEventListener('keydown', keyHandler, true);
        overlayParts?.overlay.remove();
        overlayParts?.style.remove();
        overlayParts = null;
    }

    async function clickHandler(evt) {
        evt.preventDefault();
        evt.stopPropagation();
        const target = document.elementFromPoint(evt.clientX, evt.clientY);
        if (!target || (overlayParts && overlayParts.overlay.contains(target))) {
            cleanup();
            return;
        }
        const rectCss = getElementRect(target);
        const rect = toDevicePixelRect(rectCss);
        const meta = extractMetadata();
        chrome.runtime.sendMessage({ type: MESSAGE.CAPTURE_RECT, rect, meta });
        cleanup();
    }

    function keyHandler(evt) {
        if (evt.key === 'Escape') {
            evt.preventDefault();
            evt.stopPropagation();
            cleanup();
        }
    }

    document.addEventListener('mousemove', moveHandler, true);
    document.addEventListener('click', clickHandler, true);
    document.addEventListener('keydown', keyHandler, true);
}

function getLargestPlayingVideoRect() {
    const videos = Array.from(document.querySelectorAll('video'));
    let best = null;
    let bestArea = 0;
    for (const v of videos) {
        const isVisible = v.offsetParent !== null || v.getClientRects().length > 0;
        const area = v.clientWidth * v.clientHeight;
        const playing = !v.paused && !v.ended && v.readyState >= 2;
        if (isVisible && area > bestArea && (playing || videos.length === 1)) {
            best = v;
            bestArea = area;
        }
    }
    if (!best) return null;
    const r = best.getBoundingClientRect();
    return toDevicePixelRect({ left: r.left, top: r.top, width: r.width, height: r.height });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === MESSAGE.ENTER_SELECT_MODE) {
        startSelectMode();
        sendResponse({ ok: true });
        return;
    }
    if (message?.type === MESSAGE.GET_METADATA) {
        const meta = extractMetadata();
        sendResponse(meta);
        return;
    }
    if (message?.type === MESSAGE.GET_VIDEO_RECT) {
        const rect = getLargestPlayingVideoRect();
        sendResponse(rect);
        return;
    }
});


