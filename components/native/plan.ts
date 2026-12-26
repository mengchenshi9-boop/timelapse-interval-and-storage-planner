export const sample=['20','24','2','25','1']
const one=BigInt(1), two=BigInt(2)
const ceil=(n:bigint,d:bigint)=>(n+d-one)/d

export function calculate(values:string[],fixed=false){
 const bad=values.findIndex(s=>s.length>64||!/^\d*\.?\d+$/.test(s)||!(+s>0)||+s>1e9)
 if(bad>=0)return {bad} as const
 // Use one decimal scale for all inputs so a shot exactly at T never slips in.
 const digits=Math.max(...values.map(s=>s.split('.')[1]?.length??0))
 const scale=BigInt('1'+'0'.repeat(digits))
 const [first,fps,duration,size,step]=values.map(s=>{
  const [whole,fraction='']=s.split('.')
  return BigInt(whole+fraction.padEnd(digits,'0'))
 })
 const seconds=duration*BigInt(fixed?1:3600)
 const goal=fixed?undefined:ceil(first*fps,scale*scale)
 if(goal&&!Number.isSafeInteger(Number(goal)))return {bad:0,range:true} as const
 let interval=first
 if(goal){
  const divisor=goal*step
  const multiple=(two*seconds+divisor)/(two*divisor)
  interval=(multiple||one)*step
 }
 const count=ceil(seconds,interval), frames=Number(count)
 if(!Number.isSafeInteger(frames))return {bad:2,range:true} as const
 const mb=size*count
 const card=[4,8,16,32,64,128,256,512,1024,2048].find(x=>BigInt(x*1000)*scale>mb)
 const decimal=(n:bigint)=>Number(`${n}e-${digits}`)
 const span=decimal(seconds), target=goal?Number(goal):undefined
 return {frames,gaps:frames-1,span,target,ideal:target?span/target:undefined,
  camera:decimal(interval),time:decimal(interval*(count-one)),card,
  playback:frames/Number(values[1]),mb:decimal(mb),storage:Number(`${mb}e-${digits+3}`)}
}
