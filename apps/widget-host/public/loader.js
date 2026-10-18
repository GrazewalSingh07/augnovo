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
  var BAR_W  = 300;   // px — the input-bar launcher at rest (drawn inside the iframe)
  var BAR_H  = 52;
  var PAD    = 24;    // px — transparent room around the bar/panel for glow and shadow

  // Server-confirmed look (arrives via augnovo:config from the iframe)
  var ui = { launcher: 'bubble', glow: true };

  // ── Styles (one <style>, host-page safe: everything prefixed) ───────────────
  // Two launchers:
  //  • bubble — a round button on the host page; the panel springs in above it.
  //  • bar    — nothing on the host page at all. The iframe IS the bar: it
  //    draws the bar, and on open the same element morphs into the chat's
  //    composer while the panel grows out of its rectangle (all inside the
  //    iframe, one React tree). The loader only resizes the transparent frame,
  //    instantly, before the open animation and after the close animation.
  var style = document.createElement('style');
  style.id = '__augnovo_style';
  style.textContent = [
    '#__augnovo_launcher{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-sizing:border-box}',
    '#__augnovo_launcher *{box-sizing:border-box}',
    '@keyframes __aw_orbit{to{transform:translate(-50%,-50%) rotate(360deg)}}',
    '@keyframes __aw_pop{0%{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}',
    '@keyframes __aw_pop_c{0%{opacity:0;transform:translateX(-50%) scale(.92)}to{opacity:1;transform:translateX(-50%)}}',
    '.__aw_aurora{position:absolute;inset:-1px;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .22s ease-out}',
    '.__aw_aurora>span{position:absolute;inset:0;border-radius:inherit;overflow:hidden}',
    '.__aw_aurora i{position:absolute;left:50%;top:50%;width:440%;aspect-ratio:1;transform:translate(-50%,-50%);background:conic-gradient(from 0deg,rgba(var(--aw-g1),0) 0%,rgba(var(--aw-g1),1) 10%,rgba(var(--aw-g2),1) 16.3%,rgba(var(--aw-g3),1) 22.5%,rgba(var(--aw-g1),1) 30%,rgba(var(--aw-g1),0) 45%);animation:__aw_orbit var(--aw-turn,4.2s) linear infinite;animation-play-state:paused;will-change:transform}',
    '.__aw_aurora_wash{-webkit-mask:linear-gradient(#000,transparent var(--aw-depth,16px)),linear-gradient(to top,#000,transparent var(--aw-depth,16px)),linear-gradient(to right,#000,transparent var(--aw-depth,16px)),linear-gradient(to left,#000,transparent var(--aw-depth,16px));mask:linear-gradient(#000,transparent var(--aw-depth,16px)),linear-gradient(to top,#000,transparent var(--aw-depth,16px)),linear-gradient(to right,#000,transparent var(--aw-depth,16px)),linear-gradient(to left,#000,transparent var(--aw-depth,16px))}',
    '.__aw_aurora_wash i{filter:blur(22px);opacity:.5}',
    '.__aw_aurora_rim{padding:1.5px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}',
    '.__aw_glow .__aw_aurora{opacity:1}',
    '.__aw_glow .__aw_aurora i{animation-play-state:running}',
    /* round bubble launcher */
    '#__augnovo_launcher{position:fixed;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;display:none;align-items:center;justify-content:center;z-index:2147483646;box-shadow:0 4px 16px rgba(0,0,0,.25);transition:transform .18s cubic-bezier(.22,1,.36,1),box-shadow .18s;animation:__aw_pop .22s cubic-bezier(.2,.8,.2,1)}',
    '#__augnovo_launcher.__aw_center{animation-name:__aw_pop_c}',
    '#__augnovo_launcher:hover{box-shadow:0 10px 28px rgba(0,0,0,.32)}',
    '#__augnovo_launcher:hover:not(.__aw_center){transform:translateY(-2px) scale(1.04)}',
    '#__augnovo_launcher.__aw_center:hover{transform:translateX(-50%) translateY(-2px) scale(1.04)}',
    '#__augnovo_launcher:active{transform:scale(.96)}',
    '@keyframes __aw_bounce{0%{transform:scale(1)}40%{transform:scale(.9)}70%{transform:scale(1.06)}100%{transform:scale(1)}}',
    '#__augnovo_launcher.__aw_bump{animation:__aw_bounce .4s cubic-bezier(.34,1.56,.64,1)}',
    '#__augnovo_launcher>svg{position:relative}',
    /* chat panel frame (bubble mode: springs in; bar mode: always shown, resized instantly) */
    '@keyframes __aw_panel_in{0%{opacity:0;transform:translateY(22px) scale(.95)}60%{opacity:1;transform:translateY(-6px) scale(1.01)}100%{transform:none}}',
    '#__augnovo_frame{position:fixed;border:0;z-index:2147483647;background:transparent;pointer-events:none;border-radius:16px;overflow:hidden;opacity:0;transform:translateY(14px) scale(.97);transition:transform .22s cubic-bezier(.4,0,1,1),opacity .18s ease-out}',
    '#__augnovo_frame.__aw_open{opacity:1;transform:none;pointer-events:auto;animation:__aw_panel_in .5s cubic-bezier(.22,1,.36,1) both}',
    '#__augnovo_frame.__aw_surface{opacity:1;transform:none;pointer-events:auto;transition:none;animation:none;border-radius:0;overflow:visible}',
    '@media (prefers-reduced-motion:reduce){#__augnovo_launcher,#__augnovo_frame,#__augnovo_frame.__aw_open{animation:none!important;transition:opacity .15s!important}.__aw_aurora i{animation:none!important}}',
  ].join('\n');

  // ── Colour helpers: three glow hues derived from the brand colour ──────────
  function hexToRgb(h) {
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(h || '');
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [99, 102, 241];
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h * 360, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
  }
  function glowVars(hex) {
    var rgb = hexToRgb(hex), hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    var s = Math.max(0.6, hsl[1]), l = Math.min(0.68, Math.max(0.5, hsl[2]));
    var g1 = hslToRgb(hsl[0], s, l), g2 = hslToRgb(hsl[0] + 38, s, l), g3 = hslToRgb(hsl[0] - 48, s, l);
    return '--aw-g1:' + g1.join(' ') + ';--aw-g2:' + g2.join(' ') + ';--aw-g3:' + g3.join(' ') + ';';
  }
  function auroraHtml() {
    return '<span class="__aw_aurora" aria-hidden="true"><span class="__aw_aurora_wash"><i></i></span><span class="__aw_aurora_rim"><i></i></span></span>';
  }

  // Responsive dimensions — clamp to viewport so widget never overflows on mobile
  // Panel size. Corner panels are tall and narrow; a centred panel on a
  // laptop/desktop sits wide and lower, like a command bar that opened.
  var CENTER_W = 720, CENTER_H = 560;
  function calcDimensions() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var centred = isCenter(position) && vw >= 1024;
    return {
      w: Math.min(centred ? CENTER_W : CHAT_W, vw - MARGIN * 2),
      // leave room for the launcher (56px) + gap + margin at the bottom
      h: Math.min(centred ? CENTER_H : CHAT_H, vh - MARGIN - 90),
    };
  }

  function isCenter(pos) { return pos === 'bottom-center'; }
  function isLeftPos(pos) { return /left$/.test(pos); }

  // ── Position helpers ────────────────────────────────────────────────────────
  function applyPosition(el, pos) {
    el.style.top = ''; el.style.bottom = '';
    el.style.left = ''; el.style.right = '';
    var isTop  = pos.indexOf('top') === 0;
    if (isTop)  el.style.top    = MARGIN + 'px';
    else        el.style.bottom = MARGIN + 'px';
    if (isCenter(pos)) el.style.left = '50%';
    else if (isLeftPos(pos)) el.style.left = MARGIN + 'px';
    else el.style.right = MARGIN + 'px';
    el.style.transformOrigin = (isTop ? 'top' : 'bottom') + ' ' + (isCenter(pos) ? 'center' : isLeftPos(pos) ? 'left' : 'right');
  }

  // Bubble mode: the frame is the panel, placed like the button
  function applyPanelGeometry(el) {
    applyPosition(el, position);
    var d = calcDimensions();
    el.style.width  = d.w + 'px';
    el.style.height = d.h + 'px';
    if (isCenter(position)) el.style.left = Math.max(MARGIN, Math.round((window.innerWidth - d.w) / 2)) + 'px';
  }

  // Bar mode: the frame is a transparent surface — bar-sized when closed,
  // panel-sized when open — with PAD of room on every side. Both geometries
  // keep the bar at the same screen spot, so a resize is invisible.
  function applySurfaceGeometry(el, open) {
    var vw = window.innerWidth;
    var d = calcDimensions();
    var w = (open ? d.w : Math.min(BAR_W, vw - MARGIN * 2)) + PAD * 2;
    var h = (open ? d.h : BAR_H) + PAD * 2;
    el.style.top = ''; el.style.right = ''; el.style.left = '';
    el.style.bottom = Math.max(0, MARGIN - PAD) + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    if (isCenter(position)) el.style.left = Math.max(0, Math.round((vw - w) / 2)) + 'px';
    else if (isLeftPos(position)) el.style.left = Math.max(0, MARGIN - PAD) + 'px';
    else el.style.right = Math.max(0, MARGIN - PAD) + 'px';
    el.style.transform = 'none';
  }
  function barSize() { return { w: Math.min(BAR_W, window.innerWidth - MARGIN * 2), h: BAR_H }; }

  // ── Bubble launcher ─────────────────────────────────────────────────────────
  var btn = document.createElement('button');
  btn.id  = '__augnovo_launcher';
  btn.setAttribute('aria-label', 'Open chat');
  btn.style.background = color;
  btn.innerHTML = auroraHtml() + CHAT_ICON;

  function placeLauncher(el, pos) {
    applyPosition(el, pos);
    if (isCenter(pos)) { el.classList.add('__aw_center'); el.style.transform = 'translateX(-50%)'; }
    else { el.classList.remove('__aw_center'); el.style.transform = ''; }
  }

  // ── iframe — the chat panel (bubble mode) or the whole surface (bar mode) ──
  var iframe = document.createElement('iframe');
  iframe.id = '__augnovo_frame';
  // Cache-buster: visitors who loaded the widget before /embed was served
  // as no-cache still hold that old document, and a normal page reload does
  // not replace a cached iframe. The stamp changes each deploy (see
  // deploy.sh), so everyone lands on the current build without clearing
  // anything; it stays constant between deploys so /embed is still cached.
  iframe.src = host + '/embed?v=' + (window.__AUGNOVO_BUILD__ || 'BUILD_STAMP');
  iframe.setAttribute('allow', 'clipboard-write');
  iframe.setAttribute('allowtransparency', 'true');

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
    if (!ready || isOpen) return;
    isOpen = true;
    hideBubble();
    if (ui.launcher === 'bar') {
      // Grow the surface first (invisible: it is transparent), then tell the
      // page to run the morph inside it.
      applySurfaceGeometry(iframe, true);
      iframe.contentWindow.postMessage({ type: 'augnovo:open', pad: PAD, bar: barSize() }, host);
    } else {
      btn.innerHTML = auroraHtml() + CLOSE_ICON;
      btn.classList.remove('__aw_bump'); void btn.offsetWidth; btn.classList.add('__aw_bump');
      iframe.classList.add('__aw_open');
      iframe.contentWindow.postMessage({ type: 'augnovo:open' }, host);
    }
  }

  function closeChat() {
    isOpen = false;
    if (ui.launcher === 'bar') {
      // The page has finished its close animation; shrink the surface.
      applySurfaceGeometry(iframe, false);
    } else {
      iframe.classList.remove('__aw_open');
      btn.innerHTML = auroraHtml() + CHAT_ICON;
    }
  }

  btn.addEventListener('click', function () { if (isOpen) closeChat(); else openChat(); });

  // ── Messages from iframe ───────────────────────────────────────────────────
  window.addEventListener('message', function (e) {
    if (!e.data) return;
    if (e.data.type === 'augnovo:ready') {
      // EmbedPage signals React has mounted and the message listener is live.
      // Resend init — this is the reliable path on Safari.
      ready = true;
      sendInit();
    } else if (e.data.type === 'augnovo:open-request') {
      openChat();
    } else if (e.data.type === 'augnovo:closed') {
      closeChat();
    } else if (e.data.type === 'augnovo:config') {
      position = e.data.position || position;
      if (e.data.color) color = e.data.color;
      if (e.data.launcher) ui.launcher = e.data.launcher;
      if (typeof e.data.glow === 'boolean') ui.glow = e.data.glow;
      // The bar only lives along the bottom edge
      if (ui.launcher === 'bar' && position.indexOf('top') === 0) position = 'bottom-right';

      btn.style.background = color;
      btn.style.cssText += glowVars(color);
      if (ui.glow !== false) btn.classList.add('__aw_glow'); else btn.classList.remove('__aw_glow');
      bubble.style.borderBottom = '2px solid ' + color;

      if (ui.launcher === 'bar') {
        btn.style.display = 'none';
        iframe.classList.add('__aw_surface');
        applySurfaceGeometry(iframe, isOpen);
        iframe.contentWindow.postMessage({ type: 'augnovo:surface', pad: PAD, bar: barSize() }, host);
      } else {
        iframe.classList.remove('__aw_surface');
        applyPanelGeometry(iframe);
        placeLauncher(btn, position);
        btn.style.display = 'flex';
        positionBubble(position);
        // Show bubble immediately with the chat icon, auto-hide after 8s
        showBubble();
        setTimeout(hideBubble, 8000);
      }
    }
  });

  // ── Welcome bubble (bubble mode only) ────────────────────────────────────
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
    if (ui.launcher === 'bar') return;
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
    var isTop  = pos.indexOf('top') === 0;
    bubble.style.top = ''; bubble.style.bottom = '';
    bubble.style.left = ''; bubble.style.right = ''; bubble.style.marginLeft = '';
    if (isTop)  bubble.style.top    = (MARGIN + 56 + 10) + 'px';
    else        bubble.style.bottom = (MARGIN + 56 + 10) + 'px';
    if (isCenter(pos)) { bubble.style.left = '50%'; bubble.style.marginLeft = '-120px'; }
    else if (isLeftPos(pos)) bubble.style.left = MARGIN + 'px';
    else bubble.style.right = MARGIN + 'px';
  }

  function mount() {
    document.head.appendChild(style);
    document.body.appendChild(iframe);
    document.body.appendChild(btn);
    document.body.appendChild(bubble);
    applyPanelGeometry(iframe);
  }
  if (document.body) { mount(); }
  else { document.addEventListener('DOMContentLoaded', mount); }

  // Recalculate frame size on resize / orientation change
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (ui.launcher === 'bar') applySurfaceGeometry(iframe, isOpen);
      else applyPanelGeometry(iframe);
    }, 100);
  });
})();
