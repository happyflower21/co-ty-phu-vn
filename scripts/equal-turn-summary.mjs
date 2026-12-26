import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const path=process.argv[2]??'logs/equal-30000'
const data=JSON.parse(readFileSync(path+'/games.json'))
const ix=[0,1,2,3],round=x=>+x.toFixed(3)
const avg=a=>a.reduce((t,v)=>t+v,0)/a.length
const pct=a=>round(100*avg(a))
const ci=a=>{
 const m=avg(a),delta=1.96*Math.sqrt(avg(a.map(x=>(x-m)**2))/(a.length-1))
 return [m,m-delta,m+delta].map(x=>round(100*x))
}
const margin=r=>Number(r.rank===0)-Number(r.rank===3)
function distribution(rows,key){
 const wins=ix.map(i=>rows.filter(r=>r[key]===i).length)
 const rates=wins.map(n=>round(n*100/rows.length))
 const span=round(Math.max(...rates)-Math.min(...rates))
 const maxDev=round(Math.max(...rates.map(x=>Math.abs(x-25))))
 return {wins,rates,span,maxDev}
}
const s={}
assert.equal(data.length,30000)
const sets=Object.fromEntries([...'ABCDEF'].map(k=>[k,data.filter(r=>r.arm===k)]))
for(const [arm,rows] of Object.entries(sets)){
 assert.equal(rows.length,5000)
 const counts=new Map()
 rows.forEach((r,i)=>{
  assert.equal(r.seed,50001+i)
  assert.equal(r.first[r.rank],r.winner)
  assert.equal(new Set(r.first).size,4)
  assert.deepEqual(r.styles,sets.A[i].styles)
  assert.deepEqual(r.first,'BF'.includes(arm)?sets.B[i].first:[0,1,2,3])
  assert(!r.out[r.winner])
  if('ABC F'.includes(arm))assert.equal(r.repeats,0)
  if(!'CF'.includes(arm))assert.equal(r.over,0)
  const k=r.styles.join('')
  counts.set(k,1+(counts.get(k)||0))
 })
 assert.equal(counts.size,36)
 assert([...counts.values()].every(n=>n===138||n===139))
 const causes={}
 for(const reason of ['TIME_UP','BANKRUPTCY','TRIPLE_MONOPOLY']){
  const group=rows.filter(r=>r.reason===reason)
  causes[reason]={n:group.length,pct:round(group.length/50),rank:distribution(group,'rank').rates}
 }
 const overtime=rows.filter(r=>r.over>0).map(r=>r.over).sort((a,b)=>a-b)
 const byRank=distribution(rows,'rank'),bySeat=distribution(rows,'winner')
 const upper=ix.flatMap(i=>ix.filter(j=>j!==i).map(j=>{
  const p=byRank.wins[i]/5000,q=byRank.wins[j]/5000
  return 100*(p-q+3.20*Math.sqrt((p+q-(p-q)**2)/4999))
 }))
 s[arm]={bySeat,byRank,rankSpreadUpper95:round(Math.max(...upper)),firstLastCI:ci(rows.map(margin)),pairedDeltaVsA:ci(rows.map((r,i)=>margin(r)-margin(sets.A[i]))),causes,
  outPct:pct(rows.map(r=>avg(r.out))),rollsByRank:ix.map(j=>round(avg(rows.map(r=>r.rolls[r.first[j]])))),
  backToBackPct:pct(rows.map(r=>+(r.repeats>0))),avgBackToBack:round(avg(rows.map(r=>r.repeats))),
  overtime:{n:overtime.length,meanSeconds:overtime.length?round(avg(overtime)):0,p95Seconds:overtime[Math.ceil(.95*overtime.length)-1]??0},
  meanTurns:round(avg(rows.map(r=>r.turns.reduce((t,v)=>t+v,0))))}
 console.log(arm,bySeat.rates,byRank.rates,byRank.span,s[arm].backToBackPct,s[arm].overtime)
}
writeFileSync(path+'/summary.json',JSON.stringify(s,null,2))
