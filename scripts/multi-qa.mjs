import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,appendFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=(process.argv[2]||'logs/net-'+Date.now())+'/multiplayer'
mkdirSync(dir,{recursive:true})
const log=s=>{console.log(s);appendFileSync(dir+'/session.log',s+'\n')}
const peers=new Map(),pages=[],errors=[]
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
let server
try{
 // Observe accepted sync messages only in this dev server. No identities or secrets in logs.
 const observer={name:'qa-sync-observer',enforce:'pre',transform(code,id){
  if(!id.endsWith('/network/multiplayerGame.ts'))return
  const marker='this.seals = sync.seals'
  assert(code.includes(marker),'Sync observer needs updating')
  return code.replace(marker,marker+`
    if(state.phase!=='LOBBY'){
      const snapshot={rev,turn:state.turn,phase:state.phase,dice:state.dice,
        cash:state.players.map(p=>p.cash),positions:state.players.map(p=>p.position),
        properties:state.properties}
      const qa=window.__qa??={rolls:[]}
      qa.me=you
      qa.live=snapshot
      if(action?.type==='ROLL_DICE')qa.rolls.push({...snapshot,mine:action.playerId===you})
    }`)
 }}
 server=await createServer({plugins:[observer],server:{host:'127.0.0.1',port:0,open:false}})
 await server.listen()
 for(const name of ['QA Host','QA Guest']){
  const ctx=await browser.newContext({viewport:{width:1140,height:760},reducedMotion:'reduce'})
  // Replace only signalling. Browser peers negotiate their own RTCDataChannel.
  await ctx.routeWebSocket(/^wss:\/\/0\.peerjs\.com/,ws=>{
   const id=new URL(ws.url()).searchParams.get('id')
   if(peers.has(id)){ws.send(JSON.stringify({type:'ID-TAKEN'}));return}
   peers.set(id,ws)
   ws.onClose(()=>{if(peers.get(id)===ws)peers.delete(id)})
   ws.onMessage(raw=>{
    const msg=JSON.parse(raw.toString())
    if(msg.dst)peers.get(msg.dst)?.send(JSON.stringify({...msg,src:id}))
   })
   ws.send(JSON.stringify({type:'OPEN'}))
  })
  await ctx.addInitScript(()=>{
   const RTC=window.RTCPeerConnection
   window.connections=[]
   window.RTCPeerConnection=class extends RTC{
    constructor(opts){super({...opts,iceServers:[]});window.connections.push(this)}
   }
  })
  const p=await ctx.newPage()
  pages.push(p)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')log(m.text().slice(0,140))})
  p.setDefaultTimeout(30000)
  await p.goto(server.resolvedUrls.local[0])
  await p.getByPlaceholder('Khách').fill(name)
 }
 const [h,g]=pages
 const click=(p,name)=>p.getByRole('button',{name}).first().click()
 const both=fn=>Promise.all(pages.map(fn))
 const capture=async label=>{await both((p,i)=>p.screenshot({path:dir+'/'+label+'-'+i+'.jpg',quality:80}));log(label)}
 const text=(p,t)=>p.getByText(t,{exact:true}).first().waitFor()
 await click(h,/Tạo phòng mới/)
 const code=await h.locator('p.plate span').last().innerText()
 assert.match(code,/^[A-Z]{4}$/)
 await click(g,/Vào phòng/)
 await g.getByPlaceholder('4 chữ cái').fill(code)
 await click(g,/^Vào$/)
 await text(h,'QA Guest')
 await click(g,/^Sẵn sàng$/)
 await text(h,'Sẵn sàng')
 await capture('01-ready')
 await click(h,/Bắt đầu/)
 await h.getByRole('button',{name:/Đổ xúc xắc/i}).first().waitFor({timeout:90000})
 await both(p=>p.locator('canvas').first().waitFor())
 await capture('02-start')
 const connected=async()=>both(async p=>{await p.waitForFunction(()=>connections.some(c=>c.connectionState==='connected'&&c.sctp?.state==='connected'))})
 await connected()
 const timers=()=>both(p=>p.getByRole('timer').first().innerText())
 const times=await timers()
 const seconds=t=>t.split(':').reduce((v,n)=>60*v+Number(n),0)
 assert(Math.abs(seconds(times[0])-seconds(times[1]))<=2)
 log('RTC connected, clocks '+times.join(' / '))
 const identities=await both(p=>p.evaluate(()=>window.__qa.me))
 assert.notEqual(...identities)
 await click(h,/Đổ xúc xắc/i)
 await both(p=>p.waitForFunction(()=>window.__qa.rolls.length>0))
 await capture('03-roll')
 const deadline=Date.now()+110000
 const guestRoll=g.getByRole('button',{name:/Đổ xúc xắc/i}).first()
 while(!await guestRoll.isVisible()){
  assert(Date.now()<deadline,'Guest turn timed out')
  const move=h.getByRole('button',{name:/Mua ngay|Kết thúc lượt|Đổ xúc xắc|Bỏ qua/i}).first()
  if(await move.isVisible())await move.click({timeout:2000})
  await h.waitForTimeout(500)
 }
 await guestRoll.click()
 await both(p=>p.waitForFunction(()=>window.__qa.rolls.some(r=>r.mine)&&window.__qa.rolls.some(r=>!r.mine)))
 const rolls=await both(p=>p.evaluate(()=>window.__qa.rolls.map(({mine,...state})=>state)))
 assert.deepEqual(rolls[0],rolls[1])
 log('Matching host and guest rolls, cash, positions, deeds: '+rolls[0].map(r=>r.dice?.join('+')).join(', '))
 await capture('04-guest-roll')
 await g.reload()
 await connected()
 await text(g,'QA Host')
 await g.locator('canvas').first().waitFor()
 assert.equal(await g.evaluate(()=>window.__qa.me),identities[1])
 let snapshots
 for(let attempt=0;attempt<20;attempt++){
  snapshots=await both(p=>p.evaluate(()=>window.__qa.live))
  if(snapshots[0].rev===snapshots[1].rev)break
  await g.waitForTimeout(150)
 }
 assert.deepEqual(snapshots[0],snapshots[1])
 await capture('05-rejoin')
 assert.equal(errors.length,0,errors.join(','))
 log('PASS')
}catch(e){
 for(const [i,p] of pages.entries())log(i+' '+(await p.locator('body').innerText().catch(()=>'-')).slice(0,420))
 throw e
}finally{await browser.close();await server?.close()}
