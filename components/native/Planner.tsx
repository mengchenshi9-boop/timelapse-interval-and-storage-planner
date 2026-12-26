'use client'
import {useRef,useState} from 'react'
import {ToolFrame,PrimaryAction} from '../Layout'
import {calculate,sample} from './plan'
import type {plannerWords} from '../../lib/ui-strings'
import {track} from '../../lib/shipsite-events'
export function Planner({w}:{w:typeof plannerWords}){
 const [v,set]=useState(sample), [saved,save]=useState<string[]>(),[message,say]=useState('')
 const attempts=useRef(0),out=useRef<HTMLDivElement>(null)
 const p=calculate(v),invalid='bad' in p
 function change(next:string[]){
  const props={operation:'calculate',retry:attempts.current++>0}
  track('task_start',props); set(next);say('')
  const error='bad' in calculate(next)
  track(error?'task_error':'task_complete',error?{...props,reason:'invalid_input'}:props)
 }
 function field(i:number){const bad=invalid&&i===p.bad
 return <label key={i}>{w.fields[i]??w.step}<span className="number"><input inputMode="decimal" aria-invalid={bad} value={v[i]} onChange={e=>change(v.map((s,j)=>i===j?e.target.value:s))}/><span>{w.units[i]??w.seconds}</span></span>{bad&&<small>{p.frames!==undefined?w.two:w.positive}</small>}</label>}
 const rows=invalid?[]:[[w.photos,p.frames],[w.time,`${p.time} ${w.seconds}`],[w.storage,`${p.storage} ${w.gb}`],[w.card,p.card?`${p.card} ${w.gb}`:w.over]]
 return <><ToolFrame label={w.ideal}><div className="planner" data-capability="timelapse-planner" data-operation="formula" data-state={invalid?"invalid":"success"}>
 <div className="settings"><div className="pairs">{w.fields.map((_,i)=>field(i))}</div><details><summary>{w.options}</summary>{field(4)}</details>
 <PrimaryAction aria-disabled={invalid} onClick={async()=>{if(invalid){document.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus();return}try{await navigator.clipboard.writeText(w.fields.map((f,i)=>`${f}: ${v[i]} ${w.units[i]}`).join('\n')+'\n'+out.current!.innerText);say(w.copied)}catch{say(w.failed)}}}>{invalid?w.ready:message===w.copied?message:w.copy}</PrimaryAction>{message===w.failed&&<p role="alert">{message}</p>}</div>
 {!invalid&&<div className="readings" data-tool-output="plan" data-state="success" ref={out} aria-live="polite"><div>{w.ideal}</div><strong>{Number(p.ideal.toPrecision(6))} {w.seconds}</strong><div>{p.span} {w.seconds} ÷ {p.gaps} {w.gaps}</div>
 <svg viewBox="0 0 480 48" aria-hidden="true">{Array.from({length:Math.min(25,p.frames)},(_,i)=>{const x=2+476*i/Math.min(24,p.gaps);return <path key={i} d={`M${x} 44V${i%4?23:8}`} stroke={i<2?'var(--accent)':'currentColor'} strokeWidth="3"/>})}<path d={`M2 34h${476/Math.min(24,p.gaps)}`} stroke="var(--accent)" strokeWidth="4"/></svg>
 <b>{w.camera}: {p.camera} {w.seconds}</b><dl className="pairs">{rows.map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl></div>}
 </div></ToolFrame><div className="sample" data-shipsite-sample="shoot">{w.sampleTitle}: {w.sampleInputs}. <button onClick={()=>{set(saved??sample);save(saved?undefined:v);say('');document.getElementById('tool')?.scrollIntoView()}}>{saved?w.undo:w.sample}</button></div></>
}
