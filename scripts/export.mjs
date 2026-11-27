// SPDX-License-Identifier: GPL-3.0-or-later
import {readFile, stat, unlink} from 'node:fs/promises';
import {spawn, execFileSync} from 'node:child_process';
import {readScene, LIMITS} from '../web/core/scene.mjs';
import {renderFrame} from '../web/core/render.mjs';

const [input, output] = process.argv.slice(2);
const W=960,H=540;
if (!input || !output || !output.endsWith('.mp4')) throw Error('Usage: node scripts/export.mjs project.json NEW.mp4');
if ((await stat(input)).size>LIMITS.projectBytes) throw Error('Project exceeds byte budget');
const scene=readScene(JSON.parse(await readFile(input,'utf8')));
try { await stat(output); throw Error('Destination already exists'); } catch(e){if(e.code!=='ENOENT')throw e}
const proc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-n','-f','rawvideo','-pix_fmt','rgba','-s:v',W+'x'+H,'-r','24','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',output],{stdio:['pipe','ignore','inherit']});
const ended=new Promise(resolve=>{proc.on('error',()=>resolve(-1));proc.on('close',(code)=>resolve(code??-1))});
proc.stdin.on('error',()=>{});
let owned=false;
try {
  console.log('frame 0');
  for(let f=0;f<scene.frames;f++){
    const {rgba}=renderFrame(scene,f,W,H);
    if(rgba.byteLength!==4*W*H)throw Error('Renderer produced an invalid frame');
    await new Promise((resolve,reject)=>proc.stdin.write(Buffer.from(rgba.buffer,rgba.byteOffset,rgba.byteLength),err=>err?reject(err):resolve()));
    owned=true;
    if((f+1)%3===0||f+1===scene.frames)console.log('frame '+(f+1));
  }
  proc.stdin.end();if(await ended!==0)throw Error('FFmpeg did not finish');
  console.log('verify');
  const data=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,width,height,avg_frame_rate,nb_read_frames','-of','json',output],{encoding:'utf8',timeout:30000}));
  const v=data.streams[0];
  if(data.streams.length!==1||v?.codec_name!=='h264'||v.width!==W||v.height!==H||v.avg_frame_rate!=='24/1'||Number(v.nb_read_frames)!==scene.frames)throw Error('Encoded stream failed verification');
} catch(e){proc.stdin.destroy();proc.kill();await ended;if(owned)await unlink(output).catch(()=>{});throw e}
