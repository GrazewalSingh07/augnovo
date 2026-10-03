const { Project, Bot, Document, Message, Session, TokenUsage, Lead, CrawledPage, CrawlJob, PortalLink, ClientAccount, ClientInvite, PortalIssue, TeamMember, TeamInvite, Connector, BotAnalyticsSnapshot, DailyAnalytics } = require('@augnovo/db');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');
const { DASHBOARD_URL } = require('../config');

const getStats = async (userId) => {
  const botIds = await Bot.distinct('_id', { owner: userId, deletedAt: null });
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [totalProjects, totalBots, totalMessages, totalConversations, totalDocuments, totalLeads, tokenAgg] = await Promise.all([
    Project.countDocuments({ owner: userId }),
    Bot.countDocuments({ owner: userId, deletedAt: null }),
    Message.countDocuments({ bot: { $in: botIds } }),
    Session.countDocuments({ bot: { $in: botIds } }),
    Document.countDocuments({ bot: { $in: botIds } }),
    Lead.countDocuments({ bot: { $in: botIds } }),
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: thirtyDaysAgo } } },
      { $group: { _id: null, total: { $sum: '$totalTokens' } } },
    ]),
  ]);
  return {
    totalProjects,
    totalBots,
    totalConversations,
    totalMessages,
    totalDocuments,
    totalLeads,
    totalTokens: tokenAgg[0]?.total || 0,
  };
};

const list = async (userId) => {
  const projects = await Project.find({ owner: userId }).sort({ updatedAt: -1 });
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return Promise.all(projects.map(async (p) => {
    const botIds = await Bot.distinct('_id', { project: p._id });
    const [botCount, messageCount, conversationCount, docCount, tokenAgg] = await Promise.all([
      botIds.length,
      Message.countDocuments({ bot: { $in: botIds } }),
      Session.countDocuments({ bot: { $in: botIds } }),
      Document.countDocuments({ bot: { $in: botIds } }),
      TokenUsage.aggregate([
        { $match: { bot: { $in: botIds }, createdAt: { $gte: thirtyDaysAgo } } },
        { $group: { _id: null, total: { $sum: '$totalTokens' } } },
      ]),
    ]);
    const tokenUsage = tokenAgg[0]?.total || 0;
    return { ...p.toObject(), botCount, messageCount, conversationCount, docCount, tokenUsage };
  }));
};

const V = require('../utils/validate');
const projectFields = (b) => ({
  name: V.str(b.name, 'Project name', { max: 80, required: true }),
  clientName: V.str(b.clientName, 'Client name', { max: 80 }),
  contactName: V.str(b.contactName, 'Contact name', { max: 80 }),
  contactEmail: V.email(b.contactEmail, 'Contact email'),
  description: V.str(b.description, 'Description', { max: 500, multiline: true }),
  industry: V.str(b.industry, 'Industry', { max: 60 }),
  website: V.url(b.website, 'Website'),
  logoUrl: V.url(b.logoUrl, 'Logo URL'),
  brief: V.str(b.brief, 'Brief', { max: 2000, multiline: true }),
});

const create = async (userId, body) => {
  const { name, clientName, contactName, contactEmail, description, industry, website, logoUrl, brief } = projectFields(body || {});
  const project = await Project.create({
    owner: userId, name, clientName, contactName, contactEmail, description, industry, website, logoUrl, brief,
  });

  // Auto-send invite if contact email was provided during onboarding —
  // client portal sharing is a Business/Enterprise feature
  let portalAllowed = false;
  if (contactEmail) {
    try {
      const { getForUser } = require('./entitlementsService');
      const ent = await getForUser(userId);
      portalAllowed = ent?.features?.clientPortal === true;
    } catch (e) {
      console.error('[client-invite] entitlement check failed:', e.message);
    }
  }
  if (contactEmail && portalAllowed) {
    try {
      let portalLink = await PortalLink.findOne({ project: project._id, isActive: true });
      if (!portalLink) portalLink = await PortalLink.create({ project: project._id, name: `${name} Portal` });

      let client = await ClientAccount.findOne({ email: contactEmail.toLowerCase() });
      if (!client) {
        client = await ClientAccount.create({ email: contactEmail.toLowerCase(), name: contactName || '', invitedBy: userId });
      }
      if (!client.projects.map(String).includes(String(project._id))) {
        client.projects.push(project._id);
        await client.save();
      }

      const invite = await ClientInvite.create({
        clientAccount: client._id,
        project: project._id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      const { ensureSubdomain, portalUrlFor } = require('../utils/portalSubdomain');
      await ensureSubdomain(portalLink, name);

      const portalBase = portalUrlFor(portalLink);
      const joinUrl = `${portalBase}/join?invite=${invite.token}`;

      sendBrandedEmail({
        to: contactEmail.toLowerCase(),
        subject: `You've been invited to view the ${name} portal`,
        preheader: `You've been given access to the ${name} client portal.`,
        heading: "You're invited",
        intro: `You've been given access to the <strong>${escapeHtml(name)}</strong> client portal. Click below to set up your access and view your project dashboard.`,
        cta: { label: 'Set up access', url: joinUrl },
        bodyHtml: `
          <p style="margin:0;color:#7c79a0;font-size:12px;">
            This link expires in 7 days. Afterwards, log in anytime at:<br/>
            <a href="${portalBase}/login" style="color:#5752D9;">${portalBase}/login</a>
          </p>`,
        footerNote: 'You received this email because you were invited to an Augnovo client portal.',
      }).catch(e => console.error('[client-invite] email failed:', e.message));
    } catch (e) {
      console.error('[client-invite] auto-invite failed:', e.message);
    }
  }

  return project;
};

const getById = async (projectId, userId) => {
  const project = await Project.findOne({ _id: projectId, owner: userId });
  if (!project) {
    const err = new Error('Project not found');
    err.status = 404;
    throw err;
  }
  return project;
};

const update = async (projectId, userId, updates) => {
  const project = await getById(projectId, userId);
  const { monthlyCreditLimit } = updates;
  const name = V.str(updates.name, 'Project name', { max: 80 });
  const clientName = V.str(updates.clientName, 'Client name', { max: 80 });
  const description = V.str(updates.description, 'Description', { max: 500, multiline: true });
  const industry = V.str(updates.industry, 'Industry', { max: 60 });
  const status = V.oneOf(updates.status, 'Status', ['active', 'inactive']);
  if (name) project.name = name;
  if (clientName !== undefined) project.clientName = clientName;
  if (description !== undefined) project.description = description;
  if (industry !== undefined) project.industry = industry;
  if (status) project.status = status;
  if (monthlyCreditLimit !== undefined) {
    const n = Number(monthlyCreditLimit);
    if (!Number.isFinite(n) || n < 0) {
      const err = new Error('monthlyCreditLimit must be a non-negative number');
      err.status = 400;
      throw err;
    }
    // Clamp to the account's own monthly allowance: a portal showing more
    // headroom than the account cap will ever grant is a lie to the client.
    const { getForUser } = require('./entitlementsService');
    const ent = await getForUser(userId).catch(() => null);
    const accountCap = ent?.limits?.creditsPerMonth;
    const ceiling = accountCap && accountCap < 999999999 ? accountCap : 10_000_000;
    project.monthlyCreditLimit = Math.min(Math.floor(n), ceiling);
  }
  await project.save();
  return project;
};

const setDomain = async (projectId, userId, domain) => {
  const project = await getById(projectId, userId);
  const clean = V.hostname(domain, 'Domain', { required: true });

  // Add domain to Vercel via API
  const vercelToken = process.env.VERCEL_TOKEN;
  const vercelProjectId = process.env.VERCEL_PROJECT_ID;
  if (vercelToken && vercelProjectId) {
    try {
      const axios = require('axios');
      const res = await axios.post(
        `https://api.vercel.com/v10/projects/${vercelProjectId}/domains`,
        { name: clean },
        { headers: { Authorization: `Bearer ${vercelToken}` } },
      );
      project.customDomain = {
        domain: clean,
        verified: res.data.verified || false,
        cname: res.data.verification?.[0]?.value || 'cname.vercel-dns.com',
      };
    } catch (e) {
      const msg = e.response?.data?.error?.message || e.message;
      const err = new Error(`Failed to add domain: ${msg}`);
      err.status = 400;
      throw err;
    }
  } else {
    project.customDomain = { domain: clean, verified: false, cname: 'cname.vercel-dns.com' };
  }

  await project.save();
  return project;
};

const removeDomainFromProject = async (projectId, userId) => {
  const project = await getById(projectId, userId);
  const domain = project.customDomain?.domain;

  if (domain) {
    const vercelToken = process.env.VERCEL_TOKEN;
    const vercelProjectId = process.env.VERCEL_PROJECT_ID;
    if (vercelToken && vercelProjectId) {
      try {
        const axios = require('axios');
        await axios.delete(
          `https://api.vercel.com/v9/projects/${vercelProjectId}/domains/${domain}`,
          { headers: { Authorization: `Bearer ${vercelToken}` } },
        );
      } catch {}
    }
  }

  project.customDomain = undefined;
  await project.save();
  return project;
};

/**
 * Return counts of everything a project-delete would cascade to. Used by the
 * dashboard confirmation modal so users see what they're about to lose.
 * TokenUsage rows are intentionally excluded — those are historical billing
 * data and shouldn't disappear when someone tidies up projects.
 */
const getDeleteImpact = async (projectId, userId) => {
  const project = await getById(projectId, userId);
  const botIds = await Bot.distinct('_id', { project: project._id });
  const [bots, documents, messages, sessions, leads, crawledPages, crawlJobs] = await Promise.all([
    botIds.length,
    botIds.length ? Document.countDocuments({ bot: { $in: botIds } }) : 0,
    botIds.length ? Message.countDocuments({ bot: { $in: botIds } }) : 0,
    botIds.length ? Session.countDocuments({ bot: { $in: botIds } }) : 0,
    botIds.length ? Lead.countDocuments({ bot: { $in: botIds } }) : 0,
    botIds.length ? CrawledPage.countDocuments({ bot: { $in: botIds } }) : 0,
    botIds.length ? CrawlJob.countDocuments({ bot: { $in: botIds } }) : 0,
  ]);
  return {
    project: { _id: project._id, name: project.name },
    counts: { bots, documents, messages, sessions, leads, crawledPages, crawlJobs },
  };
};

const remove = async (projectId, userId) => {
  const project = await getById(projectId, userId);
  const botIds = await Bot.distinct('_id', { project: project._id });

  // Custom portal domain FIRST: releasing it deletes the CloudFront tenant we
  // pay for and stops the customer's CNAME resolving. Doing it after the
  // PortalLink row is gone would leave the tenant live with nothing pointing
  // at it. Cancelling the add-on stops billing the customer for it too.
  const domainLinks = await PortalLink.find({
    project: project._id,
    'customDomain.domain': { $exists: true, $nin: [null, ''] },
  }).select('_id').lean();
  if (domainLinks.length) {
    const { removeCustomDomain } = require('./portalDomainService');
    for (const link of domainLinks) {
      await removeCustomDomain(link._id, userId)
        .catch((e) => console.error('[project-delete] custom domain release failed:', e.message));
    }
  }
  if (project.customDomainAddon?.status === 'active') {
    const billing = require('./billing');
    await billing
      .removeAddon(userId, await billing.resolveAddonKey(userId, 'customDomain'), { projectId: project._id })
      .catch((e) => console.error('[project-delete] custom domain add-on cancel failed:', e.message));
  }

  // Knowledge is purged everywhere it lives (record, S3 file, AI index),
  // same as deleting a single document. Copies are removed best-effort
  // after the records go, so the delete never fails on a storage hiccup.
  if (botIds.length) {
    const { purgeBotKnowledge } = require('./documentService');
    for (const botId of botIds) await purgeBotKnowledge(botId);
  }

  // Portal clients lose access to this project; an account left with no
  // projects at all is removed (it exists only to reach a portal).
  const affectedClients = await ClientAccount.distinct('_id', { projects: project._id });

  // TokenUsage is retained (historical billing/analytics record).
  await Promise.all([
    ...(botIds.length ? [
      Document.deleteMany({ bot: { $in: botIds } }),
      Message.deleteMany({ bot: { $in: botIds } }),
      Session.deleteMany({ bot: { $in: botIds } }),
      Lead.deleteMany({ bot: { $in: botIds } }),
      CrawledPage.deleteMany({ bot: { $in: botIds } }),
      CrawlJob.deleteMany({ bot: { $in: botIds } }),
      Connector.deleteMany({ bot: { $in: botIds } }),
      BotAnalyticsSnapshot.deleteMany({ bot: { $in: botIds } }),
      DailyAnalytics.deleteMany({ bot: { $in: botIds } }),
    ] : []),
    PortalIssue.deleteMany({ project: project._id }),
    PortalLink.deleteMany({ project: project._id }),
    ClientInvite.deleteMany({ project: project._id }),
    TeamInvite.deleteMany({ project: project._id }),
    TeamMember.deleteMany({ project: project._id }),
    ClientAccount.updateMany({ projects: project._id }, { $pull: { projects: project._id } }),
  ]);
  if (affectedClients.length) {
    await ClientAccount.deleteMany({ _id: { $in: affectedClients }, projects: { $size: 0 } });
  }

  if (botIds.length) await Bot.deleteMany({ _id: { $in: botIds } });
  await project.deleteOne();
};


const listBots = async (projectId, userId) => {
  await getById(projectId, userId);
  const bots = await Bot.find({ project: projectId, deletedAt: null }).sort({ createdAt: -1 });
  return Promise.all(bots.map(async (b) => {
    const [docCount, msgCount] = await Promise.all([
      Document.countDocuments({ bot: b._id }),
      Message.countDocuments({ bot: b._id }),
    ]);
    return { ...b.toObject(), docCount, msgCount };
  }));
};

const createBot = async (userId, projectId, { name, description }) => {
  await getById(projectId, userId);
  return Bot.create({ owner: userId, project: projectId, name, description });
};

module.exports = { getStats, list, create, getById, update, remove, listBots, createBot, setDomain, removeDomainFromProject, getDeleteImpact };
