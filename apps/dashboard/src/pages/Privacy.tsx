import { Link } from 'react-router-dom';
import { LegalPage, Section, UL } from '@/components/LegalPage';

// Grounded in what the product actually does (see docs/legal/README.md for
// the data inventory behind each clause). Written to the UK GDPR / DPA 2018;
// counsel review still recommended before relying on it in a dispute.

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      description="How Augnovo collects, uses, shares and protects personal data — for account holders, for the visitors who chat with bots built on Augnovo, and for content connected from Google Sheets and Google Docs."
      updated="26 September 2026"
    >
      <p className="text-gray-600 leading-relaxed mb-8">
        This policy explains what personal data Augnovo ("Augnovo", "we", "us") collects, why, who it is shared with, and what rights you have. It covers our website, the dashboard at app.augnovo.com, the chat widget and chat pages we host for our customers, and the client portal. We operate in the United Kingdom and India. This policy is written to the UK GDPR and Data Protection Act 2018 and, for people in India, to the Digital Personal Data Protection Act 2023 and the Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules 2011. Where those laws differ, you get whichever protection applies to you. Questions: <a href="mailto:support@augnovo.com" className="text-accent hover:underline">support@augnovo.com</a>.
      </p>

      <Section id="roles" title="1. Who is responsible for your data">
        <p>Augnovo has two kinds of people whose data we handle, and our role differs for each.</p>
        <UL>
          <li><b>Customers</b> (people who create an Augnovo account and build bots). For your account, billing and usage data, Augnovo is the <b>data controller</b>.</li>
          <li><b>End users</b> (visitors who chat with a bot on a customer's website, the customer's clients using a portal, and people whose information appears in content a customer connects). For that data, the <b>customer is the controller</b> and Augnovo is a <b>processor</b> acting on the customer's instructions. If you chatted with a bot on someone else's website, that website's operator decides how your data is used; contact them first. Our <Link to="/terms" className="text-accent hover:underline">Terms of Service</Link> and Data Processing Addendum set out our obligations to customers.</li>
        </UL>
      </Section>

      <Section id="collect" title="2. What we collect">
        <p><b>From customers</b></p>
        <UL>
          <li><b>Account</b>: name, email address, optional phone number, organisation name and website, a hashed password, and whether your email and phone are verified.</li>
          <li><b>Content you give the bot</b>: files you upload (PDF, DOCX, TXT, Markdown), text you paste, pages we crawl from websites you point us at, and the contents of Google Sheets and Google Docs you connect (see section 4).</li>
          <li><b>Configuration</b>: bot names, instructions, branding, lead-form fields, custom domains, team members you invite, and portal links you create.</li>
          <li><b>Billing</b>: plan, subscription status, invoices, GST or VAT details you give us, and payment history. Card, UPI and bank details are collected by our payment providers (Stripe internationally, Razorpay in India) and never reach our servers.</li>
          <li><b>Usage</b>: token counts, credits consumed, feature usage, and technical logs (timestamps, request paths, IP address, browser type) needed to run and secure the service.</li>
        </UL>
        <p><b>From end users, on behalf of customers</b></p>
        <UL>
          <li><b>Conversations</b>: every message sent to and by a bot, any thumbs-up or thumbs-down feedback, and which sources the answer used.</li>
          <li><b>Session metadata</b>: a random visitor identifier stored in the browser, the page URL and referrer where the widget was opened, device type, browser, and coarse country. We do not build cross-site profiles.</li>
          <li><b>Lead forms</b>: whatever the customer's form asks for (typically name, email, phone) and anything a visitor types into the chat, including contact details.</li>
          <li><b>Portal and chat accounts</b>: email, name, login timestamps and device information for people the customer invites to a client portal or a verified chat page.</li>
        </UL>
      </Section>

      <Section id="use" title="3. How we use it">
        <UL>
          <li>To provide the service: index your content, generate answers, keep sessions working, capture leads, serve portals on your domains, and bill you.</li>
          <li>To keep the service secure: detect abuse, prompt-injection attempts, rate-limit violations and fraud.</li>
          <li>To support you: respond to requests and investigate problems, which may involve reading conversation logs for your bots.</li>
          <li>To improve the product using aggregated, de-identified usage statistics.</li>
          <li>To send service messages (verification codes, invoices, security notices) and, with your consent where required, product news. You can opt out of news at any time.</li>
        </UL>
        <p><b>We do not sell personal data. We do not use your content or your end users' conversations to train AI models</b>, and our AI providers are contractually barred from doing so (section 5).</p>
      </Section>

      <Section id="ai" title="4. AI processing and connected Google content">
        <p><b>Answers are generated by large language models.</b> To answer a question, the relevant parts of your content and the conversation are sent to a model provider and returned. We route model calls through OpenRouter, Inc. to models operated by third parties (currently Google's Gemini family). These providers process the data only to return a response, under terms that prohibit training on it and that limit retention to abuse monitoring windows. Content is never sent to a model unless it is needed for a question.</p>
        <p><b>Google Sheets and Google Docs.</b> When you connect a sheet or document, you share it with an Augnovo-controlled service account (shown in the dashboard). We then access it read-only using the Google Sheets API and Google Docs API. Sheets are read at answer time and cached in memory for up to 60 seconds; Docs are converted to text, stored in our systems and indexed, and re-read only when you press Sync or open the Knowledge Base tab. We never write to your Google files, and access ends the moment you disconnect the source or remove the share.</p>
        <p><b>Google API Services User Data Policy.</b> Augnovo's use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Google API Services User Data Policy</a>, including the Limited Use requirements. We use Google user data only to provide and improve the connector features you have enabled, do not transfer it except as necessary to provide those features, do not use it for advertising, and do not allow humans to read it except with your consent, for security purposes, or as required by law.</p>
        <p><b>Website crawling.</b> When you ask us to crawl a website, we fetch the pages you select using our own crawler. You confirm you are entitled to have that site's content used by your bot. We honour standard blocking signals where practical and do not crawl behind logins.</p>
        <p><b>Safety scanning.</b> Uploaded, crawled and connected content is automatically scanned for text that attempts to change the bot's instructions. Matching content is blocked or removed before it reaches the model, and the customer is told.</p>
      </Section>

      <Section id="sharing" title="5. Who we share data with">
        <p>We share personal data only with providers who process it for us under contract, and only as needed:</p>
        <UL>
          <li><b>Amazon Web Services</b> (US East): hosting, file storage and content delivery.</li>
          <li><b>MongoDB Atlas</b>: primary database.</li>
          <li><b>OpenRouter</b> and the model providers it routes to (<b>Google</b>): AI processing, as described in section 4.</li>
          <li><b>Google</b>: Sheets and Docs APIs for connectors, and Google Workspace for our transactional email.</li>
          <li><b>Stripe</b> and <b>Razorpay</b>: payments and invoicing.</li>
          <li><b>Amazon CloudFront</b>: serving customer portals on custom domains and issuing their TLS certificates.</li>
        </UL>
        <p>We may also disclose data when the law requires it, to protect our rights or safety, or as part of a merger or acquisition (with notice). A current list of sub-processors is available on request and customers are told 30 days before we add one.</p>
      </Section>

      <Section id="transfers" title="6. Where data is stored and international transfers">
        <p>Our servers and database are in the United States (AWS and MongoDB Atlas, US East). Our team operates from the United Kingdom and India. Where UK personal data leaves the UK we rely on the UK Extension to the EU-US Data Privacy Framework for providers certified under it (Amazon Web Services, Google, MongoDB), and otherwise on the UK International Data Transfer Addendum to the EU Standard Contractual Clauses, together with the safeguards in this policy. EEA data is covered by the EU-US Data Privacy Framework or the Standard Contractual Clauses on the same basis. Personal data of people in India is likewise stored in the United States; the DPDP Act permits this transfer, and we will honour any restriction the Indian government notifies.</p>
      </Section>

      <Section id="retention" title="7. How long we keep it">
        <UL>
          <li><b>Account data</b>: for as long as your account exists, then deleted within 30 days of a deletion request or account closure, except records we must keep for tax and accounting (invoices, typically 7 years).</li>
          <li><b>Customer content and indexes</b>: until you delete the file, page or connector, or close your account.</li>
          <li><b>Conversations, sessions and leads</b>: until the customer deletes them, deletes the bot, or closes the account. Customers can delete an individual end user's data at any time (section 9).</li>
          <li><b>One-time codes and magic links</b>: minutes to hours; deleted automatically on expiry.</li>
          <li><b>Chat sessions on verified chat pages</b>: deleted automatically when they expire.</li>
          <li><b>Backups and logs</b>: rolling backups and technical logs are kept for up to 30 days and then overwritten.</li>
        </UL>
      </Section>

      <Section id="security" title="8. How we protect it">
        <p>Data is encrypted in transit (TLS) and at rest by our hosting providers. Passwords are hashed, never stored in clear. Access to production is limited to named staff with multi-factor authentication and is logged. Content retrieved for the model is treated as untrusted data and fenced from instructions. No method is perfect; if we learn of a breach affecting your data we will notify you and any regulator as the law requires, without undue delay.</p>
      </Section>

      <Section id="rights" title="9. Your rights">
        <p>Under the UK GDPR you have the right to access, correct, export, restrict or delete your personal data, to object to certain processing, and to withdraw consent where processing relies on it. If you are outside the UK, the equivalent rights under your local law (for example the EU GDPR) apply. You can complain to the Information Commissioner's Office at <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">ico.org.uk</a>, though we would appreciate the chance to resolve any concern first.</p>
        <p><b>If you are in India</b>, you have the rights the DPDP Act gives you as a Data Principal: to access a summary of your personal data and how it is processed, to correct or erase it, to withdraw consent, to nominate someone to exercise your rights if you are unable to, and to grievance redressal. Our Grievance Officer under the DPDP Act and the IT Rules 2011 can be reached at <a href="mailto:support@augnovo.com" className="text-accent hover:underline">support@augnovo.com</a> (subject line "Grievance"); we acknowledge within 48 hours and resolve within one month. If you are not satisfied you may complain to the Data Protection Board of India.</p>
        <UL>
          <li><b>Customers</b>: most account data can be edited in Settings. For export or deletion of your account, email <a href="mailto:support@augnovo.com" className="text-accent hover:underline">support@augnovo.com</a>. We respond within one month, as the UK GDPR requires.</li>
          <li><b>End users</b>: contact the operator of the website or portal you used; they control your data. Customers have tools in each bot's Privacy tab to look up, export and delete an end user's conversations and leads by email or session, and we will assist them with any request. If you cannot reach the operator, email us and we will forward your request.</li>
        </UL>
      </Section>

      <Section id="cookies" title="10. Cookies and browser storage">
        <p>We use no advertising or cross-site tracking cookies. The dashboard keeps your login token in browser storage so you stay signed in. The chat widget stores a random visitor identifier and the current conversation in the visitor's browser so the conversation survives a page reload; nothing in it identifies the visitor unless they type identifying details. Customers embedding the widget are responsible for any cookie consent their own site requires.</p>
      </Section>

      <Section id="children" title="11. Children">
        <p>Augnovo accounts are for people aged 18 or over. Our customers must not deploy bots aimed at children under 16 without appropriate parental-consent mechanisms of their own. We do not knowingly collect data from children; if you believe we have, contact us and we will delete it.</p>
      </Section>

      <Section id="changes" title="12. Changes to this policy">
        <p>We will post any changes here and update the date above. For material changes we will email customers at least 14 days before they take effect.</p>
      </Section>

      <Section id="contact" title="13. Contact">
        <p>Augnovo, United Kingdom and India. Privacy questions, requests, complaints and DPDP grievances: <a href="mailto:support@augnovo.com" className="text-accent hover:underline">support@augnovo.com</a>. Under UK law we are not required to appoint a Data Protection Officer; under Indian law our founding team acts as Grievance Officer. Both can be reached at the same address.</p>
      </Section>
    </LegalPage>
  );
}
