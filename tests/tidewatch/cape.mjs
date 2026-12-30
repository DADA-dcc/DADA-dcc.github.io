import assert from 'node:assert/strict'
import {startState,restore,at,items,open,task} from '../../games/tidewatch/land.js'
import {sites,prepare,round,record,sendReport,target,needs,snapLog,nextHour,hourAt,advance,weatherAt,forecast} from '../../games/tidewatch/watch.js'
items.push(...sites)
const old=prepare(restore({version:1,found:['pines','harbor','shore'],complete:true}))
assert(old.flags.complete)
assert.equal(old.duty.shift,0)
const s=prepare(startState())
assert.equal(sendReport(s),undefined)
s.duty.tracking=true
s.flags.complete=true
assert.equal(target(s).id,'north')
s.flags.north=true
for(let n=0;n<14;n++){
 const [id,,request,reply]=round(s)
 assert(request)
 if(id==='rubbing'){
  s.time=0
  assert.equal(target(s).id,'wait')
  record(s,id)
  assert(!s.duty.posted)
  task(s,'wait')
  assert(open(s.time))
 }
 assert.equal(target(s),at(id))
 record(s,id)
 assert.equal(target(s).id,'stair')
 assert.equal(sendReport(s),undefined)
 s.stair=1
 assert.equal(sendReport(s),reply)
 assert.equal(sendReport(s),undefined)
 s.stair=0
 assert.equal(prepare(restore(JSON.parse(JSON.stringify(s)))).duty.shift,n+1)
}
s.x=50;s.z=32
needs(s,120,3,180,true)
assert(s.duty.warm<25&&s.duty.energy<20)
s.x=12;s.z=124
assert(needs(s,12,2,0,false))
assert.equal(s.duty.warm,100)
assert.equal(s.duty.energy,100)
const before=s.time,dt=nextHour(s,6.2)
advance(s,dt)
assert(Math.abs(hourAt(s.age)-6.2)<1e-7)
assert.equal(s.time,before+dt)
assert(forecast(s).includes('东礁'))
assert.equal(weatherAt(750),3)
for(let i=0;i<40;i++)snapLog(s,String(i),20,3)
snapLog(s,'39',20,3)
assert.equal(s.duty.photos.length,36)
console.log('14 reports, tide access, old saves, shelter, forecast and album passed')
