const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const response=(data,status=200)=>json(data,status);
const providerBase="https://hvv.efa.de/efa/";
const lookupName={"Hauptbahnhof":"Hamburg Hauptbahnhof","Airport":"Hamburg Airport","Altona":"Hamburg Altona","Bergedorf":"Hamburg Bergedorf","Harburg":"Hamburg Harburg"};
let cache=new Map();
async function efa(path,params){const url=providerBase+path+"?"+new URLSearchParams(params);const r=await fetch(url,{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error("HVV EFA returned HTTP "+r.status);return await r.json()}
async function liveDepartures(station){
 if(!Object.hasOwn(STATIONS,station))throw Error("Choose a station in the selected network");
 let cached=cache.get(station);if(cached&&Date.now()-cached.at<30000)return cached.value;
 const name=lookupName[station]||"Hamburg "+station;
 let places=await efa("XML_STOPFINDER_REQUEST",{outputFormat:"RapidJSON",locationServerActive:"1",type_sf:"stop",name_sf:name});
 const locations=places.locations||places.stopFinder?.points||[];
 if(!Array.isArray(locations)||!locations.length)throw Error("No matching station found by HVV");
 const norm=s=>String(s||"").toLowerCase().replace(/hamburg|\(.*?\)|[^a-zäöüß]/g,"");
 const found=locations.find(x=>norm(x.name)===norm(station)||norm(x.disassembledName)===norm(station))||locations[0];
 const id=found.id||found.properties?.stopId;if(!id)throw Error("No station identifier returned");
 const feed=await efa("XML_DM_REQUEST",{outputFormat:"RapidJSON",stateless:"1",type_dm:"any",name_dm:String(id),mode:"direct",useRealtime:"1",limit:"12"});
 if(!Array.isArray(feed.stopEvents))throw Error("Departure feed returned an unexpected response");
 const departures=feed.stopEvents.slice(0,12).map(x=>{const planned=x.departureTimePlanned,estimated=x.departureTimeEstimated,used=estimated||planned;const p=Date.parse(planned),e=Date.parse(estimated);return {line:x.transportation?.number||x.transportation?.description||"—",destination:x.transportation?.destination?.name||"Unknown",time:used&&Number.isFinite(Date.parse(used))?new Date(used).toLocaleTimeString("en-GB",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit"}):"—",delay:Number.isFinite(p)&&Number.isFinite(e)?Math.round((e-p)/60000):null,planned:planned||null,estimated:estimated||null}});
 const value={ok:true,source:"HVV EFA (unofficial keyless interface)",station:found.name||name,fetchedAt:new Date().toISOString(),departures};cache.set(station,{at:Date.now(),value});return value;
}
const sampleLabel="Synthetic demonstration records; not observed public transport data";
const schema=(properties={},required=[])=>({type:"object",properties,required,additionalProperties:false});
const toolList=[
{name:"get_network_stats",description:"Summarize synthetic demonstration delay and cancellation records.",inputSchema:schema()},
{name:"get_line_reliability",description:"Retrieve demo reliability metrics for a selected line.",inputSchema:schema({line:{type:"string",enum:lineNames}},["line"])},
{name:"predict_delay",description:"Estimate mean delay using regression trained on synthetic demonstration records; experimental only.",inputSchema:schema({line:{type:"string",enum:lineNames},hour:{type:"integer",minimum:0,maximum:23},day:{type:"integer",minimum:0,maximum:6,description:"Sunday=0, Saturday=6"}},["line","hour","day"])},
{name:"get_reachable_stations",description:"Estimate station reachability using an approximate network graph, not official routing.",inputSchema:schema({origin:{type:"string",enum:stationNames},minutes:{type:"integer",minimum:1,maximum:120}},["origin","minutes"])},
{name:"get_station_departures",description:"Look up current departures from the public keyless HVV EFA endpoint. Explicitly reports source errors.",inputSchema:schema({station:{type:"string",enum:stationNames}},["station"])}
];
async function runTool(name,args={}){
 if(!args||typeof args!=="object"||Array.isArray(args))throw Error("Arguments must be an object");
 switch(name){
 case "get_network_stats":{let a=analytics(DEMO);return {source:sampleLabel,count:a.count,onTime:a.onTime,avg:a.avg,cancelled:a.cancelled,lines:a.lines}}
 case "get_line_reliability":{if(!lineNames.includes(args.line))throw Error("Invalid line");return {source:sampleLabel,...analytics(DEMO).lines.find(l=>l.line===args.line)}}
 case "predict_delay":return {source:sampleLabel,...predict(args.line,args.hour,args.day)};
 case "get_reachable_stations":{if(!Number.isInteger(args.minutes)||args.minutes<1||args.minutes>120)throw Error("minutes must be an integer between 1 and 120");return {source:"Approximate selected network; not an official timetable",origin:args.origin,minutes:args.minutes,stations:reach(args.origin,args.minutes)}}
 case "get_station_departures":return await liveDepartures(args.station);
 default:throw Error("Unknown tool");
 }
}
const rpc=(id,result)=>({jsonrpc:"2.0",id:id??null,result});
async function mcp(body){
 const id=body?.id, method=body?.method;
 if(body?.jsonrpc!=="2.0"||typeof method!=="string")return json({jsonrpc:"2.0",id:id??null,error:{code:-32600,message:"Invalid Request"}});
 if(method==="server/discover")return json(rpc(id,{supportedVersions:["2026-07-28"],capabilities:{tools:{}}}));
 if(method==="initialize")return json(rpc(id,{protocolVersion:body.params?.protocolVersion||"2026-07-28",capabilities:{tools:{}},serverInfo:{name:"hamburg-in-motion",version:"0.1.0"}}));
 if(method==="notifications/initialized")return new Response(null,{status:202});
 if(method==="ping")return json(rpc(id,{}));
 if(method==="tools/list")return json(rpc(id,{tools:toolList}));
 if(method==="tools/call"){try{const result=await runTool(body.params?.name,body.params?.arguments);return json(rpc(id,{content:[{type:"text",text:JSON.stringify(result)}],isError:false}))}catch(e){return json(rpc(id,{content:[{type:"text",text:e.message}],isError:true}))}}
 return json({jsonrpc:"2.0",id:id??null,error:{code:-32601,message:"Method not found"}});
}
export default {async fetch(request){
 const url=new URL(request.url);
 if(url.pathname==="/"&&request.method==="GET")return new Response(HTML,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
 if(url.pathname==="/favicon.ico")return new Response(null,{status:204});
 if(url.pathname==="/api/departures"&&request.method==="GET"){try{return json(await liveDepartures(url.searchParams.get("station")))}catch(e){return json({ok:false,error:e.message},502)}}
 if(url.pathname==="/api/tool"&&request.method==="POST"){try{let b=await request.json();return json(await runTool(b.name,b.arguments))}catch(e){return json({error:e.message},400)}}
 if(url.pathname==="/mcp"&&request.method==="POST"){try{return await mcp(await request.json())}catch(e){return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}})}}
 return new Response("Not found",{status:404});
}};
