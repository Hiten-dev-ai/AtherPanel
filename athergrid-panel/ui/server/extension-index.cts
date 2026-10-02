import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import yauzl = require("yauzl");
const pending = new Map<string, Promise<any>>();
const descriptors = new Map<string, { fingerprint:string; data:any }>();
const normalize = (name:string) => name.toLowerCase().replace(/[^a-z0-9]/g,"");
const identity = (file:string) => { const stat=fs.statSync(file); return {sizeBytes:stat.size,mtimeMs:stat.mtimeMs,ctimeMs:stat.ctimeMs}; };

export async function readDescriptor(file:string) {
  const fingerprint=JSON.stringify(identity(file)), cached=descriptors.get(file);
  if(cached?.fingerprint===fingerprint) return cached.data;
  const data:any = await new Promise(resolve => {
    yauzl.open(file,{lazyEntries:true,autoClose:true},(error,zip)=>{
      if(error || !zip) return resolve({});
      let settled=false;
      const finish=(value:any)=>{ if(settled)return; settled=true;zip.close();resolve(value); };
      zip.on("error",()=>finish({}));zip.on("end",()=>finish({}));
      zip.on("entry",entry=>{
        if(!["plugin.yml","paper-plugin.yml","fabric.mod.json","META-INF/mods.toml"].includes(entry.fileName) || entry.uncompressedSize>131072) return zip.readEntry();
        zip.openReadStream(entry,(error,stream)=>{
          if(error || !stream)return finish({});
          const chunks:Buffer[]=[];let bytes=0;
          stream.on("error",()=>finish({}));stream.on("data",chunk=>{bytes+=chunk.length;if(bytes>131072){stream.destroy();finish({});}else chunks.push(chunk);});
          stream.on("end",()=>{
            try {
              const text=Buffer.concat(chunks).toString("utf8");
              if(entry.fileName==="fabric.mod.json") { const m=JSON.parse(text);finish({name:m.name||m.id,version:m.version,description:m.description||""}); }
              else {
                const field=(key:string)=>text.match(new RegExp("^"+key+"\\s*[:=]\\s*['\"]?([^'\"\\r\\n]+)","m"))?.[1]?.trim();
                finish({name:field("name")||field("displayName"),version:field("version"),description:field("description")||""});
              }
            } catch { finish({}); }
          });
        });
      });zip.readEntry();
    });
  });
  descriptors.set(file,{fingerprint,data});
  if(descriptors.size>500) descriptors.delete(descriptors.keys().next().value!);
  return data;
}

export function needsIndex(dir:string,files:string[],index:any) {
  if (Object.keys(index.byFilename||{}).some(filename=>!files.includes(filename))) return true;
  return files.some(filename=>{
    const item=index.byFilename?.[filename], stat=identity(path.join(dir,filename));
    return !item || !item.sha1 || Object.entries(stat).some(([key,value])=>item[key]!==value) ||
      (!item.lookupAt && Date.now()>(item.retryAfter||0));
  });
}
async function sha1(file:string) {
  const hash=crypto.createHash("sha1");
  for await(const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

export function syncInstalledIndex(dir:string,isMod=false,force=false,options:any={}) {
  if(pending.has(dir)) return pending.get(dir)!;
  const work=(async()=>{
    if(!fs.existsSync(dir))return {version:2,items:{},byFilename:{},bySlug:{}};
    const meta=path.join(dir,".athergrid_installed.json");
    let old:any={};try{old=JSON.parse(fs.readFileSync(meta,"utf8"));}catch{}
    const index:any={version:2,updatedAt:new Date().toISOString(),items:{},byFilename:{},bySlug:{}};
    const files=fs.readdirSync(dir).filter(name=>/\.jar(?:\.disabled)?$/i.test(name)).sort();
    const lookup:any[]=[];
    for(const filename of files) {
      const file=path.join(dir,filename), stat=identity(file), previous=old.byFilename?.[filename]||{};
      const unchanged=Object.entries(stat).every(([key,value])=>previous[key]===value);
      const hash=unchanged&&previous.sha1 ? previous.sha1 : await sha1(file);
      if (JSON.stringify(stat)!==JSON.stringify(identity(file))) throw new Error("An extension changed during indexing. Retry metadata sync.");
      const jar=await readDescriptor(file);
      const item={...(previous.sha1===hash?previous:{}),filename,sha1:hash,...stat,localName:jar.name||filename.replace(/\.jar(?:\.disabled)?$/i,""),localVersion:jar.version||""};
      index.byFilename[filename]=item;
      if(force || previous.sha1!==hash || !previous.lookupAt && Date.now()>(previous.retryAfter||0)) lookup.push(item);
    }
    const request=async(url:string,init:any={})=>{
      const response=await (options.fetch||fetch)("https://api.modrinth.com/v2/"+url,{...init,headers:{"User-Agent":"AtherPanel/2.3 (https://panel.athergrid.dev)","Content-Type":"application/json"},signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw new Error("Marketplace metadata is unavailable ("+response.status+").");
      return response.json();
    };
    let failure:Error|undefined;
    try {
      options.phase?.("Matching installed JAR hashes");
      const matches:any={};
      for(let i=0;i<lookup.length;i+=50)Object.assign(matches,await request("version_files",{method:"POST",body:JSON.stringify({hashes:lookup.slice(i,i+50).map(item=>item.sha1),algorithm:"sha1"})}));
      const ids=[...new Set(Object.values(matches).map((v:any)=>v.project_id))];
      const projects:any={};
      for(let i=0;i<ids.length;i+=50)for(const project of await request("projects?ids="+encodeURIComponent(JSON.stringify(ids.slice(i,i+50)))))projects[project.id]=project;
      const unmatched:any[]=[];
      for(const item of lookup) {
        const version=matches[item.sha1], project=version&&projects[version.project_id];
        if(version && project)Object.assign(item,{projectId:project.id,slug:project.slug,title:project.title,iconUrl:project.icon_url||"",version:version.version_number,versionId:version.id,source:"modrinth",verifiedOnModrinth:true,lookupAt:Date.now(),retryAfter:0});
        else unmatched.push(item);
      }
      options.phase?.("Matching imported plugin names");
      // Bounded background batches; ambiguous names remain custom extensions.
      const candidates=unmatched.slice(0,24);
      await Promise.all(Array.from({length:3},async(_,worker)=>{
        for(let i=worker;i<candidates.length;i+=3) {
          const item=candidates[i];
          try {
            const search=await request("search?"+new URLSearchParams({query:item.localName,facets:JSON.stringify([[`project_type:${isMod?"mod":"plugin"}`]]),limit:"20"}));
            const exact=(search.hits||[]).filter((hit:any)=>normalize(hit.title)===normalize(item.localName)||normalize(hit.slug)===normalize(item.localName));
            const match=exact.length===1?exact[0]:null;
            // Name matches provide presentation/association, not a verified binary version.
            Object.assign(item,{projectId:match?.project_id||null,slug:match?.slug||"",title:match?.title||item.localName,iconUrl:match?.icon_url||"",version:item.localVersion,versionId:null,source:match?"name-match":"custom",verifiedOnModrinth:false,lookupAt:Date.now(),retryAfter:0});
          } catch { item.lookupAt=0;item.retryAfter=Date.now()+60_000; }
        }
      }));
    } catch(error) { failure=error as Error;for(const item of lookup){item.lookupAt=0;item.retryAfter=Date.now()+60_000;} }
    for(const item of Object.values(index.byFilename) as any[]) {
      if(item.projectId)index.items[item.projectId]=item;
      if(item.slug&&item.projectId)index.bySlug[item.slug]=item.projectId;
    }
    const temp=meta+"."+crypto.randomUUID()+".tmp";
    try{fs.writeFileSync(temp,JSON.stringify(index,null,2),{mode:0o600});fs.renameSync(temp,meta);}finally{fs.rmSync(temp,{force:true});}
    if(failure)throw failure;
    return index;
  })();
  pending.set(dir,work);void work.finally(()=>{if(pending.get(dir)===work)pending.delete(dir);}).catch(()=>{});
  return work;
}
