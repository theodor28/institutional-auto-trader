const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 6e6 });
const PORT = process.env.PORT || 10000;
const rooms = new Map();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true, app: 'Steiner Chat', rooms: rooms.size }));

function clean(v, n=80) { return String(v || '').replace(/[<>]/g, '').trim().slice(0,n); }
function getRoom(code) {
  if (!rooms.has(code)) rooms.set(code, { users: new Map(), messages: [] });
  return rooms.get(code);
}
io.on('connection', socket => {
  let roomCode = '', user = '';
  socket.on('join', (data, ack) => {
    const name = clean(data && data.name, 24);
    const code = clean(data && data.code, 32).toUpperCase().replace(/[^A-Z0-9-]/g,'');
    if (!name || code.length < 4) return ack && ack({ ok:false, error:'Informe seu nome e um código de sala com pelo menos 4 caracteres.' });
    roomCode = code; user = name;
    const room = getRoom(code);
    room.users.set(socket.id, { id:socket.id, name });
    socket.join(code);
    ack && ack({ ok:true, messages:room.messages.slice(-100), users:[...room.users.values()] });
    io.to(code).emit('users', [...room.users.values()]);
    socket.to(code).emit('system', { text: name + ' entrou na conversa.' });
  });
  socket.on('message', data => {
    if (!roomCode || !user) return;
    const text = clean(data && data.text, 4000);
    const image = data && typeof data.image === 'string' && data.image.startsWith('data:image/') && data.image.length < 5e6 ? data.image : '';
    if (!text && !image) return;
    const room = getRoom(roomCode);
    const msg = { id:crypto.randomUUID(), user, text, image, time:new Date().toISOString() };
    room.messages.push(msg);
    if (room.messages.length > 300) room.messages.shift();
    io.to(roomCode).emit('message', msg);
  });
  socket.on('typing', () => { if(roomCode && user) socket.to(roomCode).emit('typing', user); });
  socket.on('disconnect', () => {
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (room) {
      room.users.delete(socket.id);
      io.to(roomCode).emit('users', [...room.users.values()]);
      socket.to(roomCode).emit('system', { text:user + ' saiu da conversa.' });
      if (!room.users.size && !room.messages.length) rooms.delete(roomCode);
    }
  });
});
server.listen(PORT, '0.0.0.0', () => console.log('Steiner Chat listening on ' + PORT));
