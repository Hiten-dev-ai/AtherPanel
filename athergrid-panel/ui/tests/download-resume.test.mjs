import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{downloadRelease}=require('../dist-server/releases.cjs');
test('Interrupted downloads resume at the received byte and still verify the full checksum',async()=>{
  const jar=Buffer.alloc(16000,3);jar.write('PK\x03\x04');const original=global.fetch;let calls=0;
  global.fetch=async(_url,options)=>{
    calls++;
    if(calls===1){let read=0;return new Response(new ReadableStream({pull(c){if(read++===0)c.enqueue(jar.subarray(0,6000));else c.error(Error('socket lost'));}}),{headers:{'content-length':jar.length,etag:'"fixture"'}});}
    assert.equal(options.headers.Range,'bytes=6000-');assert.equal(options.headers['If-Range'],'"fixture"');
    return new Response(jar.subarray(6000),{status:206,headers:{'content-range':'bytes 6000-15999/16000','content-length':10000}});
  };
  try{const output=await downloadRelease({url:'https://fill-data.papermc.io/test.jar',size:jar.length,checksums:{sha256:crypto.createHash('sha256').update(jar).digest('hex')}});assert.deepEqual(output,jar);assert.equal(calls,2);}finally{global.fetch=original;}
});
