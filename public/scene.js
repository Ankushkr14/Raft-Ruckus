// Original low-poly marsh renderer. Server coordinates remain authoritative.
const canvasHost=document.getElementById('gameScene');
const notice=document.getElementById('graphicsNotice');
let T;
try {
  T=await import('/vendor/three.module.min.js');
} catch {
  try { T=await import('https://unpkg.com/three@0.160.1/build/three.module.js'); }
  catch { notice.classList.remove('hidden'); }
}
if(T) {
  try { init(T); }
  catch(error){console.warn('3D renderer unavailable',error);notice.classList.remove('hidden');}
}

function init(THREE){
  const canvas=document.createElement('canvas');
  const contextOptions={antialias:true,alpha:false,powerPreference:'high-performance'};
  const context=canvas.getContext('webgl2',contextOptions)||canvas.getContext('webgl',contextOptions);
  if(!context){notice.classList.remove('hidden');return;}
  const renderer=new THREE.WebGLRenderer({canvas,context,...contextOptions});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.10;
  renderer.domElement.setAttribute('aria-hidden','true');
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0xb7dfb0);
  scene.fog=new THREE.FogExp2(0xb7dfb0,.014);
  const camera=new THREE.PerspectiveCamera(52,1,.1,220);
  scene.add(new THREE.HemisphereLight(0xffffff,0x879b68,2.3));
  const sun=new THREE.DirectionalLight(0xffe4b2,3.5);sun.position.set(-12,22,13);scene.add(sun);
  const MAP=25, center=550;
  const worldPos=(x,y)=>new THREE.Vector3((y-center)/MAP,0,-x/MAP);
  let seed=14;
  const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...extra});
  const mats={wood:mat(0x9e5732),woodLight:mat(0xd28d46),woodDark:mat(0x64432c),rope:mat(0xe8c078),grass:mat(0x82bd58),soil:mat(0x77794c),stone:mat(0x83938a),dark:mat(0x252f29),white:mat(0xfff6da),water:mat(0x43a99e,{roughness:.38,metalness:.03}),leaf:mat(0x3a8c4a),foam:new THREE.MeshBasicMaterial({color:0xe2f5cf,transparent:true,opacity:.48,depthWrite:false})};
  const geo={sphere:new THREE.SphereGeometry(1,14,10),rock:new THREE.IcosahedronGeometry(1,0),box:new THREE.BoxGeometry(1,1,1),cyl:new THREE.CylinderGeometry(1,1,1,12),cone:new THREE.ConeGeometry(1,1,8)};
  function mesh(g,m,parent,x=0,y=0,z=0,sx=1,sy=sx,sz=sx){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o}
  function place(g,x,y,z){g.position.set(x,y,z);return g}
  function group(parent,x=0,y=0,z=0){const g=new THREE.Group();parent.add(g);return place(g,x,y,z)}
  function box(p,m,x,y,z,sx,sy,sz){return mesh(geo.box,m,p,x,y,z,sx,sy,sz)}
  function ball(p,m,x,y,z,sx,sy=sx,sz=sx){return mesh(geo.sphere,m,p,x,y,z,sx,sy,sz)}
  function cylinder(p,m,x,y,z,r,h){return mesh(geo.cyl,m,p,x,y,z,r,h,r)}
  function rock(p,m,x,y,z,sx,sy,sz){const o=mesh(geo.rock,m,p,x,y,z,sx,sy,sz);o.rotation.y=rand()*6.28;return o}
  function label(text,color='#e6f5bf',background='#254f38',scale=1){
    const c=document.createElement('canvas');c.width=384;c.height=128;const ctx=c.getContext('2d');
    ctx.fillStyle=background;ctx.roundRect(8,8,368,112,22);ctx.fill();ctx.fillStyle=color;ctx.font='900 62px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,192,64,350);
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:true}));s.scale.set(3.2*scale,1.07*scale,1);return s;
  }
  function tree(parent,x,z,scale=1){
    const t=group(parent,x,0,z);t.scale.setScalar(scale);
    cylinder(t,mats.woodDark,0,1.5,0,.18,3);
    const a=mat(0x529c51),b=mat(0x78ba5e);
    rock(t,a,0,3.0,0,1.25,1.45,1.25);rock(t,b,.65,3.65,.05,.85,.95,.9);rock(t,a,-.65,3.4,.28,.9,.9,.85);
    return t;
  }
  function reeds(parent,x,z,s=1){
    const reedMat=mat(0x609448);
    for(let i=0;i<5;i++){const stem=cylinder(parent,reedMat,x+(rand()-.5)*s,.35*s,z+(rand()-.5)*s,.035*s,.8*s);stem.rotation.z=(rand()-.5)*.45; if(i%2===0)ball(parent,mats.wood,stem.position.x,.78*s,stem.position.z,.075*s,.16*s,.075*s)}
  }
  const water=mesh(geo.box,mats.water,scene,0,-.22,-36,58,.35,95);
  const decor=group(scene);
  for(let side of [-1,1]){
    box(decor,mats.soil,side*24,-.25,-36,5,1,90);box(decor,mats.grass,side*24,.25,-36,5,.35,90);
    for(let i=0;i<22;i++){
      let z=5-i*3.8+rand()*2;const x=side*(23+rand()*2.8);
      rock(decor,mats.grass,side*22.4,.4,z,1.2,.65,1.6);
      if(i%2===0)tree(decor,x,z,.75+rand()*.6);
      else reeds(decor,side*21.3,z,1.3);
    }
  }
  const rippleGeo=new THREE.RingGeometry(.8,1,32);rippleGeo.rotateX(-Math.PI/2);
  const ripples=[];
  for(let i=0;i<60;i++){
    const ring=mesh(rippleGeo,mats.foam,scene,(rand()-.5)*42,.02,-rand()*73,1,1,1);ring.scale.set(.55+rand()*1.8,1,.25+rand()*.6);ripples.push({ring,phase:rand()*6.28,sz:ring.scale.x});
  }
  const padMat=mat(0x6aab55);const petalMat=mat(0xf9b9a1);
  for(let i=0;i<34;i++){
    const side=rand()<.5?-1:1,x=side*(17+rand()*3.7),z=-rand()*73;
    cylinder(decor,padMat,x,.04,z,.42+rand()*.4,.045);
    if(i%3===0){for(let p=0;p<5;p++){const a=p*Math.PI*2/5;ball(decor,petalMat,x+Math.cos(a)*.12,.11,z+Math.sin(a)*.12,.13,.06,.13)}ball(decor,mats.rope,x,.15,z,.10,.08,.10)}
  }
  // Scenery is deliberately original; obstacles use the exact collision coordinates.
  const courseGroup=group(scene);
  let hazards=[],checkpoints=[],currents=[],courseKey='';
  const demoCourse={walls:[{x:350,y:0,w:70,h:340},{x:350,y:620,w:70,h:480}],hazards:[{x:615,y:690,r:36,phase:0}],checkpoints:[{x:465,y:420}],finish:{x:1690,y:550,w:34,h:230}};
  function buildCourse(course){
    const key=JSON.stringify(course);if(key===courseKey)return;
    courseKey=key;
    while(courseGroup.children.length){const obj=courseGroup.children[0];obj.traverse(o=>{if(o.isSprite){o.material.map?.dispose();o.material.dispose()}});courseGroup.remove(obj)}
    hazards=[];checkpoints=[];currents=[];
    for(const w of course.walls){
      const p=worldPos(w.x+w.w/2,w.y+w.h/2),g=group(courseGroup,p.x,0,p.z),width=w.h/MAP,depth=w.w/MAP;
      box(g,mats.soil,0,.45,0,width,.90,depth);box(g,mats.grass,0,1.0,0,width,.25,depth);
      for(let i=0;i<Math.ceil(width/2.8);i++){
        const x=-width/2+(i+.5)*width/Math.ceil(width/2.8);
        rock(g,mats.stone,x,.2,depth*.46,.9,.5,.45);rock(g,mats.grass,x,1.15,0,.65,.25,.60);
        if(i%3===0 && width>3)tree(g,x,-.2,.55+rand()*.28);
        else if(i%3===1)reeds(g,x,.4,.8);
      }
    }
    // Moving streaks make crosscurrents readable before players enter them.
    const streamMat=new THREE.MeshBasicMaterial({color:0xe7f6cf,transparent:true,opacity:.46,depthWrite:false});
    for(const zone of course.currents||[]){
      for(let i=0;i<18;i++){
        const x=zone.x+rand()*zone.w,y=zone.y+rand()*zone.h,p=worldPos(x,y);
        const line=mesh(geo.box,streamMat,courseGroup,p.x,.025,p.z,.07,.012,.95);
        line.rotation.y=-Math.atan2(zone.vy,zone.vx);
        currents.push({line,zone,x,y,phase:rand()*8});
      }
    }
    const hazardMat=mat(0xb84f42),spikeMat=mat(0xedd5a0);
    for(const h of course.hazards){
      const p=worldPos(h.x,h.y),g=group(courseGroup,p.x,.22,p.z),r=h.r/MAP;
      ball(g,hazardMat,0,.2,0,r,.62*r,r);
      for(let i=0;i<7;i++){const a=i*6.28/7;const o=mesh(geo.cone,spikeMat,g,Math.cos(a)*r,.28,Math.sin(a)*r,.24,.63,.24);o.rotation.z=-Math.cos(a)*1.2;o.rotation.x=Math.sin(a)*1.2}
      const mark=label('!', '#fff5d3','#a04737',.55);mark.position.y=1.45;g.add(mark);hazards.push({g,h});
    }
    for(let i=0;i<course.checkpoints.length;i++){
      const cp=course.checkpoints[i],p=worldPos(cp.x,cp.y),g=group(courseGroup,p.x,0,p.z);
      const ringMat=mat(0xffdf83,{emissive:0x806024,emissiveIntensity:.65});
      const ring=mesh(new THREE.TorusGeometry(2.85,.09,8,40),ringMat,g,0,.06,0);ring.rotation.x=-Math.PI/2;
      for(let side of [-1,1]){cylinder(g,mats.woodDark,side*3.05,.63,0,.15,1.3);ball(g,ringMat,side*3.05,1.3,0,.23)}
      const sign=label('GATE '+(i+1),'#fff4c2','#526338',.65);sign.position.y=2.2;g.add(sign);checkpoints.push(ringMat);
    }
    const f=course.finish,p=worldPos(f.x,f.y),gate=group(courseGroup,p.x,0,p.z),half=f.h/(2*MAP);
    for(const side of [-1,1]){cylinder(gate,mats.woodDark,side*half,1.5,0,.23,3);ball(gate,mats.rope,side*half,3,0,.32)}
    box(gate,mats.woodDark,0,2.95,0,2*half+.5,.36,.5);const sign=label('FINISH','#fff6d6','#447b48',1.1);sign.position.y=3.8;gate.add(sign);
    for(let i=0;i<10;i++)box(gate,i%2?mats.white:mats.dark,-half+i*(2*half/10),2.5,0,2*half/10,.54,.14);
  }
  buildCourse(demoCourse);
  const boat=group(scene);
  const orange=mat(0xff5522,{roughness:.32}),cream=mat(0xffeec1),navy=mat(0x123f49);
  cylinder(boat,navy,0,.23,0,1.68,.4);
  cylinder(boat,mat(0x55aba3),0,.44,0,1.56,.10);
  function tube(radius,thickness,y,m,arc=2*Math.PI){
    const o=mesh(new THREE.TorusGeometry(radius,thickness,16,72,arc),m,boat,0,y,0);
    o.rotation.x=-Math.PI/2;return o;
  }
  tube(1.65,.39,.44,orange);
  tube(1.65,.37,.27,navy);
  tube(1.96,.045,.68,cream);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    tube(1.65,.397,.44,cream,.18).rotation.z=a-.09;
    const grip=box(boat,navy,1.67*Math.cos(a),.865,-1.67*Math.sin(a),.14,.09,.43);
    grip.rotation.y=a;
  }
  const wake=mesh(rippleGeo,mats.foam,boat,0,.015,0,2.35,1,2.35);
  const crew=new Map();
  function makeCharacter(player){
    const g=group(boat),pivot=group(g,0,1.1,0),body=group(pivot,0,-.8,0),legs=[],suit=mat(player.color),fur=mat(0x965438);
    const head=group(body,0,1.58,0),eyes=[],paws=[];
    ball(body,fur,0,1,0,.45,.49,.4);
    ball(body,suit,0,1.06,0,.49,.34,.46);
    box(body,navy,0,1.07,-.465,.15,.13,.04);
    ball(head,fur,0,0,0,.55,.48,.50);
    for(const side of [-1,1]){
      ball(head,fur,side*.40,.31,0,.17,.18,.13);
      ball(head,cream,side*.4,.31,-.09,.1,.1,.06);
      ball(head,cream,side*.135,-.102,-.405,.205,.16,.132);
      const eye=group(head,side*.205,.085,-.45);eyes.push(eye);
      ball(eye,mats.dark,0,0,0,.068,.088,.048);
      ball(eye,mats.white,-.018,.03,-.041,.019);
      const paw=group(body,side*.44,1.14,0);paws.push(paw);
      ball(paw,fur,side*.04,-.12,-.13,.14,.15,.25);
      const knee=group(body,side*.22,.73,-.48);legs.push(knee);
      ball(body,fur,side*.22,.75,-.29,.15,.15,.33);
      ball(knee,fur,0,-.12,0,.13,.235,.13);
      ball(knee,cream,0,-.27,-.065,.145,.105,.19);
    }
    ball(head,mats.dark,0,-.035,-.54,.099,.063,.06);
    ball(head,suit,0,.397,0,.42,.145,.41);
    ball(head,suit,0,.38,-.34,.33,.044,.23);
    const tag=label(player.name,'#fff8dc','#203c30',.43);tag.position.y=2.5;g.add(tag);
    const arrow=mesh(geo.cone,mat(player.color,{emissive:player.color,emissiveIntensity:.45}),g,0,.52,-.72,.18,.55,.18);arrow.rotation.x=-Math.PI/2;arrow.visible=false;
    return {g,pivot,legs,body,arrow,tag,player,head,paws,eyes,phase:rand()*5};
  }
  function syncCrew(players){
    const ids=new Set(players.map(p=>p.id));
    for(const [id,c] of crew){if(!ids.has(id)){boat.remove(c.g);c.tag.material.map.dispose();c.tag.material.dispose();crew.delete(id)}}
    players.forEach((p,i)=>{
      let c=crew.get(p.id);if(!c){c=makeCharacter(p);crew.set(p.id,c)}
      const a=-Math.PI/2+i*2*Math.PI/players.length;
      const seat=p.seat||{x:players.length===1?0:41*Math.cos(a),y:players.length===1?0:41*Math.sin(a)};
      c.player=p;c.g.position.set(seat.y/MAP,0,-seat.x/MAP);
    });
  }
  const demoPlayers=[
    {id:'demo1',name:'',color:'#ffae4e',gas:100},
    {id:'demo2',name:'',color:'#74d6d3',gas:100},
    {id:'demo3',name:'',color:'#d7a0ee',gas:100},
    {id:'demo4',name:'',color:'#b2e76c',gas:100}
  ];
  const puffs=[];
  for(let i=0;i<36;i++){
    const m=mat(0xc5e77a,{transparent:true,opacity:0,depthWrite:false});
    const o=mesh(geo.sphere,m,scene,0,0,0,.15);o.visible=false;puffs.push({o,life:0,velocity:new THREE.Vector3()});
  }
  function puff(position,dx,dz,power=1){
    const p=puffs.find(p=>p.life<=0);if(!p)return;
    p.life=.75+rand()*.4;p.o.visible=true;p.o.position.copy(position);p.o.position.y=1+rand()*.2;
    p.velocity.set(dx*(1.7+power*2.3)+(rand()-.5),.35+rand()*.5,dz*(1.7+power*2.3)+(rand()-.5));p.o.scale.setScalar(.15);p.o.material.opacity=.75;
  }
  let latest=null,inGame=false,host=null,drawn=new THREE.Vector3(0,0,-4.4),angle=0,prev=performance.now(),acc=0,contextLost=false;
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;renderer.domElement.style.display='none';document.getElementById('gameCanvas').style.display='block';notice.classList.remove('hidden');window.raft3D=null});
  function switchHost(game){
    const dest=document.getElementById(game?'gameScene':'lobbyScene');
    if(dest!==host){host=dest;dest.appendChild(renderer.domElement);document.getElementById('gameCanvas').style.display=game?'none':'block';}
  }
  function frame(now){
    if(contextLost)return;
    requestAnimationFrame(frame);
    const delta=Math.min((now-prev)/1000,.05);prev=now;
    inGame=!document.getElementById('game').classList.contains('hidden');
    switchHost(inGame);
    const s=inGame?latest:null, t=now*.001;
    if(s)buildCourse(s.course);else buildCourse(demoCourse);
    const players=s?s.players:demoPlayers;
    syncCrew(players);
    const goal=s?worldPos(s.raft.x,s.raft.y):new THREE.Vector3(0,0,-4.4);
    if(drawn.distanceTo(goal)>9)drawn.copy(goal);
    else drawn.lerp(goal,1-Math.exp(-delta*9));
    const targetAngle=s?-(s.raft.angle||0):-.65+Math.sin(t*.6)*.14;
    const diff=Math.atan2(Math.sin(targetAngle-angle),Math.cos(targetAngle-angle));
    angle+=diff*(1-Math.exp(-delta*8));
    boat.position.copy(drawn);boat.position.y=.035+Math.sin(t*2.3)*.04;
    const sinking=s?.raft.sinking||0;
    if(sinking)boat.position.y-=1.45*(1-sinking/1.25);
    boat.rotation.set(Math.sin(t*1.7)*.02+(s?.raft.pitch||0),angle,Math.sin(t*2.2)*.03+(s?.raft.roll||0));
    wake.scale.set(2.2+Math.min(1.4,Math.hypot(s?.raft.vx||0,s?.raft.vy||0)/110),1,2.5);
    wake.visible=!sinking;
    boat.updateMatrixWorld(true);
    acc+=delta;
    const emit=acc>.085;if(emit)acc=0;
    for(const c of crew.values()){
      const p=c.player,input=p.input||{}, ix=p.aimX??Number(input.x??1),iy=p.aimY??Number(input.y??0);
      const power=p.thrust??(input.blast?1:0),active=s?!!(s.started&&!s.raft.sinking&&power>.1):Math.sin(t*1.5+c.g.position.x)>0.85;
      c.tag.visible=!!s;c.head.position.y=1.58+Math.sin(t*(active?20:3)+c.phase)*(active?.045:.023);
      const kick=active?(s?power:.65):0;
      const bump=Math.min(1,(s?.raft.damageCooldown||0)*3);
      c.pivot.rotation.order='YXZ';
      c.pivot.rotation.x=-kick*.38+bump*.32+(p.exhausted?-.38:0);
      c.pivot.rotation.z=Math.sin(t*20)*bump*.22+(s?.raft.omega||0)*.085;
      c.legs.forEach((leg,i)=>leg.rotation.x=.18+(.12+.4*kick)*Math.sin(t*(active?13:4)+i*Math.PI+c.phase));
      c.head.rotation.z=.07*Math.sin(t*2+c.phase)-(s?.raft.roll||0)*.8;
      c.head.rotation.x=kick*.25+Math.sin(t*3+c.phase)*.045;
      c.eyes.forEach(e=>e.scale.y=(t+c.phase)%4<.13?.08:1-.5*kick);
      c.paws.forEach((paw,i)=>{paw.rotation.x=kick*.7+Math.sin(t*5+i*3+c.phase)*.18;
        paw.rotation.z=(i?1:-1)*(kick*.6+Math.min(1,Math.abs(s?.raft.roll||0)*3))});
      const localYaw=-Math.atan2(iy,ix)-angle;
      c.pivot.rotation.y=s?localYaw:Math.atan2(-c.g.position.x,-c.g.position.z)+.23*Math.sin(t+c.phase);
      if(p.waving){
        c.paws[1].rotation.x=2.1;
        c.paws[1].rotation.z=.65*Math.sin(t*16);
        c.head.rotation.z=.24;
      }
      c.tag.position.y=p.waving?3.05:2.72;
      c.arrow.visible=!!(s&&Math.hypot(ix,iy)>.1&&!s.raft.sinking);
      const dir=new THREE.Vector3(-Math.sin(localYaw),0,-Math.cos(localYaw));
      c.arrow.position.copy(dir.clone().multiplyScalar(1.05));c.arrow.position.y=1.29;
      c.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir);
      c.arrow.scale.set(.16+.08*power,.45+.3*power,.16+.08*power);
      if(active&&emit){const wp=c.g.getWorldPosition(new THREE.Vector3());const yaw=c.pivot.rotation.y+angle;
        const dx=Math.sin(yaw),dz=Math.cos(yaw);
        wp.x+=dx*.6;wp.z+=dz*.6;
        puff(wp,dx,dz,power||.6)}

    }
    for(const p of puffs){if(p.life<=0)continue;p.life-=delta;p.o.visible=p.life>0;p.o.position.addScaledVector(p.velocity,delta);p.o.scale.setScalar(.16+(.98-p.life)*.65);p.o.material.opacity=Math.max(0,p.life*.7);}
    hazards.forEach(({g,h},i)=>{const obstacle=s?.hazards?.[i];g.position.x=((obstacle?.y??(h.y+Math.sin((s?.elapsed??t)*(h.speed??1.4)+h.phase)*(h.amp??45)))-center)/MAP;g.position.z=-(obstacle?.x??h.x)/MAP;g.rotation.y=t*.35;});
    for(const stream of currents){const z=stream.zone,elapsed=s?.elapsed??t;const x=z.x+((stream.x-z.x+elapsed*z.vx)%z.w+z.w)%z.w,y=z.y+((stream.y-z.y+elapsed*z.vy)%z.h+z.h)%z.h;const pos=worldPos(x,y);stream.line.position.set(pos.x,.026,pos.z);}
    checkpoints.forEach((m,i)=>{m.color.set(i<(s?.checkpoint||0)?0x98e584:0xffdf83);m.emissive.set(i<(s?.checkpoint||0)?0x357c3c:0x806024)});
    ripples.forEach(({ring,phase,sz})=>{ring.scale.x=sz*(1+.2*Math.sin(t*.8+phase));ring.position.y=.013+.008*Math.sin(t+phase)});
    // Camera stays oriented with the river so W always propels forward.
    let desired,look;
    if(inGame){desired=new THREE.Vector3(drawn.x,8.8,drawn.z+8.6);look=new THREE.Vector3(drawn.x,.1,drawn.z-3.2);}
    else{desired=new THREE.Vector3(drawn.x+6,5.7,drawn.z+7);look=new THREE.Vector3(drawn.x-3.8,.7,drawn.z+.65);}
    if(camera.position.lengthSq()<1 || camera.position.distanceTo(desired)>22)camera.position.copy(desired);
    else camera.position.lerp(desired,1-Math.exp(-delta*5));
    camera.lookAt(look);
    const w=host.clientWidth,h=host.clientHeight;
    if(w>0&&h>0&&(renderer.domElement.clientWidth!==w||renderer.domElement.clientHeight!==h||camera.aspect!==w/h)){
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    renderer.render(scene,camera);
  }
  renderer.domElement.style.width='100%';renderer.domElement.style.height='100%';
  const picker=new THREE.Raycaster(), waterPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  window.raft3D={
    update(s){latest=s},
    clear(){latest=null},
    aimAt(x,y){
      picker.setFromCamera({x:2*x-1,y:1-2*y},camera);
      const hit=picker.ray.intersectPlane(waterPlane,new THREE.Vector3());
      if(!hit)return null;
      const forward=drawn.z-hit.z,right=hit.x-drawn.x,length=Math.hypot(forward,right);
      return length>.12?{x:forward/length,y:right/length}:null;
    }
  };
  if(window.raftLatestState)latest=window.raftLatestState;
  requestAnimationFrame(frame);
}
