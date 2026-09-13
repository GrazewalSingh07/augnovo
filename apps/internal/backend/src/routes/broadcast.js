const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { User, Subscription } = require('@augnovo/db');
const { sendEmail } = require('../../../../backend/src/utils/email');

// POST /api/broadcast
// Body: { subject, body, audience: 'all' | 'paid' | 'free' }
router.post('/', auth, async (req, res) => {
  const { subject, body, audience = 'all' } = req.body;

  if (!subject?.trim() || !body?.trim()) {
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

  const htmlBody = body
    .replace(/\n/g, '<br>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;color:#1a1a2e">
      <div style="background:#6366f1;padding:24px 32px;border-radius:8px 8px 0 0">
        <h1 style="color:white;margin:0;font-size:20px">Augnovo</h1>
      </div>
      <div style="background:#f8f9fa;padding:32px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none">
        <p style="margin-top:0">${htmlBody}</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
        <p style="font-size:12px;color:#999;margin-bottom:0">
          You received this email because you have an Augnovo account.<br>
          <a href="https://augnovo.com" style="color:#6366f1">augnovo.com</a>
        </p>
      </div>
    </div>`;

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
