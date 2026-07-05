(function () {
  var script = document.currentScript;
  if (!script) return;

  var key = script.getAttribute('data-key');
  if (!key) {
    console.error('[Augnovo] data-key is required');
    return;
  }

  var host = script.src.replace(/\/loader\.js.*$/, '');
  var parentOrigin = window.location.origin;

  var iframe = document.createElement('iframe');
  iframe.src = host + '/embed';
  iframe.style.cssText =
    'position:fixed;bottom:0;right:0;width:420px;height:620px;border:none;z-index:2147483647;background:transparent;pointer-events:none;';
  iframe.setAttribute('allow', 'clipboard-write');
  document.body.appendChild(iframe);

  iframe.onload = function () {
    iframe.contentWindow.postMessage({ type: 'augnovo:init', key: key, origin: parentOrigin }, host);
    iframe.style.pointerEvents = 'auto';
  };
})();
