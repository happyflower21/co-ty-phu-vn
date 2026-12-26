import {Worker,isMainThread,workerData} from 'node:worker_threads'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const variants=['A','B','C','D','E']
const orders=[[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]]
const styles=['AGGRESSIVE','TRADER','CAUTIOUS']
const rules={startingCash:2000,matchDurationSec:900,survivalMode:false,speedMode:false,freeParkingJackpot:false,doubleGoBonus:false}
const path=workerData?.path??process.argv[2]??'logs/study-'+Date.now()
if(isMainThread){
 mkdirSync(path,{recursive:true})
 const count=8
 await Promise.all(Array.from({length:count},(_,index)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{path,index,count}})
  w.on('error',reject)
  w.on('exit',code=>code?reject(Error('worker '+code)):resolve())
 })))
 const rows=Array.from({length:count},(_,i)=>JSON.parse(readFileSync(path+'/part-'+i+'.json'))).flat().sort((a,b)=>a.seed-b.seed||a.case.localeCompare(b.case))
 assert.equal(new Set(rows.map(r=>r.seed+r.case)).size,10000)
 writeFileSync(path+'/games.json',JSON.stringify(rows),{flag:'wx'})
 console.log('Completed',rows.length,path)
}else{
 const observer={name:'study-only',enforce:'pre',transform(code,id){
  if(id.endsWith('/engine/botAI.ts'))return code+'\nexport {STYLES as experimentalStyles}\n'
 }}
 const vite=await createServer({configFile:false,cacheDir:path+'/cache-'+workerData.index,plugins:[observer],server:{ws:false,middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
 const load=name=>vite.ssrLoadModule('/src/'+name+'.ts')
 const {createLobby,applyAction,netWorth}=await load('engine/reducer')
 const {nextAutoMove}=await load('network/autopilot')
 const {decideBotAction,experimentalStyles}=await load('engine/botAI')
 const {paceOf}=await load('network/pace')
 await vite.close()
 assert.equal(experimentalStyles.CAUTIOUS.earlyReserve,1400)
 const rows=[],absent=new Set()
 for(let n=workerData.index;n<2000;n+=workerData.count){
  const seed=n+10001
  for(const variant of variants){
   let x=seed
   const rng=()=>{
    let z=x=(x+0x6d2b79f5)>>>0
    z=Math.imul(z^(z>>>15),z|1)
    z^=z+Math.imul(z^(z>>>7),z|61)
    return ((z^(z>>>14))>>>0)/4294967296
   }
   const seats=orders[n%6].map((j,i)=>({id:'abc'[i],name:styles[j],bot:styles[j],token:'PHO',dice:'CREAM'}))
   experimentalStyles.CAUTIOUS.earlyReserve='DE'.includes(variant)?800:1400
   let s=applyAction(createLobby('a',seats,rules),{type:'START_GAME',playerId:'a'},rng)
   if('CE'.includes(variant))s={...s,players:s.players.map((p,i)=>({...p,cash:p.cash+100*(i-1)}))}
   assert.equal(s.players.reduce((t,p)=>t+p.cash,0),6000)
   const stats=seats.map(({bot,id},i)=>({bot,id,seat:i+1,rolls:0,bids:0,firstBids:0,wonAuction:0,bought:0,withHouse:0,rent:0,paid:0}))
   const who=id=>stats['abc'.indexOf(id)]
   let ms=0,steps=0
   while(s.phase!=='GAME_OVER'){
    assert(++steps<=20000,'timeout '+seed+variant)
    const moving=s.phase==='MOVING'
    ms+=paceOf(s.news).endMs+(moving?2500:1000)
    let action
    if(ms>=900000&&!moving)action={type:'END_BY_TIMEOUT',playerId:'a'}
    else if(variant==='B'&&s.phase==='AUCTION'){
     for(let k=0;k<3&&!action;k++)action=decideBotAction(s,s.players[(s.currentPlayerIndex+1+k)%3].id)
    }else action=nextAutoMove(s,absent)?.action
    assert(action,'no move '+seed+variant)
    const actor=who(action.playerId)
    if(action.type==='ROLL_DICE')actor.rolls++
    if(action.type==='PLACE_BID'){actor.bids++;if(!s.auction.highestBid)actor.firstBids++}
    if(action.type==='BUY_PROPERTY'){actor.bought++;if(action.level>0)actor.withHouse++}
    const next=applyAction(s,action,rng)
    assert.notEqual(next,s)
    if(s.auction&&!next.auction&&next.properties[s.auction.tile].ownerId)who(next.properties[s.auction.tile].ownerId).wonAuction++
    s=next
    for(const e of s.news)if(e.kind==='RENT'){who(e.playerId).paid+=e.amount;who(e.toId).rent+=e.amount}
    for(const p of s.players)assert(Number.isFinite(p.cash)&&p.cash>=0)
   }
   assert(s.endReason&&s.winnerId)
   for(const p of s.players)Object.assign(who(p.id),{win:Number(p.id===s.winnerId),out:Number(p.bankrupt),assets:netWorth(s,p.id),cash:p.cash})
   rows.push({case:variant,seed,turn:s.turn,reason:s.endReason,stats})
  }
  if(n%400===0)console.log(n)
 }
 writeFileSync(path+'/part-'+workerData.index+'.json',JSON.stringify(rows))
}


