const crypto = require('crypto');
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const BigFive = require('./public/engine');

const REJOIN_GRACE_MS = 90000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

const cardsDir = path.join(__dirname, 'big five');
app.use(express.static(path.join(__dirname, 'public')));
app.use('/cards', express.static(cardsDir));
app.use('/big five', express.static(cardsDir));

app.get('/health', (req, res) => {
    res.status(200).send('OK');
});

app.get('/favicon.ico', (req, res) => {
    res.status(204).end();
});

const rooms = new Map();

function sanitize(name) {
    const clean = String(name || 'Speler').replace(/\s+/g, ' ').trim().slice(0, 24);
    return clean || 'Speler';
}

function roomCode() {
    return Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'A');
}

function mintToken() {
    return crypto.randomBytes(9).toString('hex');
}

function broadcast(room) {
    if (!room.game) return;
    const now = Date.now();
    BigFive.tick(room.game, now);
    room.players.forEach((someone) => {
        io.to(someone.socketId).emit('state', {
            roomId: room.id,
            view: BigFive.viewFor(room.game, someone.playerId, now)
        });
    });
    armSpotter(room);
}

function armSpotter(room) {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    if (room.game && room.game.phase === 'spotter') {
        const wait = Math.max(0, room.game.spotterUntil - Date.now()) + 50;
        room.timer = setTimeout(() => broadcast(room), wait);
    }
}

io.on('connection', (socket) => {
    socket.on('createRoom', ({ playerName }) => {
        const id = roomCode();
        const token = mintToken();
        const room = {
            id,
            players: [{ socketId: socket.id, name: sanitize(playerName), playerId: 0, token, connected: true, awayTimer: null }],
            game: null,
            timer: null
        };
        rooms.set(id, room);
        socket.join(id);
        socket.emit('roomCreated', { roomId: id, playerId: 0, token });
    });

    socket.on('joinRoom', ({ roomId, playerName }) => {
        const room = rooms.get(String(roomId || '').toUpperCase());
        if (!room) {
            socket.emit('error', { message: 'Room niet gevonden' });
            return;
        }
        if (room.players.length >= 2 || room.game) {
            socket.emit('error', { message: 'Room is vol' });
            return;
        }
        if (room.players.some((someone) => someone.socketId === socket.id)) {
            socket.emit('error', { message: 'Je zit al in deze room' });
            return;
        }
        const token = mintToken();
        room.players.push({ socketId: socket.id, name: sanitize(playerName), playerId: 1, token, connected: true, awayTimer: null });
        socket.join(room.id);
        socket.emit('roomJoined', { roomId: room.id, playerId: 1, token });
        room.game = BigFive.createGame({
            names: room.players.map((someone) => someone.name)
        });
        broadcast(room);
    });

    socket.on('action', ({ roomId, action }) => {
        const room = rooms.get(roomId);
        if (!room || !room.game) return;
        const someone = room.players.find((player) => player.socketId === socket.id);
        if (!someone) return;
        const result = BigFive.applyAction(room.game, someone.playerId, action, Date.now());
        if (!result.ok) {
            socket.emit('error', { message: result.error });
            return;
        }
        broadcast(room);
    });

    socket.on('rejoin', ({ roomId, playerId, token }) => {
        const room = rooms.get(String(roomId || '').toUpperCase());
        if (!room) {
            socket.emit('error', { message: 'Dit spel is niet meer bereikbaar' });
            return;
        }
        const someone = room.players.find((player) => player.playerId === playerId && player.token === token);
        if (!someone) {
            socket.emit('error', { message: 'Deze plek is niet meer van jou' });
            return;
        }
        if (someone.awayTimer) {
            clearTimeout(someone.awayTimer);
            someone.awayTimer = null;
        }
        someone.socketId = socket.id;
        someone.connected = true;
        socket.join(room.id);
        socket.emit('rejoined', { roomId: room.id, playerId: someone.playerId, waiting: !room.game });
        room.players.forEach((other) => {
            if (other !== someone && other.connected) {
                io.to(other.socketId).emit('opponentBack', { message: someone.name + ' is terug.' });
            }
        });
        if (room.game) broadcast(room);
    });

    socket.on('disconnect', () => {
        Array.from(rooms.entries()).forEach(([id, room]) => {
            const someone = room.players.find((player) => player.socketId === socket.id);
            if (!someone) return;
            someone.connected = false;
            room.players.forEach((other) => {
                if (other !== someone && other.connected) {
                    io.to(other.socketId).emit('opponentAway', {
                        message: someone.name + ' verloor de verbinding. De safari blijft nog even open.'
                    });
                }
            });
            if (someone.awayTimer) clearTimeout(someone.awayTimer);
            someone.awayTimer = setTimeout(() => {
                if (someone.connected) return;
                if (room.timer) clearTimeout(room.timer);
                room.players.forEach((other) => {
                    if (other !== someone && other.connected) {
                        io.to(other.socketId).emit('playerDisconnected', {
                            message: someone.name + ' is niet teruggekomen'
                        });
                    }
                });
                rooms.delete(id);
            }, REJOIN_GRACE_MS);
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log('Server draait op poort ' + PORT);
});
