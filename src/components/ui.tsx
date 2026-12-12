import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Info, Plus, Search } from 'lucide-react';
export function Button({children,variant='primary',className='',...props}:{children:ReactNode;variant?:'primary'|'secondary'|'ghost'|'danger'} & ButtonHTMLAttributes<HTMLButtonElement>){return <button className={`btn btn-${variant} ${className}`} {...props}>{children}</button>}
export function Card({children,className='',...props}:{children:ReactNode;className?:string} & HTMLAttributes<HTMLElement>){return <section className={`card ${className}`} {...props}>{children}</section>}
export function PageTitle({eyebrow,title,description,action}:{eyebrow?:string;title:string;description?:string;action?:ReactNode}){return <div className="page-title"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{action&&<div className="page-title-action">{action}</div>}</div>}
export function SectionTitle({children,aside}:{children:ReactNode;aside?:ReactNode}){return <div className="section-title"><h2>{children}</h2>{aside}</div>}
export function EmptyState({title,body,action}:{title:string;body:string;action?:ReactNode}){return <div className="empty-state"><div className="empty-icon"><Plus size={20}/></div><h3>{title}</h3><p>{body}</p>{action}</div>}
export function Notice({children,tone='info'}:{children:ReactNode;tone?:'info'|'warning'|'success'}){return <div className={`notice notice-${tone}`}><Info size={17}/><span>{children}</span></div>}
export function SearchBox({value,onChange,placeholder='Search'}:{value:string;onChange:(v:string)=>void;placeholder?:string}){return <label className="search-box"><Search size={17}/><input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>}
export function BackButton({onClick}:{onClick:()=>void}){return <button className="back-button" onClick={onClick}><ArrowLeft size={17}/> Back</button>}
export function LinkButton({children,onClick}:{children:ReactNode;onClick:()=>void}){return <button className="link-button" onClick={onClick}>{children}<ChevronRight size={15}/></button>}
export function Badge({children,tone='neutral'}:{children:ReactNode;tone?:'neutral'|'lime'|'warning'|'danger'}){return <span className={`badge badge-${tone}`}>{children}</span>}
