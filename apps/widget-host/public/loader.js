(function () {
  var script = document.currentScript;
  if (!script) return;

  var key      = script.getAttribute('data-key');
  if (!key) { console.error('[Augnovo] data-key is required'); return; }

  var position = script.getAttribute('data-position') || 'bottom-right';
  var color    = script.getAttribute('data-color')    || '#6366f1';
  var host     = script.src.replace(/\/loader\.js.*$/, '');
  var parentOrigin = window.location.origin;

  var posMap = {
    'bottom-right': 'bottom:24px;right:24px',
    'bottom-left':  'bottom:24px;left:24px',
    'top-right':    'top:24px;right:24px',
    'top-left':     'top:24px;left:24px',
  };
  var posStyle = posMap[position] || posMap['bottom-right'];

  // ── Launcher button ────────────────────────────────────────────────────────
  var CHAT_ICON  = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var CLOSE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';

  var btn = document.createElement('button');
  btn.id  = '__augnovo_launcher';
  btn.setAttribute('aria-label', 'Open chat');
  btn.style.cssText = [
    'position:fixed', posStyle,
    'width:56px', 'height:56px', 'border-radius:50%',
    'background:' + color,
    'border:none', 'cursor:pointer',
    'box-shadow:0 4px 16px rgba(0,0,0,0.25)',
    'display:none', /* hidden until server confirms position */
    'align-items:center', 'justify-content:center',
    'z-index:2147483646', 'transition:transform 0.15s ease',
  ].join(';');
  btn.innerHTML = CHAT_ICON;
  btn.onmouseenter = function () { btn.style.transform = 'scale(1.08)'; };
  btn.onmouseleave = function () { btn.style.transform = 'scale(1)'; };

  // ── iframe — loaded immediately so first open is instant ──────────────────
  var iframe = document.createElement('iframe');
  iframe.src = host + '/embed';
  iframe.style.cssText = [
    'position:fixed', 'top:0', 'left:0',
    'width:100%', 'height:100%',
    'border:none', 'z-index:2147483647',
    'background:transparent', 'pointer-events:none',
  ].join(';');
  iframe.setAttribute('allow', 'clipboard-write');

  var isOpen  = false;
  var ready   = false;

  iframe.onload = function () {
    ready = true;
    iframe.contentWindow.postMessage(
      { type: 'augnovo:init', key: key, origin: parentOrigin, position: position },
      host
    );
  };

  // ── Button click — toggle open/close ──────────────────────────────────────
  btn.addEventListener('click', function () {
    if (!ready) return;
    isOpen = !isOpen;
    iframe.contentWindow.postMessage({ type: isOpen ? 'augnovo:open' : 'augnovo:close' }, host);
    iframe.style.pointerEvents = isOpen ? 'auto' : 'none';
    btn.innerHTML = isOpen ? CLOSE_ICON : CHAT_ICON;
  });

  // ── Sync button state + position from iframe messages ────────────────────
  window.addEventListener('message', function (e) {
    if (!e.data) return;
    if (e.data.type === 'augnovo:closed') {
      isOpen = false;
      iframe.style.pointerEvents = 'none';
      btn.innerHTML = CHAT_ICON;
    } else if (e.data.type === 'augnovo:config') {
      // Apply server-saved position
      var p = e.data.position || 'bottom-right';
      btn.style.top = ''; btn.style.bottom = '';
      btn.style.left = ''; btn.style.right = '';
      if (p === 'bottom-right') { btn.style.bottom = '24px'; btn.style.right = '24px'; }
      if (p === 'bottom-left')  { btn.style.bottom = '24px'; btn.style.left  = '24px'; }
      if (p === 'top-right')    { btn.style.top    = '24px'; btn.style.right = '24px'; }
      if (p === 'top-left')     { btn.style.top    = '24px'; btn.style.left  = '24px'; }
      // Apply server-saved color
      if (e.data.color) btn.style.background = e.data.color;
      btn.style.display = 'flex';
    }
  });

  function mount() {
    document.body.appendChild(iframe);
    document.body.appendChild(btn);
  }

  if (document.body) { mount(); }
  else { document.addEventListener('DOMContentLoaded', mount); }
})();
