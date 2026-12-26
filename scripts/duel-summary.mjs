import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
const dir=process.argv[2]??'logs/duel-30000'
const data=JSON.parse(readFileSync(dir+'/games.json'))
assert.equal(data.length,30000)
const a=data.filter(r=>r.arm==='E'),b=data.filter(r=>r.arm==='E2')
const round=x=>+x.toFixed(3)
const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length
const pct=xs=>round(100*mean(xs))
const ci=xs=>{
 const m=mean(xs),d=1.96*Math.sqrt(mean(xs.map(x=>(x-m)**2))/(xs.length-1))
 return [m,m-d,m+d].map(round)
}
const q=(sorted,p)=>sorted[Math.ceil(sorted.length*p)-1]
const desc=xs=>{
 const v=xs.map(x=>x/1000).sort((x,y)=>x-y)
 return {n:v.length,mean:round(mean(v)),p50:q(v,.5),p90:q(v,.9),p95:q(v,.95),p99:q(v,.99),max:v.at(-1),zeroPct:pct(v.map(x=>+(x===0))),over20Pct:pct(v.map(x=>+(x>20))),over30Pct:pct(v.map(x=>+(x>30)))}
}
const orders=new Map(),pairs=[],common=[]
for(let i=0;i<15000;i++){
 const x=a[i],y=b[i]
 assert.equal(x.seed,i+70001)
 assert.equal(x.seed,y.seed)
 assert.deepEqual(x.styles,y.styles)
 assert.deepEqual(x.entry,y.entry)
 const key=x.styles.join()
 orders.set(key,(orders.get(key)??0)+1)
 for(const r of [x,y]){
  assert(!r.out[r.winner]&&r.winner>=0&&r.winner<4)
  assert.equal(r.repeats,r.duel.filter(ms=>ms===0).length)
  assert.equal(r.repeats,r.waits.filter(ms=>ms===0).length)
 }
 assert.equal(y.repeats,0)
 if(!x.entry){
  const {arm,...p}=x,{arm:arm2,...t}=y
  assert.deepEqual(p,t)
 }else{
  pairs.push([x,y])
  assert(x.entry.alive.includes(x.winner)&&x.entry.alive.includes(y.winner))
  const [u,v]=y.entry.alive
  assert(Math.abs(y.duelTurns[u]-y.duelTurns[v])<=1)
  if(x.duel.length&&y.duel.length)common.push([x,y])
 }
}
assert.equal(orders.size,36)
assert([...orders.values()].every(v=>v===416||v===417))
const win=rows=>[0,1,2,3].map(j=>rows.filter(r=>r.winner===j).length)
const summary={games:data.length,duelPairs:pairs.length,common:common.length,winnerChanges:pairs.filter(([x,y])=>x.winner!==y.winner).length}
for(const rows of [a,b]){
 const d=rows.filter(r=>r.entry),w=d.flatMap(r=>r.duel)
 const wins=win(rows)
 const times=rows.flatMap(r=>r.waits)
 const valid=d.filter(r=>r.duel.length)
 const lead=d.filter(r=>new Set(r.entry.alive.map(i=>r.entry.cash[i])).size>1)
 summary[rows[0].arm]={
  wins,winPct:wins.map(n=>round(n/150)),spread:round((Math.max(...wins)-Math.min(...wins))/150),
  outPct:pct(rows.map(r=>mean(r.out))),bankruptcyEndPct:pct(rows.map(r=>+(r.reason==='BANKRUPTCY'))),
  timeoutPct:pct(rows.map(r=>+(r.reason==='TIME_UP'))),
  repeatedGamePct:pct(rows.map(r=>+(r.repeats>0))),repeatedDuelPct:pct(d.map(r=>+(r.repeats>0))),
  duelFirstWinsPct:pct(d.map(r=>+(r.entry.first===r.winner))),
  cashLeaderWinsPct:pct(lead.map(r=>+(r.entry.cash[r.winner]===Math.max(...r.entry.alive.map(i=>r.entry.cash[i]))))),
  all:desc(times),duel:desc(w),positiveOnly:desc(w.filter(x=>x>0)),completedGames:valid.length,
  incompleteSpells:d.flatMap(r=>r.tails).length,
  duelGameMean:round(mean(valid.map(r=>mean(r.duel)))/1000),
  duelMaxByGame:desc(valid.map(r=>Math.max(...r.duel))),
  wholeMaxByGame:desc(rows.map(r=>Math.max(...r.waits)))
 }
}
summary.pairedMeanSecondsCI=ci(common.map(([x,y])=>(mean(y.duel)-mean(x.duel))/1000))
summary.pairedMaxSecondsCI=ci(common.map(([x,y])=>(Math.max(...y.duel)-Math.max(...x.duel))/1000))
summary.pairedFirstWinCI=ci(pairs.map(([x,y])=>100*(Number(y.winner===y.entry.first)-Number(x.winner===x.entry.first))))
summary.pairedSeatCI=[0,1,2,3].map(j=>ci(a.map((x,i)=>100*(Number(b[i].winner===j)-Number(x.winner===j)))))
const peak=r=>Math.max(0,...r.duel,...r.tails)
summary.observedPeakWithTails={E:round(mean(pairs.map(([x])=>peak(x)))/1000),E2:round(mean(pairs.map(([,y])=>peak(y)))/1000),pairedCI:ci(pairs.map(([x,y])=>(peak(y)-peak(x))/1000))}
const differences=[]
let seed=13131
for(let rep=0;rep<3000;rep++){
 const X=[0,0,0,0],Y=[0,0,0,0]
 for(let i=0;i<a.length;i++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
  const k=Math.floor((seed>>>0)*a.length/4294967296)
  X[a[k].winner]++
  Y[b[k].winner]++
 }
 differences.push((Math.max(...Y)-Math.min(...Y)-Math.max(...X)+Math.min(...X))/150)
}
differences.sort((a,b)=>a-b)
summary.pairedSpreadBootstrap95=[q(differences,.025),q(differences,.975)].map(round)
writeFileSync(dir+'/summary.json',JSON.stringify(summary,null,2))
console.log(JSON.stringify(summary))


