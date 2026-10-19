const { Bot, Document, Message, Session, TokenUsage } = require('@augnovo/db');
const { resolveSourceLinks } = require('./sourceLinks');
const { getForUser } = require('./entitlementsService');
const { aiPost } = require('./aiServiceClient');
const { estimateCost } = require('../utils/tokenCost');
const { tokensToCredits } = require('../utils/credits');
const { chatModelForUser } = require('../utils/planModel');
const connectorService = require('./connectorService');
const { maybeSendCreditAlerts } = require('./creditAlerts');
const { makeStreamProcessor } = require('../utils/chatStreamParser');
const { guardChatMessage } = require('../utils/guardRails');

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId, deletedAt: null });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
};

const syncDocsWithAI = async (botId, docs) => {
  // Two steps, because this runs before every single chat: first a probe
  // with ids only — the AI service names what it does not hold — and only
  // those documents are then read from Mongo and sent with their index.
  // Shipping every index on every message (a crawled site's is ~0.5 MB)
  // was costing seconds before the visitor saw anything.
  const ids = docs.map(d => d.aiDocId).filter(Boolean);
  if (!ids.length) return;
  try {
    const probe = await aiPost('/sync', { bot_id: botId.toString(), documents: ids.map((doc_id) => ({ doc_id })) }, { timeout: 10000 });
    const missing = Array.isArray(probe?.data?.missing) ? probe.data.missing : [];
    if (!missing.length) return;
    const full = await Document.find({ bot: botId, aiDocId: { $in: missing } }).select('aiDocId indexedData').lean();
    const withData = full.filter((d) => d.indexedData);
    if (!withData.length) return;
    await aiPost('/sync', {
      bot_id: botId.toString(),
      documents: withData.map((d) => ({ doc_id: d.aiDocId, indexed_data: d.indexedData })),
    }, { timeout: 30000 });
  } catch (e) {
    console.error('Doc sync failed (non-fatal):', e.message);
  }
};

const streamChat = async (bot, { question, sessionId = 'preview' }, res, { creditChecks = null } = {}) => {
  if (typeof question !== 'string' || !question.trim()) throw Object.assign(new Error('Message is required'), { status: 400 });
  if (question.length > 4000) throw Object.assign(new Error('Message is too long (4000 characters max)'), { status: 400 });
  guardChatMessage(question);
  const t0 = Date.now();
  // Independent reads together — the database is a 190 ms round trip away.
  // The credit checks the route just ran are reused by the reservation.
  const [ownerEnt, chat_model, connectors, reservation] = await Promise.all([
    getForUser(bot.owner),
    chatModelForUser(bot.owner),
    connectorService.payloadForBot(bot._id, bot.owner),
    require('./widgetService').reserveTokenBudget(bot, creditChecks),
  ]);
  const tChecks = Date.now();
  // The index blob is never needed here — the sync step fetches it on demand.
  const docs = await Document.find({ bot: bot._id, status: 'ready', ...(ownerEnt.features?.docsConnector === true ? {} : { source: { $ne: 'google_docs' } }) }).select('-indexedData');
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);
  const tDocs = Date.now();

  // Ensure AI service has the indexed data loaded
  await syncDocsWithAI(bot._id, docs);
  console.log(`[chat timing] dashboard bot=${bot._id} checks=${tChecks - t0}ms docs=${tDocs - tChecks}ms sync=${Date.now() - tDocs}ms`);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  let fullAnswer = '';
  let tokenData = null;
  const startTime = Date.now();
  try {
    if (!reservation.allowed) {
      res.write(`data: ${JSON.stringify({ content: "Your account has used all of its credits for this period. Top up or upgrade to keep chatting." })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    const tokenBudget = reservation.tokenBudget;
    // Client-supplied history is intentionally NOT forwarded — same rule as
    // the widget path: it would be an unguarded prompt channel (only
    // `question` passes guardChatMessage) and an unbounded token-cost vector.
    // The AI service keeps its own per-session conversation memory.
    const aiRes = await aiPost(
      '/chat',
      {
        question, doc_ids: docIds,
        bot_id: bot._id.toString(), session_id: sessionId,
        bot_type: bot.type,
        bot_name: bot.theme?.botName || bot.name,
        custom_instructions: bot.customInstructions,
        chat_model,
        connectors,
        token_budget: tokenBudget,
      },
      { responseType: 'stream', timeout: 120000 },
    );

    // No abort-on-disconnect, deliberately: the AI service generates the FULL
    // answer before it starts streaming words, so by first byte the LLM cost
    // is already incurred — destroying the stream here would save nothing and
    // would skip the 'end' handler that records Message rows and TokenUsage
    // (i.e. a send-then-abort loop would chat for free). Writes to a closed
    // res are no-ops, so letting the stream finish is safe.
    // The visitor's stream is closed the moment the AI service reports the
    // answer complete (its first [TOKENS] line). The service then writes
    // conversation memory and sends a final [TOKENS] with that usage added,
    // and that final figure is what is billed in the 'end' handler below.
    // Closing early takes the 1-2 s memory write off every reply.
    let finishing = null;
    const finish = () => {
      if (!finishing) {
        finishing = (async () => {
          if (!fullAnswer) {
            const fallback = "I'm sorry, I wasn't able to generate a response. Please try again.";
            res.write(`data: ${JSON.stringify({ content: fallback })}\n\n`);
            fullAnswer = fallback;
          }

          const sources = await resolveSourceLinks(bot, Array.isArray(tokenData?.sources) ? tokenData.sources.slice(0, 12) : []);
          if (bot.deploymentMode === 'pwa' && sources.length) {
            res.write(`data: ${JSON.stringify({ sources })}\n\n`);
          }
          res.write('data: [DONE]\n\n');
          res.end();
          return sources;
        })();
      }
      return finishing;
    };
    const processChunk = makeStreamProcessor({
      onStatus: (status) => {
        res.write(`data: ${JSON.stringify({ status })}\n\n`);
      },
      onContent: (content) => {
        fullAnswer += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      },
      onTokens: (parsed) => { tokenData = parsed; finish().catch((e) => console.error('[chat] finish failed:', e.message)); },
    });
    aiRes.data.on('data', processChunk);
    aiRes.data.on('end', async () => {
      const latencyMs = Date.now() - startTime;

      const sources = await finish();
      if (question && fullAnswer) {
        try {
          // Billing first — a partial failure must not skip the usage row
          // for an answer already delivered (see widgetService).
          const inputTokens = tokenData?.input || 0;
          const outputTokens = tokenData?.output || 0;
          if (inputTokens > 0 || outputTokens > 0) {
            const model = tokenData?.model || '';
            await TokenUsage.create({
              user: bot.owner, bot: bot._id, project: bot.project, sessionId,
              inputTokens, outputTokens, totalTokens: inputTokens + outputTokens,
              credits: tokensToCredits(inputTokens + outputTokens),
              model, source: sessionId === 'preview' ? 'preview' : 'api',
              estimatedCostUsd: estimateCost(inputTokens, outputTokens, model),
              latencyMs,
            });
            maybeSendCreditAlerts(bot); // 90% / 100% emails, once per window
          }
          await Message.create([
            { bot: bot._id, sessionId, role: 'user', content: question },
            { bot: bot._id, sessionId, role: 'assistant', content: fullAnswer, latencyMs, sources, sourcesUsed: sources.map((x) => x.name) },
          ]);
          await Session.findOneAndUpdate(
            { bot: bot._id, sessionId },
            {
              $setOnInsert: { source: sessionId === 'preview' ? 'preview' : 'api', tags: sessionId === 'preview' ? ['test'] : [] },
              $inc: { messageCount: 2 },
              $set: { endedAt: new Date() },
            },
            { upsert: true },
          );
        } catch (e) {
          console.error('Failed to save messages:', e.message);
        }
      }
      await reservation.release();
    });
    aiRes.data.on('error', () => {
      res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
      res.end();
      reservation.release().catch(() => {});
    });
  } catch {
    res.write(`data: ${JSON.stringify({ error: 'AI service unavailable' })}\n\n`);
    res.end();
    if (reservation) await reservation.release().catch(() => {});
  }
};

const getHistory = async (botId, userId, { sessionId, limit = 50 }) => {
  await ensureBotOwnership(botId, userId);
  const query = { bot: botId };
  if (sessionId) query.sessionId = sessionId;
  const cappedLimit = Math.min(Number(limit) || 50, 200);
  // A turn's user message and reply are written together and share a
  // timestamp — _id (insertion order) breaks the tie so the question
  // always precedes its answer.
  const messages = await Message.find(query).sort({ createdAt: -1, _id: -1 }).limit(cappedLimit);
  return messages.reverse();
};

module.exports = { streamChat, getHistory, ensureBotOwnership };
