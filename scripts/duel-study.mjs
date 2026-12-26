import {Worker,isMainThread,workerData} from 'node:worker_threads'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const styles=['AGGRESSIVE','TRADER','CAUTIOUS']
const orders=[]
for(let i=0;i<81;i++){
 const order=i.toString(3).padStart(4,'0').split('').map(Number)
 if(new Set(order).size===3)orders.push(order)
}
const rules={startingCash:2000,matchDurationSec:900,survivalMode:false,speedMode:false,freeParkingJackpot:false,doubleGoBonus:false}
const dir=workerData?.dir??process.argv[2]??'logs/duel-'+Date.now()
function random(seed){
 let x=seed
 return ()=>{
  let z=x=(x+0x6d2b79f5)>>>0
  z=Math.imul(z^(z>>>15),z|1)
  z^=z+Math.imul(z^(z>>>7),z|61)
  return ((z^(z>>>14))>>>0)/4294967296
 }
}
function position(round,slot){return (round+slot)%4}
assert.equal(Array.from({length:16},(_,i)=>1+position(i>>2,i%4)).join(''),'1234234134124123')
if(isMainThread){
 mkdirSync(dir,{recursive:true})
 assert(!existsSync(dir+'/games.json'),'Please use a new output directory')
 const count=8
 await Promise.all(Array.from({length:count},(_,index)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{dir,index,count}})
  w.on('error',reject)
  w.on('exit',code=>code?reject(Error('worker '+code)):resolve())
 })))
 const rows=Array.from({length:count},(_,i)=>JSON.parse(readFileSync(dir+'/part-'+i+'.json'))).flat().sort((a,b)=>a.seed-b.seed||a.arm.localeCompare(b.arm))
 assert.equal(new Set(rows.map(r=>r.seed+r.arm)).size,30000)
 writeFileSync(dir+'/games.json',JSON.stringify(rows),{flag:'wx'})
 console.log('Completed',rows.length,dir)
}else{
 const hook={name:'turn-order-study',enforce:'pre',transform(code,id){
  if(!id.endsWith('/engine/reducer.ts'))return
  const block=/do\s*\{\s*s\.currentPlayerIndex = \(s\.currentPlayerIndex \+ 1\) % s\.players\.length\s*\} while \(s\.players\[s\.currentPlayerIndex\]\.bankrupt\)/
  assert(block.test(code),'nextTurn changed')
  return code.replace(block,'s.currentPlayerIndex = globalThis.studyAdvance(s)')
 }}
 const vite=await createServer({configFile:false,plugins:[hook],server:{ws:false,middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
 const load=name=>vite.ssrLoadModule('/src/'+name+'.ts')
 const {createLobby,applyAction}=await load('engine/reducer')
 const {nextAutoMove}=await load('network/autopilot')
 const {paceOf}=await load('network/pace')
 await vite.close()
 const rows=[],absent=new Set()
 for(let n=workerData.index;n<15000;n+=workerData.count){
  const seed=n+70001
  const seats=orders[n%36].map((j,i)=>({id:'abcd'[i],name:styles[j]+i,bot:styles[j],token:'PHO',dice:'CREAM'}))
  for(const arm of ['E','E2']){
   const rng=random(seed)
   let s=applyAction(createLobby('a',seats,rules),{type:'START_GAME',playerId:'a'},rng)
   assert(s.players.every(p=>p.cash===2000))
   let round=0,slot=0,ms=0,steps=0,repeats=0,entry=null
   const turns=[1,0,0,0],last=[null,null,null,null],waits=[],duel=[],duelTurns=[0,0,0,0]
   globalThis.studyAdvance=state=>{
    const old=state.currentPlayerIndex
    const two=state.eliminatedOrder.length===2
    let next
    if(arm==='E2'&&two&&!state.players[old].bankrupt){
     next=state.players.findIndex((p,i)=>i!==old&&!p.bankrupt)
     assert(next>=0&&next!==old)
    }else{
     assert.equal(old,position(round,slot))
     do{
      if(++slot===4){round++;slot=0}
      next=position(round,slot)
     }while(state.players[next].bankrupt)
    }
    if(old===next){
     assert(two&&arm==='E')
     repeats++
    }
    if(!state.players[old].bankrupt)last[old]={ms,two}
    if(last[next]){
     const delay=ms-last[next].ms
     assert(delay>=0)
     waits.push(delay)
     if(last[next].two)duel.push(delay)
    }
    last[next]=null
    turns[next]++
    if(two)duelTurns[next]++
    return next
   }
   while(s.phase!=='GAME_OVER'){
    assert(++steps<20000,'stalled '+seed+arm)
    const moving=s.phase==='MOVING'
    ms+=paceOf(s.news).endMs+(moving?2500:1000)
    const end=ms>=900000&&!moving
    const action=end?{type:'END_BY_TIMEOUT',playerId:'a'}:nextAutoMove(s,absent)?.action
    assert(action)
    const next=applyAction(s,action,rng)
    assert.notEqual(s,next)
    s=next
    if(!entry&&s.eliminatedOrder.length===2)entry={ms,turn:s.turn,alive:s.players.flatMap((p,i)=>p.bankrupt?[]:[i]),cash:s.players.map(p=>p.cash),first:s.currentPlayerIndex}
    for(const p of s.players)assert(Number.isFinite(p.cash)&&p.cash>=0)
   }
   assert(s.winnerId&&s.endReason)
   assert.equal(turns.reduce((a,b)=>a+b),s.turn)
   const winner='abcd'.indexOf(s.winnerId)
   assert(winner>=0)
   const tails=last.flatMap((t,i)=>t&&t.two?[Math.max(0,Math.min(ms,900000)-t.ms)]:[])
   rows.push({arm,seed,styles:orders[n%36],winner,reason:s.endReason,repeats,turns,entry,duelTurns,waits,duel,tails,out:s.players.map(p=>+p.bankrupt)})
  }
  if(Math.floor(n/workerData.count)%100===0)writeFileSync(dir+'/progress-'+workerData.index+'.txt',String(rows.length))
 }
 writeFileSync(dir+'/part-'+workerData.index+'.json',JSON.stringify(rows))
}

