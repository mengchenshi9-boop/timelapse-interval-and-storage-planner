export function rich(text:string){return text.split(/(\[[^\]]+\]\([^)]+\))/g).map((s,i)=>{const link=s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);return link?<a key={i} href={link[2]}>{link[1]}</a>:s})}
