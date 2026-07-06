export const PROFILE_FIELDS = [
  { key: 'name', label: 'Full Name', placeholder: 'Enter your full name' },
  { key: 'email', label: 'Email Address', placeholder: 'Enter your email' },
  { key: 'jobTitle', label: 'Job Title', placeholder: 'Enter your job title' },
  { key: 'location', label: 'Location', placeholder: 'Enter your location' },
] as const;

export const PASSWORD_FIELDS = [
  { key: 'current', label: 'Current Password', placeholder: '••••••••' },
  { key: 'new', label: 'New Password', placeholder: '••••••••' },
  { key: 'confirm', label: 'Confirm New', placeholder: '••••••••' },
] as const;

export const CANCEL_REASONS = [
  'Too expensive',
  'Not using it enough',
  'Missing features I need',
  'Switching to a competitor',
  'Technical issues',
  'Just testing / temporary project',
  'Other',
];
