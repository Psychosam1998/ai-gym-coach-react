import { resolveFiniteDuration } from './mediaCompatibility';

export interface VideoValidation { valid: boolean; reason?: string; duration: number; width: number; height: number; }
const MAX_BYTES = 250 * 1024 * 1024;
const MIN_DURATION = 2;
const MAX_DURATION = 30;
export async function validateVideo(file: File): Promise<VideoValidation> {
  const supportedMime=file.type.startsWith('video/'); const supportedExtension=/\.(mp4|m4v|mov|webm)$/i.test(file.name); if (!supportedMime&&!supportedExtension) return { valid:false, reason:'Choose a video file (MP4, MOV, or WebM).', duration:0, width:0, height:0 };
  if (file.size > MAX_BYTES) return { valid:false, reason:'This file is larger than 250 MB. Trim or compress it and try again.', duration:0, width:0, height:0 };
  const url=URL.createObjectURL(file);
  try {
    const meta=await new Promise<VideoValidation>((resolve)=>{
      const video=document.createElement('video'); video.preload='metadata';
      const finish=(result:VideoValidation)=>{
        video.onloadedmetadata=null;
        video.onerror=null;
        video.removeAttribute('src');
        video.load();
        resolve(result);
      };
      video.onloadedmetadata=()=>{
        void (async()=>{
          const duration=await resolveFiniteDuration(video);
          const width=video.videoWidth; const height=video.videoHeight;
          if (!width||!height) finish({valid:false,reason:'The video dimensions could not be read.',duration,width,height});
          else if(duration<MIN_DURATION||duration>MAX_DURATION) finish({valid:false,reason:'Use a clip between 2 and 30 seconds.',duration,width,height});
          else if(Math.max(width,height)<480||Math.min(width,height)<360) finish({valid:false,reason:'Use a video with a long edge of at least 480 px and a short edge of at least 360 px (landscape or portrait).',duration,width,height});
          else finish({valid:true,duration,width,height});
        })();
      };
      video.onerror=()=>finish({valid:false,reason:'The video could not be decoded by this browser.',duration:0,width:0,height:0}); video.src=url;
    }); return meta;
  } finally { URL.revokeObjectURL(url); }
}
export function formatDate(value:string):string { const date=new Date(value); return Number.isNaN(date.getTime())?'Unknown date':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date); }
export function formatDuration(seconds:number):string { if (!Number.isFinite(seconds)) return '—'; return `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`; }
