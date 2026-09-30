(function () {
  // document.currentScript is null when loaded with defer/async (e.g. WordPress wp_enqueue_script).
  // Fall back to finding the script tag by id or by src ending in loader.js.
  var script = document.currentScript
    || document.getElementById('augnovo-loader')
    || document.querySelector('script[src*="loader.js"][data-key]');
  if (!script) return;

  // Guard against running twice if both wp_enqueue and wp_footer methods are used
  if (script.getAttribute('data-augnovo-loaded')) return;
  script.setAttribute('data-augnovo-loaded', '1');

  var key      = script.getAttribute('data-key');
  if (!key) { console.error('[Augnovo] data-key is required'); return; }

  var position = script.getAttribute('data-position') || 'bottom-right';
  var color    = script.getAttribute('data-color')    || '#6366f1';
  var host     = script.src.replace(/\/loader\.js.*$/, '');
  var parentOrigin = window.location.origin;

  var CHAT_ICON  = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var CLOSE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  var welcomeMessage = script.getAttribute('data-message') || 'Hi! How can I help you today?';

  var CHAT_W = 390;   // px — max chat panel width
  var CHAT_H = 620;   // px — max chat panel height
  var MARGIN = 24;    // px — distance from screen edge

  // Responsive dimensions — clamp to viewport so widget never overflows on mobile
  function calcDimensions() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    return {
      w: Math.min(CHAT_W, vw - MARGIN * 2),
      // leave room for the launcher button (56px) + gap + margin at the bottom
      h: Math.min(CHAT_H, vh - MARGIN - 90),
    };
  }

  function applySize(el) {
    var d = calcDimensions();
    el.style.width  = d.w + 'px';
    el.style.height = d.h + 'px';
  }

  // ── Position helpers ────────────────────────────────────────────────────────
  function applyPosition(el, pos) {
    el.style.top = ''; el.style.bottom = '';
    el.style.left = ''; el.style.right = '';
    var isTop  = pos.startsWith('top');
    var isLeft = pos.endsWith('left');
    if (isTop)  el.style.top    = MARGIN + 'px';
    else        el.style.bottom = MARGIN + 'px';
    if (isLeft) el.style.left   = MARGIN + 'px';
    else        el.style.right  = MARGIN + 'px';
    // Scale origin matches the button corner so the panel grows from the button
    el.style.transformOrigin = (isTop ? 'top' : 'bottom') + ' ' + (isLeft ? 'left' : 'right');
  }

  // ── Launcher button ────────────────────────────────────────────────────────
  var btn = document.createElement('button');
  btn.id  = '__augnovo_launcher';
  btn.setAttribute('aria-label', 'Open chat');
  btn.style.cssText = [
    'position:fixed',
    'bottom:' + MARGIN + 'px', 'right:' + MARGIN + 'px',
    'width:56px', 'height:56px', 'border-radius:50%',
    'background:' + color,
    'border:none', 'cursor:pointer',
    'box-shadow:0 4px 16px rgba(0,0,0,0.25)',
    'display:none',   /* hidden until server confirms position + color */
    'align-items:center', 'justify-content:center',
    'z-index:2147483646', 'transition:transform 0.15s ease',
  ].join(';');
  btn.innerHTML = CHAT_ICON;
  btn.onmouseenter = function () { btn.style.transform = 'scale(1.08)'; };
  btn.onmouseleave = function () { btn.style.transform = 'scale(1)'; };

  // ── iframe — fixed size, hidden via scale(0) so transitions are GPU-smooth ──
  // Only covers the chat panel corner → parent page stays fully interactive.
  var iframe = document.createElement('iframe');
  // Cache-buster: visitors who loaded the widget before /embed was served
  // as no-cache still hold that old document, and a normal page reload does
  // not replace a cached iframe. The stamp changes each deploy (see
  // deploy.sh), so everyone lands on the current build without clearing
  // anything; it stays constant between deploys so /embed is still cached.
  iframe.src = host + '/embed?v=' + (window.__AUGNOVO_BUILD__ || 'BUILD_STAMP');
  var _initDim = calcDimensions();
  iframe.style.cssText = [
    'position:fixed',
    'bottom:' + MARGIN + 'px', 'right:' + MARGIN + 'px',
    'width:' + _initDim.w + 'px', 'height:' + _initDim.h + 'px',
    'border:none', 'z-index:2147483647',
    'background:transparent', 'pointer-events:none',
    'border-radius:16px', 'overflow:hidden',
    'transform:scale(0)', 'opacity:0',
    'transform-origin:bottom right',
    'transition:transform 0.2s ease-out, opacity 0.2s ease-out',
  ].join(';');
  iframe.setAttribute('allow', 'clipboard-write');

  var isOpen = false;
  var ready  = false;

  function sendInit() {
    var navEntry = performance.getEntriesByType('navigation')[0];
    var isRefresh = navEntry && navEntry.type === 'reload';
    iframe.contentWindow.postMessage(
      { type: 'augnovo:init', key: key, origin: parentOrigin, position: position, isRefresh: isRefresh },
      host
    );
  }

  // onload fires when the HTML shell parses, but React may not have mounted yet
  // (consistently on Safari). We send optimistically here, but the real trigger
  // is augnovo:ready below which fires after React's useEffect runs.
  iframe.onload = function () {
    ready = true;
    sendInit();
  };

  // ── Open / close ───────────────────────────────────────────────────────────
  function openChat() {
    if (!ready) return;
    isOpen = true;
    hideBubble();
    btn.innerHTML = CLOSE_ICON;
    iframe.style.transform = 'scale(1)';
    iframe.style.opacity = '1';
    iframe.style.pointerEvents = 'auto';
    iframe.contentWindow.postMessage({ type: 'augnovo:open' }, host);
  }

  function closeChat() {
    isOpen = false;
    btn.innerHTML = CHAT_ICON;
    iframe.style.transform = 'scale(0)';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
  }

  btn.addEventListener('click', function () {
    if (isOpen) closeChat(); else openChat();
  });

  // ── Messages from iframe ───────────────────────────────────────────────────
  window.addEventListener('message', function (e) {
    if (!e.data) return;
    if (e.data.type === 'augnovo:ready') {
      // EmbedPage signals React has mounted and the message listener is live.
      // Resend init — this is the reliable path on Safari.
      ready = true;
      sendInit();
    } else if (e.data.type === 'augnovo:closed') {
      closeChat();
    } else if (e.data.type === 'augnovo:config') {
      position = e.data.position || position;
      if (e.data.color) {
        btn.style.background = e.data.color;
        bubble.style.borderBottom = '2px solid ' + e.data.color;
      }
      applyPosition(btn, position);
      applyPosition(iframe, position);
      applySize(iframe);
      positionBubble(position);
      btn.style.display = 'flex';
      // Show bubble immediately with the chat icon, auto-hide after 8s
      showBubble();
      setTimeout(hideBubble, 8000);
    }
  });

  // ── Welcome bubble ────────────────────────────────────────────────────────
  var bubble = document.createElement('div');
  bubble.id = '__augnovo_bubble';
  bubble.style.cssText = [
    'position:fixed',
    'z-index:2147483646',
    'max-width:240px',
    'background:#1e1e2e',
    'color:#fff',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:13px',
    'line-height:1.4',
    'padding:10px 14px',
    'border-radius:16px 16px 4px 16px',
    'box-shadow:0 4px 20px rgba(0,0,0,0.3)',
    'cursor:pointer',
    'opacity:0',
    'transform:translateY(8px) scale(0.95)',
    'transition:opacity 0.3s ease, transform 0.3s ease',
    'pointer-events:none',
    'display:flex',
    'align-items:flex-start',
    'gap:8px',
  ].join(';');

  var bubbleText = document.createElement('span');
  bubbleText.textContent = welcomeMessage;
  bubbleText.style.cssText = 'flex:1;min-width:0;';
  bubble.appendChild(bubbleText);

  // small close × inside bubble — flex-shrink:0 keeps it on the same line always
  var bubbleClose = document.createElement('span');
  bubbleClose.textContent = '×';
  bubbleClose.style.cssText = 'flex-shrink:0;opacity:0.5;font-size:15px;line-height:1.4;';
  bubble.appendChild(bubbleClose);

  function showBubble() {
    bubble.style.pointerEvents = 'auto';
    bubble.style.opacity = '1';
    bubble.style.transform = 'translateY(0) scale(1)';
  }
  function hideBubble() {
    bubble.style.opacity = '0';
    bubble.style.transform = 'translateY(8px) scale(0.95)';
    bubble.style.pointerEvents = 'none';
  }

  bubble.addEventListener('click', function () { hideBubble(); openChat(); });
  bubbleClose.addEventListener('click', function (e) { e.stopPropagation(); hideBubble(); });

  function positionBubble(pos) {
    var isTop  = pos.startsWith('top');
    var isLeft = pos.endsWith('left');
    bubble.style.top = ''; bubble.style.bottom = '';
    bubble.style.left = ''; bubble.style.right = '';
    if (isTop)  bubble.style.top    = (MARGIN + 56 + 10) + 'px';
    else        bubble.style.bottom = (MARGIN + 56 + 10) + 'px';
    if (isLeft) bubble.style.left   = MARGIN + 'px';
    else        bubble.style.right  = MARGIN + 'px';
  }

  function mount() {
    document.body.appendChild(iframe);
    document.body.appendChild(btn);
    document.body.appendChild(bubble);
    applyPosition(iframe, position);
    applySize(iframe);
  }
  if (document.body) { mount(); }
  else { document.addEventListener('DOMContentLoaded', mount); }

  // Recalculate iframe size on resize / orientation change
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { applySize(iframe); }, 100);
  });
})();
