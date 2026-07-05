const { connectDB, mongoose } = require('./connection');
const User         = require('./models/User');
const Project      = require('./models/Project');
const Bot          = require('./models/Bot');
const Document     = require('./models/Document');
const Message      = require('./models/Message');
const Lead         = require('./models/Lead');
const Session      = require('./models/Session');
const Plan         = require('./models/Plan');
const Subscription = require('./models/Subscription');
const Payment      = require('./models/Payment');
const SalesLead    = require('./models/SalesLead');
const TokenUsage   = require('./models/TokenUsage');
const Otp          = require('./models/Otp');
const botKey       = require('./botKey');

module.exports = { connectDB, mongoose, User, Project, Bot, Document, Message, Lead, Session, Plan, Subscription, Payment, SalesLead, TokenUsage, Otp, botKey };
