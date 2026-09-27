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

const create = async (userId, { name, slug, description, projectId, type, customInstructions, deploymentMode, chatAuth }) => {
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
  const { name, slug, description, theme, isActive, type, customInstructions, leadCapture, supportEmail } = updates;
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
    if (allowedDomains !== undefined) bot.chatAuth.allowedDomains = allowedDomains;
    if (sessionDays !== undefined) bot.chatAuth.sessionDays = Math.min(90, Math.max(1, Number(sessionDays)));
  }
  await bot.save();
  return bot;
};

const remove = async (botId, userId) => {
  const bot = await Bot.findOneAndUpdate(
    { _id: botId, owner: userId, deletedAt: null },
    { isActive: false, deletedAt: new Date() },
    { new: true },
  );
  if (!bot) notFound();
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
