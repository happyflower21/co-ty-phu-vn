import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2]
const rows=JSON.parse(readFileSync(dir+'/games.json'))
assert.equal(rows.length,10080)
const base=rows.filter(r=>r.case==='A')
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length
const round=n=>+n.toFixed(3)
const interval=a=>{
 const m=avg(a),d=1.96*Math.sqrt(avg(a.map(x=>(x-m)**2))/(a.length-1))
 return [m,m-d,m+d].map(x=>round(100*x))
}
const summary={}
const gap=r=>r.stats[0].win-r.stats[3].win
const bankrupt=r=>+(r.reason==='BANKRUPTCY')
const out=r=>avg(r.stats.map(p=>p.out))
for(const k of 'ABCD'){
 const a=rows.filter(r=>r.case===k)
 assert.equal(a.length,2520)
 const orders=new Map()
 a.forEach((r,i)=>{
  assert.equal(r.seed,30001+i)
  assert.deepEqual(r.stats.map(p=>p.bot),base[i].stats.map(p=>p.bot))
  assert.equal(r.stats.length,4)
  assert.equal(r.stats.filter(p=>p.win===1).length,1)
  assert(r.stats.every((p,j)=>p.seat===j+1&&p.cash>=0&&Number.isFinite(p.assets)))
  const order=r.stats.map(p=>p.bot).join('/')
  orders.set(order,1+(orders.get(order)||0))
 })
 assert(orders.size===36&&[...orders.values()].every(n=>n===70))
 const delta=f=>interval(a.map((r,i)=>f(r)-f(base[i])))
 const seats=[0,1,2,3].map(j=>{
  const p=a.map(r=>r.stats[j])
  return {wins:p.filter(x=>x.win).length,winCI:interval(p.map(x=>x.win)),outPct:round(100*avg(p.map(x=>x.out))),buy:round(avg(p.map(x=>x.bought))),rentK:round(avg(p.map(x=>x.rent))),rolls:round(avg(p.map(x=>x.rolls)))}
 })
 const rates=seats.map(p=>p.winCI[0])
 const spread=round((Math.max(...seats.map(p=>p.wins))-Math.min(...seats.map(p=>p.wins)))*100/a.length)
 const step={A:0,B:20,C:30,D:40}[k]
 summary[k]={cashK:[-3,-1,1,3].map(v=>2000+step*v),seats,spread,maxDeviation:round(Math.max(...rates.map(v=>Math.abs(v-25)))),gapCI:interval(a.map(gap)),deltaGap:delta(gap),bankruptcyEnd:interval(a.map(bankrupt)),deltaBankruptcy:delta(bankrupt),playerOut:interval(a.map(out)),deltaOut:delta(out),timeoutPct:round(100*avg(a.map(r=>+(r.reason==='TIME_UP')))),avgTurns:round(avg(a.map(r=>r.turn)))}
 console.log(k,rates,spread,summary[k].gapCI,summary[k].bankruptcyEnd,summary[k].playerOut,summary[k].timeoutPct)
}
writeFileSync(dir+'/summary.json',JSON.stringify(summary,null,2))
