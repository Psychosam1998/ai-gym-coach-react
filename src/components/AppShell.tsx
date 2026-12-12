import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Activity, Bell, BookOpen, CircleHelp, Dumbbell, Gauge, Home, Settings, UserRound, Video, X, History, ScanLine, Lightbulb, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
const primary=[
  {to:'/',label:'Dashboard',icon:Home}, {to:'/analysis',label:'Start Analysis',icon:ScanLine}, {to:'/library',label:'Exercise Library',icon:BookOpen}, {to:'/sessions',label:'My Sessions',icon:History}, {to:'/progress',label:'Progress',icon:Gauge}
];
const secondary=[{to:'/tips',label:'Coaching Tips',icon:Lightbulb},{to:'/insights',label:'Movement Insights',icon:Activity},{to:'/notifications',label:'Notifications',icon:Bell},{to:'/help',label:'Help & Guidance',icon:CircleHelp},{to:'/settings',label:'Settings',icon:Settings}];
function Item({to,label,icon:Icon,onClick}:{to:string;label:string;icon:LucideIcon;onClick?:()=>void}){return <NavLink to={to} end={to==='/'} onClick={onClick} className={({isActive})=>`nav-item ${isActive?'active':''}`}><Icon size={18}/><span>{label}</span></NavLink>}
export function AppShell({children,name}:{children:ReactNode;name:string}){
 const [menu,setMenu]=useState(false); const location=useLocation();
 useEffect(()=>setMenu(false),[location.pathname]);
 return <div className="app-shell">
  <aside className="sidebar"><NavLink className="brand" to="/"><img src={`${import.meta.env.BASE_URL}assets/icons/brand-mark.svg`}/><span>AI GYM <b>COACH</b></span></NavLink>
   <div className="nav-group-label">WORKSPACE</div>{primary.map(item=><Item key={item.to} {...item}/>)}
   <div className="nav-group-label nav-secondary-label">PERSONAL</div>{secondary.map(item=><Item key={item.to} {...item}/>)}
   <div className="sidebar-bottom"><div className="privacy-mini"><span className="privacy-dot"/><div><b>Private workspace</b><small>Videos stay on this device</small></div></div><NavLink to="/profile" className="profile-mini"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div><b>{name}</b><small>Personal profile</small></div><UserRound size={16}/></NavLink></div>
  </aside>
  <main className="main-area"><header className="mobile-header"><button className="mobile-menu" onClick={()=>setMenu(true)} aria-label="Open menu"><span/><span/><span/></button><NavLink to="/" className="brand"><img src={`${import.meta.env.BASE_URL}assets/icons/brand-mark.svg`}/><span>AI GYM <b>COACH</b></span></NavLink><NavLink to="/notifications" className="mobile-bell" aria-label="Notifications"><Bell size={19}/></NavLink></header>
   <div className="content-wrap">{children}</div>
  </main>
  <nav className="mobile-bottom-nav"><Item to="/" label="Home" icon={Home}/><Item to="/analysis" label="Analyse" icon={Video}/><Item to="/library" label="Exercises" icon={Dumbbell}/><Item to="/profile" label="Profile" icon={UserRound}/></nav>
  {menu&&<div className="mobile-drawer-backdrop" onClick={()=>setMenu(false)}><div className="mobile-drawer" onClick={e=>e.stopPropagation()}><div className="drawer-head"><span className="brand"><img src={`${import.meta.env.BASE_URL}assets/icons/brand-mark.svg`}/><b>AI GYM COACH</b></span><button onClick={()=>setMenu(false)} aria-label="Close menu"><X/></button></div>{[...primary,...secondary].map(item=><Item key={item.to} {...item} onClick={()=>setMenu(false)}/>)}</div></div>}
 </div>
}
