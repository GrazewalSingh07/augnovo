import Script from 'next/script';

/**
 * Add <AugnovoChat /> to your root layout (app/layout.jsx) or _app.jsx.
 * next/script with strategy="afterInteractive" loads after hydration,
 * which avoids conflicts with WordPress-style optimization plugins.
 */
export default function AugnovoChat({ loaderUrl, apiKey, position, color }) {
  const attrs = [
    `s.setAttribute('data-key','${apiKey}');`,
    position ? `s.setAttribute('data-position','${position}');` : '',
    color    ? `s.setAttribute('data-color','${color}');` : '',
  ].filter(Boolean).join('\n      ');

  return (
    <Script
      id="augnovo-loader"
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        __html: `(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-chat-script';
  s.src='${loaderUrl}';
  ${attrs}
  (document.body||document.head).appendChild(s);
})();`,
      }}
    />
  );
}
