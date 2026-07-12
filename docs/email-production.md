# Getting OTP emails to deliver in production

Right now emails only reach the AWS account owner's own address. That's because AWS SES starts every account in the **sandbox**, where you can send only to emails you've explicitly verified. To send to any user who registers, you need to (a) request production access from AWS, and (b) verify a sending domain with proper DKIM + DMARC so mailbox providers accept your mail.

This is the step-by-step. Two paths:
1. **SES production** — cheapest, best long-term.
2. **Resend / Postmark** — fastest to get working (~15 min), use as an interim if the SES review takes days.

---

## Path 1 — Move AWS SES out of sandbox

### Step 1: Verify your sending domain (~15 min)

Sending from a verified domain (rather than an individual email) is required for production and produces the best deliverability.

1. AWS console → **SES** → **Configuration** → **Identities** → **Create identity** → **Domain**.
2. Enter `augnovo.com`.
3. Enable **DKIM signing** and pick **Easy DKIM**. AWS gives you 3 CNAME records.
4. Add those 3 CNAMEs at your DNS provider. Wait 5-20 min. SES marks the identity **Verified**.

### Step 2: Verify a `MAIL FROM` domain and add SPF + DMARC (~10 min)

1. On the domain identity → **Custom MAIL FROM domain** → set `bounce.augnovo.com` (or `mail.`).
2. Add the MX and TXT (SPF) records AWS gives you at your DNS provider.
3. Add a DMARC record at your DNS provider — one TXT record on `_dmarc.augnovo.com`:
   ```
   v=DMARC1; p=none; rua=mailto:dmarc-reports@augnovo.com
   ```
   Start with `p=none` for two weeks so you can see reports; move to `p=quarantine` or `reject` once the reports look clean.

### Step 3: Request production access (~24-48 hr AWS review)

1. AWS console → **SES** → **Account dashboard** → **Request production access**.
2. Fill the form:
   - **Mail type**: Transactional.
   - **Website URL**: `https://augnovo.com`.
   - **Use case description** — be concrete. Example:
     > Augnovo is a SaaS platform that lets businesses embed AI chatbots on their websites. We send transactional emails only: (1) email verification during signup, (2) password reset codes, (3) lead-capture notifications when a visitor fills a form on a customer's chatbot. Recipients always initiated the interaction — either they signed up, requested a reset, or filled a form on a page owned by our customer. We handle bounces via SNS and automatically stop sending to bounced or complained addresses.
   - **Compliance with anti-spam**: yes; include a link to your `/privacy` policy.
3. Submit. AWS usually responds in 24 hours. Two possible outcomes:
   - Approved → your sending limit goes from 200/day (sandbox) to 50,000/day (default production tier, upgradable).
   - "We need more details" → they'll ask about bounce handling. Reply with what you'll add in Step 4.

### Step 4: Handle bounces and complaints (~30 min)

AWS approves faster (and won't put you back in a suspended state later) when you handle bounces properly. Setup:

1. AWS → **SNS** → create a topic `ses-notifications`.
2. AWS → **SES** → your domain identity → **Notifications** → point Bounce + Complaint at that SNS topic.
3. Point SNS at a backend webhook — new route:
   ```
   POST /api/webhooks/ses  (raw JSON, verify SNS signature, log the offender, add to a `suppressed` collection)
   ```
4. In `sendEmail()` (already at `apps/backend/src/utils/email.js`), check the suppressed list before sending — silently skip suppressed addresses.

This is ~50 lines of code total. I can build it when you're ready.

### Step 5: Update `.env` and test

Once approved, the same `SES_FROM_EMAIL` and AWS credentials keep working — but now emails deliver to any address. Test by:
1. Register a new account with a non-verified email address.
2. Watch your CloudWatch → SES logs — you should see `Send` events, not `Reject` (which is what sandbox does).
3. Confirm receipt in the recipient's inbox.

---

## Path 2 — Interim: Resend (fastest, ~15 min)

If you need working prod emails today and can't wait on AWS review, use **Resend**. Their onboarding is minutes rather than days:

1. Sign up at `resend.com`.
2. Add + verify `augnovo.com` (same DKIM/SPF steps, but Resend's UI walks you through).
3. Grab an API key.
4. Add `RESEND_API_KEY=...` to `apps/backend/.env`.
5. In `apps/backend/src/utils/email.js`, add a Resend transport and switch based on env:
   ```js
   const useResend = !!process.env.RESEND_API_KEY;
   if (useResend) {
     await fetch('https://api.resend.com/emails', {
       method: 'POST',
       headers: {
         Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
         'Content-Type': 'application/json',
       },
       body: JSON.stringify({ from: fromEmail, to, subject, html }),
     });
   } else {
     await ses.send(new SendEmailCommand({ ... }));
   }
   ```
6. Free tier: 3,000 emails/month, 100/day. Enough for early-stage. First paid tier is $20/mo for 50k emails.

You get working prod emails while SES review runs, then flip back to SES (or stay on Resend if you prefer their DX).

---

## Postmark — the other quality option

Same idea, slightly more expensive but the transactional email specialist. Same setup shape. Free tier is smaller (100/mo) so mostly relevant if you're paying. Best deliverability of the three IMO.

---

## Debugging: an email you expected didn't arrive

1. **Check the sender logs** — in AWS console → SES → **Reputation and event publishing** → look at Send / Bounce / Complaint counts. A `Bounce` on the recipient means the address doesn't exist or the receiving server rejected the mail.
2. **Check Spam / Junk** — during the first few weeks after a new domain starts sending, some recipient providers (Gmail especially) will filter to spam until they build trust. Warm up by asking early users to mark as "Not spam" and reply.
3. **Check SPF / DKIM / DMARC alignment** — [mail-tester.com](https://www.mail-tester.com) is the easiest quick check: send a test to the address they give you, they score deliverability.
4. **Check the from address** — if `SES_FROM_EMAIL` is `noreply@augnovo.com` but your DKIM is on `augnovo.com`, that's fine. If it's on a domain that doesn't have DKIM records set up, mail providers will reject.

---

## What's already wired

- `apps/backend/src/utils/email.js` — reusable `sendEmail({ to, subject, html })` (added earlier for lead notifications).
- `apps/backend/src/services/otpService.js` — sends OTPs via SES for registration + reset flows.
- `apps/backend/src/services/widgetService.js` — fires lead-notification emails via the same helper.

All three land in the same SES sandbox until you follow Step 3 above.
