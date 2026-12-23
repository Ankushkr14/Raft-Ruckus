const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_URL || '').split(',').map(value => value.trim().replace(/\/$/, '')).filter(Boolean);
const io = new Server(server, {
  path: '/socket.io',
  transports: ['websocket', 'polling'],
  cors: {
    origin: allowedOrigins.length ? allowedOrigins : '*',
    methods: ['GET', 'POST']
  }
});
const PORT = process.env.PORT || 3000;
app.use(express.static('public'));
app.get('/health', (req, res) => {
  const origin = req.get('Origin');
  if (origin && allowedOrigins.length && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!allowedOrigins.length) res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Vary', 'Origin');
  return res.json({ ok: true, service: 'raft-ruckus' });
});

const rooms = new Map();
const MAX_PLAYERS = 4;
const WORLD = { width: 1800, height: 1100 };
const COURSE = {
  walls: [
    {x:350,y:0,w:70,h:350},{x:350,y:560,w:70,h:540},
    {x:700,y:0,w:70,h:510},{x:700,y:720,w:70,h:380},
    {x:1050,y:0,w:70,h:300},{x:1050,y:520,w:70,h:580},
    {x:1400,y:0,w:70,h:600},{x:1400,y:820,w:70,h:280}
  ],
  hazards: [
    {x:535,y:445,r:35,phase:0},{x:890,y:615,r:38,phase:1.7},
    {x:1230,y:405,r:36,phase:3.1},{x:1580,y:710,r:40,phase:0.8}
  ],
  checkpoints: [{x:610,y:550},{x:970,y:350},{x:1320,y:700}],
  finish: {x:1690,y:550,w:34,h:230}
};

function newRoom(code, hostId) {
  return { code, hostId, players: new Map(), raft: {x:110,y:550,vx:0,vy:0,angle:0,omega:0}, started:false, finished:false, checkpoint:0, elapsed:0, lastBroadcast:0 };
}
function publicState(room) {
  return {
    code: room.code, started: room.started, finished: room.finished,
    raft: room.raft, elapsed: room.elapsed, checkpoint: room.checkpoint,
    players: [...room.players.values()].map(p => ({id:p.id,name:p.name,color:p.color,gas:Math.round(p.gas),ready:p.ready,host:p.id===room.hostId})),
    course: COURSE, world: WORLD
  };
}
function emitState(room) { io.to(room.code).emit('state', publicState(room)); }
function safeName(s) { return String(s || 'Player').trim().slice(0,16) || 'Player'; }
function makeCode() { return crypto.randomBytes(3).toString('hex').toUpperCase(); }

io.on('connection', socket => {
  socket.on('create-room', ({name}, cb = () => {}) => {
    let code; do { code = makeCode(); } while (rooms.has(code));
    const room = newRoom(code, socket.id);
    room.players.set(socket.id, {id:socket.id,name:safeName(name),color:'#f5a623',gas:100,input:{x:0,y:0,blast:false},ready:true});
    rooms.set(code, room); socket.join(code); socket.data.room = code;
    cb({ok:true,code}); emitState(room);
  });
  socket.on('join-room', ({code,name}, cb = () => {}) => {
    code = String(code || '').toUpperCase().trim(); const room = rooms.get(code);
    if (!room) return cb({ok:false,error:'Room not found. Check the code.'});
    if (room.started) return cb({ok:false,error:'This game has already started.'});
    if (room.players.size >= MAX_PLAYERS) return cb({ok:false,error:'Room is full (maximum 4 players).'});
    const colors = ['#f5a623','#70d6ff','#c77dff','#8be28b'];
    room.players.set(socket.id,{id:socket.id,name:safeName(name),color:colors[room.players.size],gas:100,input:{x:0,y:0,blast:false},ready:true});
    socket.join(code); socket.data.room = code; cb({ok:true,code}); emitState(room);
  });
  socket.on('start-game', () => {
    const room = rooms.get(socket.data.room); if (!room || room.hostId !== socket.id || room.players.size < 2) return;
    room.started = true; room.elapsed = 0; emitState(room);
  });
  socket.on('input', data => {
    const room = rooms.get(socket.data.room); const p = room?.players.get(socket.id); if (!p || !room.started || room.finished) return;
    const x = Math.max(-1,Math.min(1,Number(data?.x)||0));
    const y = Math.max(-1,Math.min(1,Number(data?.y)||0));
    p.input = {x,y,blast:!!data?.blast};
  });
  socket.on('restart', () => {
    const room = rooms.get(socket.data.room); if (!room || room.hostId !== socket.id) return;
    room.raft={x:110,y:550,vx:0,vy:0,angle:0,omega:0}; room.started=true; room.finished=false; room.checkpoint=0; room.elapsed=0;
    for (const p of room.players.values()) {p.gas=100;p.input={x:0,y:0,blast:false};}
    emitState(room);
  });
  socket.on('disconnect', () => {
    const code = socket.data.room; const room = rooms.get(code); if (!room) return;
    room.players.delete(socket.id);
    if (!room.players.size) rooms.delete(code);
    else { if (room.hostId===socket.id) room.hostId=room.players.keys().next().value; emitState(room); }
  });
});

const dt = 1/30;
setInterval(() => {
  for (const room of rooms.values()) {
    if (!room.started || room.finished) continue;
    room.elapsed += dt;
    const r=room.raft; let fx=0,fy=0,torque=0; const count=room.players.size;
    let i=0;
    for (const p of room.players.values()) {
      const inp=p.input; const mag=Math.hypot(inp.x,inp.y); const active=inp.blast && mag>0.1 && p.gas>0;
      if (active) {
        const power=250*(p.gas/100); const nx=inp.x/mag, ny=inp.y/mag;
        fx += nx*power/count; fy += ny*power/count;
        const side=(i-(count-1)/2)*34; torque += (nx * Math.sin(r.angle) - ny * Math.cos(r.angle))*side*0.018;
        p.gas=Math.max(0,p.gas-25*dt);
      } else p.gas=Math.min(100,p.gas+10*dt);
      i++;
    }
    r.vx += (fx/85 - r.vx*0.75)*dt; r.vy += (fy/85 - r.vy*0.75)*dt;
    r.omega += (torque-r.omega*1.7)*dt; r.angle += r.omega*dt;
    r.x += r.vx; r.y += r.vy;
    if (r.x<35 || r.x>WORLD.width-35 || r.y<35 || r.y>WORLD.height-35) {
      r.x=Math.max(35,Math.min(WORLD.width-35,r.x)); r.y=Math.max(35,Math.min(WORLD.height-35,r.y)); r.vx*=-0.35; r.vy*=-0.35;
    }
    const hitWall=COURSE.walls.some(w=>r.x+24>w.x&&r.x-24<w.x+w.w&&r.y+18>w.y&&r.y-18<w.y+w.h);
    const hitHazard=COURSE.hazards.some(h=>Math.hypot(r.x-h.x,r.y-h.y)<h.r+22);
    if (hitWall || hitHazard) {
      const cp=room.checkpoint===0?{x:110,y:550}:COURSE.checkpoints[room.checkpoint-1];
      r.x=cp.x; r.y=cp.y; r.vx=0; r.vy=0; r.omega=0;
      for(const p of room.players.values()) p.gas=Math.max(25,p.gas-12);
      io.to(room.code).emit('crash',{kind:hitWall?'wall':'hazard'});
    }
    while(room.checkpoint<COURSE.checkpoints.length && r.x>COURSE.checkpoints[room.checkpoint].x) room.checkpoint++;
    if(r.x>COURSE.finish.x && r.y>COURSE.finish.y-120 && r.y<COURSE.finish.y+120) {room.finished=true;io.to(room.code).emit('finished',{time:room.elapsed});}
    if(Date.now()-room.lastBroadcast>50){room.lastBroadcast=Date.now();emitState(room);}
  }
},1000/30);

if (require.main === module) {
  server.listen(PORT, () => console.log(`Raft Ruckus running on http://localhost:${PORT}`));
}
module.exports = { app, server, io };
