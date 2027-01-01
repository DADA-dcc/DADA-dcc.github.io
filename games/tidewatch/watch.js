import {at,open,water,clamp,homes} from './land.js'
export const names=['晴空','平流雾','阵雨','暴潮']
export const weatherAt=t=>[0,1,0,2,0,3,1,0][Math.floor(t/150)%8]
export const hourAt=t=>(17+t/180)%24
export const chapter=[
 ['book','雁青的航海簿','我叫沈雁青，开了二十年接驳船。七年前，父亲把白岬的钥匙交给妹妹小禾，我只分到一只旧罗盘。今天我才明白，海雾里得有人在两头守着。'],
 ['harbor','港口 · 打结的绳子','系船柱上有十四个结。雁青每送一个人上船，就打一个。第十五个绳结系在岸上那条红船里。'],
 ['note','小禾 · 离塔前夜','这件雨衣是姐姐的。她说黄色从海上看得最清楚。今晚把它晾在电台外，回来的人就知道该往哪走。'],
 ['pines','北屿来电 · 87.3 MHz','「白岬，这里是雁青。十四位乘客已到。小禾坚持留下来收潮尺，我把红船留给她了。要是遇到她，告诉她，家里的梨熟了。」'],
 ['plaque','铜牌背面 · 1968','旧塔靠煤油发光。第一任守灯人每晚在石阶上刻下潮高，刻满整整一面墙。后来才有了这三台仪器。'],
 ['shore','洞里的灯','纸带的最后几行写着「潮落，零点确认，已把副机交给下一班」。落款是沈禾。石缝里的油布包还干着。'],
 ['power','配电柜里的便条','「给新来的巡潮员，别忘了把手套放在炉子上烘。北方海面上那些灯，都是在等你的人。」'],
 ['lens','白岬，收到','「我是小禾。红船没漏水，姐姐接住我了。我们明天送梨过来。今后换你守灯，就算晴天也记得给海上报个平安。」'],
 ['north','回港的日子','接驳名册上第十五笔用了两种笔迹。沈禾写了名字，沈雁青在后面补了一颗很小的梨。']
]
export const sites=[
 {id:'archive',name:'查看墙上旧航线',x:15,z:126,story:'第一代航线图上，港口到外海只有一条细线。小禾后来补画了松林的避风路。'},
 {id:'cedar',name:'检查林中风铃',x:-101,z:-21,story:'雁青用退役的浮标做了三枚风铃。雾里顺着声音走，就能找到木屋。'},
 {id:'rubbing',name:'拓印旧潮刻',x:154,z:11,story:'洞底的刻线比现在的潮尺高一掌。暴潮曾把贝壳留在这里。'},
 {id:'cliff',name:'启用观景台测距镜',x:-64,z:-91,story:'鸥鸣崖。第一任守塔人在这里为女儿画下北屿的轮廓。'},
 {id:'barometer',name:'校正风压表',x:64,z:-86,story:'观测员许林留下的仪表重新转动。气压下降时，记得给渔港留一盏引航灯。'},
 {id:'beacon',name:'升起北屿信号旗',x:6,z:-205,story:'两面旗子同时升起，海峡两端都能看见。小禾留了一篮新梨。'},
 {id:'break',name:'检查旧断桥',x:-8,z:-165,story:'暴潮扯走了西侧旧桥。东侧新桥有导灯，沿原路就能返回。'}
]
export const lookouts=[
 ['港外归帆',-24,9,205,1,4,132],['松林晨光',-80,15,22,-88,10.2,6],
 ['灯塔晚照',43,40,-54,0,34,-110],['潮间带',129,4,10,150,2,4],
 ['北屿夜航',-10,48,-120,65,2,-270],['鸥鸣崖',-64,31,-95,-105,0,-215]
]
export function prepare(s){
 const d=s.duty||{}
 s.duty={energy:clamp(Number.isFinite(d.energy)?d.energy:100,0,100),warm:clamp(Number.isFinite(d.warm)?d.warm:100,0,100),
  shift:Number.isSafeInteger(d.shift)&&d.shift>=0?d.shift:0,posted:!!d.posted,signal:!!d.signal,
  lamp:d.lamp==='gold'?'gold':'white',tracking:!!d.tracking,photos:Array.isArray(d.photos)?d.photos.filter(x=>typeof x==='string').slice(-36):[]}
 return s
}
export const rounds=[
 ['cedar','雁青','风铃响过三次，能替我检查林中的系绳吗？','西侧松林的风铃听得很清楚。'],
 ['barometer','许林','观测站的气压表要归零，下一班船等着预报。','北风在减弱。明天我去换一张新纸带。'],
 ['cliff','小禾','鸥鸣崖的雏鸟出巢了，请从观景台确认航道。','看见了，白点一路往北，船从东侧绕过去。'],
 ['archive','雁青','请抄一份港口屋里的旧航线，老船长想念它。','罗盘上的划痕还在。我记得那天的风。'],
 ['rubbing','许林','趁低潮去洞里的侧廊拓一张旧潮刻。','六十年前的潮线也能读了，谢谢。'],
 ['beacon','小禾','今天轮到北屿换旗。来吃梨吧。','港口的孩子说，海面上多了一朵花。'],
 ['break','雁青','西边断桥还有浮木吗？去桥头看一眼就好。','桥头安全。谢谢你一直在这里。']
]
export const round=s=>rounds[s.duty.shift%rounds.length]
export function target(s){
 const d=s.duty
 if(!d.tracking)return null
 if(!s.flags.complete)return null
 if(!s.flags.north)return at('north')
 if(d.posted)return at('stair')
 if(round(s)[0]==='rubbing'&&!open(s.time))return at('wait')
 return at(round(s)[0])
}
export function record(s,id){
 const site=sites.find(p=>p.id===id)
 if(!site)return
 if(id==='rubbing'&&!open(s.time))return '潮水封住了侧廊。'
 if(!s.flags[id]){s.flags[id]=true;s.log.push([site.name,site.story])}
 if(s.flags.complete&&s.flags.north&&round(s)[0]===id&&!s.duty.posted){
   s.duty.posted=true
   return '巡查完毕。回灯室打开发报台，把读数发给'+round(s)[1]+'。'
 }
 return site.story
}
export function sendReport(s){
 if(!s.flags.complete||s.stair<1||!s.duty.posted)return
 const d=s.duty,[,person,,reply]=round(s)
 d.posted=false;d.shift++;d.signal=true
 s.log.push(['第 '+d.shift+' 班 · '+person,reply])
 if(s.log.length>140){const i=s.log.findIndex(e=>Array.isArray(e)&&String(e[0]).startsWith('第 '));if(i>=0)s.log.splice(i,1)}
 return reply
}
export function needs(s,dt,weather,distance,fast){
 const d=s.duty
 const shelter=s.stair>0||homes.some(([x,z])=>Math.abs(s.x-x)<5.9&&Math.abs(s.z-z)<4.9)||Math.hypot(s.x+66,s.z-88)<6||s.x>145&&Math.abs(s.z-5)<7
 d.energy=clamp(d.energy+(fast&&distance>.01?-distance*.48:dt*(distance>.01?2:8)),0,100)
 d.warm=clamp(d.warm+dt*(shelter?9:weather>=2?-.72:hourAt(s.age)<6||hourAt(s.age)>=19?-.22:1.2),0,100)
 return shelter
}
export function forecast(s){
 let next=1
 while(next<261&&open(s.time+next)===open(s.time))next++
 return names[weatherAt(s.age)]+' · '+Math.ceil(150-s.age%150)+' 秒后转'+names[weatherAt(s.age+150)]+'　/　水位 '+water(s.time).toFixed(2)+' m · 约 '+next+' 秒后东礁'+(open(s.time)?'关闭':'开放')
}
export function advance(s,seconds){
 if(seconds<=0)return
 s.time+=seconds;s.age+=seconds
}
export function nextHour(s,h){return ((h-hourAt(s.age)+24)%24||24)*180}
export function snapLog(s,region,h,weather){
 const key=region+' · '+(h<5||h>=19?'夜色':h<8?'晨曦':h<16?'白昼':'晚霞')+' · '+names[weather]
 if(!s.duty.photos.includes(key)){s.duty.photos.push(key);s.duty.photos=s.duty.photos.slice(-36)}
}
