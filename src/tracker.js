import L from "leaflet";
import { LINES, STATIONS, lineNames, edges, networkMetadata } from "./core.js";
import services from "./data/services.json";
import railShapes from "./data/rail-shapes.json";
import { createTracker } from "./services/tracker.js";

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const color=l=>LINES[l].color;
const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const chip=l=>'<span class="line-chip '+l.toLowerCase()+'" style="background:'+color(l)+'">'+l+'</span>';
const coords=Object.values(STATIONS).map(([lon,lat])=>[lat,lon]);
const mapBounds=L.latLngBounds(coords);
let dataPromise;
function load(){
  if(!dataPromise)dataPromise=Promise.all(["/tracker-trips.json","/tracker-paths.json"].map(async url=>{
    const r=await fetch(url);if(!r.ok)throw Error("Could not load rail timetable data.");return r.json();
  })).then(([data,paths])=>createTracker(data,paths,services,networkMetadata)).catch(e=>{dataPromise=null;throw e});
  return dataPromise;
}
export function trackerPage(){
  return '<div class="radar-toolbar"><div class="radar-count"><strong id="radar-count">—</strong><span>Scheduled trains in service</span></div><div class="radar-time"><span class="radar-clock-label">HAMBURG TIME</span><strong id="radar-clock">—</strong></div><div class="radar-filter" aria-label="Filter rail lines">'+lineNames.map(l=>'<button class="line-chip '+l.toLowerCase()+'" data-radar-line="'+l+'" aria-pressed="true" style="background:'+color(l)+'">'+l+'</button>').join("")+'</div></div><div class="radar-layout"><section class="radar-map-panel"><div class="radar-map-wrap"><div id="radar-map" aria-label="Animated timetable-based train positions"></div><div class="radar-map-label"><span class="radar-indicator"></span> Scheduled estimates <span class="radar-map-divider">·</span> <span>Not GPS</span></div><button id="radar-fit" class="radar-fit" type="button" title="Show the full rail network">Full network</button><div id="radar-mobile-card" class="radar-mobile-card" hidden></div><div id="radar-loading" class="radar-loading" role="status">Loading train positions…</div></div><div class="radar-map-footer"><span>Choose a train marker to view its journey.</span><span>Hamburger Verkehrsverbund GmbH · <a target="_blank" rel="noopener" href="'+esc(networkMetadata.url)+'">Timetable source</a></span></div></section><aside class="radar-sidebar"><div id="radar-inspector"></div><div class="radar-list-head"><h2>Trains in service</h2><span id="radar-visible">—</span></div><div class="radar-search"><input id="radar-search" type="search" placeholder="Find line, station or destination" aria-label="Find a train"></div><div id="radar-list" class="radar-list" aria-label="Scheduled trains"></div></aside></div><p class="radar-note">Positions move with the current Hamburg clock using published arrival and departure times and directional rail shapes. Delays, cancellations and actual vehicle locations are not available. Timetable valid '+esc(networkMetadata.start)+' to '+esc(networkMetadata.end)+'.</p>';
}
export function mountTracker(root){
  const $=s=>root.querySelector(s),active=new Set(lineNames),markers=new Map();
  let disposed=false,tracker=null,frame=null,selected=null,following=false,filter="",listSignature="",detailsSignature="",raf,lastDraw=0;
  const mobile=()=>window.matchMedia("(max-width: 800px)").matches;
  const scrollToMap=()=>{if(mobile())$(".radar-map-wrap").scrollIntoView({block:"start",behavior:"auto"})};
  const map=L.map($("#radar-map"),{zoomControl:true,attributionControl:true,minZoom:8,maxZoom:18,preferCanvas:true,scrollWheelZoom:false}).setView([53.557,10.015],11);
  map.attributionControl.setPrefix(false);
  const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',className:"radar-tiles"}).addTo(map);
  const railLayer=L.layerGroup().addTo(map),stationLayer=L.layerGroup().addTo(map),vehicleLayer=L.layerGroup().addTo(map),routeLayer=L.layerGroup().addTo(map);
  const railByLine={};
  for(const l of lineNames){
    const paths=railShapes.lines[l].map(p=>p.map(([x,y])=>[y,x]));
    railByLine[l]=L.polyline(paths,{color:color(l),weight:2.5,opacity:.65,interactive:false}).addTo(railLayer);
  }
  const stationRenderer=L.canvas({padding:.4});
  function stations(){
    stationLayer.clearLayers();
    if(map.getZoom()<11)return;
    Object.entries(STATIONS).forEach(([name,[lon,lat]])=>{
      if(!edges[name]?.some(e=>active.has(e.line)))return;
      L.circleMarker([lat,lon],{radius:map.getZoom()>=13?3.5:2,weight:1,color:"#59636c",fillColor:"#fff",fillOpacity:1,renderer:stationRenderer}).bindTooltip(name,{direction:"top",className:"radar-station-label"}).addTo(stationLayer);
    });
  }
  const hideLoading=()=>{$("#radar-loading").hidden=true};
  tiles.on("tileerror",()=>{if(!disposed)$("#radar-map").classList.add("tiles-imperfect")});
  map.on("zoomend",stations);map.on("dragstart",()=>{following=false;detailsSignature=""});
  stations();
  function filterLines(){
    for(const [l,layer] of Object.entries(railByLine))if(active.has(l))railLayer.addLayer(layer);else railLayer.removeLayer(layer);
    stations();listSignature="";detailsSignature="";if(frame)draw(frame,true);
  }
  root.querySelectorAll("[data-radar-line]").forEach(b=>b.onclick=()=>{
    const l=b.dataset.radarLine;active.has(l)?active.delete(l):active.add(l);b.classList.toggle("off",!active.has(l));b.setAttribute("aria-pressed",active.has(l));filterLines();
  });
  $("#radar-fit").onclick=()=>{following=false;detailsSignature="";map.fitBounds(mapBounds,{padding:[22,22]})};
  $("#radar-search").oninput=e=>{filter=e.target.value.toLowerCase().trim();listSignature="";if(frame)draw(frame,true)};
  const trainIcon=v=>L.divIcon({className:"radar-marker",iconSize:[44,44],iconAnchor:[22,22],html:'<div class="radar-train" style="--train-color:'+color(v.line)+'"><span class="train-front"><i></i><i></i></span><b>'+v.line+'</b><span class="train-direction" style="transform:rotate('+v.bearing+'deg)"></span></div>'});
  function select(id,zoom=false){
    selected=id;following=false;detailsSignature="";listSignature="";routeLayer.clearLayers();
    if(!frame)return;
    const v=frame.vehicles.find(v=>v.id===id);
    if(v){if(zoom)map.setView([v.lat,v.lon],Math.max(map.getZoom(),13),{animate:true});L.polyline(tracker.paths[v.shape].map(([x,y])=>[y,x]),{color:color(v.line),weight:5,opacity:.85,interactive:false}).addTo(routeLayer)}
    draw(frame,true);if(zoom)scrollToMap();
  }
  function renderDetails(v){
    const signature=v?[v.id,v.index,v.stopped,following].join(":"):"none";
    const p=$("#radar-inspector"),mobileCard=$("#radar-mobile-card");
    if(signature===detailsSignature)return;
    detailsSignature=signature;
    if(!v){mobileCard.hidden=true;mobileCard.replaceChildren();p.innerHTML='<div class="radar-empty"><span class="radar-empty-icon" aria-hidden="true">↗</span><h2>Follow a train</h2><p>Select a marker or a train in the list to see its route, next stop and scheduled arrival.</p></div>';return}
    const start=Math.max(0,v.index-1),end=Math.min(v.stops.length,v.index+5);
    p.innerHTML='<div class="radar-detail"><div class="radar-detail-top">'+chip(v.line)+'<button class="radar-close" aria-label="Deselect train">×</button></div><h2>'+esc(v.destination)+'</h2><p class="radar-origin">'+esc(v.origin)+' → '+esc(v.terminal)+'</p><div class="radar-status"><span>'+ (v.stopped?'At station':'Next stop')+'</span><strong>'+esc(v.nextStation)+'</strong><span>'+(v.stopped?'Departs ':'Arrives ')+time.format(v.stopped?v.nextDeparture:v.nextArrival)+' · scheduled</span></div><div class="radar-progress"><span style="width:'+Math.round(v.progress*100)+'%;background:'+color(v.line)+'"></span></div><div class="radar-journey" style="--journey-color:'+color(v.line)+'">'+v.stops.slice(start,end).map((s,i)=>'<div class="radar-stop '+(start+i<v.index?'passed':start+i===v.nextIndex?'current':'')+'"><i></i><span>'+esc(s.name)+'</span><time>'+time.format(s.arrival)+'</time></div>').join("")+'</div><button class="outline radar-follow">'+(following?'Stop following':'Follow on map')+'</button></div>';
    const toggleFollowing=()=>{following=!following;detailsSignature="";const current=frame?.vehicles.find(x=>x.id===selected)||v;if(following){map.setView([current.lat,current.lon],Math.max(12,map.getZoom()));scrollToMap()}draw(frame,true)};
    p.querySelector(".radar-close").onclick=()=>select(null);
    p.querySelector(".radar-follow").onclick=toggleFollowing;
    mobileCard.hidden=false;
    mobileCard.innerHTML='<div class="radar-mobile-train">'+chip(v.line)+'<div><strong>'+esc(v.destination)+'</strong><span>'+(v.stopped?'At ':'Next: ')+esc(v.nextStation)+'</span></div><button type="button" class="radar-mobile-close" aria-label="Deselect train">×</button></div><div class="radar-mobile-actions"><button type="button" class="outline radar-mobile-details">Journey details</button><button type="button" class="primary radar-mobile-follow">'+(following?'Stop following':'Follow train')+'</button></div>';
    mobileCard.querySelector(".radar-mobile-close").onclick=()=>select(null);
    mobileCard.querySelector(".radar-mobile-follow").onclick=toggleFollowing;
    mobileCard.querySelector(".radar-mobile-details").onclick=()=>p.scrollIntoView({block:"start",behavior:"auto"});
  }
  function draw(f,force=false){
    if(disposed)return;
    const visible=f.vehicles.filter(v=>active.has(v.line)),ids=new Set(visible.map(v=>v.id));
    if(selected&&!ids.has(selected)){selected=null;following=false;routeLayer.clearLayers();detailsSignature="";listSignature=""}
    for(const [id,m] of markers)if(!ids.has(id)){vehicleLayer.removeLayer(m);markers.delete(id)}
    for(const v of visible){
      let m=markers.get(v.id);
      if(!m){m=L.marker([v.lat,v.lon],{icon:trainIcon(v),keyboard:true,title:v.line+" toward "+v.destination,alt:v.line+" toward "+v.destination, riseOnHover:true}).on("click",()=>select(v.id)).addTo(vehicleLayer);markers.set(v.id,m)}
      else m.setLatLng([v.lat,v.lon]);
      const el=m.getElement();if(el){el.classList.toggle("selected",v.id===selected);el.classList.toggle("stopped",v.stopped);const dir=el.querySelector(".train-direction");if(dir)dir.style.transform="rotate("+v.bearing+"deg)"}
      if(v.id===selected){m.setZIndexOffset(1000);if(following)map.panTo([v.lat,v.lon],{animate:false})}else m.setZIndexOffset(0);
    }
    $("#radar-count").textContent=f.available?f.vehicles.length:"—";
    $("#radar-visible").textContent=visible.length+" filtered";
    const s=visible.find(v=>v.id===selected);
    renderDetails(s);
    if(s){const progress=$("#radar-inspector .radar-progress span");if(progress)progress.style.width=Math.round(s.progress*100)+"%"}
    const list=visible.filter(v=>!filter||[v.line,v.origin,v.destination,v.nextStation,v.terminal].some(x=>String(x).toLowerCase().includes(filter))).sort((a,b)=>a.line.localeCompare(b.line,undefined,{numeric:true})||a.destination.localeCompare(b.destination)||a.nextArrival-b.nextArrival);
    const signature=list.map(v=>v.id+":"+v.nextIndex+":"+v.stopped).join("|")+":"+selected+":"+filter+":"+f.available;
    if(signature!==listSignature||force){
      listSignature=signature;
      const container=$("#radar-list");const scroll=container.scrollTop;
      container.innerHTML=list.length?list.map(v=>'<button class="radar-list-item '+(v.id===selected?'selected':'')+'" data-train="'+esc(v.id)+'" aria-pressed="'+(v.id===selected)+'">'+chip(v.line)+'<span><b>'+esc(v.destination)+'</b><small>'+(v.stopped?'At ':'Next: ')+esc(v.nextStation)+'</small></span><span class="radar-list-arrow">›</span></button>').join(""):'<p class="radar-list-empty">'+(!f.available?'The published timetable does not cover this date.':visible.length?'No trains match your search.':'No scheduled trains for the selected lines right now.')+'</p>';
      container.scrollTop=scroll;
      container.querySelectorAll("[data-train]").forEach(b=>b.onclick=()=>select(b.dataset.train,true));
    }
  }
  function animate(timestamp){
    if(disposed)return;
    if(timestamp-lastDraw>=200){
      lastDraw=timestamp;const now=new Date();
      $("#radar-clock").textContent=clock.format(now);
      frame=tracker.frame(now);draw(frame);
    }
    raf=requestAnimationFrame(animate);
  }
  $("#radar-clock").textContent=clock.format(new Date());
  renderDetails(null);
  load().then(t=>{if(disposed)return;tracker=t;frame=tracker.frame(new Date());draw(frame,true);hideLoading();raf=requestAnimationFrame(animate)}).catch(e=>{if(!disposed){$("#radar-loading").textContent=e.message+" Try refreshing the page.";$("#radar-count").textContent="—"}});
  return {destroy(){disposed=true;cancelAnimationFrame(raf);map.remove()}};
}
