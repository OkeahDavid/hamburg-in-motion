import { Map as LibreMap, setWorkerUrl } from "maplibre-gl";
import L from "leaflet";
import { LINES, STATIONS, edges } from "./core.js";
import shapes from "./data/rail-shapes.json";
setWorkerUrl("/maplibre-gl-worker.mjs");
const majorNames=new Set(["Hauptbahnhof","Altona","Bergedorf","Barmbek","Airport","Harburg","Blankenese","Niendorf Markt","Volksdorf","Aumühle","Neugraben","Elbgaustraße","Ohlsdorf","Pinneberg","Norderstedt Mitte","Stade","Buxtehude","Wedel"]);
const coords=Object.values(STATIONS), bounds=[[Math.min(...coords.map(p=>p[0])),Math.min(...coords.map(p=>p[1]))],[Math.max(...coords.map(p=>p[0])),Math.max(...coords.map(p=>p[1]))]];
const featureCollection=features=>({type:"FeatureCollection",features});
const railData=active=>featureCollection(Object.entries(shapes.lines).filter(([l])=>active.has(l)).map(([line,coordinates])=>({type:"Feature",properties:{line,color:LINES[line].color},geometry:{type:"MultiLineString",coordinates}})));
function colorFor(n,current,reachMap){const m=reachMap?.[n];return reachMap?(m===undefined?"#a3afbf":m<=15?"#197349":m<=30?"#156db0":m<=45?"#d28b18":"#c44252"):(n===current?"#cf1534":"#fffefa")}
function stationData(active,current,reachMap){return featureCollection(Object.entries(STATIONS).filter(([n])=>n===current||edges[n]?.some(e=>active.has(e.line))).map(([name,coordinates])=>({type:"Feature",properties:{name,label:majorNames.has(name)||name===current?name:"",selected:name===current,fill:colorFor(name,current,reachMap),major:majorNames.has(name)},geometry:{type:"Point",coordinates}})))}
export function mountRailMap({container,canvas,status,info,active,current,reachMap,onStation,controls,buttons}){
  let map=null,raster=null,disposed=false,fallbackCleanup=null,ready=false,timeout;
  const updateInfo=n=>{info.textContent=n+(reachMap?.[n]!=null?" · "+reachMap[n]+" min":"")};
  const select=n=>{current=n;updateInfo(n);onStation(n);if(map&&ready)map.getSource("stations")?.setData(stationData(active,current,reachMap));raster?.updateStations()};
  const syncButtons=()=>buttons.forEach(b=>{b.classList.toggle("off",!active.has(b.dataset.line));b.setAttribute("aria-pressed",active.has(b.dataset.line))});
  function updateSources(){raster?.update();if(!map||!ready)return;map.getSource("rail")?.setData(railData(active));map.getSource("stations")?.setData(stationData(active,current,reachMap))}
  function geometryOnly(){if(disposed||fallbackCleanup)return;clearTimeout(timeout);raster?.destroy();raster=null;container.hidden=true;canvas.hidden=false;status.textContent="Basemap unavailable · published GTFS route geometry";fallbackCleanup=drawFallback(canvas,active,()=>current,select,reachMap,controls,info)}
  function fallback(){
    if(disposed||raster||fallbackCleanup)return;
    clearTimeout(timeout);map?.remove();map=null;ready=false;
    // A standard raster map still works in browsers without WebGL2.
    container.replaceChildren();status.textContent="Loading geographic basemap…";
    try{raster=mountRaster({container,status,info,active,current:()=>current,select,updateInfo,reachMap,controls,onUnavailable:geometryOnly})}
    catch(error){console.warn("Raster basemap unavailable",error);geometryOnly()}
  }
  buttons.forEach(b=>b.onclick=()=>{const line=b.dataset.line;active.has(line)?active.delete(line):active.add(line);syncButtons();updateSources()});syncButtons();
  try{
    map=new LibreMap({container,style:"https://tiles.openfreemap.org/styles/positron",center:[10.0,53.55],zoom:9.6,minZoom:7,maxZoom:17,attributionControl:{compact:false},scrollZoom:false,dragRotate:false,pitchWithRotate:false,renderWorldCopies:false});
    const fit=()=>map?.fitBounds(bounds,{padding:34,duration:0,maxZoom:11});
    fit();controls.plus.onclick=()=>map?.zoomIn();controls.minus.onclick=()=>map?.zoomOut();controls.reset.onclick=fit;
    timeout=setTimeout(()=>{if(!ready)fallback()},14000);
    map.on("load",()=>{if(disposed||!map)return;try{
      clearTimeout(timeout);
      map.addSource("rail",{type:"geojson",data:railData(active)});
      map.addLayer({id:"rail-casing",type:"line",source:"rail",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#ffffff","line-width":["interpolate",["linear"],["zoom"],8,3,14,7],"line-opacity":0.72}});
      map.addLayer({id:"rail-lines",type:"line",source:"rail",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":["get","color"],"line-width":["interpolate",["linear"],["zoom"],8,1.8,14,4.4],"line-opacity":reachMap ? .7 : .95}});
      map.addSource("stations",{type:"geojson",data:stationData(active,current,reachMap)});
      map.addLayer({id:"rail-stations",type:"circle",source:"stations",paint:{"circle-radius":["case",["get","selected"],6,["get","major"],3.7,2.4],"circle-color":["get","fill"],"circle-stroke-width":["case",["get","selected"],2,1.1],"circle-stroke-color":"#172f4a"}});
      map.addLayer({id:"station-labels",type:"symbol",source:"stations",layout:{"text-field":["step",["zoom"],["get","label"],12,["get","name"]],"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],8,10,13,12],"text-anchor":"top","text-offset":[0,.7],"text-optional":true},paint:{"text-color":"#152f4e","text-halo-color":"#fffefa","text-halo-width":1.7}});
      ready=true;status.textContent="Published rail routes · not live train positions";
      map.on("click","rail-stations",e=>{const n=e.features?.[0]?.properties?.name;if(n)select(n)});
      map.on("mouseenter","rail-stations",e=>{map.getCanvas().style.cursor="pointer";const n=e.features?.[0]?.properties?.name;if(n)updateInfo(n)});
      map.on("mouseleave","rail-stations",()=>{map.getCanvas().style.cursor="";updateInfo(current)});
      // Explicitly show attribution even if the style's own source attribution changes.
      fit();
    }catch(error){console.warn("Map geometry unavailable",error);fallback()}});
    map.on("error",e=>{if(!ready&&e.error?.message?.includes("style")){console.warn("Basemap style unavailable",e.error);fallback()}});
  }catch(error){console.warn("WebGL map unavailable",error);fallback()}
  return {setSelected(n){current=n;updateInfo(n);updateSources();if(map&&ready)map.easeTo({center:STATIONS[n],zoom:Math.max(map.getZoom(),11),duration:450});raster?.focus(n)},destroy(){disposed=true;clearTimeout(timeout);map?.remove();raster?.destroy();fallbackCleanup?.()}};
}
// OpenStreetMap's public standard tiles are requested only for the visible
// interactive map. Keep browser caching and the site's Referer intact.
function mountRaster({container,status,info,active,current,select,updateInfo,reachMap,controls,onUnavailable}){
  const toLatLng=([lon,lat])=>[lat,lon];
  const map=L.map(container,{zoomControl:false,scrollWheelZoom:false,attributionControl:true,minZoom:7,maxZoom:17,zoomSnap:.25});
  map.attributionControl.setPrefix(false);
  const fit=()=>map.fitBounds(bounds.map(toLatLng),{padding:[34,34],maxZoom:11,animate:false});
  fit();
  const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:19,noWrap:true,keepBuffer:1});
  let tileLoaded=false;
  const timer=setTimeout(()=>{if(!tileLoaded)onUnavailable()},14000);
  tiles.on("tileload",()=>{tileLoaded=true;clearTimeout(timer);status.textContent="Published rail routes · not live train positions"});
  tiles.addTo(map);
  const routes=L.layerGroup().addTo(map),stations=L.layerGroup().addTo(map);
  function updateStations(){
    stations.clearLayers();
    for(const f of stationData(active,current(),reachMap).features){
      const {name,selected,major,fill}=f.properties;
      const marker=L.circleMarker(toLatLng(f.geometry.coordinates),{radius:selected?6:major?3.7:2.5,color:"#172f4a",weight:selected?2:1,fillColor:fill,fillOpacity:1});
      const label=document.createElement("span");label.textContent=name;
      marker.bindTooltip(label,{direction:"top",offset:[0,-4],permanent:selected,className:"rail-tooltip"});
      marker.on("click",()=>select(name));marker.on("mouseover",()=>updateInfo(name));marker.on("mouseout",()=>updateInfo(current()));
      stations.addLayer(marker);
    }
  }
  function update(){
    routes.clearLayers();
    for(const f of railData(active).features){
      const paths=f.geometry.coordinates.map(path=>path.map(toLatLng));
      routes.addLayer(L.polyline(paths,{color:"#fff",weight:5,opacity:.75,interactive:false}));
      routes.addLayer(L.polyline(paths,{color:f.properties.color,weight:2.9,opacity:reachMap ? .74 : .96,interactive:false}));
    }
    updateStations();
  }
  controls.plus.onclick=()=>map.zoomIn(1);controls.minus.onclick=()=>map.zoomOut(1);controls.reset.onclick=fit;
  update();
  return {update,updateStations,focus(name){map.setView(toLatLng(STATIONS[name]),Math.max(map.getZoom(),11),{animate:true})},destroy(){clearTimeout(timer);map.remove()}};
}
function drawFallback(canvas,active,current,select,reachMap,controls,info){
 let raf,points={},drag=null,zoom=1,pan={x:0,y:0};
 function draw(){if(!canvas.isConnected)return;const b=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2),w=b.width,h=b.height;if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#e9ede5";ctx.fillRect(0,0,w,h);const [[a,b1],[c,d]]=bounds,sx=Math.min((w-55)/(c-a),(h-55)/(d-b1)/1.68)*zoom,sy=sx*1.68,project=([lon,lat])=>[w/2+(lon-(a+c)/2)*sx+pan.x,h/2-(lat-(b1+d)/2)*sy+pan.y];points=Object.fromEntries(Object.entries(STATIONS).map(([n,p])=>[n,project(p)]));
 ctx.lineWidth=.6;ctx.strokeStyle="#d1dbd1";for(let i=-12;i<=12;i++){const [x]=project([10+i*.04,53.55]);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();const [,y]=project([10,53.55+i*.025]);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
 for(const [line,paths] of Object.entries(shapes.lines)){if(!active.has(line))continue;ctx.strokeStyle=LINES[line].color;ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.lineCap="round";for(const path of paths){ctx.beginPath();path.forEach((v,i)=>{const [x,y]=project(v);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()}}
 for(const [n,[x,y]] of Object.entries(points)){if(n!==current()&&!edges[n]?.some(e=>active.has(e.line)))continue;const picked=n===current(),major=picked||majorNames.has(n);ctx.beginPath();ctx.arc(x,y,picked?6:major?3.5:2,0,Math.PI*2);ctx.fillStyle=colorFor(n,current(),reachMap);ctx.fill();ctx.strokeStyle="#152f4e";ctx.lineWidth=1;ctx.stroke();if(major||zoom>2.3){ctx.font=(picked?"bold ":"")+"11px Plex,Arial";ctx.strokeStyle="#e9ede5";ctx.lineWidth=3;ctx.strokeText(n,x+6,y-5);ctx.fillStyle="#152f4e";ctx.fillText(n,x+6,y-5)}}raf=requestAnimationFrame(draw)}
 const near=e=>{const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;return Object.keys(points).filter(n=>edges[n]?.some(e=>active.has(e.line))).sort((a,b)=>Math.hypot(points[a][0]-x,points[a][1]-y)-Math.hypot(points[b][0]-x,points[b][1]-y)).find(n=>Math.hypot(points[n][0]-x,points[n][1]-y)<13)};
 canvas.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(drag){pan.x+=e.clientX-drag.x;pan.y+=e.clientY-drag.y;drag.moved||=Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>2;drag.x=e.clientX;drag.y=e.clientY}else{info.textContent=near(e)||current()}};canvas.onpointerup=e=>{if(drag&&!drag.moved){const n=near(e);if(n)select(n)}drag=null};canvas.onpointercancel=()=>{drag=null};canvas.style.touchAction="none";controls.plus.onclick=()=>zoom=Math.min(4,zoom*1.25);controls.minus.onclick=()=>zoom=Math.max(.65,zoom/1.25);controls.reset.onclick=()=>{zoom=1;pan={x:0,y:0}};raf=requestAnimationFrame(draw);return ()=>cancelAnimationFrame(raf)
}
