import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2]
const data=JSON.parse(readFileSync(dir+'/games.json'))
const round=x=>Math.round(x*100)/100
const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
const pct=xs=>round(100*avg(xs))
const interval=xs=>{
 const m=avg(xs),se=Math.sqrt(avg(xs.map(x=>(x-m)**2))/(xs.length-1))
 return [m,m-1.96*se,m+1.96*se].map(v=>round(v*100))
}
const by=players=>({
 n:players.length,wins:players.filter(p=>p.win).length,win:pct(players.map(p=>p.win)),out:pct(players.map(p=>p.out)),
 ...Object.fromEntries(['rolls','firstBids','wonAuction','bought','withHouse','rent','paid','assets','cash'].map(k=>[k,round(avg(players.map(p=>p[k])))]))
})
assert.equal(data.length,10000)
const bot=(r,b)=>r.stats.find(p=>p.bot===b)
const cautious=r=>bot(r,'CAUTIOUS').win
const gap=r=>r.stats[0].win-r.stats[2].win
const summary={}
const baseline=data.filter(r=>r.case==='A')
for(const arm of 'ABCDE'){
 const group=data.filter(r=>r.case===arm)
 assert.equal(group.length,2000)
 group.forEach((r,i)=>{
  assert.equal(r.seed,10001+i)
  assert.deepEqual(r.stats.map(p=>p.bot),baseline[i].stats.map(p=>p.bot))
  assert.equal(r.stats.reduce((a,p)=>a+p.win,0),1)
  assert(r.stats.every(p=>Number.isFinite(p.assets)&&p.cash>=0))
 })
 const players=group.flatMap(r=>r.stats)
 const bySeat=[1,2,3].map(j=>by(players.filter(p=>p.seat===j)))
 const byBot=Object.fromEntries(['AGGRESSIVE','TRADER','CAUTIOUS'].map(b=>{
  const sub=players.filter(p=>p.bot===b)
  return [b,{...by(sub),winBySeat:[1,2,3].map(j=>pct(sub.filter(p=>p.seat===j).map(p=>p.win)))}]
 }))
 const span=xs=>round(Math.max(...xs)-Math.min(...xs))
 const effect=fn=>interval(group.map((r,i)=>fn(r)-fn(baseline[i])))
 summary[arm]={bySeat,byBot,seatSpan:span(bySeat.map(p=>p.win)),botSpan:span(Object.values(byBot).map(p=>p.win)),gapCI:interval(group.map(gap)),deltaGapCI:effect(gap),deltaBankruptcyCI:effect(r=>Number(r.reason==="BANKRUPTCY")),deltaCautiousCI:effect(cautious),meanTurns:round(avg(group.map(r=>r.turn))),end:Object.fromEntries(['TIME_UP','TRIPLE_MONOPOLY','BANKRUPTCY'].map(k=>[k,pct(group.map(r=>Number(r.reason===k)))]))}
}
writeFileSync(dir+'/summary.json',JSON.stringify(summary,null,2))
for(const [k,v] of Object.entries(summary))console.log(k,v.bySeat.map(p=>p.win),Object.values(v.byBot).map(p=>p.win),v.deltaGapCI,v.deltaCautiousCI,v.meanTurns)

