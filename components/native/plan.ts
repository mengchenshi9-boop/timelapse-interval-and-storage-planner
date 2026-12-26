export const sample=['20','24','2','25','1']
export function calculate(values:string[]){
 const bad=values.findIndex(s=>!/^\d*\.?\d+$/.test(s)||!(+s>0)||+s>1e9)
 if(bad>=0)return {bad} as const
 const [clip,fps,hours,size,step]=values.map(Number)
 const frames=Math.ceil(Number((clip*fps).toPrecision(15)))
 if(frames<2||!Number.isSafeInteger(frames))return {bad:0,frames} as const
 const gaps=frames-1, span=Number((hours*3600).toPrecision(15)), ideal=span/gaps
 const camera=Number((Math.max(1,Math.round(ideal/step))*step).toPrecision(15))
 const storage=Number((size*frames/1000).toPrecision(15))
 const card=[4,8,16,32,64,128,256,512,1024,2048].find(x=>x>storage)
 return {frames,gaps,span,ideal,camera,storage,card,time:Number((camera*gaps).toPrecision(15))}
}
