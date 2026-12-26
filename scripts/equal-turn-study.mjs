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
const dir=workerData?.dir??process.argv[2]??'logs/equal-'+Date.now()
function random(seed){
 let x=seed
 return ()=>{
  let z=x=(x+0x6d2b79f5)>>>0
  z=Math.imul(z^(z>>>15),z|1)
  z^=z+Math.imul(z^(z>>>7),z|61)
  return ((z^(z>>>14))>>>0)/4294967296
 }
}
function shuffle(seed){
 const a=[0,1,2,3],rng=random(seed+900000)
 for(let i=3;i>0;i--){
  const j=Math.floor(rng()*(i+1))
  ;[a[i],a[j]]=[a[j],a[i]]
 }
 return a
}
function at(arm,first,r,i){
 if(arm==='D'&&r%2)return 3-i
 if(arm==='E')return (r+i)%4
 return first[i]
}
for(const [arm,expected] of [['A','1234123412341234'],['D','1234432112344321'],['E','1234234134124123']]){
 assert.equal(Array.from({length:16},(_,i)=>1+at(arm,[0,1,2,3],i>>2,i%4)).join(''),expected)
}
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
 for(let n=workerData.index;n<5000;n+=workerData.count){
  const seed=n+50001
  const seats=orders[n%36].map((j,i)=>({id:'abcd'[i],name:styles[j]+i,bot:styles[j],token:'PHO',dice:'CREAM'}))
  for(const arm of 'ABCDEF'){
   const first='BF'.includes(arm)?shuffle(seed):[0,1,2,3]
   const finish='CF'.includes(arm)
   const rng=random(seed)
   let s=applyAction(createLobby('a',seats,rules),{type:'START_GAME',playerId:'a'},rng)
   assert(s.players.every(p=>p.cash===2000))
   s.currentPlayerIndex=first[0]
   let round=0,slot=0,stop=false,ms=0,steps=0,repeats=0
   const turns=[0,0,0,0],rolls=[0,0,0,0]
   turns[first[0]]=1
   globalThis.studyAdvance=state=>{
    const old=state.currentPlayerIndex
    assert.equal(old,at(arm,first,round,slot))
    let next
    do{
     if(++slot===4){
      round++;slot=0
      if(finish&&ms>=900000)stop=true
     }
     next=at(arm,first,round,slot)
    }while(state.players[next].bankrupt)
    if(!stop){
     turns[next]++
     if(old===next)repeats++
    }
    return next
   }
   while(s.phase!=='GAME_OVER'){
    assert(++steps<20000,'stalled '+seed+arm)
    const moving=s.phase==='MOVING'
    if(!stop)ms+=paceOf(s.news).endMs+(moving?2500:1000)
    const end=(stop&&s.phase==='ROLL')||(!finish&&ms>=900000&&!moving)
    const action=end?{type:'END_BY_TIMEOUT',playerId:'a'}:nextAutoMove(s,absent)?.action
    assert(action)
    if(action.type==='ROLL_DICE')rolls[s.currentPlayerIndex]++
    const next=applyAction(s,action,rng)
    assert.notEqual(s,next)
    s=next
    for(const p of s.players)assert(Number.isFinite(p.cash)&&p.cash>=0)
   }
   assert(s.winnerId&&s.endReason)
   assert.equal(turns.reduce((a,b)=>a+b),s.turn-Number(stop))
   const winner='abcd'.indexOf(s.winnerId)
   assert(winner>=0)
   rows.push({arm,seed,first,styles:orders[n%36],winner,rank:first.indexOf(winner),reason:s.endReason,over:finish?Math.max(0,ms-900000)/1000:0,repeats,turns,rolls,out:s.players.map(p=>+p.bankrupt)})
  }
  if(n%800===0)console.log('seed index',n)
 }
 writeFileSync(dir+'/part-'+workerData.index+'.json',JSON.stringify(rows))
}

