const { wrapController, requireFields } = require('../utils/controllerWrapper');
const widgetService = require('../services/widgetService');

const chat = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['question'], res)) return;
  await widgetService.streamWidgetChat(req.params.botId, req.body, res);
});

const saveLead = wrapController('widget', async (req, res) => {
  const lead = await widgetService.saveLead(req.params.botId, req.body);
  res.json(lead);
});

const validateEmbed = wrapController('widget', async (req, res) => {
  const { apiKey, origin: parentOrigin } = req.body;
  const origin = parentOrigin || req.get('origin') || req.get('referer') || '';
  const config = await widgetService.validateEmbed(apiKey, origin);
  res.json(config);
});

const getConfigBySlug = wrapController('widget', async (req, res) => {
  const config = await widgetService.getWidgetConfigBySlug(req.params.slug);
  res.json(config);
});

const getManifestBySlug = wrapController('widget', async (req, res) => {
  const slug = req.params.slug;
  const config = await widgetService.getWidgetConfigBySlug(slug);
  // Slug is the brand name — format it the same way the widget does.
  // Prefer theme.botName (what the client named the bot in the dashboard) over slug
  const appName = config.theme?.botName || config.name
    || (slug ? slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'Chat');
  const primaryColor = config.theme?.primaryColor || '#7C3AED';
  const backgroundColor = config.theme?.backgroundColor || '#1A1A2E';

  // Chrome requires HTTPS URLs for PWA icons — data URIs are rejected.
  const rawIcon = config.pwa?.iconUrl || config.theme?.avatarUrl || null;
  const iconUrl = rawIcon && rawIcon.startsWith('http') ? rawIcon : null;

  // start_url and scope must be absolute URLs matching the chat page origin.
  // If they're relative ("/"), Chrome resolves them against api.augnovo.com
  // (where the manifest is hosted), not the chat subdomain — causing the
  // "start_url ignored, should be same origin" DevTools error.
  const chatOrigin = `https://${slug}.chat.augnovo.com`;

  // Static icons use absolute URLs so they resolve correctly regardless of
  // which origin serves this manifest (api.augnovo.com vs the widget subdomain).
  // Declare the ACTUAL pixel size of the files (1254×1254) — Chrome ignores
  // icons where the declared size doesn't match the real dimensions.
  const staticBase = chatOrigin;
  const staticIcons = [
    { src: `${staticBase}/icons/icon-192.png`, sizes: '192x192 1254x1254', type: 'image/png' },
    { src: `${staticBase}/icons/icon-512.png`, sizes: '512x512 1254x1254', type: 'image/png' },
    { src: `${staticBase}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ];

  const manifest = {
    id: `${chatOrigin}/`,
    name: appName,
    short_name: appName.length > 12 ? appName.slice(0, 12) : appName,
    description: `${appName} AI Chat`,
    theme_color: primaryColor,
    background_color: backgroundColor,
    display: 'standalone',
    orientation: 'portrait',
    scope: `${chatOrigin}/`,
    start_url: `${chatOrigin}/`,
    icons: iconUrl
      ? [
          { src: iconUrl, sizes: '1254x1254', type: 'image/png', purpose: 'any' },
          { src: iconUrl, sizes: '1254x1254', type: 'image/png', purpose: 'maskable' },
        ]
      : staticIcons,
    screenshots: [
      { src: `${staticBase}/screenshot-wide.png`, sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: `${appName} on desktop` },
      { src: `${staticBase}/screenshot-narrow.png`, sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: `${appName} on mobile` },
    ],
  };

  // Cross-origin CORS required — manifest is served from api.augnovo.com but
  // fetched by Chrome from the chat subdomain (slug.chat.augnovo.com).
  // Without this header Chrome silently ignores the manifest for PWA installability.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/manifest+json');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(JSON.stringify(manifest));
});

const submitFeedback = wrapController('widget', async (req, res) => {
  const result = await widgetService.submitFeedback(req.params.botId, req.body);
  res.json(result);
});

const requestMagicLink = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['email', 'slug'], res)) return;
  const result = await widgetService.requestMagicLink(req.body);
  res.json(result);
});

const verifyMagicLink = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['token'], res)) return;
  const result = await widgetService.verifyMagicLink(req.body, req.headers['user-agent'] || '');
  res.json(result);
});

const logoutChatSession = wrapController('widget', async (req, res) => {
  const token = req.body.chatToken || req.headers['x-chat-token'];
  await widgetService.logoutChatSession(token);
  res.json({ ok: true });
});

module.exports = { chat, saveLead, validateEmbed, getConfigBySlug, getManifestBySlug, submitFeedback, requestMagicLink, verifyMagicLink, logoutChatSession };
