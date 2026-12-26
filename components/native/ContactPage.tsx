import type {NativeRouteProps} from './registry'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import {Container} from '../Layout'
import {support as t} from '../../lib/ui-strings'
import type copy from '../../content/contact.json'
import {rich} from './rich'
import {Message} from './Message'
export default function ContactPage(props:NativeRouteProps){
 const p=props.content as unknown as typeof copy
 return <><SiteHeader {...props}/><main id="main"><Container><article className="reading contact">
 <header><h1>{p.h1}</h1><p>{rich(p.heroText)}</p></header>
 <Message t={t}/>
 <div>{p.sections.map(s=><section id={s.id} key={s.id}><h2>{s.title}</h2><p>{rich(s.body)}</p><dl>{s.items.map(i=><div key={i.title}><dt>{i.title}</dt><dd>{rich(i.body)}</dd></div>)}</dl></section>)}
 </div><p className="form-next">Most interval and storage questions answer themselves in the <a href="/">{t.home}</a>.</p></article></Container></main><SiteFooter {...props}/></>
}
