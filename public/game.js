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
function playSound(kind){if(!soundEnabled||!audioContext||audioContext.state!=='running')return;const a=audioContext,o=a.createOscillator(),g=a.createGain(),now=a.currentTime;o.type=kind==='blast'?'sawtooth':'triangle';o.frequency.setValueAtTime(kind==='blast'?105:kind==='crash'?150:440,now);o.frequency.exponentialRampToValueAtTime(kind==='blast'?42:kind==='crash'?55:660,now+.22);g.gain.setValueAtTime(.001,now);g.gain.exponentialRampToValueAtTime(kind==='blast'?.08:.15,now+.035);g.gain.exponentialRampToValueAtTime(.001,now+.26);o.connect(g);g.connect(a.destination);o.start(now);o.stop(now+.28)}
document.addEventListener('pointerdown',unlockAudio);$('soundBtn').onclick=()=>{soundEnabled=!soundEnabled;$('soundBtn').textContent=soundEnabled?'🔊':'🔇';$('soundBtn').setAttribute('aria-pressed',String(soundEnabled));if(soundEnabled)unlockAudio()};
const canvas=$('gameCanvas'),ctx=canvas.getContext('2d');
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2200)}
function playerName(){return $('playerName').value.trim()||'Player'}
function enterGame(code){roomCode=code;keys={};blast=false;lastInput='';aim={x:1,y:0};$('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('roomLabel').textContent=code}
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
    const me=s.players.find(p=>p.id===myId);
    if((me?.thrust??(me?.input?.blast?1:0))>.12&&me.gas>0&&Date.now()>nextBlastSound){nextBlastSound=Date.now()+325;playSound('blast')}
  }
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
  $('aimLabel').textContent='AIM '+directions[(Math.round(Math.atan2(aim.y,aim.x)*4/Math.PI)+8)%8];
  $('copyBtn').classList.toggle('hidden',!!state.practice);
  $('crewStatus').textContent=state.started?(state.finished?'FINISHED':'ON COURSE'):state.practice?'PRACTICE':state.players.length+'/4 READY';
  const sig=JSON.stringify(state.players.map(p=>[p.id,p.name,p.color,p.host,p.gas]));
  if(sig!==crewSignature){crewSignature=sig;$('players').innerHTML=state.players.map(p=>'<div class="player"><div class="avatar" style="background:'+p.color+'55">🐸</div><div>'+escapeHtml(p.name)+'<small>'+(p.host?'HOST':'CREW')+' · <em>'+p.gas+'%</em></small></div></div>').join('')}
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
  if(x||y){const mag=Math.hypot(x,y);aim={x:x/mag,y:y/mag}}
  return {...aim,blast:blast||!!keys[' '],power:(blast||keys.shift)?1:.68};
}
function sendInput(force=false){
  if(!socket?.connected||!roomCode)return;
  const v=getInput(),sig=JSON.stringify(v);
  if(force||sig!==lastInput){lastInput=sig;socket.emit('input',v)}
}
setInterval(()=>sendInput(true),120);
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys={};blast=false;sendInput(true)}});
window.addEventListener('keydown',e=>{if(!roomCode||['INPUT','TEXTAREA'].includes(e.target?.tagName))return;if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();keys[e.key.toLowerCase()]=true;sendInput()});
window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;sendInput()});
window.addEventListener('blur',()=>{keys={};blast=false;sendInput()});
$('mobileBlast').addEventListener('pointerdown',e=>{e.preventDefault();blast=true;sendInput()});
['pointerup','pointercancel','pointerleave'].forEach(ev=>$('mobileBlast').addEventListener(ev,()=>{blast=false;sendInput()}));
document.querySelectorAll('[data-dir]').forEach(b=>{const d=b.dataset.dir,k=d==='up'?'w':d==='down'?'s':d==='left'?'a':'d';b.addEventListener('pointerdown',e=>{e.preventDefault();keys[k]=true;sendInput()});['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,()=>{keys[k]=false;sendInput()}))});
$('overlay').addEventListener('click',e=>{if(e.target&&e.target.id==='restartCourse'&&socket?.connected)socket.emit('restart')});
function draw(){if(!state)return;const W=canvas.width,H=canvas.height,scale=W/state.world.width;ctx.clearRect(0,0,W,H);ctx.save();ctx.scale(scale,scale);ctx.fillStyle='#aee2e6';ctx.fillRect(0,0,state.world.width,state.world.height);ctx.strokeStyle='#ffffff35';ctx.lineWidth=2;for(let y=45;y<1100;y+=75){ctx.beginPath();for(let x=0;x<1800;x+=20){const yy=y+Math.sin(x*.018+y)*5;if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy)}ctx.stroke()}for(const zone of state.course.currents||[]){ctx.fillStyle='#e5f6bb30';ctx.fillRect(zone.x,zone.y,zone.w,zone.h);ctx.fillStyle='#387d7188';ctx.font='bold 23px sans-serif';ctx.textAlign='center';for(let x=zone.x+35;x<zone.x+zone.w;x+=55)for(let y=zone.y+50;y<zone.y+zone.h;y+=95)ctx.fillText(zone.vy>0?'↘':'↗',x,y)}
ctx.fillStyle='#78cbd1';ctx.fillRect(0,0,1800,22);ctx.fillRect(0,1078,1800,22);for(const w of state.course.walls){ctx.fillStyle='#567b8a';roundRect(ctx,w.x,w.y,w.w,w.h,14);ctx.fillStyle='#7397a0';roundRect(ctx,w.x+7,w.y+7,w.w-14,w.h-14,10)}state.course.checkpoints.forEach((p,i)=>{ctx.strokeStyle=i<state.checkpoint?'#69bd75':'#fff';ctx.lineWidth=7;ctx.beginPath();ctx.arc(p.x,p.y,76,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 16px Nunito';ctx.textAlign='center';ctx.fillText(String(i+1),p.x,p.y+6)});state.course.hazards.forEach((h,i)=>{const y=state.hazards?.[i]?.y??(h.y+Math.sin(state.elapsed*(h.speed??1.4)+h.phase)*(h.amp??45));ctx.fillStyle='#ef6d79';ctx.beginPath();ctx.arc(h.x,y,h.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#723d58';ctx.font='bold 20px Nunito';ctx.textAlign='center';ctx.fillText('!',h.x,y+8)});ctx.fillStyle='#fff';ctx.fillRect(35,310,12,220);ctx.fillStyle='#60ad78';ctx.fillRect(35,310,100,24);const f=state.course.finish;ctx.fillStyle='#fff';ctx.fillRect(f.x,f.y-115,12,230);ctx.fillStyle='#7556e8';ctx.fillRect(f.x-85,f.y-115,97,24);const r=state.raft;ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.angle);ctx.fillStyle='#8a583c';ctx.beginPath();ctx.ellipse(0,0,54,35,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#e4ad71';ctx.lineWidth=5;ctx.stroke();ctx.fillStyle='#c88b56';for(let x=-35;x<=35;x+=17)ctx.fillRect(x-5,-27,10,54);ctx.restore();state.players.forEach((p,i)=>{const offset=(i-(state.players.length-1)/2)*24,a=r.angle,px=r.x+Math.cos(a)*offset,py=r.y+Math.sin(a)*offset;ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(px,py-8,13,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(px-4,py-10,3,0,Math.PI*2);ctx.arc(px+4,py-10,3,0,Math.PI*2);ctx.fill();ctx.fillStyle='#283047';ctx.font='bold 12px Nunito';ctx.textAlign='center';ctx.fillText(p.name,px,py-28)});ctx.restore()}
function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
const params=new URLSearchParams(location.search);if(params.get('room'))$('roomCode').value=params.get('room').toUpperCase();

connectGame().catch(error=>{console.error('Game connection setup failed:',error);setServerStatus('offline','Game connection failed — reload to retry')});
