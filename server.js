import express from 'express';
import cors from 'cors';
import QRCode from 'qrcode';
import makeWASocket, { useMultiFileAuthState } from '@whiskeysockets/baileys';
import pino from 'pino';

const app = express();
app.use(cors());
app.use(express.json());

const currentQRCodes = {};
const botInstances = {};

// Function to spin up a real WhatsApp connection
async function startBot(botId) {
    const { state, saveCreds } = await useMultiFileAuthState(`./auth_info_bot_${botId}`);
    
    const sock = makeWASocket.default({
        logger: pino({ level: 'silent' }),
        auth: state
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, qr } = update;
        if (qr) {
            currentQRCodes[botId] = qr; // Save raw text QR string
        }
        if (connection === 'open') {
            delete currentQRCodes[botId]; // Remove QR because it is logged in!
            console.log(`Bot ${botId} successfully connected to WhatsApp!`);
        }
    });

    // Listen for links and drop reactions
    sock.ev.on('messages.upsert', async (chatUpdate) => {
        const msg = chatUpdate.messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        
        if (text.includes('://whatsapp.com') || text.includes('://whatsapp.com')) {
            const emojis = ['👍', '❤️', '😂', '😮', '🔥', '🎉'];
            const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
            
            await sock.sendMessage(msg.key.remoteJid, {
                react: { text: randomEmoji, key: msg.key }
            });
        }
    });

    botInstances[botId] = sock;
}

// Endpoint called by your Lovable website to fetch the real QR code image
app.get('/get-qr', async (req, res) => {
    const botId = req.query.bot || '1';
    
    if (!botInstances[botId]) {
        startBot(botId);
    }

    // Give the background system 2 seconds to generate a code if it's fresh
    setTimeout(async () => {
        const activeQR = currentQRCodes[botId];
        if (!activeQR) {
            return res.json({ connected: true });
        }
        try {
            const qrImageURI = await QRCode.toDataURL(activeQR);
            res.json({ qr: qrImageURI });
        } catch (err) {
            res.status(500).json({ error: "Failed to render QR" });
        }
    }, 2000);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));