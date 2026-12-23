import { LEAFLET_CSS, LEAFLET_JS } from '../lib/leafletAssets';

/** Self-contained Leaflet page. The app drives it by calling window.__apply(state). */
export function mapHtml(center: [number, number], zoom: number, bottomPad: number) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${LEAFLET_CSS}
html,body,#map{margin:0;height:100%;width:100%;background:#0E0F17}
#map.offline{background-color:#0E0F17;background-image:linear-gradient(rgba(124,92,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(124,92,255,.07) 1px,transparent 1px);background-size:36px 36px}
.pw-tiles{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.6)}
.leaflet-control-attribution{background:rgba(14,15,23,.7)!important;color:#7a7f99!important;font:10px system-ui}
.leaflet-control-attribution a{color:#9aa0bd!important}
.leaflet-control-zoom{display:none}
.pin{display:flex;align-items:center;justify-content:center;border-radius:50%;box-shadow:0 6px 18px rgba(0,0,0,.45);font:700 14px system-ui;color:#fff}
.courier{width:44px;height:44px;position:relative}
.courier .halo{position:absolute;inset:-10px;border-radius:50%;background:rgba(34,211,238,.25);animation:p 1.8s ease-out infinite}
.courier .body{position:absolute;inset:0;border-radius:50%;background:linear-gradient(135deg,#7C5CFF,#22D3EE);border:3px solid #fff;display:flex;align-items:center;justify-content:center}
.user{width:18px;height:18px;border-radius:50%;background:#3B82F6;border:3px solid #fff;box-shadow:0 0 0 8px rgba(59,130,246,.25)}
.tag{position:absolute;top:-30px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#151524;color:#F4F4FB;border:1px solid #2A2A44;padding:3px 8px;border-radius:8px;font:600 11px system-ui}
@keyframes p{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.6);opacity:0}}
</style></head><body><div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
var map=L.map('map',{zoomControl:false,attributionControl:true}).setView([${center[0]},${center[1]}],${zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'pw-tiles',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).on('tileerror',function(){document.getElementById('map').classList.add('offline')}).on('tileload',function(){document.getElementById('map').classList.remove('offline')}).addTo(map);
var lines={},marks={},fitKey=null,follow=null,userMoved=false;
map.on('dragstart',function(){userMoved=true});
function icon(m){
  if(m.kind==='courier'){return L.divIcon({className:'',iconSize:[44,44],iconAnchor:[22,22],html:'<div class="courier"><div class="halo"></div><div class="body"><svg width="20" height="20" viewBox="0 0 24 24" style="transform:rotate('+(m.heading||0)+'deg)"><path fill="#fff" d="M12 2l7 19-7-4-7 4z"/></svg></div>'+(m.label?'<div class="tag">'+m.label+'</div>':'')+'</div>'})}
  if(m.kind==='user'){return L.divIcon({className:'',iconSize:[18,18],iconAnchor:[9,9],html:'<div class="user"></div>'})}
  var bg=m.kind==='pickup'?'#F59E0B':'#34D399', g=m.kind==='pickup'?'&#9733;':'&#8962;';
  return L.divIcon({className:'',iconSize:[34,34],iconAnchor:[17,17],html:'<div style="position:relative"><div class="pin" style="width:34px;height:34px;background:'+bg+';border:3px solid #fff">'+g+'</div>'+(m.label?'<div class="tag">'+m.label+'</div>':'')+'</div>'})
}
window.__apply=function(s){
  var seen={};
  (s.routes||[]).forEach(function(r){seen[r.id]=1;var st={color:r.color,weight:r.weight||5,opacity:r.opacity==null?1:r.opacity,dashArray:r.dashed?'2 10':null,lineCap:'round',lineJoin:'round'};
    if(lines[r.id]){lines[r.id].setLatLngs(r.points);lines[r.id].setStyle(st)}else{lines[r.id]=L.polyline(r.points,st).addTo(map)}});
  Object.keys(lines).forEach(function(k){if(!seen[k]){map.removeLayer(lines[k]);delete lines[k]}});
  var seenM={};
  (s.markers||[]).forEach(function(m){seenM[m.id]=1;var key=m.kind+'|'+Math.round(m.heading||0)/5+'|'+(m.label||'');
    if(marks[m.id]){marks[m.id].setLatLng(m.pos);if(marks[m.id]._k!==key){marks[m.id].setIcon(icon(m));marks[m.id]._k=key}}
    else{marks[m.id]=L.marker(m.pos,{icon:icon(m),zIndexOffset:m.kind==='courier'?1000:0}).addTo(map);marks[m.id]._k=key}});
  Object.keys(marks).forEach(function(k){if(!seenM[k]){map.removeLayer(marks[k]);delete marks[k]}});
  if(s.fit&&s.fit.key!==fitKey&&s.fit.points.length){fitKey=s.fit.key;userMoved=false;map.fitBounds(L.latLngBounds(s.fit.points),{paddingTopLeft:[40,90],paddingBottomRight:[40,${bottomPad}],maxZoom:16,animate:true})}
  if(s.follow&&marks[s.follow]&&!userMoved){map.panTo(marks[s.follow].getLatLng(),{animate:true,duration:.5})}
  if(s.recenter&&s.recenter!==window.__rc){window.__rc=s.recenter;userMoved=false;var t=marks[s.recenterTarget||s.follow];if(t)map.setView(t.getLatLng(),16,{animate:true})}
};
window.__ready=true;
if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage('ready')}else if(window.parent!==window){window.parent.postMessage('parcelwise-map-ready','*')}
</script></body></html>`;
}
