import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { WebSocketServer } from 'ws';
import WebSocket from 'ws';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';
import { GoogleAuth } from 'google-auth-library';
import { 
  sendCallButtonMessage, 
  sendCallInstructions, 
  generateCallDeepLink,
  isWhatsAppConfigured 
} from './whatsappService.js';

dotenv.config();

const app = express();

// CORS configuration - allow localhost and ngrok
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  process.env.CLIENT_URL,
  /\.ngrok\.app$/,  // Allow any ngrok.app subdomain
  /\.ngrok\.io$/    // Allow any ngrok.io subdomain
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    // Check if origin matches any allowed pattern
    const isAllowed = allowedOrigins.some(allowed => {
      if (allowed instanceof RegExp) {
        return allowed.test(origin);
      }
      return allowed === origin;
    });
    
    if (isAllowed) {
      callback(null, true);
    } else {
      callback(null, true);
    }
  },
  credentials: true
}));

app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const isAllowed = allowedOrigins.some(allowed => {
        if (allowed instanceof RegExp) return allowed.test(origin);
        return allowed === origin;
      });
      callback(null, isAllowed);
    },
    methods: ["GET", "POST"],
    credentials: true
  }
});

// Store waiting users and active connections
let waitingUsers = [];
let activeConnections = new Map(); // socketId -> partnerId
let userPhoneNumbers = new Map(); // socketId -> phone number

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    whatsappConfigured: isWhatsAppConfigured(),
    waitingUsers: waitingUsers.length,
    activeConnections: activeConnections.size
  });
});

// Get Google Cloud access token for client
app.get('/api/gcp-token', async (req, res) => {
  try {
    const auth = new GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/cloud-platform']
    });
    const client = await auth.getClient();
    const accessToken = await client.getAccessToken();
    
    res.json({
      token: accessToken.token,
      project: process.env.GOOGLE_CLOUD_PROJECT,
      location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1'
    });
  } catch (error) {
    console.error('Error getting GCP token:', error);
    res.status(500).json({ error: 'Failed to get access token' });
  }
});

// WebSocket proxy for Gemini Live API
// This is necessary because browsers can't send custom headers with WebSocket connections
const wss = new WebSocketServer({ noServer: true });

httpServer.on('upgrade', async (request, socket, head) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  
  if (pathname === '/api/gemini-live-proxy') {
    try {
      const auth = new GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/cloud-platform']
      });
      const client = await auth.getClient();
      const accessToken = await client.getAccessToken();
      const token = accessToken.token;
      
      const project = process.env.GOOGLE_CLOUD_PROJECT;
      const location = process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';
      
      wss.handleUpgrade(request, socket, head, (clientWs) => {
        const messageBuffer = [];
        let geminiReady = false;
        
        const geminiWsUrl = `wss://${location}-aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1beta1.LlmBidiService/BidiGenerateContent`;
        
        const geminiWs = new WebSocket(geminiWsUrl, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        geminiWs.on('open', () => {
          geminiReady = true;
          if (messageBuffer.length > 0) {
            messageBuffer.forEach(data => geminiWs.send(data));
            messageBuffer.length = 0;
          }
        });
        
        geminiWs.on('error', (error) => {
          console.error('Gemini WebSocket error:', error);
          clientWs.close(1011, 'Gemini API error');
        });
        
        geminiWs.on('close', (code, reason) => {
          clientWs.close(code, reason.toString());
        });
        
        clientWs.on('message', (data) => {
          if (geminiReady && geminiWs.readyState === WebSocket.OPEN) {
            geminiWs.send(data);
          } else {
            messageBuffer.push(data);
          }
        });
        
        geminiWs.on('message', (data) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(data);
          }
        });
        
        clientWs.on('close', () => {
          if (geminiWs.readyState === WebSocket.OPEN) {
            geminiWs.close();
          }
        });
        
        clientWs.on('error', (error) => {
          console.error('Client WebSocket error:', error);
        });
      });
      
    } catch (error) {
      console.error('❌ Error setting up Gemini Live proxy:', error);
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    }
  }
});

// WhatsApp webhook verification (required by Meta)
app.get('/webhook/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WEBHOOK_VERIFY_TOKEN) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// WhatsApp webhook for receiving call events
app.post('/webhook/whatsapp', (req, res) => {
  try {
    const body = req.body;
    if (body.object === 'whatsapp_business_account') {
      body.entry?.forEach(entry => {
        entry.changes?.forEach(change => {
          if (change.field === 'messages') {
            const message = change.value.messages?.[0];
            if (message) {
              handleWhatsAppMessage(message, change.value);
            }
          }
        });
      });
    }
    res.sendStatus(200);
  } catch (error) {
    console.error('Error processing webhook:', error);
    res.sendStatus(500);
  }
});

// Endpoint to trigger WhatsApp fallback
app.post('/api/trigger-whatsapp-fallback', async (req, res) => {
  try {
    const { userPhone, socketId } = req.body;

    if (!userPhone) {
      return res.status(400).json({ error: 'User phone number required' });
    }

    if (!isWhatsAppConfigured()) {
      // If WhatsApp API not configured, return deep link
      const deepLink = generateCallDeepLink();
      return res.json({ 
        success: true, 
        method: 'deeplink',
        deepLink,
        message: 'WhatsApp API not configured, using deep link'
      });
    }

    // Store user phone number for this socket
    if (socketId) {
      userPhoneNumbers.set(socketId, userPhone);
    }

    // Send call button via WhatsApp API
    try {
      await sendCallInstructions(userPhone);
      res.json({ 
        success: true, 
        method: 'api',
        message: 'WhatsApp message sent successfully' 
      });
    } catch (apiError) {
      // Fallback to deep link if API fails
      const deepLink = generateCallDeepLink();
      res.json({ 
        success: true, 
        method: 'deeplink',
        deepLink,
        message: 'API failed, using deep link',
        error: apiError.message
      });
    }
  } catch (error) {
    console.error('Error triggering WhatsApp fallback:', error);
    res.status(500).json({ error: error.message });
  }
});

function handleWhatsAppMessage(message, value) {
  // Handle incoming WhatsApp messages
  // Can be extended to notify connected sockets if needed
}

io.on('connection', (socket) => {
  socket.on('register-phone', (phoneNumber) => {
    userPhoneNumbers.set(socket.id, phoneNumber);
  });

  socket.on('find-partner', () => {
    waitingUsers = waitingUsers.filter(id => id !== socket.id);
    
    if (waitingUsers.length > 0) {
      const partnerId = waitingUsers.shift();
      const partnerSocket = io.sockets.sockets.get(partnerId);
      
      if (partnerSocket) {
        activeConnections.set(socket.id, partnerId);
        activeConnections.set(partnerId, socket.id);
        socket.emit('partner-found', { partnerId, isInitiator: true });
        partnerSocket.emit('partner-found', { partnerId: socket.id, isInitiator: false });
      } else {
        waitingUsers.push(socket.id);
        socket.emit('waiting');
      }
    } else {
      waitingUsers.push(socket.id);
      socket.emit('waiting');
    }
  });

  socket.on('webrtc-offer', ({ offer, partnerId }) => {
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('webrtc-offer', { offer, senderId: socket.id });
    }
  });

  socket.on('webrtc-answer', ({ answer, partnerId }) => {
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('webrtc-answer', { answer, senderId: socket.id });
    }
  });

  socket.on('webrtc-ice-candidate', ({ candidate, partnerId }) => {
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('webrtc-ice-candidate', { candidate, senderId: socket.id });
    }
  });

  socket.on('end-chat', () => {
    handleDisconnection(socket);
  });

  socket.on('disconnect', () => {
    handleDisconnection(socket);
    userPhoneNumbers.delete(socket.id);
  });

  function handleDisconnection(socket) {
    // Remove from waiting list
    waitingUsers = waitingUsers.filter(id => id !== socket.id);
    
    // Notify partner if in active connection
    const partnerId = activeConnections.get(socket.id);
    if (partnerId) {
      const partnerSocket = io.sockets.sockets.get(partnerId);
      if (partnerSocket) {
        partnerSocket.emit('partner-disconnected');
      }
      activeConnections.delete(socket.id);
      activeConnections.delete(partnerId);
    }
  }
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
