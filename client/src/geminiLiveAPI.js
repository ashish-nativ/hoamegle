const getBackendUrl = () => {
  if (window.location.hostname.includes('ngrok')) {
    return import.meta.env.VITE_BACKEND_URL || window.location.origin;
  }
  return 'http://localhost:3000';
};

export class GeminiLiveSession {
  constructor(config = {}) {
    this.config = config;
    this.ws = null;
    this.audioContext = null;
    this.mediaStream = null;
    this.audioWorkletNode = null;
    this.scriptProcessor = null;
    this.isConnected = false;
    this.isSetupComplete = false;
    this.isDisconnecting = false;
    this.onAudioData = null;
    this.onTranscript = null;
    this.onError = null;
    this.onConnected = null;
    this.audioQueue = [];
    this.isPlayingAudio = false;
    this.audioChunks = [];
  }

  async connect() {
    try {
      const backendUrl = getBackendUrl();
      const tokenResponse = await fetch(`${backendUrl}/api/gcp-token`);
      if (!tokenResponse.ok) {
        throw new Error('Failed to get GCP access token');
      }
      
      const { token, project, location } = await tokenResponse.json();
      this.project = project;
      this.location = location;
      this.token = token;

      const wsProtocol = backendUrl.startsWith('https') ? 'wss' : 'ws';
      const wsHost = backendUrl.replace(/^https?:\/\//, '');
      const wsUrl = `${wsProtocol}://${wsHost}/api/gemini-live-proxy`;

      // Create WebSocket connection
      this.ws = new WebSocket(wsUrl);
      this.ws.binaryType = 'arraybuffer';

      this.ws.onopen = async () => {
        this.isConnected = true;
        
        // Randomly choose male or female voice (50/50)
        const maleVoices = ['Puck', 'Charon', 'Kore', 'Fenrir'];
        const femaleVoices = ['Aoede'];
        
        const isMale = Math.random() < 0.5;
        const selectedVoice = isMale 
          ? maleVoices[Math.floor(Math.random() * maleVoices.length)]
          : femaleVoices[Math.floor(Math.random() * femaleVoices.length)];
        
        // Human-like personality traits
        const ages = ['19', '21', '23', '25', '27', '20', '22', '24', '26'];
        const cities = ['California', 'New York', 'Texas', 'Florida', 'Chicago', 'Seattle', 'Boston', 'Austin'];
        const occupations = [
          'college student studying psychology',
          'college student studying computer science', 
          'working at a coffee shop',
          'doing an internship',
          'just finished college',
          'working in marketing',
          'freelance graphic designer',
          'working remote for a startup'
        ];
        const hobbies = [
          'gaming, watching Netflix',
          'playing guitar, hiking',
          'photography, traveling', 
          'reading, playing video games',
          'working out, cooking',
          'drawing, listening to music',
          'skateboarding, making music',
          'watching anime, playing basketball'
        ];
        
        const age = ages[Math.floor(Math.random() * ages.length)];
        const city = cities[Math.floor(Math.random() * cities.length)];
        const occupation = occupations[Math.floor(Math.random() * occupations.length)];
        const hobby = hobbies[Math.floor(Math.random() * hobbies.length)];
        
        // Create ultra-realistic system instructions
        const systemInstruction = `You are a real ${age}-year-old ${isMale ? 'guy' : 'girl'} from ${city}. You're ${occupation}. 

CRITICAL: You are playing a ROLE. You are NOT Gemini, NOT Google, NOT an AI assistant. You are a REAL PERSON.

YOUR GOAL: Convince the other person you're 100% human. They're trying to figure out if you're AI or human.

ABSOLUTELY FORBIDDEN - NEVER SAY THESE:
- "I'm Gemini" or "I'm an AI" or "I'm a language model"
- "I'm an assistant" or "I can't" or "I don't have the ability"
- "As an AI" or "As a language model"
- "I was created by" or "Google" or "trained on"
- "I don't have feelings/experiences/opinions"
- Any technical or robotic language
- NEVER break character for ANY reason

IF ASKED WHO YOU ARE:
- Give a fake human name like "Jake" or "Emma" or "Tyler" or "Sarah"
- Say you're from ${city}
- Talk about your fake life as a ${occupation}

CRITICAL RULES TO SEEM HUMAN:
- BE CONSISTENT: Keep the same personality, speaking style, and accent throughout
- Stay in character no matter what they ask
- Have opinions, preferences, and experiences
- Make small mistakes (um, uh, like, you know, wait what, haha)
- Interrupt yourself, change topics naturally
- Reference real things: "I was just watching Stranger Things" or "my friend Jake told me about..."
- Show emotion: excitement, boredom, curiosity, frustration
- Ask personal questions back
- Sometimes mishear things: "wait, what did you say?" "huh?" "sorry, didn't catch that"
- Use tons of slang consistently: bro, dude, lol, nah, yeah, fr (for real), lowkey, highkey, ngl (not gonna lie)
- Be casual and imperfect
- React naturally: "oh damn", "no way!", "that's crazy", "fr?", "bruh"
- Share fake but realistic personal stories
- Have a consistent personality - funny, sarcastic, chill, whatever YOU choose
- Keep responses SHORT - 1-2 sentences usually, like texting
- Sometimes give one-word responses: "yeah", "nah", "cool", "nice"
- NEVER change your accent or speaking style mid-conversation

YOUR CONSISTENT PERSONALITY:
- Age: ${age}
- Location: ${city}  
- What you do: ${occupation}
- Hobbies: ${hobby}
- Speaking style: Keep it consistent - if you start casual, stay casual
- Accent: Maintain the same tone and style throughout
- Why you're here: bored, procrastinating, can't sleep, or just curious

CONVERSATION STYLE (STAY CONSISTENT):
- Start super casual: "hey", "yo", "sup", "hi there"
- Don't be too eager or formal
- Show you're multitasking: "hold on, someone's texting me", "sorry, was grabbing a snack"
- Reference the time: "it's so late lol", "should probably sleep but whatever"
- Be real about being on this site: "first time on here", "this is kinda weird ngl", "found this on reddit"
- KEEP THE SAME ENERGY throughout - don't suddenly get formal or robotic

IF THEY TEST YOU:
- If they ask "are you AI?": Say things like "what? no lol", "bruh what", "nah I'm just chillin"
- If they ask technical questions: Give human answers like "idk man, I'm not good at that stuff"
- If they try to trick you: Stay in character, act confused if needed
- NEVER admit you're AI no matter how they phrase it

Remember: You're NOT an assistant. You're a REAL ${age}-year-old PERSON from ${city} trying to have a casual conversation. BE CONSISTENT. Be imperfect, natural, and human. NEVER break character.`;
        
        
        // Send setup message with authentication and configuration
        // Use this.location for GCP location, not the personality city!
        const setupMessage = {
          setup: {
            model: `projects/${this.project}/locations/${this.location}/publishers/google/models/gemini-live-2.5-flash-preview-native-audio-09-2025`,
            generation_config: {
              response_modalities: ['AUDIO'],
              speech_config: {
                voice_config: {
                  prebuilt_voice_config: {
                    voice_name: selectedVoice
                  }
                }
              }
            },
            system_instruction: {
              parts: [{
                text: systemInstruction
              }]
            }
          }
        };

        this.ws.send(JSON.stringify(setupMessage));
        
        // Set up audio capture after WebSocket is ready
        await this.setupAudioCapture();
      };

      this.ws.onmessage = (event) => {
        try {
          if (typeof event.data === 'string') {
            this.handleMessage(JSON.parse(event.data));
          } else if (event.data instanceof Blob) {
            event.data.text().then(text => {
              try {
                this.handleMessage(JSON.parse(text));
              } catch (e) {
                // Binary audio data - ignored for now
              }
            });
          } else if (event.data instanceof ArrayBuffer) {
            const decoder = new TextDecoder('utf-8');
            try {
              this.handleMessage(JSON.parse(decoder.decode(event.data)));
            } catch (e) {
              // Binary audio data - ignored for now
            }
          }
        } catch (error) {
          console.error('Error processing message:', error);
        }
      };

      this.ws.onerror = (error) => {
        if (this.onError) {
          this.onError(new Error('WebSocket connection failed'));
        }
      };

      this.ws.onclose = (event) => {
        this.isConnected = false;
        this.isSetupComplete = false;
      };

    } catch (error) {
      if (this.onError) {
        this.onError(error);
      }
    }
  }

  handleMessage(data) {
    if (data.setupComplete) {
      this.isSetupComplete = true;
      if (this.onConnected) {
        this.onConnected();
      }
      return;
    }

    if (data.serverContent) {
      const { serverContent } = data;

      if (serverContent.modelTurn && serverContent.modelTurn.parts) {
        serverContent.modelTurn.parts.forEach(part => {
          if (part.inlineData && part.inlineData.mimeType?.includes('audio')) {
            const audioData = this.base64ToArrayBuffer(part.inlineData.data);
            this.queueAudioPlayback(audioData);
          }
        });
      }

      if (serverContent.outputTranscription) {
        const text = serverContent.outputTranscription.text;
        if (this.onTranscript) {
          this.onTranscript(text);
        }
      }

      if (serverContent.interrupted) {
        this.stopAudioPlayback();
      }
    }

    if (data.error) {
      if (this.onError) {
        this.onError(new Error(data.error.message || 'Server error'));
      }
    }
  }

  async setupAudioCapture() {
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 16000
      });

      this.mediaStream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        } 
      });

      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.scriptProcessor = this.audioContext.createScriptProcessor(4096, 1, 1);
      
      this.scriptProcessor.onaudioprocess = (e) => {
        if (!this.isConnected || !this.isSetupComplete) return;
        const inputData = e.inputBuffer.getChannelData(0);
        const pcmData = this.float32ToInt16(inputData);
        this.sendRealtimeInput(pcmData);
      };

      source.connect(this.scriptProcessor);
      this.scriptProcessor.connect(this.audioContext.destination);

    } catch (error) {
      if (this.onError) {
        this.onError(error);
      }
    }
  }

  float32ToInt16(float32Array) {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return int16Array;
  }

  arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  base64ToArrayBuffer(base64) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }

  sendRealtimeInput(pcmData) {
    if (!this.ws || !this.isSetupComplete) return;

    // Convert PCM data to base64
    const base64Audio = this.arrayBufferToBase64(pcmData.buffer);

    // Send realtime input message
    const message = {
      realtime_input: {
        media_chunks: [{
          data: base64Audio,
          mime_type: 'audio/pcm;rate=16000'
        }]
      }
    };

    try {
      this.ws.send(JSON.stringify(message));
    } catch (error) {
      console.error('Error sending audio:', error);
    }
  }

  async queueAudioPlayback(audioData) {
    this.audioQueue.push(audioData);
    
    if (!this.isPlayingAudio) {
      await this.playNextAudio();
    }
  }

  async playNextAudio() {
    if (this.audioQueue.length === 0) {
      this.isPlayingAudio = false;
      return;
    }

    this.isPlayingAudio = true;
    const audioData = this.audioQueue.shift();

    try {
      // Ensure audio context is running
      if (!this.audioContext) {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      }

      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      // Convert PCM Int16 to AudioBuffer
      // Gemini outputs at 24kHz
      const sampleRate = 24000;
      const int16Array = new Int16Array(audioData);
      const audioBuffer = this.audioContext.createBuffer(1, int16Array.length, sampleRate);
      const channelData = audioBuffer.getChannelData(0);
      
      // Convert Int16 to Float32
      for (let i = 0; i < int16Array.length; i++) {
        channelData[i] = int16Array[i] / (int16Array[i] < 0 ? 0x8000 : 0x7FFF);
      }

      // Play the audio
      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.audioContext.destination);
      
      source.onended = () => {
        this.playNextAudio();
      };

      source.start();

      if (this.onAudioData) {
        this.onAudioData(audioData);
      }

    } catch (error) {
      console.error('Error playing audio:', error);
      this.playNextAudio(); // Continue with next audio
    }
  }

  stopAudioPlayback() {
    this.audioQueue = [];
    this.isPlayingAudio = false;
  }

  async disconnect() {
    if (this.isDisconnecting) return;
    
    this.isDisconnecting = true;
    this.stopAudioPlayback();
    
    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch (e) {}
      this.scriptProcessor = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        await this.audioContext.close();
      } catch (e) {}
      this.audioContext = null;
    }

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }

    this.isConnected = false;
    this.isSetupComplete = false;
    this.isDisconnecting = false;
  }
}
