# 🚀 Dirobot — Deployment & Setup Guide

## Architecture Overview

```
User (WhatsApp) ──► Meta Cloud API ──► Your Server (Express)
                                              │
                               ┌──────────────┼──────────────┐
                           OpenAI           Airtable        Session
                         (GPT-4o)           (CRM DB)        Cache
```

---

## Step 1: Prerequisites

- Node.js ≥ 18 installed
- A **Meta Business Account** with WhatsApp Business API access
- An **OpenAI** account with API key
- An **Airtable** account with base configured

---

## Step 2: Airtable Setup

### Properties Table
Create a table named `Properties` with these fields:

| Field Name    | Type          | Notes                           |
|---------------|---------------|---------------------------------|
| Address       | Single line   | Street + number                 |
| City          | Single line   | Must match search input         |
| Rooms         | Number        | Decimal (3.5, 4, etc.)         |
| Floor         | Number        | Integer                         |
| Price         | Currency      | In NIS (₪)                     |
| PropertyType  | Single select | דירה, פנטהאוס, גן-דירה, קוטג׳  |
| Description   | Long text     |                                 |
| PhotoURL      | URL           | Optional                        |
| SellerName    | Single line   |                                 |
| Phone         | Phone         |                                 |
| Status        | Single select | ממתין לאישור, פעיל, נמכר        |
| SubmittedAt   | Date          |                                 |

### Leads Table
Create a table named `Leads` with these fields:

| Field Name    | Type     |
|---------------|----------|
| Phone         | Phone    |
| City          | Text     |
| MaxBudget     | Number   |
| MinRooms      | Number   |
| PropertyType  | Text     |
| CreatedAt     | Date     |
| Status        | Select   |

---

## Step 3: Meta Developer Setup

1. Go to https://developers.facebook.com
2. Create an App → **Business** type
3. Add **WhatsApp** product
4. Under WhatsApp → Getting Started:
   - Note your **Phone Number ID**
   - Generate a **Permanent Access Token** (System User in Business Manager)
5. Under WhatsApp → Configuration → Webhooks:
   - **Callback URL**: `https://your-domain.com/webhook`
   - **Verify Token**: any secret string you choose (must match `.env`)
   - Subscribe to: `messages`

---

## Step 4: Local Setup & Installation

```bash
# Clone / unzip the project
cd dirobot

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your actual keys

# Test locally with ngrok
npx ngrok http 3000
# Use the ngrok HTTPS URL as your Meta webhook callback

# Start the server
npm start
```

---

## Step 5: Deploy to Production

### Option A: Render (Recommended — Free tier available)

1. Push code to GitHub
2. Go to https://render.com → New → Web Service
3. Connect your GitHub repo
4. Settings:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Environment Variables**: Add all from `.env`
5. Deploy → Copy the `https://xxx.onrender.com` URL
6. Set this URL as your Meta webhook callback

### Option B: Railway

```bash
npm install -g @railway/cli
railway login
railway init
railway up
railway variables set WHATSAPP_PHONE_NUMBER_ID=xxx ...
```

### Option C: AWS EC2 / DigitalOcean

```bash
# On server:
git clone <your-repo>
cd dirobot
npm install
npm install -g pm2

# Create .env with all variables
pm2 start src/app.js --name dirobot
pm2 save
pm2 startup

# Add Nginx reverse proxy:
# server {
#   listen 443 ssl;
#   location /webhook {
#     proxy_pass http://localhost:3000;
#   }
# }
```

> ⚠️ Meta requires HTTPS. Use Let's Encrypt (certbot) or Render/Railway which handle SSL automatically.

---

## Step 6: Verify Everything

1. Send `Hi` to your WhatsApp number
2. You should receive the welcome interactive menu
3. Select option 1 (Search) — bot should ask for city
4. Provide: `תל אביב`, budget `3000000`, rooms `3`
5. Bot queries Airtable and returns results (or no-match flow)
6. Select option 2 (List) — provide property details
7. Check Airtable — record should appear

---

## Redis Session (Optional, for Multi-Instance)

Replace `node-cache` with Redis for horizontal scaling:

```bash
npm install ioredis
```

```js
// In sessionManager.js, swap NodeCache for:
const Redis = require("ioredis");
const redis = new Redis(process.env.REDIS_URL);

const getSession = async (userId) => {
  const data = await redis.get(`session:${userId}`);
  return data ? JSON.parse(data) : DEFAULT_SESSION();
};

const setSession = async (userId, session) => {
  await redis.setex(`session:${userId}`, 1800, JSON.stringify(session));
};
```

---

## Cost Estimate (Monthly)

| Service        | Free Tier               | Paid          |
|----------------|-------------------------|---------------|
| Render         | 750 hrs/month           | $7/mo         |
| OpenAI GPT-4o  | ~$0.005 per conversation| Pay-per-use   |
| Airtable       | 1,000 records free      | $20/mo (Team) |
| Meta WhatsApp  | 1,000 free convos/month | $0.005/convo  |

---

## Folder Structure

```
dirobot/
├── src/
│   ├── app.js                    # Entry point + webhook routes
│   ├── handlers/
│   │   └── messageHandler.js     # Core conversation orchestration
│   ├── services/
│   │   ├── whatsappService.js    # Meta API calls
│   │   ├── openaiService.js      # GPT-4o + function calling
│   │   └── airtableService.js    # DB operations
│   └── utils/
│       ├── sessionManager.js     # In-memory session cache
│       └── formatProperty.js     # Property card formatter
├── .env.example
├── package.json
└── DEPLOYMENT.md
```
