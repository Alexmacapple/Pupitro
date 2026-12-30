import test from "node:test";
import assert from "node:assert/strict";
import {preparePlayback, preparePositions, positionAtPoint, loopBounds} from "../reader/playback.js";
import {validateArchive, importScore} from "../reader/import-score.js";
import {zipSync} from "../reader/assets/fflate.js";

function midi(events) {
  const track = new Uint8Array([...events, 0,255,47,0]);
  const result = new Uint8Array(22 + track.length);
  result.set([77,84,104,100,0,0,0,6,0,1,0,1,1,224,77,84,114,107]);
  new DataView(result.buffer).setUint32(18,track.length);
  result.set(track,22);return result;
}
const note = [0,144,60,100, 0x83,0x60,128,60,0];

test("tempo changes share a timebase with positions and metronome",()=>{
  const data=preparePlayback(midi([0,255,81,3,7,161,32,...note,0,255,81,3,15,66,64,...note]));
  assert.equal(data.totalTicks,960);
  assert.equal(data.duration,1.5);
  assert.equal(data.secondsTick(.5),480);
  assert.equal(data.secondsTick(1.5),960);
  assert.equal(data.channels[0].notes,2);
  assert.ok(!data.channels.some(part=>part.channel===data.clickChannel));
  const parsedAgain=preparePlayback(data.midi);
  assert.equal(parsedAgain.totalTicks,960);
  assert.equal(parsedAgain.channels.length,2);
});

test("SysEx lengths and running status do not lose events",()=>{
  const data=preparePlayback(midi([0,240,2,1,247,0,144,60,100,0,64,80,0x83,0x60,128,60,0]));
  assert.equal(data.channels[0].notes,2);
  assert.equal(data.totalTicks,480);
});

test("a score containing only rests retains its timeline and metronome",()=>{
  const data=preparePlayback(midi([1,255,47,0]),{silentDuration:2});
  assert.deepEqual(data.channels,[]);
  assert.equal(data.totalTicks,1920);
  assert.equal(data.duration,2);
  const clicks=preparePlayback(data.midi);
  assert.equal(clicks.totalTicks,1920);
  assert.equal(clicks.channels[0].channel,data.clickChannel);
  assert.equal(clicks.channels[0].notes,4);
  assert.equal(preparePlayback(midi(note),{silentDuration:20}).totalTicks,480);
});

test("trailing silent measures stay playable and loopable",()=>{
  // Une noire, puis deux mesures de silence : le MIDI s’arrête avec la note.
  const starts=[0,2,4],at=lastMeasure=>preparePlayback(midi(note),{lastMeasure});
  const data=at(4);
  assert.equal(data.totalTicks,5760);
  assert.equal(data.duration,6);
  const clicks=preparePlayback(data.midi);
  assert.equal(clicks.totalTicks,5760);
  assert.equal(clicks.channels.find(item=>item.channel===data.clickChannel).notes,12);
  const score={...data,measureCount:3,measureEvents:starts.map((s,id)=>({id,tick:data.secondsTick(s)}))};
  assert.deepEqual([1,2,3].map(n=>loopBounds(score,n,n)),
    [{start:0,end:1920},{start:1920,end:3840},{start:3840,end:5760}]);
  // Sans position connue, la fin du MIDI reste la seule référence.
  for (const last of [undefined,NaN,-1]) assert.equal(at(last).totalTicks,480);
  assert.equal(at(.5).totalTicks,2400);
});

test("the last measure keeps the silence written after its last note",()=>{
  const meter=(delta,n,d)=>[...delta,255,88,4,n,d,24,8],end=(raw,lastMeasure)=>preparePlayback(raw,{lastMeasure}).totalTicks;
  // Une noire puis un silence, dans une mesure unique à quatre temps.
  assert.equal(end(midi(note),0),1920);
  // Le moteur écrit la durée réelle de la mesure : 2/4 pour une fin courte, 5/4 pour une longue.
  const late=[0x8f,0,144,60,64,0x83,0x60,128,60,0];
  assert.equal(end(midi([...meter([0],4,2),...late]),2),3840);
  for(const [n,d,total] of [[1,2,2400],[2,2,2880],[5,2,4320],[6,3,3360]])
    assert.equal(end(midi([...meter([0],4,2),...meter([0x8f,0],n,d),0,144,60,64,0x83,0x60,128,60,0]),2),total);
  // Position arrondie à la milliseconde : la barre retrouve son tick exact.
  assert.equal(end(midi([...meter([0],4,2),...late]),1.999),3840);
  // Une note tenue au-delà de la mesure n’est jamais coupée.
  assert.equal(end(midi([...meter([0],1,2),0,144,60,64,0x87,0x40,128,60,0]),0),960);
});

test("a trailing silent measure lasts one bar of the current meter",()=>{
  const threeEight=[0,255,88,4,3,3,24,8];
  assert.equal(preparePlayback(midi([...threeEight,...note]),{lastMeasure:1.5}).totalTicks,1440+720);
  assert.equal(preparePlayback(midi([...note,...threeEight]),{lastMeasure:1.5}).totalTicks,1440+720);
  assert.throws(()=>preparePlayback(midi([])),/MIDI invalide/);
});

test("malformed and truncated MIDI fail instead of hanging or inventing notes",()=>{
  assert.throws(()=>preparePlayback(new Uint8Array(12)));
  assert.throws(()=>preparePlayback(midi([0,240,127,1])));
  assert.throws(()=>preparePlayback(midi([0,144,60,255])));
  const smpte=midi(note);smpte[12]=128;assert.throws(()=>preparePlayback(smpte));
});

test("repeats retain playback order while coordinates belong to the exported pages",()=>{
  const playback=preparePlayback(midi(note));
  const measures={elements:[{id:0,page:0},{id:1,page:1}],events:[{elid:0,position:0},{elid:1,position:100},{elid:0,position:300}]};
  const segments={pageSize:{width:1000,height:2000},elements:[{id:0,page:0,x:200,y:300,sx:20,sy:100},{id:1,page:1,x:50,y:200,sx:20,sy:200}],events:measures.events};
  const positions=preparePositions(measures,segments,playback,2);
  assert.deepEqual(positions.measureEvents.map(item=>item.id),[0,1,0]);
  assert.deepEqual(positions.cursorEvents.map(item=>item.page),[0,1,0]);
  assert.equal(positions.cursorEvents[0].x,.2);
  assert.equal(positions.cursorEvents[0].width,.02);
  segments.elements[1].page=2;
  assert.throws(()=>preparePositions(measures,segments,playback,2));
});

test("point selection belongs to a staff, page and nearest repeat occurrence",()=>{
  const a={page:0,x:.2,y:.3,width:.01,height:.04,tick:100};
  const b={...a,tick:900},c={...a,page:1,tick:1500};
  assert.equal(positionAtPoint([a,b,c],0,.205,.32,0),a);
  assert.equal(positionAtPoint([a,b,c],0,.205,.32,800),b);
  assert.equal(positionAtPoint([a,b,c],1,.205,.32,0),c);
  assert.equal(positionAtPoint([a],0,.2,.1),null);
  assert.equal(positionAtPoint([a],0,.8,.32),null);
  assert.equal(positionAtPoint([a],0,NaN,.32),null);
  assert.equal(positionAtPoint([{...a,width:undefined}],0,.21,.32)?.tick,100);
});

function archive(unpacked=10) {
  const result=zipSync({"score.mscx":new Uint8Array(10)},{level:0});
  const view=new DataView(result.buffer),central=view.getUint32(result.byteLength-22+16,true);
  // Forge declarations only for the oversized-input regression; no large allocation.
  view.setUint32(18,unpacked,true);view.setUint32(22,unpacked,true);
  view.setUint32(central+20,unpacked,true);view.setUint32(central+24,unpacked,true);
  return result.buffer;
}
test("ZIP expansion and malformed directory fail before starting WebAssembly",()=>{
  assert.doesNotThrow(()=>validateArchive(archive()));
  assert.throws(()=>validateArchive(archive(201*1024*1024)));
  assert.throws(()=>validateArchive(new ArrayBuffer(20)));
  const counts=archive();new DataView(counts).setUint16(counts.byteLength-22+8,2,true);
  assert.throws(()=>validateArchive(counts));
  const encrypted=archive(),view=new DataView(encrypted);
  view.setUint16(view.getUint32(encrypted.byteLength-22+16,true)+8,1,true);
  assert.throws(()=>validateArchive(encrypted));
});

test("cancelling during the digest never starts an import worker",async t=>{
  const controller=new AbortController();
  let beginDigest,finishDigest,workers=0;
  const digestStarted=new Promise(resolve=>{beginDigest=resolve;});
  t.mock.method(crypto.subtle,"digest",()=>{
    beginDigest();
    return new Promise(resolve=>{finishDigest=resolve;});
  });
  const previousWorker=Object.getOwnPropertyDescriptor(globalThis,"Worker");
  Object.defineProperty(globalThis,"Worker",{configurable:true,value:class {constructor(){workers++;throw new Error("Unexpected worker");}}});
  t.after(()=>{if(previousWorker)Object.defineProperty(globalThis,"Worker",previousWorker);else delete globalThis.Worker;});
  const file=new File([archive()],"rests.mscz");
  const imported=importScore(file,()=>{},controller.signal);
  await digestStarted;
  controller.abort();
  finishDigest(new ArrayBuffer(32));
  await assert.rejects(imported,{name:"AbortError"});
  assert.equal(workers,0);
});

test("a loop stays inside the chosen measures when a repeat is played",()=>{
  // Chaque mesure dure 10 ticks ; l’ordre joué est donné mesure par mesure.
  const loop=(played,start,end)=>loopBounds({measureEvents:played.map((n,i)=>({id:n-1,tick:i*10})),
    measureCount:Math.max(...played),totalTicks:played.length*10},start,end);
  const repeat=[1,2,1,2,3,4];
  assert.deepEqual(loop(repeat,2,2),{start:10,end:20});
  assert.deepEqual(loop(repeat,2,3),{start:30,end:50});
  assert.deepEqual(loop(repeat,1,2),{start:0,end:40},"Une reprise entière reste jouée");
  assert.deepEqual(loop(repeat,1,4),{start:0,end:60});
  const endings=[1,2,1,3,4];
  assert.deepEqual(loop(endings,1,2),{start:0,end:20});
  assert.deepEqual(loop(endings,1,3),{start:0,end:40});
  assert.deepEqual(loop(endings,2,3),{start:10,end:40},"Aucun passage direct : le trajet joué est gardé");
  assert.deepEqual(loop([1,2,3,4,1,2],4,4),{start:30,end:40},"Da capo : la dernière mesure écrite n’est pas la fin");
  assert.equal(loop([1,3],2,2),null);
});

test("a point played twice chooses the pass inside the loop",()=>{
  const at={page:0,x:.5,y:.1,width:0,height:.2};
  const events=[{...at,tick:10},{...at,tick:30}];
  assert.equal(positionAtPoint(events,0,.5,.2,0).tick,10);
  assert.equal(positionAtPoint(events,0,.5,.2,0,{start:30,end:50}).tick,30);
  assert.equal(positionAtPoint(events,0,.5,.2,40,{start:0,end:20}).tick,10);
});
