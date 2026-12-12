export type RouteKey = 'dashboard'|'analysis'|'library'|'sessions'|'session-detail'|'progress'|'insights'|'tips'|'notifications'|'profile'|'settings'|'help'|'exercise-detail';
export type SessionStatus = 'complete'|'processing'|'failed';
export interface SessionRecord { id: string; exercise: string; createdAt: string; status: SessionStatus; fileName: string; note?: string; report?: { framesChecked:number; detectedFrames:number; detectionRate:number; repCount:number; meanKneeAngle:number|null; minKneeAngle:number|null; meanTorsoAngle:number|null; notes:string[]; timestamps:{time:number;knee:number|null}[] }; }
export interface Profile { displayName: string; goal: string; experience: string; }
export interface Preferences { theme: 'dark'; saveHistory: boolean; localOnly: true; }
export interface AppData { sessions: SessionRecord[]; profile: Profile; preferences: Preferences; }
export const STORE_KEY = 'ai-gym-coach:v1';
export const initialData: AppData = { sessions: [], profile: { displayName: 'Athlete', goal: 'Improve squat form', experience: 'Beginner' }, preferences: { theme: 'dark', saveHistory: true, localOnly: true } };
export function loadData(): AppData {
  try { const raw=localStorage.getItem(STORE_KEY); if (!raw) return initialData; const parsed=JSON.parse(raw) as Partial<AppData>; return { ...initialData, ...parsed, profile:{...initialData.profile,...parsed.profile}, preferences:{...initialData.preferences,...parsed.preferences}, sessions:Array.isArray(parsed.sessions)?parsed.sessions:[] }; }
  catch { return initialData; }
}
export function saveData(data: AppData): void { try { localStorage.setItem(STORE_KEY,JSON.stringify(data)); } catch { /* private browsing or storage disabled */ } }
export const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
