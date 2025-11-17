# 🚀 Deployment Checklist

## Pre-Push Checklist

✅ **Files Cleaned**
- Removed 13+ documentation files
- Removed excessive console.logs (100+ statements)
- Removed build artifacts (dist/)
- Removed config templates

✅ **Security**
- `.env` files are gitignored
- `gcp-service-account.json` is gitignored
- No sensitive data in code

✅ **Code Quality**
- No linter errors
- Production-ready logging
- Clean, minimal code

## Files to Push

```
.gitignore
README.md
package.json
package-lock.json
client/
  - package.json
  - package-lock.json
  - index.html
  - vite.config.js
  - src/
    - App.jsx
    - App.css
    - geminiLiveAPI.js
    - index.css
    - main.jsx
server/
  - index.js
  - whatsappService.js
```

## Before Deploying

1. **Create `.env` file** (not in git):
   ```bash
   GOOGLE_CLOUD_PROJECT=your-project
   GOOGLE_CLOUD_LOCATION=us-central1
   GOOGLE_APPLICATION_CREDENTIALS=./gcp-service-account.json
   ```

2. **Add GCP credentials** (not in git):
   - Place `gcp-service-account.json` in root

3. **Install dependencies**:
   ```bash
   npm install
   cd client && npm install
   ```

## Push to Git

```bash
git init  # if not already initialized
git add .
git commit -m "Initial commit: Hoamegle voice chat app"
git push
```

## Deploy

### Local
```bash
npm run dev        # Backend on :3000
cd client && npm run dev  # Frontend on :5173
```

### With Ngrok
```bash
# Start servers
npm run dev
cd client && npm run dev

# Expose backend
ngrok http 3000
# Copy URL to client/.env as VITE_BACKEND_URL

# Expose frontend
ngrok http 5173 --domain=your-domain.ngrok.app
```

---

**Ready to push!** 🎉

