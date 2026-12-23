const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../engine/raft');
const {STEP,COURSE,WORLD,createRoom,createPlayer,createRaft,reset,step,cleanInput,wallContact,circleContact}=E;
const empty={walls:[],hazards:[],currents:[],checkpoints:[],finish:{x:9999,y:0,h:100}};
const world={width:2000,height:2000};
function setup(count=2){const r=createRoom('TEST','p0',count===1);for(let i=0;i<count;i++)r.players.set('p'+i,createPlayer('p'+i,'P'+i,E.COLORS[i]));reset(r);return r}
function input(p,x,y,power=1,blast=true){p.input=cleanInput({x,y,blast,power});p.inputAge=0}
function run(r,seconds,control,course=empty,w=world){for(let i=0;i<seconds/STEP;i++){control?.(r);step(r,STEP,course,w)}}
test('same thrust accelerates, opposing equal thrust spins without translating',()=>{
  const same=setup(),opposite=setup();
  run(same,1.1,r=>{for(const p of r.players.values())input(p,1,0)});
  const ps=[...opposite.players.values()];ps[1].aimX=-1;
  run(opposite,1.1,()=>{input(ps[0],1,0);input(ps[1],-1,0)});
  assert(same.raft.x>190);assert(Math.abs(same.raft.omega)<.01);
  assert(Math.abs(opposite.raft.x-E.START.x)<1);
  assert(Math.abs(opposite.raft.angle)>.1);
});
test('gas and thrust respond to power, exhaustion requires recovery, stale input stops',()=>{
  const low=setup(1),high=setup(1),a=[...low.players.values()][0],b=[...high.players.values()][0];
  run(low,2,()=>input(a,1,0,.45));
  run(high,2,()=>input(b,1,0,1));
  assert(high.raft.x>low.raft.x);assert(b.gas<a.gas);
  run(high,5,()=>input(b,1,0,1));assert(b.gas>=0&&b.gas<=100);
  run(high,2,undefined);assert(b.thrust<.05);
  assert.deepEqual(cleanInput({x:Infinity,y:NaN,power:-4,blast:'true'}),{x:0,y:0,blast:false,power:0});
});
test('round hull collision, rebounds without teleporting and damages on impact',()=>{
  const r=setup(1);r.raft=createRaft({x:210,y:500,angle:Math.PI/4});r.raft.vx=130;
  const wall={x:259,y:350,w:50,h:300};
  assert(wallContact(r.raft,wall));assert.equal(circleContact(r.raft,{x:400,y:400,r:15}),null);
  const events=step(r,STEP,{...empty,walls:[wall]},world);
  assert(events.some(e=>e.type==='impact'));assert(r.raft.hull<100);assert(r.raft.vx<130);
  assert(r.raft.x>160);assert(!wallContact(r.raft,wall));
});
test('hazards can sink a damaged raft; respawn retains checkpoint and adds penalty',()=>{
  const r=setup(1);r.checkpoint=1;r.raft=createRaft({x:500,y:500});r.raft.hull=10;
  const course={...empty,checkpoints:[{x:400,y:400}],hazards:[{x:560,y:500,r:40,phase:0,amp:0}]};
  const e=step(r,STEP,course,world);assert(e.some(e=>e.type==='sink'));
  const old=r.elapsed;let events=[];for(let i=0;i<100;i++)events.push(...step(r,STEP,course,world));
  assert(events.some(e=>e.type==='respawn'));assert.equal(r.checkpoint,1);assert.equal(r.raft.hull,100);assert.equal(r.crashes,1);assert(r.elapsed>old+4);
});
test('currents carry a resting raft and checkpoints must be cleared in order',()=>{
  const r=setup(1);r.raft.x=500;r.raft.y=500;
  const course={...empty,currents:[{x:400,y:300,w:300,h:400,vx:0,vy:30}],checkpoints:[{x:800,y:500}],finish:{x:600,y:500,h:400}};
  run(r,2,undefined,course,world);assert(r.raft.y>520);
  r.raft.x=650;step(r,STEP,course,world);assert.equal(r.finished,false);assert.equal(r.checkpoint,0);
  r.raft.x=800;r.raft.y=500;step(r,STEP,course,world);assert.equal(r.checkpoint,1);assert.equal(r.finished,true);
});
test('the original marsh course is completable with normal shared controls',()=>{
  const r=setup(2);let idx=0;
  const path=[[475,420],[620,420],[620,635],[860,635],[995,635],[1005,355],[1270,355],[1380,355],[1380,555],[1705,555]];
  let maxTicks=60*180;
  for(let i=0;i<maxTicks&&!r.finished;i++){
    const [x,y]=path[Math.min(idx,path.length-1)],dx=x-r.raft.x,dy=y-r.raft.y,d=Math.hypot(dx,dy);
    if(d<24&&idx<path.length-1)idx++;
    const f=Math.min(95,d*2),vx=d?dx/d*f:0,vy=d?dy/d*f:0;
    const ax=(vx-r.raft.vx)*3.3,ay=(vy-r.raft.vy)*3.3,mag=Math.hypot(ax,ay);
    for(const p of r.players.values())input(p,mag?ax/mag:0,mag?ay/mag:0,Math.min(1,mag/220),mag>5);
    step(r,STEP,COURSE,WORLD);
  }
  assert.equal(r.finished,true,JSON.stringify({idx,x:r.raft.x,y:r.raft.y,cp:r.checkpoint,elapsed:r.elapsed,crashes:r.crashes}));
  assert.equal(r.checkpoint,COURSE.checkpoints.length);
  console.log('Marsh traversal:',Math.round(r.elapsed)+'s',r.crashes+' respawns');
});

test('round tube clears corners, has constant radius and balanced crew positions',()=>{
  const w={x:100,y:100,w:80,h:80};
  for(const angle of [0,1,2,Math.PI]){
    assert.equal(wallContact({x:60,y:60,angle},w),null);
    assert.equal(wallContact({x:50,y:130,angle},w).depth,1);
    assert.equal(circleContact({x:0,y:0,angle},{x:61,y:0,r:10}),null);
  }
  for(const n of [2,3,4]){
    const seats=Array.from({length:n},(_,i)=>E.seat(i,n));
    for(const k of ['x','y'])assert(Math.abs(seats.reduce((a,p)=>a+p[k],0))<1e-9);
  }
});

test('slaps require two real riders, are rate limited and leave steering alone',()=>{
  const r=setup(3),p=r.players.get('p1');
  input(p,0,-1);
  assert(!E.slap(r,'p1','p1'));
  assert(!E.slap(r,'p1','missing'));
  assert.deepEqual(E.slap(r,'p0','p1'),{from:'p0',to:'p1'});
  assert(!E.slap(r,'p2','p1'));
  assert(!E.slap(r,'p0','p2'));
  assert.equal(p.input.y,-1);
  run(r,2.1);
  assert(E.slap(r,'p0','p2'));
  reset(r);
  assert(E.slap(r,'p0','p1'));
  r.raft.sinking=1;
  assert(!E.slap(r,'p1','p0'));
  r.raft.sinking=0;r.finished=true;
  assert(!E.slap(r,'p1','p0'));
});
test('only boosting to empty makes a mess, with one event per held boost',()=>{
  const r=setup(2),[a,b]=r.players.values(),events=[];
  for(let i=0;i<600;i++){
    input(a,1,0,1);input(b,1,0,.68);
    events.push(...step(r,STEP,empty,world));
  }
  assert.deepEqual(events.filter(e=>e.type==='accident'),[{type:'accident',id:a.id}]);
  assert(a.releaseRequired&&a.thrust<=.68);
  run(r,2,()=>input(a,1,0,1,false));
  assert(!a.releaseRequired&&!a.exhausted);
  a.gas=.1;
  input(a,1,0);
  assert(step(r,STEP,empty,world).some(e=>e.type==='accident'));
  assert.equal(a.thrust,0);
  assert(a.messUntil>r.elapsed);
  reset(r);assert(!a.messUntil&&!a.releaseRequired);
});
