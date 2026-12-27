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
 const fixed=v[6]==='fixed', units=[w.seconds,'fps',v[7],'MB',w.seconds,w.seconds]
 const labels=[...w.fields,w.step,w.fixed]
 const fields=fixed?[5,1,2,3]:[0,1,2,3]
 function update(i:number,value:string){change(v.map((s,j)=>i===j?value:s))}
 function field(i:number){const bad=invalid&&i===p.bad
 return <label key={i}>{labels[i]}<span className="number"><input inputMode="decimal" aria-invalid={bad} value={v[i]} onChange={e=>change(v.map((s,j)=>i===j?e.target.value:s))}/><span>{units[i]}</span></span>{bad&&<small>{p.range?w.range:w.positive}</small>}</label>}
 const delta=invalid||!p.target?0:p.frames-p.target
 const rows=invalid?[]:[[w.actual,p.frames],[w.playback,`${p.playback} ${w.seconds}`],[w.gaps,p.gaps],[w.time,`${p.time} ${w.seconds}`],[w.storage,p.storage<1?`${p.mb} MB`:`${p.storage} ${w.gb}`],[w.card,p.card?`${p.card} ${w.gb}`:w.over]]
 return <><ToolFrame label={fixed?w.fixed:w.ideal}><div className="planner" data-capability="timelapse-planner" data-operation="formula" data-state={invalid?"invalid":"success"}>
 <div className="settings"><div className="pairs">
 <label>{w.mode}<select value={v[6]} onChange={e=>update(6,e.target.value)}><option value="target">{w.targetMode}</option><option value="fixed">{w.fixedMode}</option></select></label>
 <label>{w.duration}<select value={v[7]} onChange={e=>update(7,e.target.value)}><option value="h">{w.hours}</option><option value="s">{w.sec}</option></select></label>
 {fields.map(field)}</div>{!fixed&&<details><summary>{w.options}</summary>{field(4)}</details>}
 <PrimaryAction aria-disabled={invalid} onClick={async()=>{if(invalid){document.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus();return}try{await navigator.clipboard.writeText(fields.map(i=>`${labels[i]}: ${v[i]} ${units[i]}`).join('\n')+'\n'+out.current!.innerText);say(w.copied)}catch{say(w.failed)}}}>{invalid?w.ready:message===w.copied?message:w.copy}</PrimaryAction>{message===w.failed&&<p role="alert">{message}</p>}</div>
 {!invalid&&<div className="readings" data-tool-output="plan" data-state="success" ref={out} aria-live="polite"><div>{fixed?w.fixed:w.ideal}</div><strong>{p.ideal??p.camera} {w.seconds}</strong>
 {p.target?<><div>{p.span} {w.seconds} ÷ {p.target} · {w.target}: {p.target} {w.photos}</div>
 <b>{w.camera}: {p.camera} {w.seconds} · {delta?`${Math.abs(delta)} ${delta<0?w.short:w.extra}`:w.met}</b></>:<div>{w.window}: {p.span} {w.seconds}</div>}
 <svg viewBox="0 0 480 48" aria-hidden="true">{Array.from({length:Math.min(25,p.frames)},(_,i)=>{const x=2+476*i/Math.max(1,Math.min(24,p.gaps));return <path key={i} d={`M${x} 44V${i%4?23:8}`} stroke={i<2?'var(--accent)':'currentColor'} strokeWidth="3"/>})}{p.gaps>0&&<path d={`M2 34h${476/Math.min(24,p.gaps)}`} stroke="var(--accent)" strokeWidth="4"/>}</svg>
 <dl className="pairs">{rows.map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl></div>}
 </div></ToolFrame><div className="sample" data-shipsite-sample="shoot">{w.sampleTitle}: {w.sampleInputs}. <button onClick={()=>{set(saved??sample);save(saved?undefined:v);say('');document.getElementById('tool')?.scrollIntoView()}}>{saved?w.undo:w.sample}</button></div></>
}
