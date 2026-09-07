const { Project, Bot, Document, Message, Session, TokenUsage, Lead, CrawledPage, CrawlJob } = require('@augnovo/db');

const getStats = async (userId) => {
  const botIds = await Bot.distinct('_id', { owner: userId, deletedAt: null });
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [totalProjects, totalBots, totalMessages, totalConversations, totalDocuments, totalLeads, tokenAgg] = await Promise.all([
    Project.countDocuments({ owner: userId }),
    Bot.countDocuments({ owner: userId, deletedAt: null }),
    Message.countDocuments({ bot: { $in: botIds } }),
    Session.countDocuments({ bot: { $in: botIds } }),
    Document.countDocuments({ bot: { $in: botIds } }),
    Lead.countDocuments({ bot: { $in: botIds } }),
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: monthStart } } },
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
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  return Promise.all(projects.map(async (p) => {
    const botIds = await Bot.distinct('_id', { project: p._id });
    const [botCount, messageCount, conversationCount, docCount, tokenAgg] = await Promise.all([
      botIds.length,
      Message.countDocuments({ bot: { $in: botIds } }),
      Session.countDocuments({ bot: { $in: botIds } }),
      Document.countDocuments({ bot: { $in: botIds } }),
      TokenUsage.aggregate([
        { $match: { bot: { $in: botIds }, createdAt: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$totalTokens' } } },
      ]),
    ]);
    const tokenUsage = tokenAgg[0]?.total || 0;
    return { ...p.toObject(), botCount, messageCount, conversationCount, docCount, tokenUsage };
  }));
};

const create = async (userId, { name, clientName, description, industry }) => {
  return Project.create({ owner: userId, name, clientName, description, industry });
};

const getById = async (projectId, userId) => {
  const project = await Project.findOne({ _id: projectId, owner: userId });
  if (!project) {
    const err = new Error('Project not found');
    err.status = 404;
    throw err;
  }
  const botIds = await Bot.distinct('_id', { project: project._id });
  const [messageCount, conversationCount] = await Promise.all([
    Message.countDocuments({ bot: { $in: botIds } }),
    Session.countDocuments({ bot: { $in: botIds } }),
  ]);
  return { ...project.toObject(), messageCount, conversationCount };
};

const update = async (projectId, userId, updates) => {
  const project = await getById(projectId, userId);
  const { name, clientName, description, industry, status } = updates;
  if (name) project.name = name;
  if (clientName !== undefined) project.clientName = clientName;
  if (description !== undefined) project.description = description;
  if (industry !== undefined) project.industry = industry;
  if (status) project.status = status;
  await project.save();
  return project;
};

const setDomain = async (projectId, userId, domain) => {
  const project = await getById(projectId, userId);
  const clean = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');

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

  // Cascade in parallel — nothing here depends on anything else surviving.
  // TokenUsage is retained (historical billing/analytics record).
  if (botIds.length) {
    await Promise.all([
      Document.deleteMany({ bot: { $in: botIds } }),
      Message.deleteMany({ bot: { $in: botIds } }),
      Session.deleteMany({ bot: { $in: botIds } }),
      Lead.deleteMany({ bot: { $in: botIds } }),
      CrawledPage.deleteMany({ bot: { $in: botIds } }),
      CrawlJob.deleteMany({ bot: { $in: botIds } }),
    ]);
    await Bot.deleteMany({ _id: { $in: botIds } });
  }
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
