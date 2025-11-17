# Hoamegle 🎙️

Voice-only random chat app with AI and human partners. Guess who's human, who's AI!

## Features

- 🎤 Voice-only conversations
- 🤖 AI mode powered by Google Gemini Live API
- 👥 Human-to-human WebRTC connections
- 🎮 Guessing game with lives and scoring
- 📱 WhatsApp fallback when no partner available

## Prerequisites

- Node.js v16+
- Google Cloud Platform account with Vertex AI enabled
- GCP service account key (for AI mode)

## Installation

```bash
# Install dependencies
npm install
cd client && npm install && cd ..
```

## Configuration

Create `.env` file in root directory:

```env
# Google Cloud
GOOGLE_CLOUD_PROJECT=your-project-id
GOOGLE_CLOUD_LOCATION=us-central1
GOOGLE_APPLICATION_CREDENTIALS=./gcp-service-account.json

# WhatsApp (optional)
WHATSAPP_PHONE_NUMBER_ID=your-phone-id
WHATSAPP_ACCESS_TOKEN=your-access-token
WHATSAPP_BUSINESS_NUMBER=+1234567890
```

Place your GCP service account JSON file in the root directory as `gcp-service-account.json`.

For ngrok deployment, create `client/.env`:

```env
VITE_BACKEND_URL=https://your-backend.ngrok.app
```

## Running Locally

```bash
# Start backend
npm run dev

# Start frontend (in new terminal)
cd client && npm run dev
```

Visit `http://localhost:5173`

## Running with Ngrok

```bash
# Start backend & frontend
npm run dev
cd client && npm run dev

# Expose backend (new terminal)
ngrok http 3000

# Copy backend URL, add to client/.env
# VITE_BACKEND_URL=https://abc123.ngrok.app

# Restart frontend
# Ctrl+C, then: npm run dev

# Expose frontend (new terminal)
ngrok http 5173 --domain=your-domain.ngrok.app
```

## How It Works

1. Click "Start Chatting"
2. Get randomly matched with AI (50%) or Human (50%)
3. Talk for 60 seconds
4. Guess if they're Human or AI
5. Earn points for correct guesses
6. Lose lives for wrong guesses
7. Game over after 3 mistakes

## Game Mechanics

- **60-second timer** per round
- **+10 points** for correct guess
- **-1 life** for wrong guess or timeout
- **3 lives** total
- **High score** saved locally
- **Auto-advance** to next partner

## Tech Stack

**Frontend:** React, Vite, WebRTC, Socket.io-client, Web Audio API

**Backend:** Node.js, Express, Socket.io, Google Gemini Live API, WebSockets

## License

MIT
