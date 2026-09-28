const express = require('express');
const { Project, TeamMember, TeamInvite, User } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireProjectRole } = require('../middleware/teamAuth');
const { requireFeature, checkQuota } = require('../middleware/entitlements');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');

const router = express.Router();
router.use(protect);

// ──────────────────────────────────────────────
// Invite Handling (for the invited user)
// No teamEnabled gate — invitee may be on any plan
// ──────────────────────────────────────────────

// GET /api/team/invites — list pending invites for current user
router.get('/team/invites', async (req, res) => {
  const invites = await TeamInvite.find({
    email: req.user.email,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  })
    .populate('project', 'name')
    .populate('invitedBy', 'name email')
    .sort({ createdAt: -1 });

  res.json(invites);
});

// POST /api/team/invites/:token/accept — accept invite
router.post('/team/invites/:token/accept', async (req, res) => {
  const invite = await TeamInvite.findOne({
    token: req.params.token,
    status: 'pending',
  });

  if (!invite) return res.status(404).json({ message: 'Invite not found or already used' });

  if (invite.expiresAt < new Date()) {
    await TeamInvite.updateOne({ _id: invite._id, status: 'pending' }, { $set: { status: 'expired' } });
    return res.status(400).json({ message: 'Invite has expired' });
  }

  if (req.user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return res.status(403).json({ message: `This invite was sent to ${invite.email}. Please log in with that account to accept it.` });
  }

  // Membership FIRST, invite second. The upsert is idempotent, so a failure
  // after it leaves the invite pending and the link retryable; the reverse
  // order burned the invite when the member write failed. Upsert, not
  // create: a previously REMOVED member re-joining flips their record back
  // to active instead of colliding with the unique {project,user} index
  // (which made removed members permanently un-invitable).
  const member = await TeamMember.findOneAndUpdate(
    { project: invite.project, user: req.user._id },
    {
      $set: { role: invite.role, status: 'active', invitedBy: invite.invitedBy, invitedAt: new Date() },
    },
    { upsert: true, new: true },
  );

  // Mark accepted — if a concurrent accept already did, both requests
  // upserted the same membership, so either way the caller is a member.
  await TeamInvite.updateOne({ _id: invite._id, status: 'pending' }, { $set: { status: 'accepted' } });

  res.json(member);
});

// POST /api/team/invites/:token/decline — decline invite
router.post('/team/invites/:token/decline', async (req, res) => {
  const invite = await TeamInvite.findOneAndUpdate(
    { token: req.params.token, status: 'pending', email: String(req.user.email || '').toLowerCase() },
    { $set: { status: 'expired' } },
  );
  if (!invite) return res.status(404).json({ message: 'Invite not found or already used' });

  res.json({ message: 'Invite declined' });
});

// ──────────────────────────────────────────────
// Team Management (project owner / admin only)
// Requires teamEnabled on the owner's plan
// ──────────────────────────────────────────────

// GET /api/projects/:projectId/team — list team members
router.get(
  '/projects/:projectId/team',
  requireFeature('teamEnabled'),
  requireProjectRole('owner', 'admin', 'editor', 'viewer'),
  async (req, res) => {
    const { projectId } = req.params;

    const members = await TeamMember.find({ project: projectId, status: 'active' })
      .populate('user', 'name email')
      .populate('invitedBy', 'name email')
      .sort({ createdAt: 1 });

    // Also include the project owner as a pseudo-member
    const project = await Project.findById(projectId).populate('owner', 'name email');

    const pendingInvites = await TeamInvite.find({ project: projectId, status: 'pending' })
      .populate('invitedBy', 'name email')
      .sort({ createdAt: -1 });

    res.json({ owner: project.owner, members, pendingInvites });
  }
);

// POST /api/projects/:projectId/team/invite — send invite
router.post(
  '/projects/:projectId/team/invite',
  requireFeature('teamEnabled'),
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { projectId } = req.params;
    const { role } = req.body;
    let email;
    try { email = require('../utils/validate').email(req.body.email, 'Email', { required: true }); } catch (e) { return res.status(400).json({ message: e.message }); }

    if (!email || !role) {
      return res.status(400).json({ message: 'Email and role are required' });
    }

    if (!['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const projectDoc = await Project.findById(projectId);
    if (!projectDoc) return res.status(404).json({ message: 'Project not found' });

    // Seat quota belongs to the project OWNER's plan — an admin sending the
    // invite must not be checked against their own (possibly free) plan.
    const quotaErr = await checkQuota(projectDoc.owner, 'teamMembers');
    if (quotaErr) throw quotaErr;

    // Check if user is already a member
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      const existingMember = await TeamMember.findOne({
        project: projectId,
        user: existingUser._id,
        status: 'active',
      });
      if (existingMember) {
        return res.status(400).json({ message: 'User is already a team member' });
      }

      if (projectDoc.owner.toString() === existingUser._id.toString()) {
        return res.status(400).json({ message: 'Cannot invite the project owner' });
      }
    }

    // Check for existing pending invite
    const existingInvite = await TeamInvite.findOne({
      project: projectId,
      email: email.toLowerCase(),
      status: 'pending',
    });
    if (existingInvite) {
      return res.status(400).json({ message: 'An invite is already pending for this email' });
    }

    const invite = await TeamInvite.create({
      project: projectId,
      email: email.toLowerCase(),
      role,
      invitedBy: req.user._id,
    });

    // Send invite email — fire and forget so a mail failure doesn't break the API response
    const dashboardUrl = process.env.DASHBOARD_URL || 'https://app.augnovo.com';
    const inviteUrl = `${dashboardUrl}/invites/${invite.token}`;
    const inviterName = escapeHtml(req.user.name || req.user.email);
    const projectName = escapeHtml(projectDoc?.name || 'a project');
    const roleName = role.charAt(0).toUpperCase() + role.slice(1);

    sendBrandedEmail({
      to: email.toLowerCase(),
      subject: `${inviterName} invited you to ${projectName} on Augnovo`,
      preheader: `${inviterName} invited you to join ${projectName} on Augnovo.`,
      heading: "You've been invited",
      intro: `<strong>${inviterName}</strong> invited you to join <strong>${projectName}</strong> on Augnovo as <strong>${roleName}</strong>.`,
      cta: { label: 'Accept invitation', url: escapeHtml(inviteUrl) },
      bodyHtml: `<p style="margin:0;color:#9895b3;font-size:11px;word-break:break-all;">Or copy this link: ${escapeHtml(inviteUrl)}</p>`,
      footerNote: "This invite expires in 7 days. If you didn't expect it, you can safely ignore this email.",
    }).catch(e => console.error('[team-invite] email failed:', e.message));

    res.status(201).json(invite);
  }
);

// DELETE /api/projects/:projectId/team/:memberId — remove team member
router.delete(
  '/projects/:projectId/team/:memberId',
  requireFeature('teamEnabled'),
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { memberId } = req.params;

    // Scope to THIS project — requireProjectRole authorized :projectId, so the
    // member being mutated must belong to it (no cross-tenant reach via id)
    const member = await TeamMember.findOne({ _id: memberId, project: req.params.projectId });
    if (!member) return res.status(404).json({ message: 'Member not found' });

    // Prevent removing the owner role
    if (member.role === 'owner') {
      return res.status(400).json({ message: 'Cannot remove the owner' });
    }

    member.status = 'removed';
    await member.save();

    res.json({ message: 'Member removed' });
  }
);

// PUT /api/projects/:projectId/team/:memberId — update role
router.put(
  '/projects/:projectId/team/:memberId',
  requireFeature('teamEnabled'),
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { memberId } = req.params;
    const { role } = req.body;

    if (!role || !['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ message: 'Valid role is required (admin, editor, viewer)' });
    }

    const member = await TeamMember.findOne({ _id: memberId, project: req.params.projectId });
    if (!member) return res.status(404).json({ message: 'Member not found' });

    if (member.role === 'owner') {
      return res.status(400).json({ message: 'Cannot change owner role' });
    }

    member.role = role;
    await member.save();

    res.json(member);
  }
);

// DELETE /api/projects/:projectId/team/invites/:inviteId — cancel a pending invite
router.delete(
  '/projects/:projectId/team/invites/:inviteId',
  requireFeature('teamEnabled'),
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const invite = await TeamInvite.findOneAndUpdate(
      { _id: req.params.inviteId, project: req.params.projectId, status: 'pending' },
      { $set: { status: 'expired' } },
    );
    if (!invite) return res.status(404).json({ message: 'Invite not found' });

    res.json({ message: 'Invite cancelled' });
  }
);

module.exports = router;
