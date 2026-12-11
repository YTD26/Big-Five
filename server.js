const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const BigFive = require('./public/engine');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

const cardsDir = path.join(__dirname, 'big five');
const RECONNECT_GRACE_MS = 25000;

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

function makeToken() {
    return crypto.randomBytes(18).toString('hex');
}

function presencePayload(room) {
    return {
        roomId: room.id,
        players: room.players.map((someone) => ({
            playerId: someone.playerId,
            name: someone.name,
            connected: someone.connected !== false
        }))
    };
}

function emitPresence(room) {
    const payload = presencePayload(room);
    room.players.forEach((someone) => {
        if (someone.connected === false) return;
        io.to(someone.socketId).emit('presence', payload);
    });
}

function broadcast(room) {
    if (!room.game) return;
    BigFive.tick(room.game, Date.now());
    const now = Date.now();
    room.players.forEach((someone) => {
        if (someone.connected === false) return;
        io.to(someone.socketId).emit('state', {
            roomId: room.id,
            view: BigFive.viewFor(room.game, someone.playerId, now)
        });
    });
    armTimer(room);
}

function armTimer(room) {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    if (!room.game) return;
    let until = 0;
    if (room.game.phase === 'spotter') until = room.game.spotterUntil;
    if (room.game.phase === 'scoring') until = room.game.scoringUntil;
    if (!until) return;
    const wait = Math.max(0, until - Date.now()) + 40;
    room.timer = setTimeout(() => broadcast(room), wait);
}

function closeRoom(room, message) {
    if (room.timer) clearTimeout(room.timer);
    room.players.forEach((someone) => {
        if (someone.disconnectTimer) clearTimeout(someone.disconnectTimer);
        if (someone.connected === false) return;
        io.to(someone.socketId).emit('roomClosed', { message: message });
    });
    rooms.delete(room.id);
}

io.on('connection', (socket) => {
    socket.on('createRoom', ({ playerName }) => {
        let id = roomCode();
        while (rooms.has(id)) id = roomCode();
        const player = {
            socketId: socket.id,
            name: sanitize(playerName),
            playerId: 0,
            token: makeToken(),
            connected: true,
            disconnectTimer: null
        };
        const room = { id, players: [player], game: null, timer: null };
        rooms.set(id, room);
        socket.join(id);
        socket.emit('roomCreated', { roomId: id, playerId: 0, token: player.token });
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
        const player = {
            socketId: socket.id,
            name: sanitize(playerName),
            playerId: 1,
            token: makeToken(),
            connected: true,
            disconnectTimer: null
        };
        room.players.push(player);
        socket.join(room.id);
        socket.emit('roomJoined', { roomId: room.id, playerId: 1, token: player.token });
        room.game = BigFive.createGame({
            names: room.players.map((someone) => someone.name)
        });
        emitPresence(room);
        broadcast(room);
    });

    socket.on('rejoin', ({ roomId, token }) => {
        const room = rooms.get(String(roomId || '').toUpperCase());
        if (!room) {
            socket.emit('error', { message: 'De kamer is niet meer open' });
            return;
        }
        const player = room.players.find((someone) => someone.token === token);
        if (!player) {
            socket.emit('error', { message: 'Kon je niet terugzetten in de safari' });
            return;
        }
        player.socketId = socket.id;
        player.connected = true;
        if (player.disconnectTimer) {
            clearTimeout(player.disconnectTimer);
            player.disconnectTimer = null;
        }
        socket.join(room.id);
        socket.emit('rejoined', {
            roomId: room.id,
            playerId: player.playerId,
            token: player.token,
            started: !!room.game
        });
        emitPresence(room);
        broadcast(room);
    });

    socket.on('action', ({ roomId, action }) => {
        const room = rooms.get(roomId);
        if (!room || !room.game) return;
        const someone = room.players.find((player) => player.socketId === socket.id);
        if (!someone || someone.connected === false) return;
        const beforePhase = room.game.phase;
        const beforeSeq = room.game.eventSeq || 0;
        const result = BigFive.applyAction(room.game, someone.playerId, action, Date.now());
        const changed = room.game.phase !== beforePhase || (room.game.eventSeq || 0) !== beforeSeq;
        if (!result.ok) {
            if (changed) broadcast(room);
            else socket.emit('error', { message: result.error });
            return;
        }
        broadcast(room);
    });

    socket.on('disconnect', () => {
        rooms.forEach((room) => {
            const player = room.players.find((someone) => someone.socketId === socket.id);
            if (!player || player.connected === false) return;
            player.connected = false;
            emitPresence(room);
            if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
            player.disconnectTimer = setTimeout(() => {
                const current = rooms.get(room.id);
                if (!current) return;
                const still = current.players.find((someone) => someone.playerId === player.playerId);
                if (!still || still.connected !== false) return;
                closeRoom(current, still.name + ' is weg. De safari is gestopt.');
            }, RECONNECT_GRACE_MS);
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log('Server draait op poort ' + PORT);
});
