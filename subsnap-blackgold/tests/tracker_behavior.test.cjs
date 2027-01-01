'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const core = require(path.join(root, 'core.js'));

function sub(overrides = {}) {
  return {id:'test-id',name:'Example',price:12000,cycle:'monthly',category:'Streaming',date:'2025-01-31',paused:false,...overrides};
}

class Element {
  constructor(tag='div') {
    this.tagName=tag.toUpperCase(); this.value=''; this.textContent=''; this.hidden=false;
    this.disabled=false; this.files=[]; this.dataset={}; this.style={}; this.listeners={};
    this.children=[]; this.attributes={}; this.className=''; this.type='';
    this.classList={add:(v)=>{this.className=`${this.className} ${v}`.trim();},remove:(v)=>{this.className=this.className.split(/\s+/).filter(x=>x!==v).join(' ');}};
  }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  async fire(name, event={}) { for (const fn of (this.listeners[name]||[])) await fn({preventDefault(){},target:this,...event}); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=[...nodes]; }
  setAttribute(key,value) { this.attributes[key]=value; }
  focus() {}
  closest(selector) { return selector==='button[data-action]' ? this : null; }
  click() { this.clicked=true; }
}

async function makeApp(rpcResult) {
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((m)=>[m[1],new Element()]));
  const get=id=>{ if(!elements.has(id)) elements.set(id,new Element()); return elements.get(id); };
  const buttons=[...elements.entries()].filter(([id])=>/Btn$|button/i.test(id)).map(([,e])=>e);
  const initial={state:{subs:[],budget:0,currency:'UGX'},revision:1};
  const client={
    auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:{id:'user-1',email:'tester@example.com'}}}})},
    from(){return {select(){return {eq(){return {maybeSingle:async()=>({data:initial,error:null})}}}}}},
    rpc:async(_name,args)=>rpcResult(_name,args)
  };
  const document={
    getElementById:get, querySelectorAll:()=>buttons,
    createElement:tag=>new Element(tag), addEventListener(){},
  };
  const window={SUBSNAP_CORE:core,SUBSNAP_CONFIG:{supabaseUrl:'https://example.supabase.co',supabaseAnonKey:'public-anon-key-abcdefghijklmnop'},
    supabase:{createClient:()=>client},confirm:()=>true};
  const context={window,document,console,crypto:crypto.webcrypto,Date,Math,Number,JSON,Error,Promise,
    setTimeout,clearTimeout,queueMicrotask,Blob,URL};
  vm.runInNewContext(fs.readFileSync(path.join(root,'app.min.js'),'utf8'),context,{filename:'app.min.js'});
  await new Promise(resolve=>setImmediate(resolve));
  return {get,client};
}

async function main() {
  // Monthly renewals remain anchored to the original day while clamping short months.
  assert.equal(core.nextRenewalDate(sub(),new Date(2025,1,15)).toISOString().slice(0,10),'2025-02-28');
  assert.equal(core.nextRenewalDate(sub(),new Date(2025,2,1)).toISOString().slice(0,10),'2025-03-31');
  assert.equal(core.nextRenewalDate(sub({date:'2024-01-31'}),new Date(2024,1,1)).toISOString().slice(0,10),'2024-02-29');

  // Import normalizes legacy extras, rejects invalid data/duplicate IDs, and enforces both sides of the cap.
  const legacy=core.parseImportText(JSON.stringify({subs:[{...sub(),legacyTrial:true}],budget:50000,oldTrial:'discard'}));
  assert.equal(legacy.subs.length,1); assert.equal(legacy.subs[0].legacyTrial,undefined); assert.equal(legacy.budget,50000);
  assert.throws(()=>core.parseImportText('{broken'),/valid JSON/);
  assert.throws(()=>core.parseImportText(JSON.stringify([sub({date:'2025-02-29'})])),/invalid payment date/);
  assert.throws(()=>core.parseImportText(JSON.stringify({subs:[sub(),sub()]})),/Duplicate subscription ID/);
  const many=Array.from({length:5000},(_,i)=>sub({id:`bulk-${i}`}));
  assert.equal(core.normalizeState({subs:many,budget:0}).subs.length,5000);
  assert.throws(()=>core.normalizeState({subs:[...many,sub({id:'bulk-over'})],budget:0}),/maximum of 5000/);

  // Exercise the actual app handlers: transient save failure keeps the editor and exact draft;
  // a stale revision then conflicts without overwriting server data or discarding that draft.
  let calls=0;
  let serverRevision=2;
  const serverState={subs:[sub({id:'remote',name:'Newer remote save'})],budget:75000};
  const originalServerState=JSON.stringify(serverState);
  const {get}=await makeApp(async(_name,args)=>{
    calls++;
    if(calls===1) return {data:null,error:{code:'08006'}};
    if(args.p_expected_revision!==serverRevision) return {data:null,error:{code:'40001'}};
    Object.assign(serverState,JSON.parse(JSON.stringify(args.p_state)));
    serverRevision++;
    return {data:serverRevision,error:null};
  });
  await get('addBtn').fire('click');
  get('name').value='My unsaved plan'; get('price').value='12345'; get('cycle').value='monthly';
  get('category').value='Music'; get('date').value='2025-06-30';
  await get('subForm').fire('submit');
  assert.equal(get('editModal').className.includes('open'),true,'editor stays open after network save failure');
  assert.deepEqual([get('name').value,get('price').value,get('cycle').value,get('category').value,get('date').value],['My unsaved plan','12345','monthly','Music','2025-06-30']);
  await get('subForm').fire('submit');
  assert.equal(get('editModal').className.includes('open'),true,'editor stays open after revision conflict');
  assert.equal(get('conflictNotice').hidden,false,'revision conflict is presented');
  assert.equal(get('name').value,'My unsaved plan');
  assert.equal(calls,2);
  assert.equal(serverRevision,2,'the stale save cannot advance the server revision');
  assert.equal(JSON.stringify(serverState),originalServerState,'the newer remote data is not overwritten');
  console.log('tracker behavior tests passed: renewal clamping, import validation/5000 cap, save-error draft retention, CAS conflict protection');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
