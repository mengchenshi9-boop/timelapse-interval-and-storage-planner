'use client'
import {usePathname} from 'next/navigation'
import {Header,Footer} from '../Layout'
import type {NativeRouteProps} from '../native/registry'
import {chromeLabels as t} from '../../lib/ui-strings'
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December']
const fmtDate=(s:string)=>{const d=new Date(s+'T00:00:00Z');return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`}
export function SiteHeader({config,currentPath}:Pick<NativeRouteProps,'config'> & {currentPath?: string; route?: NativeRouteProps['route']}){
 const pathname = usePathname()
 const path = currentPath ?? pathname
 return <><a className="skip" href="#main">{t.skip}</a><Header menuLabel={t.menu} brand={<a href="/" className="brand">{config.brandLogo&&<img src={config.brandLogo} width="36" height="36" alt=""/>}{t.short}</a>} links={config.nav.map(link=><a href={link.href} key={link.href} aria-current={path===link.href?'page':undefined}>{link.label}</a>)}/></>}
export function SiteFooter({config}:Pick<NativeRouteProps,'config'>){return <Footer smallprint={<><p>{config.footerNote}</p>{config.lastUpdated?<p>{t.updated} <time dateTime={config.lastUpdated}>{fmtDate(config.lastUpdated)}</time></p>:null}<a href="https://shipsite.ai">{t.credit}</a></>}>{config.footerGroups?.map(group=><div key={group.title}><strong>{group.title}</strong>{group.links.map(link=><a key={link.href} href={link.href}>{link.label}</a>)}</div>)}</Footer>}
