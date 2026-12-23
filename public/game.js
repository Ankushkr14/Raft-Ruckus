// Public Render endpoint; override with window.GAME_SERVER_URL for other deployments.
const GAME_SERVER_URL = (window.GAME_SERVER_URL || (['localhost','127.0.0.1','raft-ruckus.onrender.com'].includes(location.hostname) ? location.origin : 'https://raft-ruckus.onrender.com')).replace(/\/$/, '');
const $=id=>document.getElementById(id);
let socket=null, roomRequestPending=false, connectionStarted=Date.now(), everConnected=false;

function setServerStatus(status, message) {
  const indicator=$('serverStatus');
  indicator.classList.remove('status-online','status-waking','status-offline');
  indicator.classList.add('status-'+status);
  $('serverStatusText').textContent=message;
  updateRoomButtons();
}
function updateRoomButtons(){
  const disabled=!socket?.connected || roomRequestPending;
  $('createBtn').disabled=disabled;
  $('joinBtn').disabled=disabled;$('practiceBtn').disabled=disabled;
}
function showConnecting(){
  if(socket?.connected)return;
  const expired=Date.now()-connectionStarted>75000;
  setServerStatus(expired?'offline':'waking',expired?'Connection unavailable — retrying':everConnected?'Connection lost — reconnecting…':'Server waking up — connecting…');
}
function loadScript(src,timeout){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    let timer;
    const fail=()=>{clearTimeout(timer);script.remove();reject(new Error('Could not load game client'))};
    script.async=true;
    script.onload=()=>{clearTimeout(timer);typeof window.io==='function'?resolve():fail()};
    script.onerror=fail;
    timer=setTimeout(fail,timeout);
    script.src=src;
    document.head.appendChild(script);
  });
}
async function connectGame(){
  showConnecting();
  while(typeof window.io!=='function'){
    try{
      await loadScript('/vendor/socket.io.min.js',8000);
    }catch{
      try{await loadScript(GAME_SERVER_URL+'/socket.io/socket.io.js',65000)}
      catch{showConnecting();await new Promise(resolve=>setTimeout(resolve,2000))}
    }
  }
  socket=window.io(GAME_SERVER_URL,{
    path:'/socket.io', transports:['websocket','polling'], tryAllTransports:true,
    autoConnect:false, timeout:20000, reconnection:true, reconnectionAttempts:Infinity,
    reconnectionDelay:1000, reconnectionDelayMax:5000
  });
  bindSocket();
  socket.connect();
}
setInterval(showConnecting,1000);

let state=null,myId=null,roomCode=null,keys={},blast=false,lastInput='',aim={x:1,y:0};
let audioContext, soundEnabled=true, nextBlastSound=0;
function unlockAudio(){if(!soundEnabled)return;try{audioContext ||= new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume()}catch{}}
const voiceTimers=new Map();
function playSound(kind,power=1,seat=0,pan=0){
  const a=audioContext;
  if(!soundEnabled||a?.state!=='running')return;
  const start=a.currentTime,gas=kind==='blast',hit=kind==='crash';
  const duration=gas?.17+.19*power:hit?.32:.48;
  const amp=a.createGain(),filter=a.createBiquadFilter(),out=a.createStereoPanner();
  out.pan.value=pan;
  filter.type='lowpass';filter.frequency.value=gas?310+power*450:hit?490:2300;
  filter.connect(amp).connect(out).connect(a.destination);
  amp.gain.setValueAtTime(.0001,start);
  amp.gain.exponentialRampToValueAtTime(gas?.042+.044*power:.12,start+.018);
  amp.gain.exponentialRampToValueAtTime(.0001,start+duration);
  const tone=a.createOscillator();tone.type=gas?'sawtooth':hit?'triangle':'sine';
  if(gas){
    const pitch=88+seat*14+Math.random()*13;
    for(let i=0;i<20;i++)tone.frequency.setValueAtTime(pitch*(1-i*.023)*(.77+Math.random()*.45),start+i*duration/20);
    const wobble=a.createOscillator(),depth=a.createGain();
    wobble.frequency.value=19+seat*4;depth.gain.value=22;
    wobble.connect(depth).connect(tone.frequency);wobble.start(start);wobble.stop(start+duration);
  }else if(hit){
    tone.frequency.setValueAtTime(145,start);tone.frequency.exponentialRampToValueAtTime(36,start+duration);
  }else{
    [523,659,784,1047].forEach((hz,i)=>tone.frequency.setValueAtTime(hz,start+i*.085));
  }
  if(gas||hit){
    const noise=a.createBuffer(1,Math.ceil(a.sampleRate*duration),a.sampleRate);
    const samples=noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*(gas?.42:1.5);
    const source=a.createBufferSource();source.buffer=noise;source.connect(filter);source.start(start);
  }
  tone.connect(filter);tone.start(start);tone.stop(start+duration);
}
document.addEventListener('pointerdown',unlockAudio);$('soundBtn').onclick=()=>{soundEnabled=!soundEnabled;$('soundBtn').textContent=soundEnabled?'🔊':'🔇';$('soundBtn').setAttribute('aria-pressed',String(soundEnabled));if(soundEnabled)unlockAudio()};
const canvas=$('gameCanvas'),ctx=canvas.getContext('2d');
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2200)}
function playerName(){return $('playerName').value.trim()||'Player'}
function enterGame(code){voiceTimers.clear();roomCode=code;keys={};blast=false;lastInput='';aim={x:1,y:0};$('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('roomLabel').textContent=code}
function requestRoom(event,payload){
  if(!socket?.connected || roomRequestPending)return;
  $('lobbyError').textContent='';
  roomRequestPending=true;
  updateRoomButtons();
  socket.timeout(12000).emit(event,payload,(err,result)=>{
    roomRequestPending=false;
    updateRoomButtons();
    if(err || !result){$('lobbyError').textContent='No reply from the game server. Please try again.';return}
    if(!result.ok){$('lobbyError').textContent=result.error || 'Could not enter the room.';return}
    enterGame(result.code);
  });
}
$('createBtn').onclick=()=>requestRoom('create-room',{name:playerName()});
$('practiceBtn').onclick=()=>requestRoom('create-room',{name:playerName(),practice:true});
$('joinBtn').onclick=()=>requestRoom('join-room',{name:playerName(),code:$('roomCode').value});
$('startBtn').onclick=()=>{if(socket?.connected)socket.emit('start-game')};
$('leaveBtn').onclick=()=>location.reload();
$('copyBtn').onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+'/?room='+roomCode);toast('Invite link copied!')}catch{toast('Room code: '+roomCode)}};
$('roomCode').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6));
function bindSocket(){
socket.on('connect',()=>{
  myId=socket.id;everConnected=true;lastInput='';
  setServerStatus('online','Game server is online');
  sendInput();
});
socket.on('disconnect',()=>{
  connectionStarted=Date.now();roomRequestPending=false;
  if(roomCode){
    $('roomCode').value=roomCode;
    $('game').classList.add('hidden');$('lobby').classList.remove('hidden');
    roomCode=null;state=null;myId=null;keys={};blast=false;window.raftLatestState=null;window.raft3D?.clear();
    $('lobbyError').textContent='Connection lost. Rejoin your room or create a new one after reconnecting.';
  }
  showConnecting();
  if(!socket.active)socket.connect();
});
socket.on('connect_error',showConnecting);
socket.on('state',s=>{
  state=s;window.raftLatestState=s;window.raft3D?.update(s);
  renderHud();if(!window.raft3D)draw();
  if(s.started&&!s.finished){
    if(!s.raft.sinking)s.players.forEach((p,i)=>{
      if(p.thrust>.12&&Date.now()>(voiceTimers.get(p.id)||0)){
        voiceTimers.set(p.id,Date.now()+285+Math.random()*110);
        playSound('blast',p.thrust,i,(p.seat?.y||0)/65);
      }
    });
  }
});
socket.on('rally',({players})=>{
  if(players.includes(myId)){playSound('checkpoint');toast('In sync! Gas restored')}
});
socket.on('crash',e=>{playSound('crash');toast('BONK! Back to the last gate.')});
socket.on('impact',e=>{playSound('crash');toast((e.kind==='wall'?'BONK!':'OUCH!')+' Hull −'+e.damage+'%')});
socket.on('sink',()=>{playSound('crash');keys={};blast=false;sendInput();toast('Raft sinking!')});
socket.on('respawn',e=>{keys={};blast=false;aim={x:1,y:0};lastInput='';sendInput();toast('Back to '+(e.checkpoint?'gate '+e.checkpoint:'the start')+' · +3s')});
socket.on('checkpoint',e=>{playSound('checkpoint');toast('CHECKPOINT '+e.number+' CLEARED!')});
socket.on('finished',e=>{playSound('checkpoint');toast('COURSE COMPLETE! '+formatTime(e.time));renderHud()});
}
let crewSignature='',overlaySignature='';
function renderHud(){
  if(!state)return;
  $('roomLabel').textContent=state.code;
  $('timer').textContent=formatTime(state.elapsed);
  const checkpoints=state.course.checkpoints.length;
  $('checkpointLabel').textContent=state.checkpoint+' / '+checkpoints;
  $('progressBar').style.width=(100*state.checkpoint/checkpoints)+'%';
  const me=state.players.find(p=>p.id===myId),gas=me?.gas||0;
  $('gasLabel').textContent=gas+'%';$('gasBar').style.width=gas+'%';
  const hull=Math.round(state.raft.hull??100);
  $('hullLabel').textContent=hull+'%';$('hullBar').style.width=hull+'%';$('hullBar').classList.toggle('danger',hull<35);
  $('thrustLabel').textContent=me?.exhausted?'RECOVERING GAS':'THRUST '+Math.round((me?.thrust||0)*100)+'%';
  const directions=['↑','↗','→','↘','↓','↙','←','↖'];
  $('aimLabel').textContent='AIM '+directions[(Math.round((Math.atan2(aim.y,aim.x)+(window.raft3D?0:Math.PI/2))*4/Math.PI)+8)%8];
  $('copyBtn').classList.toggle('hidden',!!state.practice);
  $('crewStatus').textContent=state.started?(state.finished?'FINISHED':'ON COURSE'):state.practice?'PRACTICE':state.players.length+'/4 READY';
  const wave=$('waveBtn'),reply=state.players.some(p=>p.id!==myId&&p.waving);
  wave.classList.toggle('hidden',!state.started||state.finished||state.players.length<2||!!state.raft.sinking);
  wave.disabled=!!me?.waveCooldown;
  wave.textContent=me?.waving?'Waiting for reply…':wave.disabled?'Wave in '+me.waveCooldown+'s':reply?'Wave back · E':'Wave · E';
  wave.classList.toggle('reply',reply&&!wave.disabled);
  const rows=state.players.map(p=>{
    const angle=Math.atan2(p.aimY,p.aimX)+(window.raft3D?0:Math.PI/2);
    const status=p.waving?'👋':p.exhausted?'…':directions[(Math.round(angle*4/Math.PI)+8)%8];
    return '<div class="player"><div class="avatar" style="background:'+p.color+';color:#142e25">'+status+'</div><div>'+escapeHtml(p.name)+(p.id===myId?' · You':'')+'<small>'+(p.waving?'WAVE':p.exhausted?'TIRED':p.thrust>.1?'BLAST':p.host?'HOST':'CREW')+' · '+p.gas+'%</small><i class="reserve" style="width:'+p.gas+'%;background:'+p.color+'"></i></div></div>';
  }).join('');
  if(rows!==crewSignature){crewSignature=rows;$('players').innerHTML=rows}
  const host=!!me?.host, minPlayers=state.practice?1:2, sinking=state.raft.sinking>0;
  $('startBtn').classList.toggle('hidden',!host||state.started||state.players.length<minPlayers);
  $('waitText').classList.toggle('hidden',state.started||(host&&state.players.length>=minPlayers));
  $('overlay').classList.toggle('hidden',state.started&&!state.finished&&!sinking);
  const overlaySig=[state.code,state.started,state.finished,state.players.length,host,sinking].join(':');
  if(overlaySig!==overlaySignature){
    overlaySignature=overlaySig;
    if(sinking)$('overlay').innerHTML='<div class="overlay-card"><div class="big-emoji">🌊</div><h2>RAFT DOWN!</h2><p>Recovering at the last checkpoint…</p></div>';
    else if(state.finished)$('overlay').innerHTML='<div class="overlay-card"><div class="big-emoji">🏆</div><h2>MARSH MASTERS!</h2><p>Crew time: '+formatTime(state.elapsed)+'</p>'+(host&&state.players.length>=minPlayers?'<button id="restartCourse" class="primary">RACE AGAIN</button>':'<p>Waiting for the host.</p>')+'</div>';
    else if(!state.started)$('overlay').innerHTML='<div class="overlay-card"><div class="big-emoji">🛶</div><h2>'+state.players.length+' CREW ON BOARD</h2><p>'+(state.players.length<minPlayers?'Invite at least one friend to share the raft.':host?(state.practice?'Practice your aim, bursts and braking. Start when ready.':'Your crew is ready. Start the course!'):'Waiting for the host…')+'</p></div>';
  }
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function formatTime(t){const m=Math.floor(t/60),s=(t%60).toFixed(1).padStart(4,'0');return String(m).padStart(2,'0')+':'+s}
function getInput(){
  const x=Number(!!(keys.w||keys.arrowup))-Number(!!(keys.s||keys.arrowdown));
  const y=Number(!!(keys.d||keys.arrowright))-Number(!!(keys.a||keys.arrowleft));
  if(x||y){const mag=Math.hypot(x,y);aim=window.raft3D?{x:x/mag,y:y/mag}:{x:y/mag,y:-x/mag}}
  return {...aim,blast:blast||!!keys[' '],power:(blast||keys.shift)?1:.68};
}
function sendInput(force=false){
  if(!socket?.connected||!roomCode)return;
  const v=getInput(),sig=JSON.stringify(v);
  if(force||sig!==lastInput){lastInput=sig;socket.emit('input',v)}
}
setInterval(()=>sendInput(true),120);
$('gameScene').addEventListener('pointerdown',event=>{
  if(!state?.started||state.finished||event.pointerType!=='mouse')return;
  const rect=event.currentTarget.getBoundingClientRect();
  const w=rect.width,h=rect.height;
  const x=event.clientX-rect.left,y=event.clientY-rect.top;
  if(window.raft3D){
    const direction=window.raft3D.aimAt(x/w,y/h);
    if(!direction)return;
    aim=direction;
  }else{
    const k=Math.min(w/state.world.width,h/state.world.height);
    const dx=x-(w-state.world.width*k)/2-state.raft.x*k;
    const dy=y-(h-state.world.height*k)/2-state.raft.y*k;
    const d=Math.hypot(dx,dy);if(d<5)return;
    aim={x:dx/d,y:dy/d};
  }
  sendInput(true);
});
$('waveBtn').onclick=()=>socket?.emit('wave');
window.addEventListener('keydown',e=>{
  if(roomCode&&!e.repeat&&e.key.toLowerCase()==='e'&&!e.target.matches('input,textarea'))$('waveBtn').click();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys={};blast=false;sendInput(true)}});
window.addEventListener('keydown',e=>{if(!roomCode||['INPUT','TEXTAREA'].includes(e.target?.tagName))return;if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();keys[e.key.toLowerCase()]=true;sendInput()});
window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;sendInput()});
window.addEventListener('blur',()=>{keys={};blast=false;sendInput()});
$('mobileBlast').addEventListener('pointerdown',e=>{e.preventDefault();blast=true;sendInput()});
['pointerup','pointercancel','pointerleave'].forEach(ev=>$('mobileBlast').addEventListener(ev,()=>{blast=false;sendInput()}));
document.querySelectorAll('[data-dir]').forEach(b=>{const d=b.dataset.dir,k=d==='up'?'w':d==='down'?'s':d==='left'?'a':'d';b.addEventListener('pointerdown',e=>{e.preventDefault();keys[k]=true;sendInput()});['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,()=>{keys[k]=false;sendInput()}))});
$('overlay').addEventListener('click',e=>{if(e.target&&e.target.id==='restartCourse'&&socket?.connected)socket.emit('restart')});
function draw(){if(!state)return;const W=canvas.width,H=canvas.height,scale=W/state.world.width;ctx.clearRect(0,0,W,H);ctx.save();ctx.scale(scale,scale);ctx.fillStyle='#aee2e6';ctx.fillRect(0,0,state.world.width,state.world.height);ctx.strokeStyle='#ffffff35';ctx.lineWidth=2;for(let y=45;y<1100;y+=75){ctx.beginPath();for(let x=0;x<1800;x+=20){const yy=y+Math.sin(x*.018+y)*5;if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy)}ctx.stroke()}for(const zone of state.course.currents||[]){ctx.fillStyle='#e5f6bb30';ctx.fillRect(zone.x,zone.y,zone.w,zone.h);ctx.fillStyle='#387d7188';ctx.font='bold 23px sans-serif';ctx.textAlign='center';for(let x=zone.x+35;x<zone.x+zone.w;x+=55)for(let y=zone.y+50;y<zone.y+zone.h;y+=95)ctx.fillText(zone.vy>0?'↘':'↗',x,y)}
ctx.fillStyle='#78cbd1';ctx.fillRect(0,0,1800,22);ctx.fillRect(0,1078,1800,22);for(const w of state.course.walls){ctx.fillStyle='#567b8a';roundRect(ctx,w.x,w.y,w.w,w.h,14);ctx.fillStyle='#7397a0';roundRect(ctx,w.x+7,w.y+7,w.w-14,w.h-14,10)}state.course.checkpoints.forEach((p,i)=>{ctx.strokeStyle=i<state.checkpoint?'#69bd75':'#fff';ctx.lineWidth=7;ctx.beginPath();ctx.arc(p.x,p.y,76,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 16px Nunito';ctx.textAlign='center';ctx.fillText(String(i+1),p.x,p.y+6)});state.course.hazards.forEach((h,i)=>{const y=state.hazards?.[i]?.y??(h.y+Math.sin(state.elapsed*(h.speed??1.4)+h.phase)*(h.amp??45));ctx.fillStyle='#ef6d79';ctx.beginPath();ctx.arc(h.x,y,h.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#723d58';ctx.font='bold 20px Nunito';ctx.textAlign='center';ctx.fillText('!',h.x,y+8)});ctx.fillStyle='#fff';ctx.fillRect(35,310,12,220);ctx.fillStyle='#60ad78';ctx.fillRect(35,310,100,24);const f=state.course.finish;ctx.fillStyle='#fff';ctx.fillRect(f.x,f.y-115,12,230);ctx.fillStyle='#7556e8';ctx.fillRect(f.x-85,f.y-115,97,24);const r=state.raft;ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.angle);const radius=state.radius||51;
ctx.fillStyle='#378c87';ctx.beginPath();ctx.arc(0,0,radius-6,0,Math.PI*2);ctx.fill();
for(let i=0;i<24;i++){
  ctx.beginPath();ctx.arc(0,0,radius-9,i*Math.PI/12,(i+1)*Math.PI/12+.01);
  ctx.lineWidth=18;ctx.strokeStyle=i%3?'#ff6223':'#fff0c8';ctx.stroke();
}
ctx.restore();
state.players.forEach((p,i)=>{
  const seat=p.seat||{x:0,y:0},a=r.angle;
  const x=r.x+Math.cos(a)*seat.x-Math.sin(a)*seat.y,y=r.y+Math.sin(a)*seat.x+Math.cos(a)*seat.y;
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(p.aimY||0,p.aimX??1));
  if(p.waving){ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,23,0,Math.PI*2);ctx.stroke()}
  if(p.thrust>.1){ctx.fillStyle='#b1d84999';ctx.beginPath();ctx.arc(-20-p.thrust*15,0,14*p.thrust,0,Math.PI*2);ctx.fill()}
  ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(0,0,15,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=p.id===myId?'#fff':'#14362c';ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle='#22322b';for(const side of [-1,1]){ctx.beginPath();ctx.arc(6,side*5,2.5,0,Math.PI*2);ctx.fill()}
  ctx.beginPath();ctx.moveTo(19,-6);ctx.lineTo(30,0);ctx.lineTo(19,6);ctx.fill();ctx.restore();
});
ctx.restore()}
function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
const params=new URLSearchParams(location.search);if(params.get('room'))$('roomCode').value=params.get('room').toUpperCase();

connectGame().catch(error=>{console.error('Game connection setup failed:',error);setServerStatus('offline','Game connection failed — reload to retry')});
