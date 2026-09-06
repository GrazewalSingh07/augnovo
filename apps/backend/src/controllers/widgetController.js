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
  const appName = slug
    ? slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : (config.theme?.botName || config.name || 'Chat');
  const primaryColor = config.theme?.primaryColor || '#7C3AED';
  const backgroundColor = config.theme?.backgroundColor || '#1A1A2E';

  // Chrome requires HTTPS URLs for PWA icons — data URIs are rejected.
  const rawIcon = config.pwa?.iconUrl || config.theme?.avatarUrl || null;
  const iconUrl = rawIcon && rawIcon.startsWith('http') ? rawIcon : null;

  // Static icons use absolute URLs so they resolve correctly regardless of
  // which origin serves this manifest (api.augnovo.com vs the widget subdomain).
  const staticBase = `https://${slug}.chat.augnovo.com`;
  const staticIcons = [
    { src: `${staticBase}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${staticBase}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
  ];

  const manifest = {
    name: appName,
    short_name: appName.length > 12 ? appName.slice(0, 12) : appName,
    description: `${appName} AI Chat`,
    theme_color: primaryColor,
    background_color: backgroundColor,
    display: 'standalone',
    orientation: 'portrait',
    scope: '/',
    start_url: '/',
    icons: iconUrl
      ? [
          { src: iconUrl, sizes: '192x192', type: 'image/png' },
          { src: iconUrl, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ]
      : staticIcons,
  };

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
  const result = await widgetService.verifyMagicLink(req.body);
  res.json(result);
});

module.exports = { chat, saveLead, validateEmbed, getConfigBySlug, getManifestBySlug, submitFeedback, requestMagicLink, verifyMagicLink };
