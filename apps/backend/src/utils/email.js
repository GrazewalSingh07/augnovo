const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');

const ses = new SESClient({
  region: process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1',
});

/**
 * Send a transactional HTML email. Fire-and-forget friendly — logs and
 * swallows errors so callers don't have to.
 */
const sendEmail = async ({ to, subject, html, replyTo }) => {
  if (!to) return;
  const fromEmail = process.env.SES_FROM_EMAIL || 'noreply@augnovo.com';
  try {
    await ses.send(new SendEmailCommand({
      Source: fromEmail,
      Destination: { ToAddresses: [to] },
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
      Message: {
        Subject: { Data: subject },
        Body: { Html: { Data: html } },
      },
    }));
  } catch (err) {
    console.error(`[email] send to ${to} failed:`, err.message);
  }
};

const escapeHtml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

module.exports = { sendEmail, escapeHtml };
