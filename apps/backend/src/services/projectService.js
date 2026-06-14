const { Project, Bot, Document, Message } = require('@augnovo/db');

const getStats = async (userId) => {
  const botIds = await Bot.distinct('_id', { owner: userId });
  const [totalProjects, totalBots, totalConversations, totalDocuments] = await Promise.all([
    Project.countDocuments({ owner: userId }),
    Bot.countDocuments({ owner: userId }),
    Message.countDocuments({ bot: { $in: botIds } }),
    Document.countDocuments({ bot: { $in: botIds } }),
  ]);
  return { totalProjects, totalBots, totalConversations, totalDocuments };
};

const list = async (userId) => {
  const projects = await Project.find({ owner: userId }).sort({ updatedAt: -1 });
  return Promise.all(projects.map(async (p) => {
    const botIds = await Bot.distinct('_id', { project: p._id });
    const [botCount, docCount, conversationCount] = await Promise.all([
      botIds.length,
      Document.countDocuments({ bot: { $in: botIds } }),
      Message.countDocuments({ bot: { $in: botIds } }),
    ]);
    return { ...p.toObject(), botCount, docCount, conversationCount };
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
  return project;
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

const remove = async (projectId, userId) => {
  const project = await getById(projectId, userId);
  await Bot.deleteMany({ project: project._id });
  await project.deleteOne();
};

const listBots = async (projectId, userId) => {
  await getById(projectId, userId);
  const bots = await Bot.find({ project: projectId }).sort({ createdAt: -1 });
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

module.exports = { getStats, list, create, getById, update, remove, listBots, createBot };
