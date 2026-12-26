'use client'
import {useRef,useState} from 'react'
import {ToolFrame,PrimaryAction} from '../Layout'
import {calculate,sample} from './plan'
import type {plannerWords} from '../../lib/ui-strings'
import {track} from '../../lib/shipsite-events'
export function Planner({w}:{w:typeof plannerWords}){
 const [fixed,mode]=useState(false),[goal,setGoal]=useState(sample),[prediction,setPrediction]=useState(['2','24','600','25'])
 const v=fixed?prediction:goal,set=fixed?setPrediction:setGoal
 const fields=fixed?[w.fixed,w.fields[1],w.window,w.fields[3]]:w.fields
 const units=fixed?[w.seconds,w.units[1],w.seconds,w.mb]:w.units
 const [saved,save]=useState<{fixed:boolean,goal:string[]}>(),[message,say]=useState('')
 const attempts=useRef(0),out=useRef<HTMLDivElement>(null)
 const p=calculate(v,fixed),invalid='bad' in p
 function change(next:string[]){
  const props={operation:'calculate',retry:attempts.current++>0}
  track('task_start',props); set(next);say('')
  const error='bad' in calculate(next,fixed)
  track(error?'task_error':'task_complete',error?{...props,reason:'invalid_input'}:props)
 }
 function field(i:number){const bad=invalid&&i===p.bad
 return <label key={i}>{fields[i]??w.step}<span className="number"><input inputMode="decimal" aria-invalid={bad} value={v[i]} onChange={e=>change(v.map((s,j)=>i===j?e.target.value:s))}/><span>{units[i]??w.seconds}</span></span>{bad&&<small>{'range' in p?w.range:w.positive}</small>}</label>}
 const rows=invalid?[]:[[w.photos,p.frames],[w.play,`${p.playback} ${w.seconds}`],[w.time,`${p.time} ${w.seconds}`],[w.storage,`${p.mb} ${w.mb} (${p.storage} ${w.gb})`],[w.card,p.card?`${p.card} ${w.gb}`:w.over]]
 return <><ToolFrame label={w.camera}><div className="planner" data-capability="timelapse-planner" data-operation="formula" data-state={invalid?"invalid":"success"}>
 <div className="settings"><label>{w.mode}<select value={fixed?'fixed':'target'} onChange={e=>{mode(e.target.value==='fixed');say('')}}><option value="target">{w.goal}</option><option value="fixed">{w.fixed}</option></select></label>
 <div className="pairs">{fields.map((_,i)=>field(i))}</div>{!fixed&&<details><summary>{w.options}</summary>{field(4)}</details>}
 <PrimaryAction aria-disabled={invalid} onClick={async()=>{if(invalid){document.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus();return}try{await navigator.clipboard.writeText((fixed?fields:[...fields,w.step]).map((f,i)=>`${f}: ${v[i]} ${units[i]??w.seconds}`).join('\n')+'\n'+out.current!.innerText);say(w.copied)}catch{say(w.failed)}}}>{invalid?w.ready:message===w.copied?message:w.copy}</PrimaryAction>{message===w.failed&&<p role="alert">{message}</p>}</div>
 {!invalid&&<div className="readings" data-tool-output="plan" data-state="success" ref={out} aria-live="polite"><div>{w.camera}</div><strong>{p.camera} {w.seconds}</strong>
 {p.target!==undefined&&<><div>{w.ideal}: {p.span} {w.seconds} ÷ {p.target} = {p.ideal} {w.seconds}</div>
 <div>{w.target}: {p.target} · {p.frames<p.target?<small>{p.target-p.frames} {w.short}</small>:p.frames>p.target?`${p.frames-p.target} ${w.extra}`:w.match}</div></>}
 <svg viewBox="0 0 480 48" aria-hidden="true">{Array.from({length:Math.min(25,p.frames)},(_,i)=>{const x=2+476*i/Math.max(1,Math.min(24,p.gaps));return <path key={i} d={`M${x} 44V${i%4?23:8}`} stroke={i<2?'var(--accent)':'currentColor'} strokeWidth="3"/>})}{p.gaps>0&&<path d={`M2 34h${476/Math.min(24,p.gaps)}`} stroke="var(--accent)" strokeWidth="4"/>}</svg>
 <dl className="pairs">{rows.map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl></div>}
 </div></ToolFrame><div className="sample" data-shipsite-sample="shoot">{w.sampleTitle}: {w.sampleInputs}. <button onClick={()=>{setGoal(saved?.goal??sample);mode(saved?.fixed??false);save(saved?undefined:{fixed,goal});say('');document.getElementById('tool')?.scrollIntoView()}}>{saved?w.undo:w.sample}</button></div></>
}
