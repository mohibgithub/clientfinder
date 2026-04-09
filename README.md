# ⚡ ClientFinder SaaS

AI-powered lead generation for freelancers and small agencies.

---

## Project Structure

```
clientfinder-saas/
├── frontend/
│   ├── css/
│   │   ├── shared.css       ← Design system (used by every page)
│   │   ├── index.css        ← Landing page specific styles
│   │   └── auth.css         ← Login, signup, dashboard styles
│   ├── js/
│   │   ├── shared.js        ← Theme, nav, session, API helper, toast
│   │   ├── components.js    ← Header + footer HTML injection
│   │   ├── engine.js        ← Lead generation + scoring engine
│   │   ├── index.js         ← Landing page logic (stepper, results, slider)
│   │   ├── auth.js          ← Login + signup validation
│   │   └── dashboard.js     ← Dashboard logic
│   ├── index.html           ← Main landing page
│   ├── login.html           ← Sign in page
│   ├── signup.html          ← Registration page
│   ├── dashboard.html       ← User dashboard
│   ├── contact.html         ← Contact form
│   ├── privacy.html         ← Privacy Policy
│   └── terms.html           ← Terms of Service
│
├── backend/
│   ├── server.js            ← Express app entry point
│   ├── routes/
│   │   ├── auth.js          ← Auth routes
│   │   ├── usage.js         ← Usage tracking routes
│   │   └── contact.js       ← Contact form route
│   ├── controllers/
│   │   ├── authController.js      ← Signup, login, plan update
│   │   ├── usageController.js     ← Credit tracking
│   │   └── contactController.js   ← Contact form handler
│   └── data/
│       ├── db.js            ← JSON file-based storage layer
│       ├── users.json       ← Auto-created on first signup
│       └── contacts.json    ← Auto-created on first contact submission
│
├── package.json
└── README.md
```

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Start the server
```bash
# Production
npm start

# Development (auto-restart on file changes, Node 18+)
npm run dev

# Development with nodemon
npm run dev:npm
```

### 3. Open in browser
```
http://localhost:3000
```

---

## Plans and Credit System

| Plan     | Price   | Leads/month |
|----------|---------|-------------|
| Free     | ₹0      | 10          |
| Pro      | ₹499/mo | 100         |
| Premium  | ₹999/mo | Unlimited   |

Each "Find Clients" search consumes 1 credit from the user's monthly allocation.
Credits reset to 0 when a plan is changed.

---

## API Endpoints

### Auth
| Method | Path                  | Body                              | Description         |
|--------|-----------------------|-----------------------------------|---------------------|
| POST   | /api/auth/signup      | name, email, password, plan       | Create account      |
| POST   | /api/auth/login       | email, password                   | Sign in             |
| POST   | /api/auth/plan        | email, plan                       | Change plan         |
| GET    | /api/auth/me          | (cookie/header token)             | Get current user    |

### Usage
| Method | Path                  | Body / Param                      | Description         |
|--------|-----------------------|-----------------------------------|---------------------|
| POST   | /api/usage            | email, usage                      | Update usage count  |
| GET    | /api/usage/:email     | —                                 | Get usage details   |

### Contact
| Method | Path                  | Body                              | Description         |
|--------|-----------------------|-----------------------------------|---------------------|
| POST   | /api/contact          | name, email, subject, message     | Submit contact form |

---

## Environment Variables

Create a `.env` file (optional — defaults work for development):

```
PORT=3000
JWT_SECRET=your_secret_key_here
```

---

## Offline / Local Mode

The frontend works fully without the backend running.
- Sessions are stored in `localStorage`
- Lead generation is entirely client-side (Engine.js)
- API calls fall back gracefully if the server is unavailable

---

## Upgrading to MongoDB

Replace `backend/data/db.js` with a MongoDB implementation exposing the same interface:
`findOne`, `findAll`, `insert`, `update`, `remove`, `count`

No other files need to change.

---

## Features

- **Hero section** with background video (responsive, overlay)
- **4-step lead finder** with validation and custom input
- **AI lead scoring** (signals: no website, old site, no phone, low reviews)
- **Results section** with filter, sort, and lock overlay
- **Outreach scripts** — WhatsApp, Email, Cold Call (per-lead personalized)
- **Infinite auto-scroll reviews slider** with pause-on-hover
- **Dark / Light mode** with localStorage persistence
- **Auth system** — signup, login, JWT-style tokens, password hashing
- **Plan system** — Free, Pro, Premium with credit enforcement
- **Dashboard** — usage stats, plan card, search history, upgrade
- **Extra pages** — Contact form, Privacy Policy, Terms of Service
- **Shared header + footer** injected via components.js
- **Fully responsive** — mobile, tablet, desktop
# clientfinder
