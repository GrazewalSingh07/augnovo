const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');

// Brand logo shipped with the backend — embedded inline (CID) so it renders
// in all major clients without public hosting.
const LOGO_PATH = path.join(__dirname, '../augnovo-logo.png');
const LOGO_CID = 'augnovo-logo';

// SMTP via Google Workspace (Gmail) — the no-reply@augnovo.com mailbox.
// (History: SES verification stayed stuck in review; Hostinger was used for a
// while and then dropped when the mailbox moved to Google Workspace.)
//
// Env vars:
//   SMTP_HOST   — smtp.gmail.com
//   SMTP_PORT   — 465 (SSL) or 587 (STARTTLS)
//   SMTP_USER   — the mailbox address, e.g. no-reply@augnovo.com
//   SMTP_PASS   — a Google App Password (2-Step Verification → App passwords);
//                 the mailbox login password is rejected with 535 5.7.8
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
  // Attach the logo whenever the branded template is in use
  const attachments = html && html.includes(`cid:${LOGO_CID}`) && fs.existsSync(LOGO_PATH)
    ? [{ filename: 'augnovo-logo.png', path: LOGO_PATH, cid: LOGO_CID }]
    : undefined;
  try {
    await transport.sendMail({
      from,
      to,
      subject,
      html,
      replyTo: replyTo || undefined,
      attachments,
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

const FONT = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif";

/**
 * Branded transactional email (Augnovo template). All emails — codes, links,
 * notifications — go through this so they share the same look.
 *
 * All string options are treated as HTML — pass user data through escapeHtml.
 *   title       — <title> tag
 *   preheader   — hidden inbox preview line
 *   heading     — H1 inside the card
 *   intro       — paragraph under the heading
 *   code        — optional one-time code (renders the code panel)
 *   codeNote    — small line under the code (e.g. "Valid for 10 minutes")
 *   cta         — optional { label, url } → gradient button
 *   bodyHtml    — optional free-form block between intro and sign-off
 *   signoff     — defaults to "The Augnovo team"
 *   footerNote  — small grey line below the card
 */
const renderBrandedEmail = ({
  title = 'Augnovo',
  preheader = '',
  heading,
  intro = '',
  code = null,
  codeNote = '',
  cta = null,
  bodyHtml = '',
  signoff = 'The Augnovo team',
  footerNote = 'You received this email because of activity on your Augnovo account.',
} = {}) => {
  const codePanel = code ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td height="4" bgcolor="#5752D9" style="height:4px; line-height:4px; font-size:0; background-color:#5752D9; background-image:linear-gradient(90deg, #635EF2, #26158C); border-radius:12px 12px 0 0;">&nbsp;</td>
                </tr>
                <tr>
                  <td align="center" bgcolor="#f6f5ff" style="background:#f6f5ff; border:1px solid #e3e1fb; border-top:0; border-radius:0 0 12px 12px; padding:30px 16px 26px;">
                    <div class="code" style="font-family:${FONT}; font-size:40px; line-height:48px; font-weight:700; letter-spacing:14px; color:#221574; font-variant-numeric:tabular-nums; padding-left:14px;">${code}</div>
                    ${codeNote ? `<div style="margin-top:10px; font-family:${FONT}; font-size:13px; line-height:20px; color:#7c79a0;">${codeNote}</div>` : ''}
                  </td>
                </tr>
              </table>` : '';

  const ctaButton = cta ? `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:6px auto 0;">
                <tr>
                  <td align="center" bgcolor="#5752D9" style="background-color:#5752D9; background-image:linear-gradient(135deg, #635EF2 0%, #26158C 100%); border-radius:10px;">
                    <a href="${cta.url}" target="_blank" style="display:inline-block; padding:14px 36px; font-family:${FONT}; font-size:15px; line-height:20px; font-weight:600; color:#ffffff; text-decoration:none;">${cta.label}</a>
                  </td>
                </tr>
              </table>` : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <title>${title}</title>
  <style>
    body { margin:0; padding:0; background:#f1f0f7; }
    a { text-decoration:none; }
    @media only screen and (max-width:620px) {
      .container { width:100% !important; }
      .px { padding-left:28px !important; padding-right:28px !important; }
      .code { font-size:34px !important; letter-spacing:10px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background:#f1f0f7;">

  <!-- Preheader (inbox preview text, hidden) -->
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all;">
    ${escapeHtml(String(preheader || ''))}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f0f7" style="background:#f1f0f7;">
    <tr>
      <td align="center" style="padding:40px 12px;">

        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px;">

          <!-- Header -->
          <tr>
            <td class="px" bgcolor="#4540A5" style="background-color:#4540A5; background-image:linear-gradient(135deg, #635EF2 0%, #5752D9 25%, #4540A5 50%, #26158C 75%, #221574 100%); border-radius:16px 16px 0 0; padding:40px 48px;">
              <a href="https://augnovo.com" target="_blank" style="text-decoration:none;">
                <img src="cid:${LOGO_CID}" width="150" alt="AUGNOVO"
                     style="display:block; width:150px; height:auto; border:0; color:#ffffff; font:bold 20px Arial, sans-serif; letter-spacing:4px;">
              </a>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td class="px" bgcolor="#ffffff" style="background:#ffffff; padding:48px 48px 44px; font-family:${FONT}; color:#1b1740;">

              <h1 style="margin:0 0 14px; font-size:26px; line-height:34px; font-weight:700; letter-spacing:-0.3px; color:#1b1740;">
                ${heading}
              </h1>
              ${intro ? `<p style="margin:0 0 32px; font-size:15px; line-height:24px; color:#5b5875;">${intro}</p>` : ''}
              ${codePanel}
              ${ctaButton}
              ${bodyHtml ? `<div style="margin:28px 0 0; font-size:14px; line-height:22px; color:#1b1740;">${bodyHtml}</div>` : ''}

              <p style="margin:36px 0 0; font-size:14px; line-height:22px; color:#5b5875;">
                ${signoff}
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="px" bgcolor="#221574" style="background-color:#221574; background-image:linear-gradient(135deg, #26158C 0%, #221574 100%); border-radius:0 0 16px 16px; padding:28px 48px; font-family:${FONT}; text-align:center;">
              <p style="margin:0 0 10px; font-size:13px; line-height:20px;">
                <a href="https://augnovo.com" target="_blank" style="color:#ffffff; text-decoration:none;">augnovo.com</a>
                <span style="color:#6d66c4;">&nbsp;&nbsp;&middot;&nbsp;&nbsp;</span>
                <a href="https://app.augnovo.com/privacy" target="_blank" style="color:#ffffff; text-decoration:none;">Privacy Policy</a>
                <span style="color:#6d66c4;">&nbsp;&nbsp;&middot;&nbsp;&nbsp;</span>
                <a href="https://app.augnovo.com/terms" target="_blank" style="color:#ffffff; text-decoration:none;">Terms of Service</a>
              </p>
              <p style="margin:0; font-size:12px; line-height:18px; color:#aaa5e6;">
                &copy; ${new Date().getFullYear()} Augnovo. All rights reserved.
              </p>
            </td>
          </tr>

          <!-- Below-card note -->
          <tr>
            <td align="center" style="padding:20px 24px 0; font-family:${FONT}; font-size:12px; line-height:18px; color:#9895b3;">
              ${footerNote}
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
};

/** Convenience: render the branded template and send in one call. */
const sendBrandedEmail = async ({ to, subject, replyTo, ...templateOpts }) => {
  return sendEmail({
    to,
    subject,
    replyTo,
    html: renderBrandedEmail({ title: subject, ...templateOpts }),
  });
};

module.exports = { sendEmail, sendBrandedEmail, renderBrandedEmail, escapeHtml };
