'use client'
import {useState} from 'react'
import type {support} from '../../lib/ui-strings'
import {PrimaryAction} from '../Layout'
export function Message({t}:{t:typeof support}){
 const [state,set]=useState<''|'busy'|'error'|'done'|'wait'>(''),[ready,enable]=useState(false)
 const busy=state==='busy'
 return <form data-shipsite-contact data-status={state} onInput={e=>{const f=e.currentTarget;enable(f.checkValidity()&&!!f.message.value.trim());set('')}} onSubmit={async e=>{
 e.preventDefault();if(busy)return;const f=e.currentTarget;if(!ready){f.message.focus();return}
 set('busy');try{const r=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))})
 const receipt=r.ok?await r.json():null
 if(receipt?.ok===true&&receipt.stored===true){f.reset();enable(false);set('done')}else set(r.status===429?'wait':'error')
 }catch{set('error')}
 }}><label>{t.email}<input required type="email" name="email" maxLength={254} readOnly={busy}/></label><label>{t.message}<textarea required name="message" rows={6} maxLength={5000} readOnly={busy}/></label><p>{t.keep}</p><PrimaryAction type="submit" aria-disabled={!ready||busy}>{busy?t.busy:ready?t.send:t.empty}</PrimaryAction><p data-shipsite-status role="status" aria-live="polite">{state&&t[state]}</p></form>
}
