import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {createHandler} from "../src/http-app.ts";
import health from "../api/health.ts";
import review from "../api/review/stream.ts";

test("hosted mode refuses capture tools and accepts the actual HTTPS reviewer origin",async()=>{
 const server=createServer(createHandler({hosted:true,modelAvailable:false}));server.listen(0,"127.0.0.1");await once(server,"listening");
 try{const address=server.address();assert.ok(address&&typeof address!=="string");const base=`http://127.0.0.1:${address.port}`;
  for(const path of ["/capture","/capture.html","/capture.js"]){assert.equal((await fetch(base+path)).status,404);}
  const capture=await fetch(base+"/api/history/capture",{method:"POST",body:"{}"});assert.equal(capture.status,404);
  const response=await fetch(base+"/api/review/stream",{method:"POST",headers:{origin:`https://127.0.0.1:${address.port}`,"content-type":"application/json"},body:JSON.stringify({goal:"NCT12"})});assert.equal(response.status,400);assert.match((await response.json()).error,/NCT/);
 }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
test("Vercel entry points preserve health and streamed request validation",async()=>{
 for(const [handler,method]of [[health,"GET"],[review,"POST"]]as const){const server=createServer(handler);server.listen(0,"127.0.0.1");await once(server,"listening");try{const addr=server.address();assert.ok(addr&&typeof addr!=="string");const response=await fetch(`http://127.0.0.1:${addr.port}/rewritten`,{method,...(method==="POST"?{body:JSON.stringify({goal:"NCT12"}),headers:{"content-type":"application/json"}}:{})});assert.equal(response.status,method==="GET"?200:400);const data=await response.json();assert.ok(method==="GET"?data.status==="ok":data.error);}finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
});
