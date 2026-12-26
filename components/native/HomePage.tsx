import type {NativeRouteProps} from './registry'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import {HeroTool,Section,Faq} from '../Layout'
import {Planner} from './Planner'
import {plannerWords as w} from '../../lib/ui-strings'
import type home from '../../content/home.json'
import {rich} from './rich'
type SectionMedia={src:string;alt:string;caption?:string}
export default function HomePage(props:NativeRouteProps){
 const p=props.content as unknown as typeof home
 return <><SiteHeader {...props}/><main id="main"><HeroTool id="tool" title={p.h1} intro={rich(p.heroText)}><Planner w={w}/></HeroTool>
 {p.sections.map((s,i)=>{const m=(s as {media?:SectionMedia}).media;return <Section key={s.id} id={s.id} title={s.title} band={i%2===1} aside={m?<figure className="ss-media"><img src={m.src} alt={m.alt} loading="lazy"/>{m.caption?<figcaption>{m.caption}</figcaption>:null}</figure>:undefined}>
 <p>{rich(s.body)}</p>{(s.steps||s.items)?.map(x=><article key={x.title}><h3>{x.title}</h3><p>{rich(x.body)}</p></article>)}
 {s.table&&<div className="ss-scroll"><table><caption>{s.table.caption}</caption><thead><tr>{s.table.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{s.table.rows.map((r,j)=><tr key={j}>{r.cells.map((c,k)=><td key={k}>{c}</td>)}</tr>)}</tbody></table></div>}
 </Section>})}<Section id="faq" title={w.questions}><Faq items={p.faq.map(f=>({...f,answer:rich(f.answer)}))}/><a className="go" href="#tool">{p.ctas[0].label}</a></Section></main><SiteFooter {...props}/></>
}
