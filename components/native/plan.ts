export const sample=['20','24','2','25','1','15','target','h']
// Shared decimal scale keeps boundary shots exact, including 2.1 / 0.3.
export function calculate(values:string[]){
 const fixed=values[6]==='fixed'
 const active=fixed?[1,2,3,5]:[0,1,2,3,4]
 const bad=active.find(i=>!/^\d*\.?\d+$/.test(values[i])||!(+values[i]>0)||+values[i]>1e9||values[i].length>100)
 if(bad!==undefined)return {bad} as const
 const digits=Math.max(...active.map(i=>values[i].split('.')[1]?.length??0))
 const scale=BigInt('1'+'0'.repeat(digits)), one=BigInt(1), two=BigInt(2)
 const [clip,fps,duration,size,step,interval]=values.slice(0,6).map((s,i)=>{
  if(!active.includes(i))return one
  const [whole,frac='']=s.split('.')
  return BigInt(whole+frac.padEnd(digits,'0'))
 })
 const decimal=(n:bigint,places=digits)=>{
  const s=n.toString().padStart(places+1,'0')
  return places?Number(s.slice(0,-places)+'.'+s.slice(-places)):Number(s)
 }
 const windowTicks=duration*BigInt(values[7]==='s'?1:3600)
 const targetCount=(clip*fps-one)/(scale*scale)+one
 if(!fixed&&!Number.isSafeInteger(Number(targetCount)))return {bad:0,range:true} as const
 const divisor=targetCount*step
 const steps=(two*windowTicks+divisor)/(two*divisor)
 const ticks=fixed?interval:step*(steps||one)
 const count=(windowTicks-one)/ticks+one
 const frames=Number(count)
 if(!Number.isSafeInteger(frames))return {bad:2,range:true} as const
 const span=decimal(windowTicks),target=fixed?null:Number(targetCount)
 const storage=decimal(size*count,digits+3)
 const card=[4,8,16,32,64,128,256,512,1024,2048].find(x=>BigInt(x*1000)*scale>size*count)
 return {frames,gaps:frames-1,span,target,ideal:target?span/target:null,camera:decimal(ticks),storage,mb:decimal(size*count),card,time:decimal(ticks*(count-one)),playback:frames/decimal(fps)}
}
