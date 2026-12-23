const {test}=require('node:test');
const assert=require('node:assert/strict');
const {io:connect}=require('socket.io-client');
const {server,io}=require('../server');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async(fn,timeout=4000)=>{
  const deadline=Date.now()+timeout;
  while(!fn()){if(Date.now()>deadline)throw Error('Timed out waiting for shared state');await wait(25)}
};
test('two clients share a room, propel the raft, and refill gas',async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const a=connect(url,{transports:['websocket']}),b=connect(url,{transports:['polling']}),extras=[];
  try {
    await until(()=>a.connected&&b.connected);
    let host,crew;a.on('state',s=>host=s);b.on('state',s=>crew=s);
    const created=await a.timeout(2000).emitWithAck('create-room',{name:'Milo'});
    assert(created.ok);
    assert((await b.timeout(2000).emitWithAck('join-room',{name:'Pip',code:created.code})).ok);
    await until(()=>host?.players.length===2&&crew?.players.length===2);
    assert.equal(host.code,crew.code);
    for(let i=0;i<3;i++){
      const client=connect(url,{transports:['websocket']});extras.push(client);
      await until(()=>client.connected);
      const joined=await client.timeout(2000).emitWithAck('join-room',{name:'Crew'+i,code:created.code});
      assert.equal(joined.ok,i<2);
    }
    await until(()=>host.players.length===4);
    extras[0].disconnect();extras[1].disconnect();await until(()=>host.players.length===2);
    assert.equal((await a.timeout(2000).emitWithAck('create-room',{name:'Duplicate'})).ok,false);
    b.emit('start-game');await wait(100);assert.equal(host.started,false);
    a.emit('start-game');await until(()=>host.started&&crew.started);
    const slaps=[];
    b.on('slap',event=>slaps.push(event));
    a.emit('slap',a.id);a.emit('slap',b.id);a.emit('slap',b.id);
    await until(()=>crew.players[1].hit&&host.players[0].slapWait>0);
    assert.deepEqual(slaps,[{from:a.id,to:b.id}]);
    const x=host.raft.x;
    a.emit('input',{x:1,y:0,blast:true});b.emit('input',{x:1,y:0,blast:true});
    await until(()=>host.raft.x>x+40&&host.players.every(p=>p.gas<95));
    assert(host.players[0].input.blast);assert(host.players[0].thrust>0);assert(host.raft.hull<=100);
    let rally;
    b.on('rally',e=>rally=e);
    a.emit('wave');a.emit('wave');
    await until(()=>crew.players[0].waving);
    assert(!rally);
    b.emit('wave');
    await until(()=>rally&&host.players.every(p=>p.waveCooldown>0&&!p.waving));
    assert.deepEqual(rally.players,[b.id,a.id]);
    await until(()=>host.players[0].gas<94);
    const gas=host.players[0].gas;
    a.emit('input',{x:0,y:0,blast:false});b.emit('input',{x:0,y:0,blast:false});
    await until(()=>host.players[0].gas>gas);
    assert(Math.abs(host.raft.x-crew.raft.x)<20);
    a.disconnect();b.disconnect();
    const solo=connect(url,{transports:['websocket']});extras.push(solo);
    await until(()=>solo.connected);let practice;solo.on('state',s=>practice=s);
    const privateRoom=await solo.timeout(2000).emitWithAck('create-room',{name:'Solo',practice:true});assert(privateRoom.ok);
    await until(()=>practice?.practice===true);
    const denied=await extras[2].timeout(2000).emitWithAck('join-room',{name:'Visitor',code:privateRoom.code});assert.equal(denied.ok,false);
    solo.emit('start-game');await until(()=>practice.started);assert.equal(practice.players.length,1);
  } finally {a.disconnect();b.disconnect();for(const c of extras)c.disconnect();await new Promise(resolve=>io.close(resolve));}
});
