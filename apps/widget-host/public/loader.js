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
  var iframe = null;

  function openChat() {
    btn.style.display = 'none';
    if (iframe) {
      // iframe already exists — just re-open the chat inside it
      iframe.style.pointerEvents = 'auto';
      iframe.contentWindow.postMessage({ type: 'augnovo:open' }, host);
      return;
    }
    iframe = document.createElement('iframe');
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
      win.postMessage({ type: 'augnovo:init', key: key, origin: parentOrigin, position: position }, host);
      win.postMessage({ type: 'augnovo:open' }, host);
      iframe.style.pointerEvents = 'auto';
    };
  }

  // Toggle pointer-events and restore the static launcher based on chat state.
  window.addEventListener('message', function (e) {
    if (!iframe) return;
    if (e.data && e.data.type === 'augnovo:opened') {
      iframe.style.pointerEvents = 'auto';
      btn.style.display = 'none';
    } else if (e.data && e.data.type === 'augnovo:closed') {
      iframe.style.pointerEvents = 'none';
      btn.style.display = 'flex';
    }
  });

  btn.addEventListener('click', openChat);

  if (document.body) {
    document.body.appendChild(btn);
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.appendChild(btn);
    });
  }
})();
