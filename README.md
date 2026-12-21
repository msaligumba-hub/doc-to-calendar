# Doc to Calendar

Take a photo of a document or paste a message. Claude reads the events, you check them, one tap adds them to Google Calendar.

## One-time setup

1. **Claude API key:** create one at console.anthropic.com (billed per use, separate from a Claude subscription).
2. **Google Cloud:** at console.cloud.google.com
   - Create a project, then enable **Google Calendar API**.
   - APIs & Services > OAuth consent screen: user type **Internal** (Workspace) or External with yourself as a test user.
   - Credentials > Create credentials > OAuth client ID > **Web application**.
     Authorized redirect URI: `http://localhost:3000/auth/callback`
3. Copy `.env.example` to `.env` and fill in `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## Run

```
npm install
npm start
```

Open http://localhost:3000, click **Sign in with Google** once, then add events.

## Test

```
npm test
```

The server only listens on 127.0.0.1. To use it from your phone it must be hosted (not included).
