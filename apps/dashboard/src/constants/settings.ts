export const PROFILE_FIELDS = [
  { key: 'name', label: 'Full Name', placeholder: 'Enter your full name', disabled: true },
  { key: 'email', label: 'Email Address', placeholder: 'Enter your email', disabled: true },
  { key: 'phone', label: 'Phone Number', placeholder: '+91 98765 43210', disabled: false },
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
