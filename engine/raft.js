'use strict';

// Simulation coordinates are course units (x = downstream, y = across).
// No sockets, clocks or rendering: this module can be replayed and unit-tested.
const STEP=1/60;
const HULL={radius:51};
const MAX_SPEED=185, MAX_SPIN=2.6;
const COLORS=['#ffaf53','#70dcff','#e6a1ff','#91ed92'];
const WORLD={width:1800,height:1100};
const COURSE={
  walls:[
    {x:315,y:0,w:90,h:275},{x:315,y:565,w:90,h:535},
    {x:710,y:0,w:78,h:485},{x:710,y:785,w:78,h:315},
    {x:1110,y:0,w:90,h:210},{x:1110,y:500,w:90,h:600},
    {x:1460,y:0,w:65,h:410},{x:1460,y:730,w:65,h:370}
  ],
  hazards:[
    {x:530,y:620,r:36,phase:0,amp:62,speed:1.35},
    {x:880,y:390,r:36,phase:1.7,amp:88,speed:1.15},
    {x:1000,y:765,r:32,phase:2.2,amp:70,speed:1.45},
    {x:1300,y:620,r:40,phase:3.1,amp:110,speed:1.02}
  ],
  currents:[
    {x:460,y:170,w:205,h:740,vx:9,vy:24},
    {x:825,y:170,w:235,h:740,vx:13,vy:-29},
    {x:1250,y:140,w:185,h:810,vx:14,vy:26}
  ],
  checkpoints:[{x:475,y:420},{x:860,y:630},{x:1270,y:355}],
  finish:{x:1690,y:550,w:34,h:230}
};
const START={x:110,y:420,angle:0};
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const finite=v=>Number.isFinite(Number(v))?Number(v):0;
const blankInput=()=>({x:0,y:0,blast:false,power:1});
function cleanInput(data){
  const x=clamp(finite(data?.x),-1,1),y=clamp(finite(data?.y),-1,1),mag=Math.hypot(x,y);
  return {x:mag>1?x/mag:x,y:mag>1?y/mag:y,blast:data?.blast===true,
    power:data?.power==null?1:clamp(finite(data.power),0,1)};
}
function createRaft(spawn=START){
  return {x:spawn.x,y:spawn.y,angle:spawn.angle||0,vx:0,vy:0,omega:0,
    hull:100,roll:0,pitch:0,damageCooldown:0,sinking:0,respawnShield:0};
}
function resetRider(p){
  Object.assign(p,{gas:100,input:blankInput(),aimX:1,aimY:0,thrust:0,exhausted:false,
    inputAge:0,waveUntil:0,nextWave:0,slapReady:0,flinchUntil:0,messUntil:0,releaseRequired:false});
}
function createPlayer(id,name,color){
  const p={id,name,color,ready:true};
  resetRider(p);
  return p;
}
// A slap is a brief visual gag. The target always keeps control of their aim.
function slap(room,from,to){
  if(!room?.started||room.finished||room.raft.sinking||from===to)return;
  const actor=room.players.get(from),target=room.players.get(to);
  const t=room.elapsed;
  if(!actor||!target||actor.slapReady>t||actor.messUntil>t||target.flinchUntil>t)return;
  actor.slapReady=t+2;
  target.flinchUntil=t+.85;
  return {from,to};
}
function createRoom(code,hostId,practice=false){
  return {code,hostId,practice,players:new Map(),raft:createRaft(),started:false,finished:false,
    checkpoint:0,elapsed:0,tick:0,crashes:0,lastBroadcast:0};
}
function reset(room){
  room.raft=createRaft();room.started=true;room.finished=false;room.checkpoint=0;room.elapsed=0;room.tick=0;room.crashes=0;
  for(const p of room.players.values())resetRider(p);
}
function seat(index,count){
  if(count===1)return {x:-41,y:0};
  const angle=-Math.PI/2+2*Math.PI*index/count;
  return {x:41*Math.cos(angle),y:41*Math.sin(angle)};
}
function hazardAt(h,t){
  const speed=h.speed??1.4,amp=h.amp??45,phase=t*speed+h.phase;
  return {x:h.x,y:h.y+Math.sin(phase)*amp,vx:0,vy:Math.cos(phase)*amp*speed,r:h.r};
}
function currentAt(x,y,course=COURSE){
  let vx=0,vy=0;
  for(const z of course.currents||[]){
    if(x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+z.h){
      const fade=Math.min(1,(x-z.x)/40,(z.x+z.w-x)/40,(y-z.y)/40,(z.y+z.h-y)/40);
      vx+=z.vx*fade;vy+=z.vy*fade;
    }
  }
  return {vx,vy};
}
// Hull contacts are invariant under rotation, including at wall corners.
function wallContact(r,w){
  const dx=r.x-clamp(r.x,w.x,w.x+w.w),dy=r.y-clamp(r.y,w.y,w.y+w.h);
  const d=Math.hypot(dx,dy);
  if(d>=HULL.radius)return null;
  if(d>0)return {nx:dx/d,ny:dy/d,depth:HULL.radius-d};
  const [dist,nx,ny]=[[r.x-w.x,-1,0],[w.x+w.w-r.x,1,0],
    [r.y-w.y,0,-1],[w.y+w.h-r.y,0,1]].sort((a,b)=>a[0]-b[0])[0];
  return {nx,ny,depth:dist+HULL.radius};
}
function circleContact(r,h){
  const dx=r.x-h.x,dy=r.y-h.y,d=Math.hypot(dx,dy);
  const depth=HULL.radius+h.r-d;
  return depth<=0?null:{nx:d?dx/d:1,ny:d?dy/d:0,depth};
}
function resolve(r,contact,obstacle,kind,events){
  const {nx,ny,depth}=contact;
  r.x+=nx*(depth+.15);r.y+=ny*(depth+.15);
  const svx=obstacle.vx||0,svy=obstacle.vy||0;
  const normalSpeed=(r.vx-svx)*nx+(r.vy-svy)*ny;
  if(normalSpeed<0){
    const impulse=-(1.22)*normalSpeed;
    r.vx+=nx*impulse;r.vy+=ny*impulse;
    const tangent=r.vx*ny-r.vy*nx;
    r.omega=clamp(r.omega+tangent*.006,-MAX_SPIN,MAX_SPIN);
  }
  const impact=Math.max(0,-normalSpeed);
  if(r.respawnShield<=0&&r.damageCooldown<=0&&(kind==='hazard'||impact>34)){
    const damage=kind==='hazard'?22+Math.min(24,impact*.14):Math.min(26,Math.max(7,impact*.17));
    r.hull=Math.max(0,r.hull-damage);r.damageCooldown=.42;
    r.roll+=ny*.32;r.pitch+=nx*.22;
    events.push({type:'impact',kind,damage:Math.round(damage),hull:Math.round(r.hull)});
    if(r.hull===0){r.sinking=1.25;events.push({type:'sink'})}
  }
}
function step(room,dt=STEP,course=COURSE,world=WORLD){
  const events=[];
  if(!room.started||room.finished||room.players.size===0)return events;
  room.elapsed+=dt;room.tick++;
  let r=room.raft;
  if(r.sinking>0){
    r.sinking=Math.max(0,r.sinking-dt);
    r.roll+=dt*.55;
    if(r.sinking===0){
      const cp=course.checkpoints[room.checkpoint-1]||START;
      room.raft=createRaft(cp);room.raft.respawnShield=1.4;room.crashes++;
      for(const p of room.players.values())resetRider(p);
      room.elapsed+=3;
      events.push({type:'respawn',checkpoint:room.checkpoint});
    }
    return events;
  }
  r.damageCooldown=Math.max(0,r.damageCooldown-dt);
  r.respawnShield=Math.max(0,r.respawnShield-dt);
  const count=room.players.size,c=Math.cos(r.angle),s=Math.sin(r.angle);
  const flow=currentAt(r.x,r.y,course);
  let fx=0,fy=0,torque=0,i=0;
  for(const p of room.players.values()){
    p.inputAge+=dt; // a missing release packet can never propel indefinitely
    const inp=p.inputAge>1.6?blankInput():p.input;
    const mag=Math.hypot(inp.x,inp.y);
    if(mag>.08){
      // independent smooth aim in world coordinates
      const desired=Math.atan2(inp.y,inp.x),old=Math.atan2(p.aimY,p.aimX);
      const d=Math.atan2(Math.sin(desired-old),Math.cos(desired-old));
      const a=old+clamp(d,-12*dt,12*dt);p.aimX=Math.cos(a);p.aimY=Math.sin(a);
    }
    if(p.gas<=.01)p.exhausted=true;
    if(!inp.blast||inp.power<.9)p.releaseRequired=false;
    if(p.exhausted&&p.gas>=24&&room.elapsed>=p.messUntil)p.exhausted=false;
    const active=inp.blast&&mag>.08&&inp.power>.01&&!p.exhausted&&p.gas>0;
    const target=active?(p.releaseRequired?.68:inp.power):0;
    p.thrust+=clamp(target-p.thrust,-dt*5,dt*3.4);
    if(!active&&p.exhausted)p.thrust=0;
    if(active){
      p.gas=Math.max(0,p.gas-(9+15*p.thrust*p.thrust)*dt);
      // Only running dry at full throttle causes an accident. Latch until
      // release so holding boost falls back to regular thrust.
      if(p.gas<=.01&&target>=.9){
        p.gas=0;p.thrust=0;p.exhausted=true;p.releaseRequired=true;
        p.messUntil=room.elapsed+1.65;
        events.push({type:'accident',id:p.id});
      }
    }else p.gas=Math.min(100,p.gas+21*dt);
    const force=285*p.thrust*(.48+.52*Math.sqrt(p.gas/100))/count;
    const dx=p.aimX*force,dy=p.aimY*force;
    fx+=dx;fy+=dy;
    const pos=seat(i++,count),rx=pos.x*c-pos.y*s,ry=pos.x*s+pos.y*c;
    if(count>1)torque+=(rx*dy-ry*dx)/1500;
  }
  // The round tube has equal drag in all directions.
  const ux=r.vx-flow.vx,uy=r.vy-flow.vy;
  const forward=ux*c+uy*s,sideways=-ux*s+uy*c;
  const dragForward=forward*1.4,dragSide=sideways*1.4;
  r.vx+=(fx-dragForward*c+dragSide*s)*dt;
  r.vy+=(fy-dragForward*s-dragSide*c)*dt;
  const speed=Math.hypot(r.vx,r.vy);if(speed>MAX_SPEED){r.vx*=MAX_SPEED/speed;r.vy*=MAX_SPEED/speed}
  r.omega=clamp(r.omega+(torque-r.omega*1.8)*dt,-MAX_SPIN,MAX_SPIN);
  r.angle=Math.atan2(Math.sin(r.angle+r.omega*dt),Math.cos(r.angle+r.omega*dt));
  r.x+=r.vx*dt;r.y+=r.vy*dt;
  r.roll+=(clamp(-r.omega*.11-sideways*.0014,-.28,.28)-r.roll)*Math.min(1,dt*5);
  r.pitch+=(clamp(-forward*.0011,-.17,.17)-r.pitch)*Math.min(1,dt*5);
  const extentX=HULL.radius,extentY=HULL.radius;
  const banks=[{nx:1,ny:0,depth:extentX-r.x},{nx:-1,ny:0,depth:r.x+extentX-world.width},{nx:0,ny:1,depth:extentY-r.y},{nx:0,ny:-1,depth:r.y+extentY-world.height}];
  for(const contact of banks)if(contact.depth>0)resolve(r,contact,{},'wall',events);
  for(const w of course.walls){const contact=wallContact(r,w);if(contact)resolve(r,contact,w,'wall',events);if(r.sinking)break;}
  if(!r.sinking)for(const h of course.hazards){const obstacle=hazardAt(h,room.elapsed),contact=circleContact(r,obstacle);if(contact)resolve(r,contact,obstacle,'hazard',events);if(r.sinking)break;}
  if(r.sinking)return events;
  const next=course.checkpoints[room.checkpoint];
  if(next&&Math.hypot(r.x-next.x,r.y-next.y)<76){
    room.checkpoint++;r.hull=Math.min(100,r.hull+35);
    events.push({type:'checkpoint',number:room.checkpoint});
  }
  if(room.checkpoint===course.checkpoints.length&&r.x>=course.finish.x&&Math.abs(r.y-course.finish.y)<course.finish.h/2){
    room.finished=true;events.push({type:'finished',time:room.elapsed,crashes:room.crashes})
  }
  return events;
}
module.exports={slap,STEP,WORLD,COURSE,START,COLORS,HULL,cleanInput,createRoom,createRaft,createPlayer,reset,step,wallContact,circleContact,hazardAt,currentAt,seat};
