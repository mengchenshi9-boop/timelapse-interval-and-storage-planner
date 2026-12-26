import type {NativeRouteProps} from './registry'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import {Container} from '../Layout'
import {support as t} from '../../lib/ui-strings'
import type copy from '../../content/privacy.json'
import {rich} from './rich'

export default function PrivacyPage(props:NativeRouteProps){
 const p=props.content as unknown as typeof copy
 return <><SiteHeader {...props}/><main id="main"><Container><article className="reading privacy">
 <header><h1>{p.h1}</h1><p>{rich(p.heroText)}</p></header>
 <nav>{p.sections.map(s=><a key={s.id} href={"#"+s.id}>{s.title}</a>)}</nav>
 <div>{p.sections.map(s=><section id={s.id} key={s.id}><h2>{s.title}</h2><p>{rich(s.body)}</p></section>)}
 <a href="/">{t.home}</a></div></article></Container></main><SiteFooter {...props}/></>
}
