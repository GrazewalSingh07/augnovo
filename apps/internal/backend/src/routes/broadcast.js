const express = require('express');
const V = require('../../../../backend/src/utils/validate');
const router = express.Router();
const { protect: auth } = require('../middleware/auth');
const { User, Subscription } = require('@augnovo/db');
const { sendEmail, renderBrandedEmail } = require('../utils/email');

// POST /api/broadcast
// Body: { subject, body, audience: 'all' | 'paid' | 'free' }
router.post('/', auth, async (req, res) => {
  let subject; let body; let audience;
  try {
    subject = V.str(req.body.subject, 'Subject', { max: 150, required: true });
    body = V.str(req.body.body, 'Body', { max: 5000, required: true, multiline: true });
    audience = V.oneOf(req.body.audience || 'all', 'Audience', ['all', 'paid', 'free']);
  } catch (e) { return res.status(400).json({ message: e.message }); }

  if (!subject || !body) {
    return res.status(400).json({ message: 'Subject and body are required' });
  }

  // Build recipient list
  let userIds = null;
  if (audience === 'paid') {
    const subs = await Subscription.find({ status: 'active' })
      .populate('plan', 'isFree')
      .lean();
    userIds = [...new Set(
      subs.filter(s => !s.plan?.isFree).map(s => String(s.user))
    )];
  } else if (audience === 'free') {
    const paidSubs = await Subscription.find({ status: 'active' })
      .populate('plan', 'isFree')
      .lean();
    const paidUserIds = new Set(
      paidSubs.filter(s => !s.plan?.isFree).map(s => String(s.user))
    );
    const allUsers = await User.find({}, '_id').lean();
    userIds = allUsers.map(u => String(u._id)).filter(id => !paidUserIds.has(id));
  }

  const query = userIds ? { _id: { $in: userIds } } : {};
  const users = await User.find(query, 'name email').lean();

  if (!users.length) {
    return res.json({ sent: 0, message: 'No users matched the audience filter' });
  }

  // Send in batches of 20 to avoid SMTP rate limits
  const BATCH = 20;
  let sent = 0;
  const failed = [];

  // Escape first, then apply the two supported markups — the body is admin
  // text but it is mass-mailed, so no raw HTML ever reaches a customer.
  const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const htmlBody = escape(body)
    .replace(/\n/g, '<br>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  const html = renderBrandedEmail({
    title: subject,
    preheader: body.slice(0, 120),
    heading: subject,
    bodyHtml: `<p style="margin:0;">${htmlBody}</p>`,
    footerNote: 'You received this email because you have an Augnovo account.',
  });

  for (let i = 0; i < users.length; i += BATCH) {
    const batch = users.slice(i, i + BATCH);
    await Promise.allSettled(
      batch.map(u =>
        sendEmail({ to: u.email, subject, html })
          .then(() => sent++)
          .catch(() => failed.push(u.email))
      )
    );
    // Small pause between batches
    if (i + BATCH < users.length) await new Promise(r => setTimeout(r, 300));
  }

  console.log(`[broadcast] sent=${sent} failed=${failed.length} subject="${subject}" audience=${audience}`);
  res.json({ sent, failed: failed.length, total: users.length });
});

// GET /api/broadcast/preview-count?audience=all|paid|free
router.get('/preview-count', auth, async (req, res) => {
  const { audience = 'all' } = req.query;
  let count;
  if (audience === 'paid') {
    const subs = await Subscription.find({ status: 'active' }).populate('plan', 'isFree').lean();
    count = new Set(subs.filter(s => !s.plan?.isFree).map(s => String(s.user))).size;
  } else if (audience === 'free') {
    const paidSubs = await Subscription.find({ status: 'active' }).populate('plan', 'isFree').lean();
    const paidIds = new Set(paidSubs.filter(s => !s.plan?.isFree).map(s => String(s.user)));
    count = await User.countDocuments({ _id: { $nin: [...paidIds] } });
  } else {
    count = await User.countDocuments({});
  }
  res.json({ count });
});

module.exports = router;
