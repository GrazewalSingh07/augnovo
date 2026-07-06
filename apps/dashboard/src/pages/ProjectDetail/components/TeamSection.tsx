import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, UserPlus, Trash2, Mail, Clock } from 'lucide-react';
import api from '@/services/client';
import { useToast } from '@/components/ui/Toast';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Modal from '@/components/ui/Modal';

interface TeamMember {
  _id: string;
  user: { _id: string; name: string; email: string };
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  invitedBy?: { name: string; email: string };
  createdAt: string;
}

interface PendingInvite {
  _id: string;
  email: string;
  role: string;
  invitedBy?: { name: string; email: string };
  createdAt: string;
}

interface TeamData {
  owner: { _id: string; name: string; email: string };
  members: TeamMember[];
  pendingInvites: PendingInvite[];
}

const ROLE_BADGE_VARIANT: Record<string, 'purple' | 'blue' | 'green' | 'gray'> = {
  owner: 'purple',
  admin: 'blue',
  editor: 'green',
  viewer: 'gray',
};

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
] as const;

export default function TeamSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const { toast, confirm } = useToast();
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('viewer');

  const { data: team, isLoading } = useQuery<TeamData>({
    queryKey: ['project-team', projectId],
    queryFn: () => api.get(`/projects/${projectId}/team`).then(r => r.data),
    enabled: !!projectId,
  });

  const invalidateTeam = () => queryClient.invalidateQueries({ queryKey: ['project-team', projectId] });

  const inviteMutation = useMutation({
    mutationFn: (payload: { email: string; role: string }) =>
      api.post(`/projects/${projectId}/team/invite`, payload),
    onSuccess: () => {
      toast('Invite sent successfully', 'success');
      setInviteEmail('');
      setInviteRole('viewer');
      setShowInvite(false);
      invalidateTeam();
    },
    onError: (err: any) => {
      toast(err.response?.data?.message || 'Failed to send invite', 'error');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      api.delete(`/projects/${projectId}/team/${memberId}`),
    onSuccess: () => {
      toast('Member removed', 'success');
      invalidateTeam();
    },
    onError: () => toast('Failed to remove member', 'error'),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      api.put(`/projects/${projectId}/team/${memberId}`, { role }),
    onSuccess: () => {
      toast('Role updated', 'success');
      invalidateTeam();
    },
    onError: () => toast('Failed to update role', 'error'),
  });

  const cancelInviteMutation = useMutation({
    mutationFn: (inviteId: string) =>
      api.delete(`/projects/${projectId}/team/invites/${inviteId}`),
    onSuccess: () => {
      toast('Invite cancelled', 'success');
      invalidateTeam();
    },
    onError: () => toast('Failed to cancel invite', 'error'),
  });

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    inviteMutation.mutate({ email: inviteEmail.trim(), role: inviteRole });
  };

  const handleRemove = async (member: TeamMember) => {
    if (!(await confirm(`Remove ${member.user.name} from this project?`))) return;
    removeMutation.mutate(member._id);
  };

  const handleRoleChange = (memberId: string, newRole: string) => {
    updateRoleMutation.mutate({ memberId, role: newRole });
  };

  const handleCancelInvite = async (invite: PendingInvite) => {
    if (!(await confirm(`Cancel invite for ${invite.email}?`))) return;
    cancelInviteMutation.mutate(invite._id);
  };

  if (isLoading) {
    return (
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="h-6 w-32 bg-white/5 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-bold">Team Members</h2>
          <div className="w-8 h-0.5 bg-accent rounded-full" />
        </div>
        <Button size="sm" onClick={() => setShowInvite(true)}>
          <UserPlus size={14} />
          Invite Member
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-left text-muted text-xs border-b border-border">
              <th className="px-5 py-3 font-medium">Member</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {/* Project owner row */}
            {team?.owner && (
              <tr className="border-b border-border/50">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={team.owner.name} size="sm" />
                    <div>
                      <p className="text-white text-sm font-medium">{team.owner.name}</p>
                      <p className="text-muted text-xs">{team.owner.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <Badge variant="purple">Owner</Badge>
                </td>
                <td className="px-5 py-3 text-right">
                  <span className="text-dim text-xs">--</span>
                </td>
              </tr>
            )}

            {/* Team members */}
            {team?.members.map((member) => (
              <tr key={member._id} className="border-b border-border/50">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={member.user.name} size="sm" />
                    <div>
                      <p className="text-white text-sm font-medium">{member.user.name}</p>
                      <p className="text-muted text-xs">{member.user.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <select
                    value={member.role}
                    onChange={(e) => handleRoleChange(member._id, e.target.value)}
                    className="appearance-none bg-transparent border border-border rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-accent cursor-pointer"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-card">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-5 py-3 text-right">
                  <button
                    onClick={() => handleRemove(member)}
                    className="text-muted hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-white/5"
                    title="Remove member"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}

            {/* Pending invites */}
            {team?.pendingInvites.map((invite) => (
              <tr key={invite._id} className="border-b border-border/50 opacity-60">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                      <Mail size={14} className="text-muted" />
                    </div>
                    <div>
                      <p className="text-white text-sm font-medium">{invite.email}</p>
                      <div className="flex items-center gap-1 text-muted text-xs">
                        <Clock size={10} />
                        <span>Pending</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <Badge variant={ROLE_BADGE_VARIANT[invite.role] || 'gray'}>
                    {invite.role.charAt(0).toUpperCase() + invite.role.slice(1)}
                  </Badge>
                </td>
                <td className="px-5 py-3 text-right">
                  <button
                    onClick={() => handleCancelInvite(invite)}
                    className="text-muted hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-white/5"
                    title="Cancel invite"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}

            {/* Empty state */}
            {!team?.members.length && !team?.pendingInvites.length && (
              <tr>
                <td colSpan={3} className="px-5 py-8 text-center">
                  <Users size={24} className="text-dim mx-auto mb-2" />
                  <p className="text-muted text-sm">No team members yet</p>
                  <p className="text-dim text-xs mt-1">Invite people to collaborate on this project</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Invite Modal */}
      <Modal
        open={showInvite}
        onClose={() => setShowInvite(false)}
        title="Invite Team Member"
        subtitle="Send an invitation to collaborate on this project"
        size="sm"
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <Input
            label="Email address"
            type="email"
            icon={Mail}
            placeholder="colleague@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />

          <Select
            label="Role"
            options={ROLE_OPTIONS}
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value)}
          />

          <div className="text-xs text-muted space-y-1">
            <p><strong className="text-white">Admin</strong> - Can manage team, bots, and settings</p>
            <p><strong className="text-white">Editor</strong> - Can create and edit bots and documents</p>
            <p><strong className="text-white">Viewer</strong> - Read-only access to the project</p>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowInvite(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={inviteMutation.isPending}>
              <UserPlus size={14} />
              Send Invite
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
