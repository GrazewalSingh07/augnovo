const { Project, TeamMember } = require('@augnovo/db');

/**
 * Factory function that returns middleware to check project-level role access.
 * Usage: requireProjectRole('admin', 'owner')
 *
 * The check order:
 * 1. If the user is the project owner -> always allowed
 * 2. If the user has an active TeamMember record with a matching role -> allowed
 * 3. Otherwise -> 403
 */
const requireProjectRole = (...roles) => async (req, res, next) => {
  try {
    const projectId = req.params.projectId || req.params.id;
    if (!projectId) return res.status(400).json({ message: 'Project ID is required' });

    const project = await Project.findById(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    // Project owner always has full access
    if (project.owner.toString() === req.user._id.toString()) return next();

    // Check team membership
    const member = await TeamMember.findOne({
      project: projectId,
      user: req.user._id,
      status: 'active',
    });

    if (member && roles.includes(member.role)) return next();

    return res.status(403).json({ message: 'Insufficient permissions' });
  } catch (err) {
    return res.status(500).json({ message: 'Permission check failed' });
  }
};

module.exports = { requireProjectRole };
