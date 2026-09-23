import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const require=createRequire(import.meta.url),session=require('../../node_modules/express-session');
const {createStore,applySessionPolicy}=require('../dist-server/session-store.cjs');
const {redact,classifyIncident}=require('../dist-server/issues.cjs');
test('Incident classification and redaction preserve diagnostic evidence without chat or credentials',()=>{
 const input='java.lang.OutOfMemoryError: Java heap space\nrcon.password=fixture-secret\n[INFO] <Player> private chat\nClient 127.0.0.1\nThread RCON Client /127.0.0.1 shutting down';
 const result=redact(input);assert.equal(classifyIncident(input),'crash');assert.equal(classifyIncident('[12:00] [Server thread/ERROR]: Plugin failed'),'error');assert.equal(classifyIncident('[INFO]: Saved the world'),null);assert.ok(result.includes('OutOfMemoryError'));for(const sensitive of ['fixture-secret','private chat','127.0.0.1','RCON Client'])assert.ok(!result.includes(sensitive));
});
test('Remembered sessions survive store recreation and respect configured inactivity expiry',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'atherpanel-session-'));
 const call=(store,method,...args)=>new Promise((resolve,reject)=>store[method](...args,(error,value)=>error?reject(error):resolve(value)));
 try {const first=createStore(session,root),request={session:{authenticated:true,rememberMe:true,cookie:{}}};applySessionPolicy(request,{preferences:{sessionTimeoutDays:0}});request.session.lastActivity=Date.now()-900*86400000;await call(first,'set','forever',request.session);const second=createStore(session,root);assert.ok(await call(second,'get','forever'));await call(first,'set','expired',{...request.session,timeoutDays:3,lastActivity:Date.now()-4*86400000});assert.equal(await call(second,'get','expired'),null);await call(second,'destroy','forever');assert.equal(await call(second,'get','forever'),null);
 }finally{if(path.dirname(path.resolve(root))!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('atherpanel-session-'))throw new Error('Unexpected test directory');fs.rmSync(root,{recursive:true,force:true});}
});
