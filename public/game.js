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
  $('joinBtn').disabled=disabled;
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
      await loadScript('https://cdn.socket.io/4.8.1/socket.io.min.js',8000);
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

let state=null,myId=null,roomCode=null,keys={},blast=false,lastInput='';
const canvas=$('gameCanvas'),ctx=canvas.getContext('2d');
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2200)}
function playerName(){return $('playerName').value.trim()||'Player'}
function enterGame(code){roomCode=code;$('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('roomLabel').textContent=code}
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
    roomCode=null;state=null;myId=null;keys={};blast=false;
    $('lobbyError').textContent='Connection lost. Rejoin your room or create a new one after reconnecting.';
  }
  showConnecting();
  if(!socket.active)socket.connect();
});
socket.on('connect_error',showConnecting);
socket.on('state',s=>{state=s;renderHud();draw()});
socket.on('crash',e=>toast(e.kind==='wall'?'CRASH! Back to the checkpoint.':'HAZARD HIT! Back to the checkpoint.'));
socket.on('finished',e=>{toast('COURSE COMPLETE! '+formatTime(e.time));$('overlay').classList.remove('hidden');$('overlay').innerHTML='<div class="overlay-card"><div class="big-emoji">🏆</div><h2>YOU MADE IT!</h2><p>Crew time: '+formatTime(e.time)+'</p><button id="restartCourse" class="primary">RACE AGAIN</button></div>'});
}
function renderHud(){if(!state)return;$('roomLabel').textContent=state.code;$('timer').textContent=formatTime(state.elapsed);$('checkpointLabel').textContent=state.checkpoint+' / 3';const me=state.players.find(p=>p.id===myId);$('gasLabel').textContent=(me?me.gas:0)+'%';$('crewStatus').textContent=state.started?(state.finished?'FINISHED':'ON COURSE'):state.players.length+'/4 READY';$('players').innerHTML=state.players.map(p=>'<div class="player"><div class="avatar" style="background:'+p.color+'33">🦛</div><div>'+escapeHtml(p.name)+(p.host?' <small>HOST</small>':'<small>CREW MEMBER</small>')+'</div></div>').join('');const host=state.players.some(p=>p.id===myId&&p.host);$('startBtn').classList.toggle('hidden',!host||state.started||state.players.length<2);$('waitText').classList.toggle('hidden',state.started||(host&&state.players.length>=2));if(state.started)$('overlay').classList.add('hidden');else{$('overlay').classList.remove('hidden');$('overlay').innerHTML='<div class="overlay-card"><div class="big-emoji">🛶</div><h2>'+state.players.length+' CREW ON BOARD</h2><p>'+(state.players.length<2?'Share your room code with a friend. At least 2 players are needed.':host?'Crew ready! Hit Start Course when you are ready.':'Waiting for the host to start the course…')+'</p></div>'}}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function formatTime(t){const m=Math.floor(t/60),s=(t%60).toFixed(1).padStart(4,'0');return String(m).padStart(2,'0')+':'+s}
function getInput(){return{x:(keys.d?1:0)-(keys.a?1:0),y:(keys.s?1:0)-(keys.w?1:0),blast:blast||!!keys[' ']}}
function sendInput(){if(!socket?.connected || !roomCode)return;const v=getInput(),sig=[v.x,v.y,v.blast].join(',');if(sig!==lastInput){lastInput=sig;socket.emit('input',v)}}
window.addEventListener('keydown',e=>{if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();keys[e.key.toLowerCase()]=true;sendInput()});
window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;sendInput()});
window.addEventListener('blur',()=>{keys={};blast=false;sendInput()});
$('mobileBlast').addEventListener('pointerdown',e=>{e.preventDefault();blast=true;sendInput()});
['pointerup','pointercancel','pointerleave'].forEach(ev=>$('mobileBlast').addEventListener(ev,()=>{blast=false;sendInput()}));
document.querySelectorAll('[data-dir]').forEach(b=>{const d=b.dataset.dir,k=d==='up'?'w':d==='down'?'s':d==='left'?'a':'d';b.addEventListener('pointerdown',e=>{e.preventDefault();keys[k]=true;sendInput()});['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,()=>{keys[k]=false;sendInput()}))});
$('overlay').addEventListener('click',e=>{if(e.target&&e.target.id==='restartCourse'&&socket?.connected)socket.emit('restart')});
function draw(){if(!state)return;const W=canvas.width,H=canvas.height,scale=W/state.world.width;ctx.clearRect(0,0,W,H);ctx.save();ctx.scale(scale,scale);ctx.fillStyle='#aee2e6';ctx.fillRect(0,0,state.world.width,state.world.height);ctx.strokeStyle='#ffffff35';ctx.lineWidth=2;for(let y=45;y<1100;y+=75){ctx.beginPath();for(let x=0;x<1800;x+=20){const yy=y+Math.sin(x*.018+y)*5;if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy)}ctx.stroke()}ctx.fillStyle='#78cbd1';ctx.fillRect(0,0,1800,22);ctx.fillRect(0,1078,1800,22);for(const w of state.course.walls){ctx.fillStyle='#567b8a';roundRect(ctx,w.x,w.y,w.w,w.h,14);ctx.fillStyle='#7397a0';roundRect(ctx,w.x+7,w.y+7,w.w-14,w.h-14,10)}state.course.checkpoints.forEach((p,i)=>{ctx.strokeStyle=i<state.checkpoint?'#69bd75':'#fff';ctx.lineWidth=7;ctx.beginPath();ctx.arc(p.x,p.y,33,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 16px Nunito';ctx.textAlign='center';ctx.fillText(String(i+1),p.x,p.y+6)});state.course.hazards.forEach(h=>{const y=h.y+Math.sin(state.elapsed*1.4+h.phase)*45;ctx.fillStyle='#ef6d79';ctx.beginPath();ctx.arc(h.x,y,h.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#723d58';ctx.font='bold 20px Nunito';ctx.textAlign='center';ctx.fillText('!',h.x,y+8)});ctx.fillStyle='#fff';ctx.fillRect(35,440,12,220);ctx.fillStyle='#60ad78';ctx.fillRect(35,440,100,24);const f=state.course.finish;ctx.fillStyle='#fff';ctx.fillRect(f.x,f.y-115,12,230);ctx.fillStyle='#7556e8';ctx.fillRect(f.x-85,f.y-115,97,24);const r=state.raft;ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.angle);ctx.fillStyle='#8a583c';ctx.beginPath();ctx.ellipse(0,0,54,35,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#e4ad71';ctx.lineWidth=5;ctx.stroke();ctx.fillStyle='#c88b56';for(let x=-35;x<=35;x+=17)ctx.fillRect(x-5,-27,10,54);ctx.restore();state.players.forEach((p,i)=>{const offset=(i-(state.players.length-1)/2)*24,a=r.angle,px=r.x+Math.cos(a)*offset,py=r.y+Math.sin(a)*offset;ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(px,py-8,13,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(px-4,py-10,3,0,Math.PI*2);ctx.arc(px+4,py-10,3,0,Math.PI*2);ctx.fill();ctx.fillStyle='#283047';ctx.font='bold 12px Nunito';ctx.textAlign='center';ctx.fillText(p.name,px,py-28)});ctx.restore()}
function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
const params=new URLSearchParams(location.search);if(params.get('room'))$('roomCode').value=params.get('room').toUpperCase();

connectGame().catch(error=>{console.error('Game connection setup failed:',error);setServerStatus('offline','Game connection failed — reload to retry')});
