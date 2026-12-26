const limits=new Map()
export async function receive(req,env,contact){
 const fail=(status,error,headers={})=>Response.json({error},{status,headers})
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
 if(contact){
if(!b||Object.keys(b).some(k=>!['name','email','message'].includes(k))||/[\r\n]/.test(b.email))return fail(400,'invalid_input')
const name=typeof b?.name==='string'?b.name.trim().slice(0,120):'',email=typeof b?.email==='string'?b.email.trim():'',message=typeof b?.message==='string'?b.message.trim():''
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return fail(400,'invalid_input')
if(!message||message.length>5000)return fail(400,'invalid_input')
await env.DB.prepare('CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT NOT NULL, created_at TEXT NOT NULL)').run()
const hex=[...crypto.getRandomValues(new Uint8Array(8))].map(v=>v.toString(16).padStart(2,'0')).join('')
const ref=req.headers.get('referer'),path=ref&&URL.canParse(ref)?new URL(ref).pathname:'/contact/'
const result=await env.DB.prepare('INSERT INTO shipsite_contact_messages (id,path,payload,created_at) VALUES (?,?,?,?)').bind('msg_'+hex,path,JSON.stringify({name,email,message}),time).run()
if(result.meta.changes!==1)throw Error()
 }else{
 if(!/^(page_view|task_start|task_complete|task_error|cta_click|download|export|contact_submit)$/.test(b?.name))return fail(400,'invalid_event')
 const props=Object.fromEntries(Object.entries(b.props||{}).filter(([k,v])=>/^(site_version_id|probe|retry|operation|capability|tool|reason|error|duration_ms|format|moment|offer|variant|experiment|product|source|funnel|where|plan|tool_id)$/.test(k)&&['string','boolean','number'].includes(typeof v)&&String(v).length<160))
 await env.DB.prepare('INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)').bind('evt_'+id,b.name,String(b.path||'/').split(/[?#]/)[0].slice(0,200),JSON.stringify(props),time,'').run()
 }
 return Response.json({ok:true})
 }catch{return fail(503,contact?'contact_unavailable':'events_unavailable')}
}
