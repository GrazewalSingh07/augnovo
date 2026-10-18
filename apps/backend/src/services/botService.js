const V = require('../utils/validate');
const { Bot, botKey } = require('@augnovo/db');

const notFound = () => {
  const err = new Error('Bot not found');
  err.status = 404;
  throw err;
};

const list = async (userId) => {
  return Bot.find({ owner: userId, deletedAt: null }).select('-apiKey').sort({ createdAt: -1 });
};

// The target project must belong to the caller — a bot planted in another
// tenant's project would surface in their dashboard and client portal.
const assertProjectOwnership = async (projectId, userId) => {
  const { Project } = require('@augnovo/db');
  const owns = await Project.findOne({ _id: projectId, owner: userId }).select('_id').lean();
  if (!owns) {
    const err = new Error('Project not found');
    err.status = 404;
    throw err;
  }
};

// Theme and lead-capture objects are spread onto the bot, so every key is
// checked here rather than trusting the client (the widget renders these to
// anonymous visitors and bot_name goes into the model prompt).
const cleanTheme = (theme) => {
  if (!theme || typeof theme !== 'object') return {};
  const out = {};
  if (theme.botName !== undefined) out.botName = V.str(theme.botName, 'Bot name', { max: 40 });
  if (theme.welcomeMessage !== undefined) out.welcomeMessage = V.str(theme.welcomeMessage, 'Welcome message', { max: 300, multiline: true });
  if (theme.pwaName !== undefined) out.pwaName = V.str(theme.pwaName, 'App name', { max: 40 });
  if (theme.avatarUrl !== undefined) out.avatarUrl = V.imageRef(theme.avatarUrl, 'Avatar');
  if (theme.position !== undefined) out.position = V.oneOf(theme.position, 'Position', ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'bottom-center']);
  if (theme.launcher !== undefined) out.launcher = V.oneOf(theme.launcher, 'Launcher style', ['bubble', 'bar']);
  if (theme.launcherPrompts !== undefined) out.launcherPrompts = V.strArray(theme.launcherPrompts, 'Launcher prompts', { maxItems: 6, maxLen: 80 });
  if (theme.launcherGlow !== undefined) out.launcherGlow = V.bool(theme.launcherGlow, 'Launcher glow');
  for (const k of ['primaryColor', 'backgroundColor', 'textColor', 'userBubbleColor', 'botBubbleColor', 'headerColor', 'accentColor']) {
    if (theme[k] !== undefined) out[k] = V.hexColor(theme[k], 'Colour');
  }
  return out;
};

const cleanLeadCapture = (lc) => {
  if (!lc || typeof lc !== 'object') return {};
  const out = {};
  if (lc.enabled !== undefined) out.enabled = !!lc.enabled;
  if (lc.title !== undefined) out.title = V.str(lc.title, 'Lead form title', { max: 120 });
  if (lc.askAfterMessages !== undefined) out.askAfterMessages = V.int(lc.askAfterMessages, 'Ask after messages', { min: 1, max: 20 });
  if (lc.fields !== undefined) {
    if (!Array.isArray(lc.fields)) throw V.bad('Lead form fields must be a list');
    if (lc.fields.length > 10) throw V.bad('A lead form can have at most 10 fields');
    out.fields = lc.fields.map((f, i) => ({
      key: V.str(f.key, `Field ${i + 1} key`, { max: 40, required: true, pattern: /^[a-z0-9_]+$/, patternMessage: 'Field keys may only contain lowercase letters, numbers and underscores' }),
      label: V.str(f.label, `Field ${i + 1} label`, { max: 60, required: true }),
      type: V.oneOf(f.type || 'text', `Field ${i + 1} type`, ['text', 'email', 'tel', 'textarea', 'select', 'checkbox', 'number', 'date']),
      placeholder: V.str(f.placeholder, `Field ${i + 1} placeholder`, { max: 80 }),
      required: !!f.required,
      options: V.strArray(f.options, `Field ${i + 1} options`, { maxItems: 20, maxLen: 60 }),
    }));
  }
  return out;
};

const cleanAllowedDomains = (list) => V.strArray(list, 'Allowed domains', { maxItems: 20, itemFn: (d) => V.hostname(d, 'Allowed domain') });

const create = async (userId, { name, slug, description, projectId, type, customInstructions, deploymentMode, chatAuth }) => {
  name = V.str(name, 'Bot name', { max: 60, required: true });
  description = V.str(description, 'Description', { max: 300, multiline: true });
  customInstructions = V.str(customInstructions, 'Custom instructions', { max: 2000, multiline: true });
  deploymentMode = V.oneOf(deploymentMode, 'Deployment mode', ['embed', 'pwa']);
  if (chatAuth) chatAuth = { ...chatAuth, allowedDomains: cleanAllowedDomains(chatAuth.allowedDomains) || [] };
  if (!projectId) {
    const err = new Error('A bot must belong to a project');
    err.status = 400;
    throw err;
  }
  await assertProjectOwnership(projectId, userId);
  if (slug) slug = require('../utils/slug').requireSlug(slug);
  if (slug) {
    const existing = await Bot.findOne({ slug });
    if (existing) {
      // Suggest alternatives
      let suggestion = slug;
      for (let i = 1; i <= 10; i++) {
        const candidate = `${slug}-${i}`;
        if (!(await Bot.findOne({ slug: candidate }))) { suggestion = candidate; break; }
      }
      const err = new Error(`Slug "${slug}" is already taken. Try "${suggestion}" instead.`);
      err.status = 400;
      throw err;
    }
  }
  // Auto-derive display name from slug so theme.botName matches what's in the URL
  const displayName = slug
    ? slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : name;

  const doc = {
    owner: userId, name, slug: slug || undefined, description,
    project: projectId || undefined,
    type, customInstructions,
    deploymentMode: deploymentMode || 'embed',
    theme: { botName: displayName },
  };
  if (chatAuth) {
    doc.chatAuth = { enabled: !!chatAuth.enabled, allowedDomains: chatAuth.allowedDomains || [] };
  }
  return Bot.create(doc);
};

const getById = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId, deletedAt: null });
  if (!bot) notFound();
  return bot;
};

const update = async (botId, userId, updates) => {
  const bot = await getById(botId, userId);
  const { slug, isActive, type } = updates;
  const name = V.str(updates.name, 'Bot name', { max: 60 });
  const description = V.str(updates.description, 'Description', { max: 300, multiline: true });
  const customInstructions = V.str(updates.customInstructions, 'Custom instructions', { max: 2000, multiline: true });
  const supportEmail = V.email(updates.supportEmail, 'Support email');
  const theme = updates.theme !== undefined ? cleanTheme(updates.theme) : undefined;
  const leadCapture = updates.leadCapture !== undefined ? cleanLeadCapture(updates.leadCapture) : undefined;
  if (slug !== undefined && typeof slug === 'string' && slug.length > 50) throw V.bad('Slug must be 50 characters or fewer');
  if (name) bot.name = name;
  if (slug !== undefined) {
    if (slug && !/^[a-z0-9-]+$/.test(slug)) {
      const err = new Error('Slug may only contain lowercase letters, numbers, and hyphens');
      err.status = 400;
      throw err;
    }
    if (slug) {
      const existing = await Bot.findOne({ slug, _id: { $ne: botId } });
      if (existing) {
        let suggestion = slug;
        for (let i = 1; i <= 10; i++) {
          const candidate = `${slug}-${i}`;
          if (!(await Bot.findOne({ slug: candidate }))) { suggestion = candidate; break; }
        }
        const err = new Error(`Slug "${slug}" is already taken. Try "${suggestion}" instead.`);
        err.status = 400;
        throw err;
      }
    }
    bot.slug = slug || undefined;
  }
  if (description !== undefined) bot.description = description;
  if (theme) bot.theme = { ...bot.theme.toObject(), ...theme };
  if (isActive !== undefined) bot.isActive = isActive;
  if (type !== undefined) bot.type = type;
  if (customInstructions !== undefined) bot.customInstructions = customInstructions;
  if (leadCapture !== undefined) bot.leadCapture = { ...bot.leadCapture, ...leadCapture };
  if (supportEmail !== undefined) bot.supportEmail = supportEmail;
  if (updates.notifyOnNewConversation !== undefined) bot.notifyOnNewConversation = updates.notifyOnNewConversation;
  if (updates.allowLocalhost !== undefined) bot.allowLocalhost = updates.allowLocalhost;
  if (updates.chatAuth !== undefined) {
    const { enabled, allowedDomains, sessionDays } = updates.chatAuth;
    if (enabled !== undefined) bot.chatAuth.enabled = enabled;
    if (allowedDomains !== undefined) bot.chatAuth.allowedDomains = cleanAllowedDomains(allowedDomains) || [];
    if (sessionDays !== undefined) bot.chatAuth.sessionDays = Math.min(90, Math.max(1, Number(sessionDays)));
  }
  await bot.save();
  return bot;
};

// The bot row is kept (soft delete) so conversations, leads and analytics
// history still resolve — but its knowledge is removed for good: documents,
// S3 files, AI index, connectors and crawl data. A deleted bot can never be
// reopened, so there is nothing to keep that knowledge for, and leaving it
// would keep counting against the owner's storage quota.
const remove = async (botId, userId) => {
  const current = await Bot.findOne({ _id: botId, owner: userId, deletedAt: null }).select('slug');
  if (!current) notFound();
  // A deleted bot cannot be restored, so its slug must not keep the name
  // taken: unset it (the slug index is sparse) and remember it as formerSlug.
  const bot = await Bot.findOneAndUpdate(
    { _id: botId, owner: userId, deletedAt: null },
    { $set: { isActive: false, deletedAt: new Date(), formerSlug: current.slug || null }, $unset: { slug: 1 } },
    { new: true },
  );
  if (!bot) notFound();
  const { purgeBotKnowledge } = require('./documentService');
  await purgeBotKnowledge(bot._id);
};

const regenerateKey = async (botId, userId) => {
  const bot = await getById(botId, userId);
  bot.apiKey = botKey.encrypt(bot._id.toString());
  await bot.save();
  return { apiKey: bot.apiKey };
};

const BLOCKED_DOMAINS = ['localhost', '127.0.0.1', '0.0.0.0', '::1'];

const addDomain = async (botId, userId, domain) => {
  // Strip protocol, port, path — keep only hostname
  let hostname = domain;
  try { hostname = new URL(domain.includes('://') ? domain : `https://${domain}`).hostname; } catch {}
  hostname = hostname.replace(/^www\./, '');

  if (BLOCKED_DOMAINS.includes(hostname)) {
    const err = new Error('localhost and loopback addresses cannot be whitelisted. Use the dashboard preview to test your bot.');
    err.status = 400;
    throw err;
  }

  const bot = await getById(botId, userId);
  bot.allowedDomains.push({ domain: hostname });
  await bot.save();
  return bot.allowedDomains;
};

const removeDomain = async (botId, userId, domainId) => {
  const bot = await getById(botId, userId);
  bot.allowedDomains = bot.allowedDomains.filter(d => d._id.toString() !== domainId);
  await bot.save();
  return bot.allowedDomains;
};

const clone = async (botId, userId, { name, projectId }) => {
  name = V.str(name, 'Bot name', { max: 60 });
  const source = await getById(botId, userId);
  if (projectId && String(projectId) !== String(source.project)) {
    await assertProjectOwnership(projectId, userId);
  }
  const cloned = await Bot.create({
    owner: userId,
    project: projectId || source.project,
    name: name || `${source.name} (Copy)`,
    description: source.description,
    type: source.type,
    customInstructions: source.customInstructions,
    supportEmail: source.supportEmail,
    leadCapture: source.leadCapture,
    theme: source.theme.toObject(),
    isActive: false,
  });
  return cloned;
};

const deploy = async (botId, userId) => {
  const bot = await getById(botId, userId);
  bot.publishedTheme = bot.theme.toObject ? bot.theme.toObject() : bot.theme;
  bot.publishedLeadCapture = bot.leadCapture.toObject ? bot.leadCapture.toObject() : bot.leadCapture;
  bot.publishedAt = new Date();
  await bot.save();
  return bot;
};

module.exports = { list, create, getById, update, remove, regenerateKey, addDomain, removeDomain, clone, deploy };
