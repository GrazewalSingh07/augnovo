(function () {
  var script = document.currentScript;
  if (!script) return;

  var key = script.getAttribute('data-key');
  if (!key) {
    console.error('[Augnovo] data-key is required');
    return;
  }

  // Optional position override via data-position attribute on the script tag.
  // Accepted values: bottom-right (default), bottom-left, top-right, top-left.
  // The bot's saved position is sent to the iframe via postMessage and used
  // for internal alignment; the iframe frame itself is always full-viewport so
  // the launcher can animate without clipping.
  var position = script.getAttribute('data-position') || 'bottom-right';

  var host = script.src.replace(/\/loader\.js.*$/, '');
  var parentOrigin = window.location.origin;

  var iframe = document.createElement('iframe');
  iframe.src = host + '/embed';
  iframe.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;border:none;z-index:2147483647;background:transparent;pointer-events:none;';
  iframe.setAttribute('allow', 'clipboard-write');
  document.body.appendChild(iframe);

  iframe.onload = function () {
    iframe.contentWindow.postMessage(
      { type: 'augnovo:init', key: key, origin: parentOrigin, position: position },
      host
    );
    iframe.style.pointerEvents = 'auto';
  };
})();
