// The site's Worker backend: the contact form (POST /api/_site/contact) and
// the measurement kit's event record (POST /api/_site/events). Money and
// payment events are NOT accepted here: the Worker's own code writes them
// through the shared event-time writer (lib/shipsite-event-writer.mjs) with
// evs_ ids, and a page submitting any of those names is refused with 400
// while nothing is stored.
//
// Events route contract (owner-accounts.md, "Events"):
// - Storage is the site's own D1 binding (DB, table shipsite_events) and
//   nothing else. Without that binding the route answers 503
//   events_unavailable — a genuine failure, never a borrowed billing, order
//   or preview database, and never an ok that hid a dropped event.
// - Build attribution is first-party: stamped from the deployment's own
//   validated bindings (env.SHIPSITE_EVENT_VERSION, else its 40-hex commit,
//   via the shared writer's trustedEventMarkers) and omitted when neither is
//   bound. Browser-supplied site_version_id / site_commit_sha claims are
//   dropped before storage — a request could claim any build, so it labels
//   nothing. Nothing is inferred from time, branch or traffic.
// - x-shipsite-probe / x-shipsite-qa-visit headers and a props.probe claim
//   mark the row props.probe=1 (the kit marks automated browsers itself).
//   Preview keeps synthetic (probe) measurement only; every other preview
//   event is refused.
// - Only the exact configured origin (NEXT_PUBLIC_SITE_URL's host) is
//   accepted — no wildcard or look-alike host.
// - The visit id exists only in the site's "session" mode after consent
//   (lib/site-config.json runtimePrivacy). In aggregate mode this site
//   stores none, and the attempt id and checkout reference are dropped with
//   it. Props are re-validated against a fixed allowlist: raw URLs, query
//   strings, invalid campaign values and visitor identifiers never reach a
//   row. ids are evt_ plus 16 lowercase hex characters; history is never
//   rewritten.
import siteConfig from "../lib/site-config.json" with { type: "json" };
import { trustedEventMarkers, isServerOnlyEventName } from "../lib/shipsite-event-writer.mjs";

const limits=new Map()
const HEX16=/^[0-9a-f]{16}$/
const EVENT_NAME=/^[a-z][a-z0-9_]{1,39}$/
const TAG=/^[a-z0-9][a-z0-9_.-]{0,39}$/i
const CODE=/^[a-z0-9_]{1,40}$/
const UTM=/^[a-z0-9][a-z0-9._-]{0,79}$/
const PLACEMENT=/^bl_[0-9a-f]{8}-[0-9a-f]{3}$/
const HOSTNAME=/^[a-z0-9][a-z0-9.-]{0,98}[a-z0-9]$/
const VARIANT=/^[a-z0-9][a-z0-9,_.:-]{0,79}$/i
const MOMENT=/^(?:wait|limit|result|export|return|page)$/
const ROUTE_PATH=/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%\/]{0,199}$/
// The visit id exists only in the site's "session" mode after consent. The
// site's own configuration decides — never the request, which can claim
// anything.
const sessionMode=siteConfig?.runtimePrivacy?.analytics==="session"&&siteConfig?.runtimePrivacy?.requiresConsent===true
const shortNumber=(value)=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<1e12?Math.round(value*1000)/1000:undefined
const tag=(value)=>typeof value==="string"&&TAG.test(value)?value:undefined
const code=(value)=>typeof value==="string"&&CODE.test(value)?value:undefined
const utm=(value)=>typeof value==="string"&&UTM.test(value)?value:undefined
const hex16=(value)=>typeof value==="string"&&HEX16.test(value)?value:undefined
// The props a page may contribute, each re-validated. Unknown keys —
// identifiers, raw URLs, anything unlisted — never reach storage, and a
// build-marker claim is dropped here before the deployment's own marker is
// stamped.
const PAGE_PROPS={
 probe:value=>value===1||value===true||value==="1"?1:undefined,
 retry:value=>value===true?true:undefined,
 entrance:value=>value===true?true:undefined,
 returning:value=>value===true?true:undefined,
 referrer:value=>typeof value==="string"&&HOSTNAME.test(value)?value:undefined,
 utm_source:utm,utm_medium:utm,utm_campaign:utm,
 utm_content:value=>typeof value==="string"&&PLACEMENT.test(value)?value:undefined,
 attempt_id:hex16,
 ref:hex16,
 landing:value=>typeof value==="string"&&ROUTE_PATH.test(value)?value:undefined,
 reason:code,where:code,use:code,source:code,funnel:code,error:code,
 moment:value=>typeof value==="string"&&MOMENT.test(value)?value:undefined,
 next:value=>typeof value==="string"&&/^(?:play|download|adjust|retry|another|leave)$/.test(value)?value:undefined,
 lane:value=>value==="device"||value==="cloud"?value:undefined,
 outcome:value=>value==="ok"||value==="error"||value==="stopped"?value:undefined,
 fmt:value=>typeof value==="string"&&/^[a-z0-9]{1,8}(?:\+[a-z0-9]{1,8}){0,3}$/.test(value)?value:undefined,
 offer_id:tag,plan_id:tag,offer:tag,plan:tag,product:tag,operation:tag,capability:tag,tool:tag,tool_id:tag,
 variant:value=>typeof value==="string"&&VARIANT.test(value)?value:undefined,
 experiment:value=>typeof value==="string"&&VARIANT.test(value)?value:undefined,
 sample_code:value=>typeof value==="string"&&/^[0-9a-f]{12,24}$/.test(value)?value:undefined,
 duration_ms:shortNumber,ms:shortNumber,dur_s:shortNumber,kbps:shortNumber,
}
function pageProps(raw){
 const props={}
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return props
 for(const [key,value] of Object.entries(raw)){
  if(key==="__proto__"||key==="site_version_id"||key==="site_commit_sha")continue
  const validate=PAGE_PROPS[key]
  if(!validate)continue
  const clean=validate(value)
  if(clean!==undefined)props[key]=clean
 }
 return props
}
// Only the exact configured origin may post events — no wildcard or
// look-alike host. One variable names each deployment's own origin, so the
// same exact match covers production and preview.
function configuredHost(env){
 try{return new URL(String(env?.NEXT_PUBLIC_SITE_URL||"")).hostname.toLowerCase()}catch{return ""}
}
function hostAllowed(env,requestUrl){
 try{
  const configured=configuredHost(env)
  return configured!==""&&new URL(requestUrl).hostname.toLowerCase()===configured
 }catch{return false}
}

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
 const time=new Date().toISOString()
 try{
 if(contact){
 if(!b||Object.keys(b).some(k=>!['email','message'].includes(k))||/[\r\n]/.test(b.email))return fail(400,'invalid_input')
 const email=typeof b?.email==='string'?b.email.trim():'',message=typeof b?.message==='string'?b.message.trim():''
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return fail(400,'invalid_input')
 if(!message||message.length>5000)return fail(400,'invalid_input')
 const result=await env.DB.prepare('INSERT INTO shipsite_contact_messages (id,email,message,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),email,message,time).run()
 if(result.meta.changes!==1)throw Error()
 }else{
 if(!hostAllowed(env,req.url))return fail(400,'invalid_origin')
 // One store: the site's own D1 binding. Missing storage is a failed write —
 // never another database and never an acknowledged success.
 if(!env?.DB)return fail(503,'events_unavailable')
 const name=typeof b?.name==='string'?b.name:''
 // Money events exist only as the Worker's own evs_ rows. A page can submit
 // any name with any props, so these are refused before anything is stored.
 if(isServerOnlyEventName(name)||!EVENT_NAME.test(name))return fail(400,'invalid_event')
 const clean=pageProps(b?.props)
 const probe=clean.probe===1||Boolean(req.headers.get('x-shipsite-probe')||req.headers.get('x-shipsite-qa-visit'))
 // Previews measure Shipsite's synthetic traffic only.
 if(env.SHIPSITE_ENVIRONMENT==='preview'&&!probe)return fail(400,'preview_synthetic_only')
 const sid=sessionMode&&typeof b?.sid==='string'&&HEX16.test(b.sid)?b.sid:''
 if(!sid){delete clean.attempt_id;delete clean.ref;delete clean.landing}
 // Build attribution: the deployment's validated bindings, version before
 // commit, omitted when neither is bound — never a browser claim.
 const stored={}
 const markers=trustedEventMarkers(env)
 if(markers.site_version_id)stored.site_version_id=markers.site_version_id
 else if(markers.site_commit_sha)stored.site_commit_sha=markers.site_commit_sha
 if(probe)stored.probe=1
 for(const [k,v] of Object.entries(clean))if(!(k in stored))stored[k]=v
 let path=typeof b?.path==='string'?b.path.split(/[?#]/)[0]:''
 if(!ROUTE_PATH.test(path))path='/'
 const id='evt_'+Array.from(crypto.getRandomValues(new Uint8Array(8)),(byte)=>byte.toString(16).padStart(2,'0')).join('')
 await env.DB.prepare('INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)').bind(id,name,path,JSON.stringify(stored),time,sid).run()
 }
 return Response.json({ok:true})
 }catch{return fail(503,contact?'contact_unavailable':'events_unavailable')}
}
