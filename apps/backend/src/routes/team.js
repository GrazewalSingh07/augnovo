const express = require('express');
const { Project, TeamMember, TeamInvite, User } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireProjectRole } = require('../middleware/teamAuth');
const { requireFeature } = require('../middleware/entitlements');

const router = express.Router();
router.use(protect);
router.use(requireFeature('teamEnabled'));

// ──────────────────────────────────────────────
// Team Management (project owner / admin only)
// ──────────────────────────────────────────────

// GET /api/projects/:projectId/team — list team members
router.get(
  '/projects/:projectId/team',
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
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { projectId } = req.params;
    const { email, role } = req.body;

    if (!email || !role) {
      return res.status(400).json({ message: 'Email and role are required' });
    }

    if (!['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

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

      // Check if they are the project owner
      const project = await Project.findById(projectId);
      if (project.owner.toString() === existingUser._id.toString()) {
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

    res.status(201).json(invite);
  }
);

// DELETE /api/projects/:projectId/team/:memberId — remove team member
router.delete(
  '/projects/:projectId/team/:memberId',
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { memberId } = req.params;

    const member = await TeamMember.findById(memberId);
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
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const { memberId } = req.params;
    const { role } = req.body;

    if (!role || !['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ message: 'Valid role is required (admin, editor, viewer)' });
    }

    const member = await TeamMember.findById(memberId);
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
  requireProjectRole('owner', 'admin'),
  async (req, res) => {
    const invite = await TeamInvite.findById(req.params.inviteId);
    if (!invite) return res.status(404).json({ message: 'Invite not found' });

    invite.status = 'expired';
    await invite.save();

    res.json({ message: 'Invite cancelled' });
  }
);

// ──────────────────────────────────────────────
// Invite Handling (for the invited user)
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
    invite.status = 'expired';
    await invite.save();
    return res.status(400).json({ message: 'Invite has expired' });
  }

  // Verify the current user's email matches the invite
  if (req.user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return res.status(403).json({ message: 'This invite is for a different email address' });
  }

  // Create team member record
  const member = await TeamMember.create({
    project: invite.project,
    user: req.user._id,
    role: invite.role,
    invitedBy: invite.invitedBy,
  });

  invite.status = 'accepted';
  await invite.save();

  res.json(member);
});

// POST /api/team/invites/:token/decline — decline invite
router.post('/team/invites/:token/decline', async (req, res) => {
  const invite = await TeamInvite.findOne({
    token: req.params.token,
    status: 'pending',
  });

  if (!invite) return res.status(404).json({ message: 'Invite not found or already used' });

  invite.status = 'expired';
  await invite.save();

  res.json({ message: 'Invite declined' });
});

module.exports = router;
