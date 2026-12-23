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

const {slap,STEP,WORLD,COURSE,COLORS,HULL,seat,createRoom,createPlayer,cleanInput,reset,step,hazardAt}=require('./engine/raft');
const rooms=new Map();
const MAX_PLAYERS=4;
function publicState(room){
  return {
    code:room.code,practice:room.practice,started:room.started,finished:room.finished,
    raft:room.raft,elapsed:room.elapsed,checkpoint:room.checkpoint,tick:room.tick,crashes:room.crashes,
    players:[...room.players.values()].map((p,i)=>({
      seat:seat(i,room.players.size),id:p.id,name:p.name,color:p.color,ready:p.ready,host:p.id===room.hostId,
      slapWait:Math.ceil(10*Math.max(0,p.slapReady-room.elapsed))/10,
      hit:p.flinchUntil>room.elapsed,mess:p.messUntil>room.elapsed,releaseRequired:p.releaseRequired,
      waving:p.waveUntil>room.elapsed,waveCooldown:Math.ceil(Math.max(0,(p.nextWave||0)-room.elapsed)),gas:Math.round(p.gas),input:p.input,thrust:p.thrust,aimX:p.aimX,aimY:p.aimY,exhausted:p.exhausted
    })),
    radius:HULL.radius,course:COURSE,world:WORLD,hazards:COURSE.hazards.map(h=>hazardAt(h,room.elapsed))
  };
}
function emitState(room){io.to(room.code).emit('state',publicState(room))}
function safeName(s){return String(s||'Player').trim().slice(0,16)||'Player'}
function makeCode(){return crypto.randomBytes(3).toString('hex').toUpperCase()}
const getRoom=socket=>rooms.get(socket.data.room);
const minPlayers=room=>room.practice?1:2;
io.on('connection',socket=>{
  socket.on('create-room',(data,cb)=>{
    if(typeof cb!=='function')return;
    if(getRoom(socket))return cb({ok:false,error:'You are already in a room.'});
    let code;do{code=makeCode()}while(rooms.has(code));
    const room=createRoom(code,socket.id,data?.practice===true);
    room.players.set(socket.id,createPlayer(socket.id,safeName(data?.name),COLORS[0]));
    rooms.set(code,room);socket.join(code);socket.data.room=code;
    cb({ok:true,code});emitState(room);
  });
  socket.on('join-room',(data,cb)=>{
    if(typeof cb!=='function')return;
    if(getRoom(socket))return cb({ok:false,error:'You are already in a room.'});
    const code=String(data?.code||'').toUpperCase().trim(),room=rooms.get(code);
    if(!room)return cb({ok:false,error:'Room not found. Check the code.'});
    if(room.practice)return cb({ok:false,error:'This is a private practice room.'});
    if(room.started)return cb({ok:false,error:'This game has already started.'});
    if(room.players.size>=MAX_PLAYERS)return cb({ok:false,error:'Room is full (maximum 4 players).'});
    const color=COLORS.find(c=>![...room.players.values()].some(p=>p.color===c))||COLORS[0];
    room.players.set(socket.id,createPlayer(socket.id,safeName(data?.name),color));
    socket.join(code);socket.data.room=code;cb({ok:true,code});emitState(room);
  });
  socket.on('start-game',()=>{
    const room=getRoom(socket);
    if(!room||room.started||room.hostId!==socket.id||room.players.size<minPlayers(room))return;
    reset(room);emitState(room);
  });
  socket.on('input',data=>{
    const room=getRoom(socket),p=room?.players.get(socket.id);if(!p||room.finished)return;
    p.input=cleanInput(data);p.inputAge=0;
  });
  socket.on('slap',targetId=>{
    const room=getRoom(socket);
    const hit=slap(room,socket.id,targetId);
    if(!hit)return;
    io.to(room.code).emit('slap',hit);
    emitState(room);
  });
  socket.on('wave',()=>{
    const room=getRoom(socket),p=room?.players.get(socket.id);
    if(!p||!room.started||room.finished||room.raft.sinking||room.players.size<2||p.nextWave>room.elapsed)return;
    p.nextWave=room.elapsed+6;
    const friend=[...room.players.values()].find(other=>other!==p&&other.waveUntil>room.elapsed);
    if(friend){
      friend.waveUntil=0;
      for(const rider of [p,friend])rider.gas=Math.min(100,rider.gas+12);
      io.to(room.code).emit('rally',{players:[p.id,friend.id]});
    }else p.waveUntil=room.elapsed+2;
    emitState(room);
  });
  socket.on('restart',()=>{
    const room=getRoom(socket);
    if(!room||!room.finished||room.hostId!==socket.id||room.players.size<minPlayers(room))return;
    reset(room);emitState(room);
  });
  socket.on('disconnect',()=>{
    const room=getRoom(socket);if(!room)return;
    room.players.delete(socket.id);
    if(!room.players.size)rooms.delete(room.code);
    else{if(room.hostId===socket.id)room.hostId=room.players.keys().next().value;emitState(room)}
  });
});
// Fixed 60 Hz simulation; broadcast at 20 Hz. Bound catch-up after a stalled event loop.
let last=process.hrtime.bigint(),accumulator=0;
const simulation=setInterval(()=>{
  const now=process.hrtime.bigint();
  accumulator+=Math.min(.20,Number(now-last)/1e9);last=now;
  while(accumulator>=STEP){
    accumulator-=STEP;
    for(const room of rooms.values()){
      if(!room.started||room.finished)continue;
      const events=step(room);
      for(const event of events){
        const {type,...payload}=event;
        if(type==='finished')emitState(room);
        io.to(room.code).emit(type,payload);
      }
      if(room.tick%3===0&&!room.finished)emitState(room);
    }
  }
},8);
if(require.main===module)server.listen(PORT,()=>console.log(`Raft Ruckus running on http://localhost:${PORT}`));
server.on('close',()=>clearInterval(simulation));
module.exports={app,server,io};
