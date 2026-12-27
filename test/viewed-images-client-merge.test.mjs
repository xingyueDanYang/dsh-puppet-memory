// 2026-12-23：看过的图片 client 并入 pupppet-memory 后的烟测：同一模块里能注册 conversation.view，中文读图 + 出处/引用筛。
import fs from "node:fs";
import vm from "node:vm";
const src = fs.readFileSync(new URL("../client.js", import.meta.url), "utf8");
let loaded=[]; const sandbox={fetch:async()=>({ok:false,status:404,json:async()=>({})}),window:{__ModuleLoader__:{load(e){loaded.push(e)}}},console};
vm.createContext(sandbox); new vm.Script(src,{filename:"client.js"}).runInContext(sandbox);
let fail=0,pass=0; const ok=(n,c,x="")=>{if(c)pass++;else{fail++;console.log("✗ "+n+(x?" — "+x:""))}};
const entry=loaded[0];
const ReactStub={createElement(){return null},Fragment:Symbol("Fragment"),useCallback(f){return f},useEffect(){},useMemo(f){return f()},useRef(v){return{current:v}},useState(v){return[typeof v==="function"?v():v,()=>{}]}};
const mod=entry.factory(n=>{if(n==="react")return ReactStub;throw Error("require "+n)});
ok("entry id 是 dsh-puppet-memory",entry.id==="dsh-puppet-memory",entry.id);
ok("inject 含 locale/uiConversation",JSON.stringify(mod.inject)===JSON.stringify(["slots","locale","uiConversation"]),JSON.stringify(mod.inject));
let registered=[]; let dictionaries={};
const slots={inject(name,cb){return cb()},register(spec,comp){registered.push({spec,comp});return()=>{}}};
const ctx={get(n){return n==="slots"?slots:undefined},slots,effect(fn){return fn()},locale:{register(ns,d){dictionaries[ns]=d;return()=>{}},bind(ns){return k=>dictionaries[ns]?.zh?.[k]??k}},uiConversation:{imageUrl(){return "blob:x"},peekImageUrl(){}}};
mod.apply(ctx);
const view=registered.find(x=>x.spec?.name==="conversation.view");
ok("注册了看过的图片标签",!!view,JSON.stringify(registered.map(x=>x.spec?.name)));
ok("标签中文名已改成语义更全的「图片」",view?.spec?.label?.()==="图片",view?.spec?.label?.());
const dict=dictionaries[view?.spec?.locale];
ok("中文读图筛选标签",dict?.zh?.["card.source.read_image"]==="读图",dict?.zh?.["card.source.read_image"]);
ok("新增出处筛选文案",dict?.zh?.["filter.provenance"]==="出处"&&dict?.zh?.["filter.provenance.with"]==="已记入木偶记忆",JSON.stringify(dict?.zh).slice(0,200));
ok("新增引用筛选文案",dict?.zh?.["filter.quote"]==="引用"&&dict?.zh?.["filter.quote.verbatim"]==="原文"&&dict?.zh?.["filter.quote.paraphrase"]==="转述");
ok("记忆库来源译文",dict?.zh?.["card.source.memory"]==="记忆库",dict?.zh?.["card.source.memory"]);
ok("中文词典不再有 read_image 文案",!Object.values(dict?.zh||{}).includes("read_image"));
ok("中文词典键与英文一致",JSON.stringify(Object.keys(dict?.zh||{}).sort())===JSON.stringify(Object.keys(dict?.en||{}).sort()));
ok("client 里有出处/引用的 state 与过滤",/provenanceFilter/.test(src)&&/quoteFilter/.test(src)&&/PROVENANCE_FILTER_OPTIONS/.test(src));
// 2026-12-27（DSH 0.4.0-rc.1）：conversation.view 的输入框浮层要自己延伸到输入框下方，旧 data 属性已移除。
const rootCss=(src.match(/\.dsh-viw-root\s*\{([^}]*)\}/)||[])[1]||"";
ok("DSH 0.4：画廊根节点不再使用被移除的 composer overlay 标记",!src.includes("data-conversation-composer-overlay"));
ok("DSH 0.4：画廊根节点按新规范下探到输入框下方",/z-index:\s*1\s*;/.test(rootCss)&&/flex:\s*1 1 0\s*;/.test(rootCss)&&/margin-block:\s*1px calc\(-1 \* var\(--dsh-composer-height,\s*152px\)\)\s*;/.test(rootCss)&&!/(^|[;\s])height:\s*100%\s*;/.test(rootCss),rootCss.slice(0,220));
ok("DSH 0.4：滚动区仍留出输入框高度余量",/--dsh-viw-clearance:\s*calc\(var\(--dsh-composer-height, 152px\) \+ 24px\)\s*;/.test(rootCss));
if(fail){console.log(`❌ viewed-images-client-merge：${pass} 过，${fail} 失败`);process.exit(1)}
console.log(`✅ viewed-images-client-merge：${pass} 项全过`);