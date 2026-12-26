import { chromium } from 'playwright'
import {mkdirSync,appendFileSync} from 'node:fs'
const dir=process.argv[2]||'logs/'+Date.now()
mkdirSync(dir,{recursive:true})
const log=(...s)=>appendFileSync(dir+'/play.log',s.join(' ')+'\n')
import {createServer} from 'vite'
const server=await createServer({server:{host:'127.0.0.1',port:0,open:false}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']}).catch(async e=>{await server.close();throw e})
const p=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[]
p.on('pageerror',e=>{errors.push(e);log('ERROR',e)})
p.on('console',m=>{if(m.type()==='error')log('console',m.text())})
await p.addInitScript(()=>{
 const Base=window.AudioContext
 window.qaAudio=[]
 window.qaStarts=0
 for(const type of [OscillatorNode,AudioBufferSourceNode]){
  const start=type.prototype.start
  type.prototype.start=function(...args){window.qaStarts++;return start.apply(this,args)}
 }
 window.AudioContext=class extends Base{
 constructor(...args){super(...args);window.qaAudio.push(this)}
 }
})
const wait=t=>p.waitForTimeout(t)
const shot=async name=>{
 log(name,await p.locator('body').innerText(),await p.evaluate(()=>qaAudio.map(a=>a.state)+' sources='+qaStarts))
 await p.screenshot({path:dir+'/'+name+'.jpg',quality:88,timeout:12000})
}
const button=name=>p.getByRole('button',{name}).first()
const click=async(name,timeout=12000)=>{await button(name).click({timeout});log('clicked',name)}
try{
 await p.goto(server.resolvedUrls.local[0])
 await p.getByPlaceholder('Khách').fill('QA Việt')
 await shot('01-home')
 await click(/Hướng dẫn chơi/)
 await shot('02-guide')
 await p.keyboard.press('Escape')
 const sound=button(/^Âm thanh$/)
 const initial=await sound.getAttribute('aria-pressed')
 await sound.click()
 if(await sound.getAttribute('aria-pressed')===initial)throw Error('Audio toggle failed')
 await sound.click()
 await click(/Chơi với máy/)
 await wait(600)
 await shot('03-lobby')
 await click(/Bắt đầu/)
 await wait(900)
 await shot('04-start')
 await button(/Đổ xúc xắc/i).waitFor({timeout:90000})
 await shot('05-board')
 await click(/Đổ xúc xắc/i)
 await wait(500)
 await shot('06-dice')
 await wait(1800)
 await shot('07-move')
 const action=/Mua ngay|Kết thúc lượt|Mua lại|Đổ xúc xắc|Bỏ qua/i
 await button(action).waitFor({timeout:45000})
 await shot('08-decision')
 if(await button(/Mua ngay/i).isVisible())await click(/Mua ngay/i)
 await wait(900)
 await shot('09-result')
 if(await button(/Kết thúc lượt/i).isVisible())await click(/Kết thúc lượt/i)
 await p.setViewportSize({width:390,height:844})
 await wait(1200)
 await shot('10-mobile')
 await p.reload()
 await p.getByText('QA Việt',{exact:true}).first().waitFor({timeout:30000})
 await wait(3500)
 await shot('11-resume')
 if(errors.length||!(await p.locator('canvas').count()))throw Error('Check game after reload')
 log('PASS')
}catch(e){await shot('failure');throw e}finally{await browser.close();await server.close()}

