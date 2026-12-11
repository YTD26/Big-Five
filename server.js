const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const BigFive = require('./public/engine');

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

const rooms = new Map();

function sanitize(name) {
    const clean = String(name || 'Speler').replace(/\s+/g, ' ').trim().slice(0, 24);
    return clean || 'Speler';
}

function roomCode() {
    return Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'A');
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
        const room = {
            id,
            players: [{ socketId: socket.id, name: sanitize(playerName), playerId: 0 }],
            game: null,
            timer: null
        };
        rooms.set(id, room);
        socket.join(id);
        socket.emit('roomCreated', { roomId: id, playerId: 0 });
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
        room.players.push({ socketId: socket.id, name: sanitize(playerName), playerId: 1 });
        socket.join(room.id);
        socket.emit('roomJoined', { roomId: room.id, playerId: 1 });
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

    socket.on('disconnect', () => {
        Array.from(rooms.entries()).forEach(([id, room]) => {
            const index = room.players.findIndex((player) => player.socketId === socket.id);
            if (index === -1) return;
            if (room.timer) clearTimeout(room.timer);
            room.players.forEach((player) => {
                if (player.socketId !== socket.id) {
                    io.to(player.socketId).emit('playerDisconnected', {
                        message: 'Tegenstander heeft de verbinding verbroken'
                    });
                }
            });
            rooms.delete(id);
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log('Server draait op poort ' + PORT);
});
