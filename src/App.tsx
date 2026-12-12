import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Dashboard } from './pages/Dashboard';
import { Analysis } from './pages/Analysis';
import { Library } from './pages/Library';
import { ExerciseDetail, Help, Insights, Notifications, Profile, Progress, SessionDetail, Sessions, SettingsPage, Tips } from './pages/FeaturePages';
import { loadData, saveData, type AppData } from './lib/types';
import './styles/tokens.css';
import './styles/app.css';
function Workspace(){
 const [data,setDataState]=useState<AppData>(()=>loadData());
 function setData(next:AppData){setDataState(next);saveData(next);}
 useEffect(()=>{const onStorage=()=>setDataState(loadData());window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);},[]);
 const props={data,setData};
 return <AppShell name={data.profile.displayName||'Athlete'}><Routes>
  <Route path="/" element={<Dashboard data={data}/>}/>
  <Route path="/analysis" element={<Analysis {...props}/>}/>
  <Route path="/library" element={<Library/>}/><Route path="/library/:id" element={<ExerciseDetail/>}/>
  <Route path="/sessions" element={<Sessions data={data}/>}/><Route path="/sessions/:id" element={<SessionDetail data={data}/>}/>
  <Route path="/progress" element={<Progress data={data}/>}/><Route path="/insights" element={<Insights/>}/><Route path="/tips" element={<Tips/>}/><Route path="/notifications" element={<Notifications data={data}/>}/>
  <Route path="/profile" element={<Profile {...props}/>}/><Route path="/settings" element={<SettingsPage {...props}/>}/><Route path="/help" element={<Help/>}/>
  <Route path="*" element={<Navigate to="/" replace/>}/>
 </Routes></AppShell>;
}
export default function App(){return <BrowserRouter basename={import.meta.env.BASE_URL}><Workspace/></BrowserRouter>;}
