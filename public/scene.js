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
  scene.background=new THREE.Color(0xa6e5ec);
  scene.fog=new THREE.FogExp2(0xa6e5ec,.014);
  const camera=new THREE.PerspectiveCamera(52,1,.1,220);
  scene.add(new THREE.HemisphereLight(0xffffff,0x879b68,2.3));
  const sun=new THREE.DirectionalLight(0xffe4b2,3.5);sun.position.set(-12,22,13);scene.add(sun);
  const MAP=25, center=550;
  const worldPos=(x,y)=>new THREE.Vector3((y-center)/MAP,0,-x/MAP);
  let seed=14;
  const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...extra});
  const mats={wood:mat(0x9e5732),woodLight:mat(0xd28d46),woodDark:mat(0x64432c),rope:mat(0xe8c078),grass:mat(0x82bd58),soil:mat(0x77794c),stone:mat(0x83938a),dark:mat(0x252f29),white:mat(0xfff6da),water:mat(0x13adc7,{roughness:.38,metalness:.03}),leaf:mat(0x3a8c4a),foam:new THREE.MeshBasicMaterial({color:0xe2f5cf,transparent:true,opacity:.48,depthWrite:false})};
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
  const plum=mat(0x281632),pink=mat(0xff8591),ivory=mat(0xfff5db),gold=mat(0xffbf25);
  const skins=[0xc184ee,0x599de6,0xff8786,0x44c099];
  function makeCharacter(player,index){
    // The hip stays seated on the tube. The torso, jaw, wrists and feet
    // have separate pivots so leaning never lifts the whole character.
    const g=group(boat),hips=group(g,0,1.10,0),body=group(hips),head=group(body,0,.94,0);
    const suit=mat(player.color),skin=mat(skins[index%4],{roughness:.52});
    const light=mat(skin.color.clone().lerp(new THREE.Color(0xffdabd),.43));
    const legs=[],eyes=[],paws=[],brows=[];
    const shadow=ball(g,navy,0,.827,0,.5,.016,.4);
    shadow.material=new THREE.MeshBasicMaterial({color:0x461425,transparent:true,opacity:.25});
    ball(hips,suit,0,.045,0,.575,.355,.51);
    ball(hips,ivory,0,.18,0,.57,.13,.51);
    ball(body,skin,0,.41,0,.55,.52,.49);
    ball(body,light,0,.37,-.33,.39,.36,.19);
    ball(head,skin,0,.01,0,.66,.54,.54);
    const jaw=group(head,0,-.23,-.28);
    ball(jaw,skin,0,-.085,-.21,.49,.18,.31);
    ball(jaw,plum,0,-.01,-.24,.47,.098,.32);
    // Broad double-lobed muzzle with two raised nostrils and ivory incisors.
    for(const side of [-1,1]){
      const ear=group(head,side*.48,.39,.045);
      ear.rotation.z=-side*.48;
      ball(ear,skin,0,.055,0,.157,.20,.105);
      ball(ear,pink,0,.06,-.065,.10,.126,.062);
      ball(head,skin,side*.244,.265,-.31,.214,.26,.23);
      const eye=group(head,side*.235,.257,-.493);eyes.push(eye);
      ball(eye,ivory,0,0,0,.145,.17,.089);
      ball(eye,plum,-side*.011,0,-.06,.088,.125,.062);
      ball(eye,mats.white,-.025,.046,-.12,.032);
      brows.push(ball(head,plum,side*.257,.45,-.427,.112,.026,.037));
      ball(head,pink,side*.49,.012,-.327,.104,.05,.055);
      ball(head,light,side*.202,-.064,-.49,.397,.285,.345);
      ball(head,skin,side*.25,.059,-.744,.112,.09,.095);
      ball(head,plum,side*.25,.087,-.804,.069,.054,.052);
      ball(head,ivory,side*.265,-.293,-.675,.077,.104,.071);
      const arm=group(body,side*.483,.59,0);paws.push(arm);
      ball(arm,skin,side*.101,-.297,.035,.176,.388,.182);
      ball(arm,skin,side*.138,-.593,.05,.218,.178,.214);
      const knee=group(hips,side*.264,-.014,-.48);legs.push(knee);
      ball(hips,skin,side*.264,-.014,-.36,.212,.188,.323);
      ball(knee,skin,0,-.203,-.062,.178,.321,.185);
      ball(knee,skin,0,-.448,-.115,.205,.166,.246);
      for(let j=-1;j<=1;j++)ball(knee,ivory,j*.095,-.447,-.32+Math.abs(j)*.037,.049,.052,.055);
    }
    // A little team-coloured swim cap and knot.
    ball(head,suit,0,.423,.093,.411,.153,.36);
    ball(head,suit,0,.588,.108,.10,.093,.10);
    const tag=label(player.id===selfId?"YOU":player.name,'#1d1231',player.color,.358);
    tag.material.depthTest=false;tag.renderOrder=4;g.add(tag);
    const arrow=mesh(geo.cone,mat(player.color,{emissive:player.color,emissiveIntensity:.36}),g);
    const pop=label('POW!','#291938','#ffda51',.73);
    pop.material.depthTest=false;pop.renderOrder=8;pop.visible=false;g.add(pop);
    const stars=group(g,0,2.93,0);
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3;
      const star=group(stars,.79*Math.cos(a),0,.79*Math.sin(a));
      box(star,gold,0,0,0,.22,.22,.11).rotation.z=.785;
      box(star,ivory,0,0,0,.18,.18,.13);
    }
    return {g,hips,legs,body,head,jaw,paws,eyes,brows,tag,pop,stars,arrow,player,
      owned:[skin,suit,light,arrow.material,shadow.material],phase:rand()*5,lookUntil:0};
  }
  function syncCrew(players){
    const ids=new Set(players.map(p=>p.id));
    for(const [id,c] of crew){
      if(ids.has(id))continue;
      boat.remove(c.g);
      for(const sprite of [c.tag,c.pop]){sprite.material.map.dispose();sprite.material.dispose()}
      c.owned.forEach(m=>m.dispose());crew.delete(id);
    }
    players.forEach((p,i)=>{
      let c=crew.get(p.id);
      if(!c){
        c=makeCharacter(p,i);crew.set(p.id,c);
        const a=-Math.PI/2+i*2*Math.PI/players.length;
        c.hips.rotation.y=-a;
      }
      const a=-Math.PI/2+i*2*Math.PI/players.length;
      const seat=p.seat||{x:41*Math.cos(a),y:41*Math.sin(a)};
      c.player=p;c.g.position.set(seat.y/MAP,0,-seat.x/MAP);
    });
  }
  const demoPlayers=[
    {id:'demo1',name:'',color:'#ffaf53',gas:100},
    {id:'demo2',name:'',color:'#70dcff',gas:100},
    {id:'demo3',name:'',color:'#e6a1ff',gas:100},
    {id:'demo4',name:'',color:'#91ed92',gas:100}
  ];
  // Four reusable props, one per rider at most. Slaps are in boat space.
  // Droppings detach in world space and fall under gravity into the wake.
  const brown=mat(0x863a1a),effects=[];
  const props=Array.from({length:4},()=>{
    const glove=group(boat),sleeve=mesh(geo.cyl,navy,boat);
    ball(glove,gold,0,0,0,.34,.38,.144);
    for(let i=0;i<4;i++)ball(glove,gold,(i-1.5)*.15,.33,0,.094,.275-.035*Math.abs(i-1.5),.11);
    ball(glove,gold,-.325,.036,0,.14,.225,.125).rotation.z=.64;
    box(glove,ivory,0,-.33,0,.54,.16,.23);
    const pile=group(scene);
    for(let i=0;i<3;i++)ball(pile,brown,i*.03,i*.155,0,.34-i*.082,.16-i*.014,.33-i*.082);
    ball(pile,brown,.14,.46,0,.096,.15,.09).rotation.z=-.48;
    const splash=mesh(rippleGeo,mats.foam,scene);
    glove.visible=sleeve.visible=pile.visible=splash.visible=false;
    return {glove,sleeve,pile,splash};
  });
  const up=new THREE.Vector3(0,1,0);
  function react(kind,{from,to,id}){
    const t=motionTime;
    const target=crew.get(to||id),actor=crew.get(from);
    if(!target)return;
    const slot=props.find(v=>!effects.some(e=>e.slot===v));
    if(kind==='slap'&&actor){
      actor.swing=t;target.smack=t+.185;
      if(slot)effects.push({slot,t,actor,target});
    }else if(kind==='accident'){
      target.oops=t;
      const pos=target.hips.localToWorld(new THREE.Vector3(0,0,.5));
      const dir=target.hips.getWorldDirection(new THREE.Vector3());
      // Sling the gag to the nearest side, away from the other seats.
      const side=pos.x<boat.position.x?-1:1;
      dir.set(3.35*side+.65*dir.x,0,dir.z*2.1);
      if(slot)effects.push({slot,t,pos,dir});
    }
  }
  function animateProps(t){
    for(let i=effects.length-1;i>=0;i--){
      const e=effects[i],age=t-e.t,{glove,sleeve,pile,splash}=e.slot;
      if(e.actor&&age<.4&&e.actor.g.parent&&e.target.g.parent){
        const start=e.actor.g.position.clone();start.y=1.55;
        const end=boat.worldToLocal(e.target.hips.localToWorld(new THREE.Vector3(0,.04,.48)));
        const k=Math.sin(Math.PI*age/.4);
        glove.position.lerpVectors(start,end,k);
        glove.position.y+=.45*Math.sin(Math.PI*k);
        glove.scale.setScalar(.45+k*.85);
        glove.rotation.set(-.22,.55*Math.atan2(end.x-start.x,end.z-start.z),-.6+k);
        const diff=glove.position.clone().sub(start);
        sleeve.position.lerpVectors(start,glove.position,.5);
        sleeve.scale.set(.082,diff.length(),.082);
        sleeve.quaternion.setFromUnitVectors(up,diff.normalize());
        sleeve.visible=glove.visible=true;
      }else if(e.pos&&age<1.45){
        const u=Math.min(age,1);
        pile.position.copy(e.pos).addScaledVector(e.dir,u);
        pile.position.y=e.pos.y*(1-u)+11.4*u*(1-u);
        pile.rotation.z=u*6.28;pile.visible=age<1;
        splash.position.copy(pile.position);splash.position.y=.06;
        splash.visible=age>=1;splash.scale.setScalar(.33+Math.max(age-1,0)*3.4);
      }else{
        glove.visible=sleeve.visible=pile.visible=splash.visible=false;
        effects.splice(i,1);
      }
    }
  }
  const puffs=[];
  for(let i=0;i<36;i++){
    const m=mat(0xb3e92a,{transparent:true,opacity:0,depthWrite:false});
    const o=mesh(geo.sphere,m,scene,0,0,0,.15);o.visible=false;puffs.push({o,life:0,velocity:new THREE.Vector3()});
  }
  function puff(position,dx,dz,power=1){
    const p=puffs.find(p=>p.life<=0);if(!p)return;
    p.life=.75+rand()*.4;p.o.visible=true;p.o.position.copy(position);p.o.position.y=1+rand()*.2;
    p.velocity.set(dx*(1.7+power*2.3)+(rand()-.5),.35+rand()*.5,dz*(1.7+power*2.3)+(rand()-.5));p.o.scale.setScalar(.15);p.o.material.opacity=.75;
  }
  let selfId=null,latest=null,inGame=false,host=null,drawn=new THREE.Vector3(0,0,-4.4),angle=0,prev=performance.now(),acc=0,contextLost=false;
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;renderer.domElement.style.display='none';document.getElementById('gameCanvas').style.display='block';notice.classList.remove('hidden');window.raft3D=null});
  function switchHost(game){
    const dest=document.getElementById(game?'gameScene':'lobbyScene');
    if(dest!==host){host=dest;dest.appendChild(renderer.domElement);document.getElementById('gameCanvas').style.display=game?'none':'block';}
  }
  let motionTime=0;
  function frame(now){
    if(contextLost)return;
    requestAnimationFrame(frame);
    const delta=Math.min((now-prev)/1000,.12);prev=now;
    // Keep brief slap poses visible even on devices that miss frames.
    motionTime+=Math.min(.09,delta);
    inGame=!document.getElementById('game').classList.contains('hidden');
    switchHost(inGame);
    const s=inGame?latest:null, t=motionTime;
    if(s)buildCourse(s.course);else buildCourse(demoCourse);
    const players=s?s.players:demoPlayers;
    const narrow=host.clientWidth<731,short=host.clientHeight<561;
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
      const kick=active?(s?power:.65):0;
      const bump=Math.min(1,(s?.raft.damageCooldown||0)*3);
      const localYaw=-Math.atan2(iy,ix)-angle;
      const outward=Math.atan2(-c.g.position.x,-c.g.position.z);
      if(active||Math.abs(ix-c.ix)+Math.abs(iy-c.iy)>.02)c.lookUntil=t+1.12;
      c.ix=ix;c.iy=iy;
      const resting=!s?.started||s.finished||t>c.lookUntil;
      const yaw=resting?outward:localYaw;
      const turn=yaw-c.hips.rotation.y;
      c.hips.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-delta*14));
      const hit=t-(c.smack??-10),ouch=hit>=0&&hit<.78?1-hit/.78:0;
      const surprise=Math.max(0,1-(t-(c.oops??-10))/1.5);
      const swing=Math.max(0,1-(t-(c.swing??-10))/.5);
      const strain=kick>.85&&p.gas<30;
      c.hips.position.y=1.1+.42*ouch*Math.abs(Math.sin(hit*11));
      c.body.rotation.x=-kick*.48+bump*.34+(p.exhausted?-.47:0)+ouch*.6+.06*Math.sin(t*2+c.phase);
      c.body.rotation.z=Math.sin(t*22)*(bump+ouch)*.25+(s?.raft.omega||0)*.08-swing*.24;
      c.body.scale.set(1+.12*kick,1-.14*kick+.13*ouch,1+.05*kick);
      c.legs.forEach((leg,i)=>leg.rotation.x=.14+(.21+.56*kick+.62*ouch)*Math.sin(t*(active||ouch?14:4)+i*Math.PI+c.phase));
      c.head.rotation.z=.085*Math.sin(t*2+c.phase)-(s?.raft.roll||0)*.8;
      c.head.rotation.x=.15+kick*.39+surprise*.38+.04*Math.sin(t*3+c.phase);
      c.head.rotation.y=resting?.34*Math.sin(t*1.9+c.phase):0;
      c.jaw.rotation.x=-.07-.55*Math.max(surprise,ouch)-.15*kick;
      c.eyes.forEach((eye,i)=>{
        eye.scale.y=ouch>.5||strain||(t+c.phase)%4<.13?.08:1-.4*kick+.26*surprise;
        c.brows[i].rotation.z=(i?1:-1)*(.14+.48*kick-.52*surprise);
      });
      c.paws.forEach((paw,i)=>{
        paw.rotation.x=-.27+kick*.94+Math.sin(t*5+i*3+c.phase)*.12;
        paw.rotation.z=(i?1:-1)*(.1+kick*.49+Math.max(ouch,surprise)*2.45);
      });
      if(p.waving||swing||(!s&&p.id==='demo3')){
        c.paws[1].rotation.x=0;
        c.paws[1].rotation.z=swing?1.45:2.64+.4*Math.sin(t*15);
        c.head.rotation.z=.22;
      }
      c.tag.visible=!!s&&!ouch;c.tag.position.y=2.98;
      c.stars.visible=c.pop.visible=ouch>0;
      c.stars.rotation.y=hit*10;
      c.pop.position.set(0,3.24+(1-ouch)*.46,0);
      c.pop.material.rotation=.18*Math.sin(hit*24);
      c.arrow.visible=!!(s?.started&&!s.finished&&!s.raft.sinking);
      const dir=new THREE.Vector3(-Math.sin(localYaw),0,-Math.cos(localYaw));
      c.arrow.position.copy(dir).multiplyScalar(1.28);c.arrow.position.y=1.22;
      c.arrow.quaternion.setFromUnitVectors(up,dir);
      c.arrow.scale.set(.21+.09*power,.5+.32*power,.21+.09*power);
      if(active&&emit){
        const wp=c.hips.localToWorld(new THREE.Vector3(0,0,.53));
        const yaw=c.hips.rotation.y+angle;
        puff(wp,Math.sin(yaw),Math.cos(yaw),power||.6);
      }
    }
    animateProps(t);
    for(const p of puffs){if(p.life<=0)continue;p.life-=delta;p.o.visible=p.life>0;p.o.position.addScaledVector(p.velocity,delta);p.o.scale.setScalar(.16+(.98-p.life)*.65);p.o.material.opacity=Math.min(.85,Math.max(0,p.life));}
    hazards.forEach(({g,h},i)=>{const obstacle=s?.hazards?.[i];g.position.x=((obstacle?.y??(h.y+Math.sin((s?.elapsed??t)*(h.speed??1.4)+h.phase)*(h.amp??45)))-center)/MAP;g.position.z=-(obstacle?.x??h.x)/MAP;g.rotation.y=t*.35;});
    for(const stream of currents){const z=stream.zone,elapsed=s?.elapsed??t;const x=z.x+((stream.x-z.x+elapsed*z.vx)%z.w+z.w)%z.w,y=z.y+((stream.y-z.y+elapsed*z.vy)%z.h+z.h)%z.h;const pos=worldPos(x,y);stream.line.position.set(pos.x,.026,pos.z);}
    checkpoints.forEach((m,i)=>{m.color.set(i<(s?.checkpoint||0)?0x98e584:0xffdf83);m.emissive.set(i<(s?.checkpoint||0)?0x357c3c:0x806024)});
    ripples.forEach(({ring,phase,sz})=>{ring.scale.x=sz*(1+.2*Math.sin(t*.8+phase));ring.position.y=.013+.008*Math.sin(t+phase)});
    // Camera stays oriented with the river so W always propels forward.
    let desired,look;
    if(inGame){
      const portrait=host.clientWidth/host.clientHeight<.85;
      const zoom=portrait?Math.max(1,.65*host.clientHeight/host.clientWidth):1;
      const moving=s?.started&&!s.finished;
      desired=new THREE.Vector3(drawn.x,(moving?7.3:4.5)*zoom,drawn.z+(moving?7.45:6.55)*zoom);
      look=new THREE.Vector3(drawn.x,moving?.88:1,drawn.z-(moving?(short?.45:portrait?.62:1.31):0));
    }
    else if(narrow&&!short){
      const dist=Math.max(1.1,host.clientHeight/host.clientWidth*.95);
      desired=new THREE.Vector3(drawn.x+4.4*dist,4.7*dist,drawn.z+5.6*dist);
      look=new THREE.Vector3(drawn.x,1-1.65*dist,drawn.z);
    }
    else{desired=new THREE.Vector3(drawn.x+4.4,4.3,drawn.z+5.6);look=new THREE.Vector3(drawn.x-3,1,drawn.z+.65);}
    if(camera.position.lengthSq()<1 || camera.position.distanceTo(desired)>22 || camera.aspect!==host.clientWidth/host.clientHeight)camera.position.copy(desired);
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
    react,
    pickRider(x,y,self){
      picker.setFromCamera({x:x*2-1,y:1-y*2},camera);
      let closest=Infinity,id=null;
      for(const c of crew.values()){
        if(c.player.id===self)continue;
        const hit=picker.intersectObject(c.hips,true)[0];
        if(hit&&hit.distance<closest){closest=hit.distance;id=c.player.id}
      }
      return id;
    },
    update(s,id){latest=s;selfId=id},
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
