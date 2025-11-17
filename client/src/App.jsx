import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { GeminiLiveSession } from './geminiLiveAPI';
import './App.css';

// Dynamic backend URL - works for both localhost and ngrok
const getBackendUrl = () => {
  // If we're on ngrok, the backend should be on a separate ngrok tunnel
  // Set this in your environment or use the same origin approach
  if (window.location.hostname.includes('ngrok')) {
    // Option 1: Use environment variable (recommended)
    if (import.meta.env.VITE_BACKEND_URL) {
      return import.meta.env.VITE_BACKEND_URL;
    }
    // Option 2: Assume backend is on same ngrok domain (requires single tunnel setup)
    return window.location.origin;
  }
  // For localhost
  return 'http://localhost:3000';
};

const SOCKET_SERVER = getBackendUrl();
const WHATSAPP_BUSINESS_NUMBER = '+447459522574';
const FALLBACK_TIMEOUT = 10000; // 10 seconds

// Export for use in other modules
export { getBackendUrl };

function App() {
  const [connectionState, setConnectionState] = useState('disconnected'); // disconnected, waiting, connected, fallback, guessing
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState('');
  const [waitingTime, setWaitingTime] = useState(0);
  
  // Game state
  const [timeRemaining, setTimeRemaining] = useState(60); // 60 seconds
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    return parseInt(localStorage.getItem('hoamegle_highscore') || '0');
  });
  const [lives, setLives] = useState(3);
  const [roundHistory, setRoundHistory] = useState([]);
  const [hasGuessed, setHasGuessed] = useState(false);
  const [userGuess, setUserGuess] = useState(null);
  const [partnerType, setPartnerType] = useState(null); // 'ai' or 'human' based on actual connection
  const [currentMode, setCurrentMode] = useState(null); // 'ai' or 'human' - chosen randomly for each round
  const [gameOver, setGameOver] = useState(false);
  const [leaderboard, setLeaderboard] = useState([
    { name: "Alex", score: 150, rank: 1 },
    { name: "Jordan", score: 130, rank: 2 },
    { name: "Sam", score: 110, rank: 3 },
    { name: "Casey", score: 90, rank: 4 },
    { name: "Taylor", score: 70, rank: 5 }
  ]);
  
  const socketRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const partnerIdRef = useRef(null);
  const fallbackTimerRef = useRef(null);
  const waitingCounterRef = useRef(null);
  const gameTimerRef = useRef(null);
  const geminiSessionRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const isCleaningUpRef = useRef(false);
  const hasGuessedRef = useRef(false);

  // ICE servers configuration (using free STUN servers)
  const iceServers = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  useEffect(() => {
    // Initialize socket connection
    socketRef.current = io(SOCKET_SERVER);

    socketRef.current.on('connect', () => {
    });

    socketRef.current.on('waiting', () => {
      setConnectionState('waiting');
      startFallbackTimer();
    });

    socketRef.current.on('partner-found', async ({ partnerId, isInitiator }) => {
      clearFallbackTimer();
      partnerIdRef.current = partnerId;
      setConnectionState('connected');
      
      // Since we're using real WebRTC connections, all partners are human
      setPartnerType('human');
      
      // Start game timer
      startGameTimer();
      
      await initializeWebRTC(isInitiator);
    });

    socketRef.current.on('webrtc-offer', async ({ offer, senderId }) => {
      await handleOffer(offer, senderId);
    });

    socketRef.current.on('webrtc-answer', async ({ answer }) => {
      await handleAnswer(answer);
    });

    socketRef.current.on('webrtc-ice-candidate', async ({ candidate }) => {
      await handleIceCandidate(candidate);
    });

    socketRef.current.on('partner-disconnected', () => {
      handlePartnerDisconnect();
    });

    return () => {
      cleanup();
      clearFallbackTimer();
      clearGameTimer();
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const startGameTimer = () => {
    clearGameTimer();
    setTimeRemaining(60);
    setHasGuessed(false);
    hasGuessedRef.current = false; // Reset ref
    setUserGuess(null);
    
    
    gameTimerRef.current = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev <= 1) {
          clearGameTimer();
          // Use setTimeout to ensure state updates have processed
          setTimeout(() => {
            // Check hasGuessedRef to get latest value
            if (!hasGuessedRef.current && !gameOver) {
              handleTimeUp();
            } else {
            }
          }, 100);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const clearGameTimer = () => {
    if (gameTimerRef.current) {
      clearInterval(gameTimerRef.current);
      gameTimerRef.current = null;
    }
  };

  const handleGuess = (guess) => {
    if (hasGuessed || gameOver) return;
    
    
    setUserGuess(guess);
    setHasGuessed(true);
    hasGuessedRef.current = true; // Update ref
    clearGameTimer();
    
    // Check if guess is correct
    const isCorrect = guess === partnerType;
    const pointsEarned = isCorrect ? 10 : 0;
    
    // Use functional updates to avoid stale state
    let willGameOver = false;
    
    if (isCorrect) {
      setScore(prev => {
        const newScore = prev + pointsEarned;
        if (newScore > highScore) {
          setHighScore(newScore);
          localStorage.setItem('hoamegle_highscore', newScore.toString());
        }
        return newScore;
      });
    } else {
      setLives(prevLives => {
        const newLives = prevLives - 1;
        
        if (newLives === 0) {
          willGameOver = true;
          setGameOver(true);
          setScore(currentScore => {
            if (currentScore > highScore) {
              setHighScore(currentScore);
              localStorage.setItem('hoamegle_highscore', currentScore.toString());
            }
            return currentScore;
          });
        }
        
        return newLives;
      });
    }
    
    // Add to history
    const roundResult = {
      guess,
      actual: partnerType,
      correct: isCorrect,
      points: pointsEarned,
      timeLeft: timeRemaining,
      timestamp: new Date().toLocaleTimeString()
    };
    setRoundHistory(prev => [roundResult, ...prev]);
    
    // Show result
    setConnectionState('guessing');
    
    // Auto-advance after 2 seconds
    reconnectTimeoutRef.current = setTimeout(async () => {
      reconnectTimeoutRef.current = null;
      
      if (willGameOver) {
        // Game over - go to disconnected state
        await cleanup();
        setConnectionState('disconnected');
        return;
      }
      
      // Continue to next round automatically
      
      // Clean up current connection properly
      await cleanup();
      
      // 50/50 chance - randomly choose AI or Human for next round
      const useAI = Math.random() < 0.5;
      setCurrentMode(useAI ? 'ai' : 'human');
      
      // Connect to next partner (AI or Human based on random choice)
      if (useAI) {
        await connectToAI();
      } else {
        setConnectionState('waiting');
        socketRef.current.emit('find-partner');
      }
    }, 2000);
  };

  const handleTimeUp = () => {
    
    if (gameOver) {
      return;
    }
    
    // Prevent multiple simultaneous calls using ref
    if (hasGuessedRef.current) {
      return;
    }
    
    // Mark as handled
    setHasGuessed(true);
    hasGuessedRef.current = true; // Update ref immediately
    
    // Stop the timer first to prevent multiple calls
    clearGameTimer();
    
    setConnectionState('guessing');
    
    // Use functional update to get the latest lives value
    let willGameOver = false;
    let finalLives = 0;
    
    setLives(prevLives => {
      const newLives = prevLives - 1;
      finalLives = newLives;
      
      if (newLives === 0) {
        willGameOver = true;
        setGameOver(true);
        setScore(currentScore => {
          if (currentScore > highScore) {
            setHighScore(currentScore);
            localStorage.setItem('hoamegle_highscore', currentScore.toString());
          }
          return currentScore;
        });
      }
      
      return newLives;
    });
    
    const roundResult = {
      guess: 'timeout',
      actual: partnerType,
      correct: false,
      points: 0,
      timeLeft: 0,
      timestamp: new Date().toLocaleTimeString()
    };
    setRoundHistory(prev => [roundResult, ...prev]);
    
    // Only proceed if we haven't already started cleanup
    if (!isCleaningUpRef.current && !geminiSessionRef.current?.isDisconnecting) {
      reconnectTimeoutRef.current = setTimeout(async () => {
        reconnectTimeoutRef.current = null;
        
        if (willGameOver) {
          // Game over - go to disconnected state
          await cleanup();
          setConnectionState('disconnected');
          return;
        }
        
        // Continue to next round automatically
        
        // Clean up current connection properly
        await cleanup();
        
        // 50/50 chance - randomly choose AI or Human for next round
        const useAI = Math.random() < 0.5;
        setCurrentMode(useAI ? 'ai' : 'human');
        
        // Connect to next partner (AI or Human based on random choice)
        if (useAI) {
          await connectToAI();
        } else {
          setConnectionState('waiting');
          socketRef.current.emit('find-partner');
        }
      }, 2000);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const startFallbackTimer = () => {
    clearFallbackTimer();
    setWaitingTime(0);
    
    // Counter that updates every second
    waitingCounterRef.current = setInterval(() => {
      setWaitingTime(prev => prev + 1);
    }, 1000);
    
    // Fallback timer
    fallbackTimerRef.current = setTimeout(() => {
      triggerWhatsAppFallback();
    }, FALLBACK_TIMEOUT);
  };

  const clearFallbackTimer = () => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (waitingCounterRef.current) {
      clearInterval(waitingCounterRef.current);
      waitingCounterRef.current = null;
    }
    setWaitingTime(0);
  };

  const triggerWhatsAppFallback = () => {
    // Cancel the search
    if (socketRef.current) {
      socketRef.current.emit('end-chat');
    }
    cleanup();
    setConnectionState('fallback');
    
    // Clean phone number (remove spaces, dashes, etc.)
    const cleanPhone = WHATSAPP_BUSINESS_NUMBER.replace(/\D/g, '');
    
    // Detect if mobile device
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    
    let whatsappUrl;
    if (isMobile) {
      // Mobile: Try to open WhatsApp app
      whatsappUrl = `whatsapp://send?phone=${cleanPhone}`;
      window.location.href = whatsappUrl;
      
      // Fallback to web version after a delay if app doesn't open
      setTimeout(() => {
        window.open(`https://wa.me/${cleanPhone}`, '_blank');
      }, 2000);
    } else {
      // Desktop: Open WhatsApp Web
      whatsappUrl = `https://wa.me/${cleanPhone}`;
      const newWindow = window.open(whatsappUrl, '_blank');
      
      // Check if popup was blocked
      if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
        setError('Popup blocked! Click the button below to open WhatsApp manually.');
      }
    }
  };

  const openWhatsAppManually = () => {
    const cleanPhone = WHATSAPP_BUSINESS_NUMBER.replace(/\D/g, '');
    const whatsappUrl = `https://wa.me/${cleanPhone}`;
    window.open(whatsappUrl, '_blank');
  };

  const initializeWebRTC = async (isInitiator) => {
    try {
      // Get user's microphone
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;

      // Create peer connection
      peerConnectionRef.current = new RTCPeerConnection(iceServers);

      // Add local stream to peer connection
      stream.getTracks().forEach(track => {
        peerConnectionRef.current.addTrack(track, stream);
      });

      // Handle incoming audio stream
      peerConnectionRef.current.ontrack = (event) => {
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = event.streams[0];
        }
      };

      // Handle ICE candidates
      peerConnectionRef.current.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current.emit('webrtc-ice-candidate', {
            candidate: event.candidate,
            partnerId: partnerIdRef.current
          });
        }
      };

      // If initiator, create and send offer
      if (isInitiator) {
        const offer = await peerConnectionRef.current.createOffer();
        await peerConnectionRef.current.setLocalDescription(offer);
        
        socketRef.current.emit('webrtc-offer', {
          offer: offer,
          partnerId: partnerIdRef.current
        });
      }
    } catch (err) {
      console.error('Error initializing WebRTC:', err);
      setError('Failed to access microphone. Please allow microphone access.');
      setConnectionState('disconnected');
    }
  };

  const handleOffer = async (offer, senderId) => {
    try {
      if (!peerConnectionRef.current) {
        return;
      }

      await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await peerConnectionRef.current.createAnswer();
      await peerConnectionRef.current.setLocalDescription(answer);

      socketRef.current.emit('webrtc-answer', {
        answer: answer,
        partnerId: senderId
      });
    } catch (err) {
      console.error('Error handling offer:', err);
    }
  };

  const handleAnswer = async (answer) => {
    try {
      if (peerConnectionRef.current) {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      }
    } catch (err) {
      console.error('Error handling answer:', err);
    }
  };

  const handleIceCandidate = async (candidate) => {
    try {
      if (peerConnectionRef.current) {
        await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      }
    } catch (err) {
      console.error('Error handling ICE candidate:', err);
    }
  };

  const handlePartnerDisconnect = () => {
    cleanup();
    clearFallbackTimer();
    setConnectionState('disconnected');
    setError('Partner disconnected');
  };

  const cleanup = async () => {
    if (isCleaningUpRef.current) {
      return;
    }
    
    isCleaningUpRef.current = true;
    
    // Cancel any pending reconnections
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    clearFallbackTimer();
    clearGameTimer();
    
    // Disconnect Gemini AI session with full cleanup
    if (geminiSessionRef.current) {
      try {
        await geminiSessionRef.current.disconnect();
      } catch (error) {
        console.error('Error disconnecting Gemini:', error);
      }
      geminiSessionRef.current = null;
    }
    
    // Close peer connection
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    // Stop local stream
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }

    // Clear remote audio
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    partnerIdRef.current = null;
    setIsMuted(false);
    setHasGuessed(false);
    setUserGuess(null);
    setPartnerType(null);
    
    // Wait a bit to ensure everything is cleaned up
    await new Promise(resolve => setTimeout(resolve, 500));
    
    isCleaningUpRef.current = false;
  };

  const startChat = async () => {
    setError('');
    if (gameOver) {
      // Reset game
      setScore(0);
      setLives(3);
      setGameOver(false);
      setRoundHistory([]);
    }

    // 50/50 chance - randomly choose AI or Human
    const useAI = Math.random() < 0.5;
    setCurrentMode(useAI ? 'ai' : 'human');
    

    if (useAI) {
      // Connect to Gemini AI
      await connectToAI();
    } else {
      // Connect to human partner
      socketRef.current.emit('find-partner');
    }
  };

  const connectToAI = async () => {
    // Prevent multiple simultaneous connections
    if (isCleaningUpRef.current) {
      return;
    }
    
    if (geminiSessionRef.current?.isConnected) {
      return;
    }
    
    try {
      setConnectionState('waiting');
      setError('');


      // Set partner as AI
      setPartnerType('ai');

      // Initialize Gemini Live API session
      geminiSessionRef.current = new GeminiLiveSession({});
      
      // Set up event handlers
      geminiSessionRef.current.onConnected = () => {
        setConnectionState('connected');
        startGameTimer();
      };

      geminiSessionRef.current.onTranscript = (text) => {
        // Could display this in UI if wanted
      };

      geminiSessionRef.current.onAudioData = (audioData) => {
        // Audio is automatically played by the session
      };

      geminiSessionRef.current.onError = (error) => {
        console.error('❌ Gemini error:', error);
        setError(`AI Error: ${error.message}. Check console for details.`);
        setConnectionState('disconnected');
      };

      // Connect to Gemini Live API
      await geminiSessionRef.current.connect();

    } catch (error) {
      console.error('❌ Error connecting to AI:', error);
      setError('Failed to connect to AI. Please check your GCP setup.');
      setConnectionState('disconnected');
    }
  };

  const endChat = async () => {
    
    // Cancel any pending reconnections
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (currentMode === 'ai') {
      // In AI mode, just cleanup and disconnect
      await cleanup();
    } else {
      // In human mode, notify server
      socketRef.current.emit('end-chat');
      await cleanup();
    }
    
    setConnectionState('disconnected');
  };

  const nextChat = () => {
    socketRef.current.emit('end-chat');
    cleanup();
    setConnectionState('disconnected');
    setTimeout(() => {
      startChat();
    }, 500);
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  return (
    <div className="app">
      <div className="game-header">
        <div className="timer">
          <span className="timer-label">Time</span>
          <span className={`timer-value ${timeRemaining <= 10 ? 'danger' : timeRemaining <= 20 ? 'warning' : ''}`}>
            {formatTime(timeRemaining)}
          </span>
        </div>
        
        <div className="center-stats">
          <div className="lives-display">
            <span className="lives-label">Lives</span>
            <span className="lives-value">
              {Array.from({length: 3}, (_, i) => (
                <span key={i} className={i < lives ? 'heart full' : 'heart empty'}>
                  {i < lives ? '❤️' : '🖤'}
                </span>
              ))}
            </span>
          </div>
        </div>
        
        <div className="score-display">
          <span className="score-label">Score</span>
          <span className="score-value">{score}</span>
          <span className="high-score">Best: {highScore}</span>
        </div>
      </div>

      <div className="main-content">
        <div className="container">
          <header>
            <h1>🎙️ Hoamegle</h1>
            <p className="subtitle">
              🎲 Voice-only random chat - Guess: Human or AI?
            </p>
          </header>

          <div className="status-card">
          {connectionState === 'disconnected' && (
            <>
              {gameOver ? (
                <div className="game-over-screen">
                  <h2 className="game-over-title">🎮 Game Over!</h2>
                  <div className="final-score">
                    <p className="score-label-large">Final Score</p>
                    <p className="score-value-large">{score}</p>
                    {score > highScore - score && score > 0 && (
                      <p className="new-record">🏆 New High Score!</p>
                    )}
                    {score === highScore && score > 0 && (
                      <p className="matched-record">🌟 Matched High Score!</p>
                    )}
                  </div>
                  <div className="game-stats">
                    <div className="stat-item">
                      <span className="stat-label">Rounds Played</span>
                      <span className="stat-value">{roundHistory.length}</span>
                    </div>
                    <div className="stat-item">
                      <span className="stat-label">Correct Guesses</span>
                      <span className="stat-value">{roundHistory.filter(r => r.correct).length}</span>
                    </div>
                  </div>
                  <button className="btn btn-primary btn-large" onClick={startChat}>
                    Play Again
                  </button>
                </div>
              ) : (
                <>
                  <div className="status">
                    <span className="status-dot disconnected"></span>
                    <span>Not connected</span>
                  </div>
                  {error && <div className="error-message">{error}</div>}
                  <button className="btn btn-primary" onClick={startChat}>
                    Start Chatting
                  </button>
                  <p className="fallback-info">
                    📱 WhatsApp Fallback: {WHATSAPP_BUSINESS_NUMBER}
                  </p>
                  <p className="fallback-hint">
                    If no one is available after 10 seconds, we'll connect you via WhatsApp
                  </p>
                </>
              )}
            </>
          )}

          {connectionState === 'waiting' && (
            <>
              <div className="status">
                <span className="status-dot waiting"></span>
                <span>Looking for someone to chat with...</span>
              </div>
              <div className="waiting-timer">
                Waiting: {waitingTime}s {waitingTime >= 5 && `(WhatsApp fallback in ${10 - waitingTime}s)`}
              </div>
              <div className="spinner"></div>
              <button className="btn btn-secondary" onClick={endChat}>
                Cancel
              </button>
            </>
          )}

          {connectionState === 'fallback' && (
            <>
              <div className="status">
                <span className="status-dot warning"></span>
                <span>No one available</span>
              </div>
              {error && <div className="error-message">{error}</div>}
              <div className="fallback-instructions">
                <h3>📱 WhatsApp Fallback Activated</h3>
                <p>We tried to open WhatsApp for you.</p>
                <p className="instruction-text">
                  <strong>If WhatsApp didn't open automatically:</strong>
                </p>
                <button className="btn btn-whatsapp" onClick={openWhatsAppManually}>
                  📞 Open WhatsApp & Call {WHATSAPP_BUSINESS_NUMBER}
                </button>
                <p className="instruction-note">
                  Note: You'll need to click the voice call button once WhatsApp opens.
                </p>
              </div>
              <button className="btn btn-secondary" onClick={startChat}>
                Try Finding Someone Again
              </button>
            </>
          )}

          {connectionState === 'connected' && (
            <>
              <div className="status">
                <span className="status-dot connected"></span>
                <span>Connected to stranger - Make your guess!</span>
              </div>
              <div className="voice-indicator">
                <div className={`voice-wave ${isMuted ? 'muted' : ''}`}>
                  <span></span>
                  <span></span>
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
              
              {!hasGuessed ? (
                <div className="guess-section">
                  <p className="guess-prompt">Is this a Human or AI?</p>
                  <div className="guess-buttons">
                    <button 
                      className="btn btn-guess btn-human" 
                      onClick={() => handleGuess('human')}
                    >
                      👤 Human
                    </button>
                    <button 
                      className="btn btn-guess btn-ai" 
                      onClick={() => handleGuess('ai')}
                    >
                      🤖 AI
                    </button>
                  </div>
                </div>
              ) : (
                <div className="guess-made">
                  <p>Guess submitted: {userGuess === 'human' ? '👤 Human' : '🤖 AI'}</p>
                  <p>Waiting for result...</p>
                </div>
              )}
              
              <div className="controls">
                <button 
                  className={`btn ${isMuted ? 'btn-danger' : 'btn-secondary'}`} 
                  onClick={toggleMute}
                >
                  {isMuted ? '🔇 Unmute' : '🔊 Mute'}
                </button>
                <button className="btn btn-secondary" onClick={endChat}>
                  End Chat
                </button>
                <button className="btn btn-primary" onClick={nextChat}>
                  Skip
                </button>
              </div>
            </>
          )}

          {connectionState === 'guessing' && (
            <>
              <div className="result-screen">
                {userGuess ? (
                  <>
                    <h2 className={userGuess === partnerType ? 'correct' : 'incorrect'}>
                      {userGuess === partnerType ? '✅ Correct!' : '❌ Wrong!'}
                    </h2>
                    <div className="result-details">
                      <p>Your guess: <strong>{userGuess === 'human' ? '👤 Human' : '🤖 AI'}</strong></p>
                      <p>Actually: <strong>{partnerType === 'human' ? '👤 Human' : '🤖 AI'}</strong></p>
                      <p className="points-earned">
                        {userGuess === partnerType ? '+10 points' : '-1 life'}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="timeout">⏰ Time's Up!</h2>
                    <div className="result-details">
                      <p>You didn't make a guess in time</p>
                      <p>It was: <strong>{partnerType === 'human' ? '👤 Human' : '🤖 AI'}</strong></p>
                      <p className="points-earned">-1 life</p>
                    </div>
                  </>
                )}
              </div>
              {lives - (userGuess === partnerType ? 0 : 1) === 0 ? (
                <p className="auto-next">Game Over...</p>
              ) : (
                <p className="auto-next">Finding next partner...</p>
              )}
            </>
          )}
        </div>

          <footer>
            <p>🎧 Make sure your microphone is enabled</p>
            <p className="warning">⚠️ Be respectful and follow community guidelines</p>
          </footer>
        </div>

        <div className="leaderboard">
          <h3>🏆 Global Leaderboard</h3>
          <div className="leaderboard-list">
            {leaderboard.map((player, index) => (
              <div 
                key={index} 
                className={`leaderboard-item ${player.rank <= 3 ? 'top-three' : ''} ${player.score < score ? 'below-user' : ''}`}
              >
                <span className="rank">
                  {player.rank === 1 ? '🥇' : player.rank === 2 ? '🥈' : player.rank === 3 ? '🥉' : `#${player.rank}`}
                </span>
                <span className="player-name">{player.name}</span>
                <span className="player-score">{player.score}</span>
              </div>
            ))}
            
            {score > 0 && (
              <>
                <div className="leaderboard-divider">...</div>
                <div className="leaderboard-item current-user">
                  <span className="rank">#{leaderboard.filter(p => p.score > score).length + 1}</span>
                  <span className="player-name">You</span>
                  <span className="player-score">{score}</span>
                </div>
              </>
            )}
          </div>
          
          <div className="leaderboard-footer">
            <p className="leaderboard-note">Keep playing to climb the ranks!</p>
          </div>
        </div>
      </div>

      {/* Hidden audio element for remote stream */}
      <audio ref={remoteAudioRef} autoPlay />
    </div>
  );
}

export default App;

