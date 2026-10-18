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
  var SEND_ICON  = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var welcomeMessage = script.getAttribute('data-message') || 'Hi! How can I help you today?';

  var CHAT_W = 390;   // px — max chat panel width
  var CHAT_H = 620;   // px — max chat panel height
  var MARGIN = 24;    // px — distance from screen edge
  var BAR_W  = 300;   // px — the input-bar launcher at rest
  var BAR_H  = 52;

  var reducedMotion = false;
  try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  // Server-confirmed look (arrives via augnovo:config from the iframe)
  var ui = { launcher: 'bubble', prompts: [], glow: true, botName: '', avatarUrl: '', textColor: '#ffffff', backgroundColor: '#1a1a2e' };

  // ── Styles (one <style>, host-page safe: everything prefixed) ───────────────
  // The animation vocabulary: an "aurora" — a conic gradient spun behind a
  // mask so only a soft wash and a 1.5px rim show; a bar that grows from
  // 300px to the panel width on cubic-bezier(.22,.61,.36,1); the panel that
  // rises on cubic-bezier(.16,1,.3,1). No library, just CSS.
  var style = document.createElement('style');
  style.id = '__augnovo_style';
  style.textContent = [
    '#__augnovo_launcher,#__augnovo_bar{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-sizing:border-box}',
    '#__augnovo_launcher *,#__augnovo_bar *{box-sizing:border-box}',
    '@keyframes __aw_orbit{to{transform:translate(-50%,-50%) rotate(360deg)}}',
    '@keyframes __aw_pop{0%{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}',
    '@keyframes __aw_pop_c{0%{opacity:0;transform:translateX(-50%) scale(.92)}to{opacity:1;transform:translateX(-50%)}}',
    '@keyframes __aw_caret{0%,45%{opacity:1}50%,100%{opacity:0}}',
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
    '#__augnovo_launcher:hover{transform:translateY(-2px) scale(1.04);box-shadow:0 10px 28px rgba(0,0,0,.32)}',
    '#__augnovo_launcher:active{transform:scale(.96)}',
    '@keyframes __aw_bounce{0%{transform:scale(1)}40%{transform:scale(.9)}70%{transform:scale(1.06)}100%{transform:scale(1)}}',
    '#__augnovo_launcher.__aw_bump{animation:__aw_bounce .4s cubic-bezier(.34,1.56,.64,1)}',
    '#__augnovo_launcher>svg{position:relative}',
    /* input-bar launcher */
    '#__augnovo_bar{position:fixed;display:none;align-items:center;gap:10px;height:' + BAR_H + 'px;width:' + BAR_W + 'px;max-width:calc(100vw - 32px);padding:6px 6px 6px 8px;border:0;border-radius:' + (BAR_H / 2) + 'px;cursor:text;z-index:2147483646;color:#fff;background:rgba(20,21,27,.82);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),0 12px 32px rgba(0,0,0,.35);transition:width .42s cubic-bezier(.34,1.3,.5,1),height .42s cubic-bezier(.34,1.3,.5,1),transform .18s cubic-bezier(.22,1,.36,1),box-shadow .2s cubic-bezier(.25,1,.5,1),opacity .18s ease-out;animation:__aw_pop .22s cubic-bezier(.25,1,.5,1)}',
    '#__augnovo_bar.__aw_center{animation-name:__aw_pop_c}',
    '#__augnovo_bar:hover{box-shadow:inset 0 0 0 1px rgba(255,255,255,.22),0 16px 40px rgba(0,0,0,.4)}',
    '#__augnovo_bar:hover:not(.__aw_center){transform:translateY(-2px)}',
    '#__augnovo_bar.__aw_center:hover{transform:translateX(-50%) translateY(-2px)}',
    '#__augnovo_bar:focus-visible{outline:3px solid rgba(255,255,255,.35);outline-offset:3px}',
    '#__augnovo_bar.__aw_expand{height:56px}',
    '#__augnovo_bar.__aw_hidden{opacity:0;pointer-events:none}',
    '.__aw_bar_icon{position:relative;flex:none;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;overflow:hidden}',
    '.__aw_bar_icon img{width:100%;height:100%;object-fit:cover}',
    '.__aw_bar_ghost{position:relative;flex:1;min-width:0;font-size:15px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:clip;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);opacity:.92}',
    '.__aw_bar_caret{display:inline-block;width:1.5px;height:1.05em;margin-left:1px;vertical-align:-2px;background:currentColor;animation:__aw_caret 1s steps(1) infinite}',
    '.__aw_bar_send{position:relative;flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;transition:transform .14s cubic-bezier(.25,1,.5,1)}',
    '#__augnovo_bar:hover .__aw_bar_send{transform:scale(1.04)}',
    /* chat panel */
    '@keyframes __aw_panel_in{0%{opacity:0;transform:translateY(22px) scale(.95)}55%{opacity:1;transform:translateY(-7px) scale(1.012)}78%{transform:translateY(3px) scale(.997)}100%{transform:none}}',
    '@keyframes __aw_panel_in_c{0%{opacity:0;transform:translateX(-50%) translateY(22px) scale(.95)}55%{opacity:1;transform:translateX(-50%) translateY(-7px) scale(1.012)}78%{transform:translateX(-50%) translateY(3px) scale(.997)}100%{transform:translateX(-50%)}}',
    '#__augnovo_frame{position:fixed;border:0;z-index:2147483647;background:transparent;pointer-events:none;border-radius:16px;overflow:hidden;opacity:0;transform:translateY(14px) scale(.97);transition:transform .22s cubic-bezier(.4,0,1,1),opacity .18s ease-out}',
    '#__augnovo_frame.__aw_open{opacity:1;transform:none;pointer-events:auto;animation:__aw_panel_in .56s cubic-bezier(.2,.9,.3,1) both}',
    '@media (prefers-reduced-motion:reduce){#__augnovo_launcher,#__augnovo_bar,#__augnovo_frame,#__augnovo_frame.__aw_open{animation:none!important;transition:opacity .15s!important}.__aw_aurora i{animation:none!important}.__aw_bar_caret{animation:none}}',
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
  function calcDimensions() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    return {
      w: Math.min(CHAT_W, vw - MARGIN * 2),
      // leave room for the launcher (56px) + gap + margin at the bottom
      h: Math.min(CHAT_H, vh - MARGIN - 90),
    };
  }

  function isCenter(pos) { return pos === 'bottom-center'; }

  function applySize(el) {
    var d = calcDimensions();
    el.style.width  = d.w + 'px';
    el.style.height = d.h + 'px';
    if (isCenter(position)) el.style.left = Math.max(MARGIN, Math.round((window.innerWidth - d.w) / 2)) + 'px';
  }

  // ── Position helpers ────────────────────────────────────────────────────────
  function applyPosition(el, pos) {
    el.style.top = ''; el.style.bottom = '';
    el.style.left = ''; el.style.right = '';
    var isTop  = pos.indexOf('top') === 0;
    var isLeft = /left$/.test(pos);
    if (isTop)  el.style.top    = MARGIN + 'px';
    else        el.style.bottom = MARGIN + 'px';
    if (isCenter(pos)) {
      // centred: left set from the measured width (iframe) or via translate (bar/bubble)
      el.style.left = '50%';
    } else if (isLeft) el.style.left = MARGIN + 'px';
    else el.style.right = MARGIN + 'px';
    el.style.transformOrigin = (isTop ? 'top' : 'bottom') + ' ' + (isCenter(pos) ? 'center' : isLeft ? 'left' : 'right');
  }

  // ── Launchers ───────────────────────────────────────────────────────────────
  var btn = document.createElement('button');
  btn.id  = '__augnovo_launcher';
  btn.setAttribute('aria-label', 'Open chat');
  btn.style.background = color;
  btn.innerHTML = auroraHtml() + CHAT_ICON;

  var bar = document.createElement('div');
  bar.id = '__augnovo_bar';
  bar.setAttribute('role', 'button');
  bar.setAttribute('tabindex', '0');
  bar.setAttribute('aria-label', 'Open chat');
  bar.innerHTML = auroraHtml()
    + '<span class="__aw_bar_icon"></span>'
    + '<span class="__aw_bar_ghost"><span class="__aw_bar_text"></span><span class="__aw_bar_caret"></span></span>'
    + '<span class="__aw_bar_send">' + SEND_ICON + '</span>';
  var barIcon = bar.querySelector('.__aw_bar_icon');
  var barText = bar.querySelector('.__aw_bar_text');
  var barSend = bar.querySelector('.__aw_bar_send');

  function placeLauncher(el, pos) {
    applyPosition(el, pos);
    if (isCenter(pos)) {
      el.classList.add('__aw_center');
      el.style.transform = 'translateX(-50%)';
    } else {
      el.classList.remove('__aw_center');
      el.style.transform = '';
    }
  }

  // Typewriter: type, hold, delete, next — the way a person would.
  var typer = { timer: null, phrase: 0, pos: 0, deleting: false };
  function prompts() {
    var list = (ui.prompts || []).filter(function (p) { return p && String(p).trim(); });
    return list.length ? list : [welcomeMessage];
  }
  function typeTick() {
    var list = prompts();
    var full = String(list[typer.phrase % list.length]);
    if (!typer.deleting) {
      typer.pos++;
      barText.textContent = full.slice(0, typer.pos);
      if (typer.pos >= full.length) {
        if (list.length === 1) { typer.timer = null; return; } // one line: leave it
        typer.deleting = true;
        typer.timer = setTimeout(typeTick, 1700);
        return;
      }
      typer.timer = setTimeout(typeTick, 34 + Math.random() * 28);
    } else {
      typer.pos--;
      barText.textContent = full.slice(0, typer.pos);
      if (typer.pos <= 0) {
        typer.deleting = false;
        typer.phrase++;
        typer.timer = setTimeout(typeTick, 380);
        return;
      }
      typer.timer = setTimeout(typeTick, 16);
    }
  }
  function startTyping() {
    stopTyping();
    typer.phrase = 0; typer.pos = 0; typer.deleting = false;
    if (reducedMotion) { barText.textContent = prompts()[0]; return; }
    barText.textContent = '';
    typer.timer = setTimeout(typeTick, 500);
  }
  function stopTyping() { if (typer.timer) { clearTimeout(typer.timer); typer.timer = null; } }

  function renderBarLook() {
    var vars = glowVars(color);
    bar.style.cssText += vars;
    btn.style.cssText += vars;
    bar.style.background = ui.backgroundColor ? hexToRgba(ui.backgroundColor, 0.84) : 'rgba(20,21,27,.84)';
    bar.style.color = ui.textColor || '#fff';
    barSend.style.background = color;
    if (ui.avatarUrl) {
      barIcon.innerHTML = '<img src="' + String(ui.avatarUrl).replace(/"/g, '&quot;') + '" alt="">';
      barIcon.style.background = 'transparent';
    } else {
      barIcon.innerHTML = CHAT_ICON;
      barIcon.style.background = color;
    }
    if (ui.glow !== false) { bar.classList.add('__aw_glow'); btn.classList.add('__aw_glow'); }
    else { bar.classList.remove('__aw_glow'); btn.classList.remove('__aw_glow'); }
  }
  function hexToRgba(hex, a) { var c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  // ── iframe — the chat panel ───────────────────────────────────────────────
  var iframe = document.createElement('iframe');
  iframe.id = '__augnovo_frame';
  // Cache-buster: visitors who loaded the widget before /embed was served
  // as no-cache still hold that old document, and a normal page reload does
  // not replace a cached iframe. The stamp changes each deploy (see
  // deploy.sh), so everyone lands on the current build without clearing
  // anything; it stays constant between deploys so /embed is still cached.
  iframe.src = host + '/embed?v=' + (window.__AUGNOVO_BUILD__ || 'BUILD_STAMP');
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
  function showPanel() {
    iframe.classList.add('__aw_open');
    iframe.contentWindow.postMessage({ type: 'augnovo:open' }, host);
  }
  function openChat() {
    if (!ready || isOpen) return;
    isOpen = true;
    hideBubble();
    if (ui.launcher === 'bar') {
      // The bar grows to the panel's width first, then the panel rises out
      // of it and the bar steps aside.
      stopTyping();
      var d = calcDimensions();
      bar.classList.add('__aw_expand');
      bar.style.width = d.w + 'px';
      setTimeout(function () {
        if (!isOpen) return;
        showPanel();
        bar.classList.add('__aw_hidden');
      }, reducedMotion ? 0 : 300);
    } else {
      btn.innerHTML = auroraHtml() + CLOSE_ICON;
      btn.classList.remove('__aw_bump'); void btn.offsetWidth; btn.classList.add('__aw_bump');
      showPanel();
    }
  }

  function closeChat() {
    isOpen = false;
    iframe.classList.remove('__aw_open');
    if (ui.launcher === 'bar') {
      bar.classList.remove('__aw_hidden');
      bar.classList.remove('__aw_expand');
      bar.style.width = '';
      startTyping();
    } else {
      btn.innerHTML = auroraHtml() + CHAT_ICON;
    }
  }

  btn.addEventListener('click', function () { if (isOpen) closeChat(); else openChat(); });
  bar.addEventListener('click', function () { openChat(); });
  bar.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChat(); } });
  // Focusing the bar (keyboard, or a tap on mobile) is the "I want to type" moment
  bar.addEventListener('focus', function () { openChat(); });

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
      if (e.data.color) color = e.data.color;
      if (e.data.launcher) ui.launcher = e.data.launcher;
      if (Array.isArray(e.data.prompts)) ui.prompts = e.data.prompts;
      if (typeof e.data.glow === 'boolean') ui.glow = e.data.glow;
      if (e.data.botName) ui.botName = e.data.botName;
      if (e.data.avatarUrl !== undefined) ui.avatarUrl = e.data.avatarUrl || '';
      if (e.data.textColor) ui.textColor = e.data.textColor;
      if (e.data.backgroundColor) ui.backgroundColor = e.data.backgroundColor;
      // The bar only lives along the bottom edge
      if (ui.launcher === 'bar' && position.indexOf('top') === 0) position = 'bottom-right';

      btn.style.background = color;
      bubble.style.borderBottom = '2px solid ' + color;
      renderBarLook();
      applyPosition(iframe, position);
      applySize(iframe);

      if (ui.launcher === 'bar') {
        placeLauncher(bar, position);
        bar.setAttribute('aria-label', 'Chat with ' + (ui.botName || 'us'));
        btn.style.display = 'none';
        bar.style.display = 'flex';
        startTyping();
        // the bar carries the greeting itself — no separate welcome bubble
      } else {
        placeLauncher(btn, position);
        bar.style.display = 'none';
        btn.style.display = 'flex';
        positionBubble(position);
        // Show bubble immediately with the chat icon, auto-hide after 8s
        showBubble();
        setTimeout(hideBubble, 8000);
      }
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
    var isLeft = /left$/.test(pos);
    bubble.style.top = ''; bubble.style.bottom = '';
    bubble.style.left = ''; bubble.style.right = ''; bubble.style.marginLeft = '';
    if (isTop)  bubble.style.top    = (MARGIN + 56 + 10) + 'px';
    else        bubble.style.bottom = (MARGIN + 56 + 10) + 'px';
    if (isCenter(pos)) { bubble.style.left = '50%'; bubble.style.marginLeft = '-120px'; }
    else if (isLeft) bubble.style.left = MARGIN + 'px';
    else bubble.style.right = MARGIN + 'px';
  }

  function mount() {
    document.head.appendChild(style);
    document.body.appendChild(iframe);
    document.body.appendChild(btn);
    document.body.appendChild(bar);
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
    resizeTimer = setTimeout(function () { applySize(iframe); if (isOpen && ui.launcher === 'bar') bar.style.width = calcDimensions().w + 'px'; }, 100);
  });
})();
