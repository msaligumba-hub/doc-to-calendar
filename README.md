# Doc to Calendar

Take a photo of a document or paste a message. Claude reads the events, you check them, one tap adds them to Google Calendar. It is a static site: no server. Your keys stay in your browser.

## Hosting (GitHub Pages + your domain)

1. Repo **Settings > Pages > Source: GitHub Actions**. Each push to `main` deploys the `site/` folder.
2. Custom domain: in Settings > Pages enter e.g. `calendar.yourdomain.com`, and at your DNS provider add a `CNAME` record `calendar` pointing to `msaligumba-hub.github.io`. Tick **Enforce HTTPS** once it is available. (GitHub also writes a `site/CNAME` file if you add one yourself with the domain on one line.)

## Google setup (once)

1. console.cloud.google.com: create a project, enable **Google Calendar API**.
2. OAuth consent screen: **Internal** (Workspace) or External with yourself as a test user. Add scope `.../auth/calendar.events`.
3. Credentials > OAuth client ID > **Web application**. Authorized JavaScript origins: `https://calendar.yourdomain.com` (and `http://localhost:3000` for local testing). No redirect URI needed.

## Claude key

Create a key at console.anthropic.com and set a **low monthly spending limit**. It is billed per use.

## Use

Open the site, open **Settings**, paste the Claude key and the Google client ID, Save, then **Sign in with Google**. Google asks you to approve again about once an hour.

Anyone with access to your browser profile can read the saved key. Use it only on your own devices.

## Develop

```
npm test
npm start   # serves site/ at http://localhost:3000
```
