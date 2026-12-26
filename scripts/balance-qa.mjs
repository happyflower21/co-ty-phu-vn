import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2]||'logs/balance-'+Date.now()
mkdirSync(dir,{recursive:true})
const vite=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
const load=name=>vite.ssrLoadModule('/src/'+name+'.ts')
const {createLobby,applyAction,netWorth}=await load('engine/reducer')
const {nextAutoMove}=await load('network/autopilot')
const {paceOf}=await load('network/pace')
await vite.close()
const styles=['AGGRESSIVE','TRADER','CAUTIOUS']
const orders=[[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]]
const rules={startingCash:2000,matchDurationSec:900,survivalMode:false,speedMode:false,freeParkingJackpot:false,doubleGoBonus:false}
const rows=[],absent=new Set()
for(let seed=1;seed<=1000;seed++){
 let x=seed
 const rng=()=>{
  let z=x=(x+0x6d2b79f5)>>>0
  z=Math.imul(z^(z>>>15),z|1)
  z^=z+Math.imul(z^(z>>>7),z|61)
  return ((z^(z>>>14))>>>0)/4294967296
 }
 const seats=orders[(seed-1)%6].map((j,i)=>({id:'abc'[i],name:styles[j],bot:styles[j],token:'PHO',dice:'CREAM'}))
 let s=applyAction(createLobby('a',seats,rules),{type:'START_GAME',playerId:'a'},rng)
 let ms=0,rent=0,peakRent=0,steps=0
 while(s.phase!=='GAME_OVER'){
  assert(++steps<=20000,'stalled seed '+seed)
  const moving=s.phase==='MOVING'
  ms+=paceOf(s.news).endMs+(moving?2500:1000)
  const action=ms>=900000&&!moving?{type:'END_BY_TIMEOUT',playerId:'a'}:nextAutoMove(s,absent)?.action
  assert(action,'no move seed '+seed)
  const next=applyAction(s,action,rng)
  assert.notEqual(next,s,'rejected move seed '+seed)
  s=next
  for(const e of s.news)if(e.kind==='RENT'){rent+=e.amount;peakRent=Math.max(peakRent,e.amount)}
  for(const p of s.players)assert(Number.isFinite(p.cash)&&p.cash>=0,'cash seed '+seed)
 }
 assert(s.winnerId&&s.endReason)
 rows.push({seed,turn:s.turn,elapsed:Math.min(ms/1000,900),reason:s.endReason,rent,peakRent,players:seats.map(({id,bot},i)=>({bot,seat:i+1,win:id===s.winnerId,out:s.eliminatedOrder.includes(id),assets:netWorth(s,id),cash:s.players.find(p=>p.id===id).cash}))})
}
const players=rows.flatMap(r=>r.players)
const pct=n=>+(n*100/rows.length).toFixed(1)
const median=a=>{a.sort((a,b)=>a-b);return (a[499]+a[500])/2}
const group=p=>({wins:p.filter(v=>v.win).length,winPct:pct(p.filter(v=>v.win).length),bankruptPct:pct(p.filter(v=>v.out).length),medianAssetsK:median(p.map(v=>v.assets)),medianCashK:median(p.map(v=>v.cash))})
const summary={games:rows.length,rules,timing:'paceOf + 2.5s moving or 1s thinking, simulated',byStyle:Object.fromEntries(styles.map(b=>[b,group(players.filter(v=>v.bot===b))])),bySeat:[1,2,3].map(i=>group(players.filter(v=>v.seat===i))),end:Object.fromEntries(['BANKRUPTCY','TRIPLE_MONOPOLY','TIME_UP'].map(k=>[k,rows.filter(r=>r.reason===k).length])),medianTurns:median(rows.map(r=>r.turn)),medianTotalRentK:median(rows.map(r=>r.rent)),rentAtLeastStartingCashPct:pct(rows.filter(r=>r.peakRent>=2000).length)}
assert.equal(summary.bySeat.reduce((a,b)=>a+b.wins,0),1000)
summary.byStyleSeat=Object.fromEntries(styles.map(bot=>[bot,[1,2,3].map(seat=>{
 const sample=players.filter(p=>p.bot===bot&&p.seat===seat)
 return {games:sample.length,winPct:+(100*sample.filter(p=>p.win).length/sample.length).toFixed(1)}
})]))
summary.seatGapPct=+(summary.bySeat[0].winPct-summary.bySeat[2].winPct).toFixed(1)
summary.styleGapPct=+(Math.max(...Object.values(summary.byStyle).map(v=>v.winPct))-Math.min(...Object.values(summary.byStyle).map(v=>v.winPct))).toFixed(1)
writeFileSync(dir+'/matches.json',JSON.stringify(rows))
writeFileSync(dir+'/balance.json',JSON.stringify(summary,null,2))
console.log(JSON.stringify(summary))
