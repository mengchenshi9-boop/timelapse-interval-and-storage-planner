const limits=new Map()
export async function receive(req,env,contact){
 const fail=(status,error,headers={})=>Response.json({ok:false,stored:false,error},{status,headers})
 if(req.method!=='POST')return fail(405,'method_not_allowed',{Allow:'POST'})
 const now=Date.now(),ip=(!contact&&req.headers.get('x-shipsite-qa-visit'))||req.headers.get('CF-Connecting-IP')||'local'
 const key=contact+':'+ip
 for(const [k,v] of limits)if(v.end<=now)limits.delete(k)
 const window=limits.get(key)||{count:0,end:now+60000};limits.set(key,window)
 if(++window.count>(contact?3:120))return fail(429,'rate_limited',{'Retry-After':String(Math.ceil((window.end-now)/1000))})
 if(contact && req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'unsupported_media_type')
 if(Number(req.headers.get('content-length'))>32768)return fail(413,'payload_too_large')
 let b;try{
  const data=await req.arrayBuffer()
  if(data.byteLength>32768)return fail(413,'payload_too_large')
  b=JSON.parse(new TextDecoder().decode(data))
 }catch{return fail(400,'invalid_input')}
 const time=new Date().toISOString(),id=crypto.randomUUID()
 try{
 let result
 if(contact){
 if(!b||Object.keys(b).some(k=>!['name','email','message'].includes(k))||/[\r\n]/.test(b.email))return fail(400,'invalid_input')
 const name=b.name===undefined?'':b.name
 if(typeof name!=='string'||name.length>120||/[\r\n]/.test(name))return fail(400,'invalid_input')
 const email=typeof b?.email==='string'?b.email.trim():'',message=typeof b?.message==='string'?b.message.trim():''
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return fail(400,'invalid_input')
 if(!message||message.length>5000)return fail(400,'invalid_input')
 const messageId='msg_'+crypto.randomUUID().replaceAll('-','').slice(-16)
 const payload=JSON.stringify({name:name.trim(),email,message})
 result=await env.DB.prepare('INSERT INTO shipsite_contact_messages (id,path,payload,created_at) VALUES (?,?,?,?)').bind(messageId,'/contact/',payload,time).run()
 }else{
 if(!/^(page_view|task_start|task_complete|task_error|cta_click|download|export|contact_submit)$/.test(b?.name))return fail(400,'invalid_event')
 const props=Object.fromEntries(Object.entries(b.props||{}).filter(([k,v])=>/^(site_version_id|probe|retry|operation|capability|tool|reason|error|duration_ms|format|moment|offer|variant|experiment|product|source|funnel|where|plan|tool_id)$/.test(k)&&['string','boolean','number'].includes(typeof v)&&String(v).length<160))
 result=await env.DB.prepare('INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)').bind('evt_'+id,b.name,String(b.path||'/').split(/[?#]/)[0].slice(0,200),JSON.stringify(props),time,'').run()
 }
 if(!result.success||result.meta.changes!==1)throw Error('Write not confirmed')
 return Response.json({ok:true,stored:true})
 }catch{return fail(503,contact?'contact_unavailable':'events_unavailable')}
}
