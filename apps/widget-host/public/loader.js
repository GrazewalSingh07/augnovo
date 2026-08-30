(function () {
  var script = document.currentScript;
  if (!script) return;

  var key = script.getAttribute('data-key');
  if (!key) { console.error('[Augnovo] data-key is required'); return; }

  var position  = script.getAttribute('data-position') || 'bottom-right';
  var color     = script.getAttribute('data-color') || '#6366f1';
  var host      = script.src.replace(/\/loader\.js.*$/, '');
  var parentOrigin = window.location.origin;

  // ── Phase 1: render a lightweight static launcher button ──────────────────
  // No iframe, no network request — just an inline button with an SVG icon.
  var posMap = {
    'bottom-right': 'bottom:24px;right:24px',
    'bottom-left':  'bottom:24px;left:24px',
    'top-right':    'top:24px;right:24px',
    'top-left':     'top:24px;left:24px',
  };
  var posStyle = posMap[position] || posMap['bottom-right'];

  var btn = document.createElement('button');
  btn.id = '__augnovo_launcher';
  btn.setAttribute('aria-label', 'Open chat');
  btn.style.cssText = [
    'position:fixed', posStyle,
    'width:56px', 'height:56px', 'border-radius:50%',
    'background:' + color,
    'border:none', 'cursor:pointer',
    'box-shadow:0 4px 16px rgba(0,0,0,0.25)',
    'display:flex', 'align-items:center', 'justify-content:center',
    'z-index:2147483646', 'transition:transform 0.15s ease',
  ].join(';');

  btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  btn.onmouseenter = function () { btn.style.transform = 'scale(1.08)'; };
  btn.onmouseleave = function () { btn.style.transform = 'scale(1)'; };

  // ── Phase 2: inject the real iframe only when the user clicks ─────────────
  var loaded = false;
  btn.addEventListener('click', function () {
    if (loaded) return;
    loaded = true;

    // Hide the static launcher — the iframe has its own button
    btn.style.display = 'none';

    var iframe = document.createElement('iframe');
    iframe.src = host + '/embed';
    iframe.style.cssText = [
      'position:fixed', 'top:0', 'left:0',
      'width:100%', 'height:100%',
      'border:none', 'z-index:2147483647',
      'background:transparent', 'pointer-events:none',
    ].join(';');
    iframe.setAttribute('allow', 'clipboard-write');
    document.body.appendChild(iframe);

    iframe.onload = function () {
      var win = iframe.contentWindow;
      // Init the bot
      win.postMessage({ type: 'augnovo:init', key: key, origin: parentOrigin, position: position }, host);
      // Auto-open since the user already clicked
      win.postMessage({ type: 'augnovo:open' }, host);
      iframe.style.pointerEvents = 'auto';
    };
  });

  if (document.body) {
    document.body.appendChild(btn);
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.appendChild(btn);
    });
  }
})();
