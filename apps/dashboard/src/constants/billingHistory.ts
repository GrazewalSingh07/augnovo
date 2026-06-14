export interface Invoice {
  id: string;
  date: string;
  amount: string;
  status: 'Paid' | 'Pending' | 'Failed';
}

export const INVOICES: Invoice[] = [
  { id: 'INV-2026-06', date: 'Jun 1, 2026',  amount: '$499.00', status: 'Paid' },
  { id: 'INV-2026-05', date: 'May 1, 2026',  amount: '$499.00', status: 'Paid' },
  { id: 'INV-2026-04', date: 'Apr 1, 2026',  amount: '$499.00', status: 'Paid' },
  { id: 'INV-2026-03', date: 'Mar 1, 2026',  amount: '$499.00', status: 'Paid' },
];
