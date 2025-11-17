import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const WHATSAPP_API_URL = 'https://graph.facebook.com/v18.0';
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const BUSINESS_NUMBER = process.env.WHATSAPP_BUSINESS_NUMBER;

/**
 * Send an interactive call button message to a user
 * This allows the user to initiate a call to your business
 */
export async function sendCallButtonMessage(recipientPhone) {
  try {
    const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
    
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientPhone,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: {
          text: 'No one is available for voice chat right now. Would you like to connect with us directly?'
        },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: 'Call Us',
            url: `https://wa.me/${BUSINESS_NUMBER.replace(/\D/g, '')}`
          }
        }
      }
    };

    const response = await axios.post(url, payload, {
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    console.log('Call button message sent:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error sending call button:', error.response?.data || error.message);
    throw error;
  }
}

/**
 * Send a template message with call action
 * Note: You need to create and get approval for templates in Meta Business Suite
 */
export async function sendCallTemplate(recipientPhone, templateName = 'voice_chat_fallback') {
  try {
    const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
    
    const payload = {
      messaging_product: 'whatsapp',
      to: recipientPhone,
      type: 'template',
      template: {
        name: templateName,
        language: {
          code: 'en'
        }
      }
    };

    const response = await axios.post(url, payload, {
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    console.log('Template message sent:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error sending template:', error.response?.data || error.message);
    throw error;
  }
}

/**
 * Generate a WhatsApp call deep link
 * This creates a URL that opens WhatsApp and initiates a call
 */
export function generateCallDeepLink() {
  const cleanNumber = BUSINESS_NUMBER.replace(/\D/g, '');
  return `https://wa.me/${cleanNumber}?text=I'd like to make a voice call`;
}

/**
 * Send a text message with instructions
 */
export async function sendCallInstructions(recipientPhone) {
  try {
    const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
    
    const payload = {
      messaging_product: 'whatsapp',
      to: recipientPhone,
      type: 'text',
      text: {
        body: `🎙️ No voice chat partners available right now.\n\n` +
              `Please call us on WhatsApp: ${BUSINESS_NUMBER}\n\n` +
              `Open WhatsApp and search for this number to start a voice call.`
      }
    };

    const response = await axios.post(url, payload, {
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    console.log('Instructions sent:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error sending instructions:', error.response?.data || error.message);
    throw error;
  }
}

/**
 * Verify webhook signature (for production use)
 */
export async function verifyWebhookSignature(signature, body, appSecret) {
  const crypto = await import('crypto');
  const expectedSignature = crypto
    .createHmac('sha256', appSecret)
    .update(body)
    .digest('hex');
  
  return signature === `sha256=${expectedSignature}`;
}

/**
 * Check if WhatsApp API is configured
 */
export function isWhatsAppConfigured() {
  return !!(ACCESS_TOKEN && PHONE_NUMBER_ID && BUSINESS_NUMBER);
}

