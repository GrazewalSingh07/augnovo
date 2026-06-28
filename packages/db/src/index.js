const { connectDB, mongoose } = require('./connection');
const User     = require('./models/User');
const Project  = require('./models/Project');
const Bot      = require('./models/Bot');
const Document = require('./models/Document');
const Message  = require('./models/Message');
const Lead     = require('./models/Lead');
const Session  = require('./models/Session');

module.exports = { connectDB, mongoose, User, Project, Bot, Document, Message, Lead, Session };
