const nodemailer = require('nodemailer');

// Hostinger SMTP (or any SMTP provider). SES was replaced because SES domain
// verification kept getting stuck in review. Hostinger gives us the sender
// address that matches the mailbox we already own.
//
// Env vars:
//   SMTP_HOST   — e.g. smtp.hostinger.com
//   SMTP_PORT   — 465 (SSL) or 587 (STARTTLS)
//   SMTP_USER   — the mailbox address, e.g. noreply@augnovo.com
//   SMTP_PASS   — that mailbox's password
//   SMTP_FROM   — optional; defaults to SMTP_USER
let cachedTransport = null;
const getTransport = () => {
  if (cachedTransport) return cachedTransport;
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  if (!host || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  cachedTransport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return cachedTransport;
};

/**
 * Send a transactional HTML email. Fire-and-forget friendly — logs and
 * swallows errors so callers don't have to.
 */
const sendEmail = async ({ to, subject, html, replyTo }) => {
  if (!to) return;
  const transport = getTransport();
  if (!transport) {
    console.warn(`[email] SMTP not configured — would send "${subject}" to ${to}`);
    return;
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  try {
    await transport.sendMail({
      from,
      to,
      subject,
      html,
      replyTo: replyTo || undefined,
    });
  } catch (err) {
    console.error(`[email] send to ${to} failed:`, err.message);
    throw err;
  }
};

const escapeHtml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

module.exports = { sendEmail, escapeHtml };
