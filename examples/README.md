# Augnovo Bot — Embed Demo

## Quick Start

1. Get your bot's API key from the Augnovo dashboard (Bot → Chatbot & Embed tab)

2. Open `index.html` and replace `YOUR_BOT_API_KEY` with your key:

```html
<script
  src="https://chat.augnovo.com/loader.js"
  data-key="YOUR_BOT_API_KEY"
></script>
```

3. Open `index.html` in a browser — the chat widget appears in the bottom-right corner.

## Local Testing

For local development, point to your local widget-host:

```html
<script
  src="http://localhost:3002/loader.js"
  data-key="YOUR_BOT_API_KEY"
></script>
```

Make sure:
- Backend is running on port 4000 (`make dev-backend`)
- Widget-host is running on port 3002 (`make dev-widget-host`)

## How It Works

1. `loader.js` reads the `data-key` attribute (your bot's API key)
2. Creates an invisible iframe pointing to the widget-host `/embed` page
3. Sends the API key to the iframe via `postMessage` (never exposed in URLs)
4. The iframe validates the key + checks the origin against whitelisted domains
5. If valid, the chat widget loads. All API calls happen inside the iframe.
6. The customer's website never sees internal API endpoints or bot IDs.

## Domain Whitelisting

By default, bots work on any domain. To restrict:

1. Go to Dashboard → Bot → Chatbot & Embed → Authorized Domains
2. Add the domains where the bot should work (e.g., `yourcompany.com`)
3. The bot will only load on those domains. Other origins get rejected.

## Custom Domains

To use your own domain for the hosted chat page (instead of `botslug.chat.augnovo.com`):

1. Go to Dashboard → Bot → Chatbot & Embed → Custom Chat Domain
2. Enter your domain (e.g., `support.yourcompany.com`)
3. Add a CNAME record in your DNS: `support.yourcompany.com` → `cname.augnovo.com`
4. We'll configure the SSL certificate and routing on our end.
