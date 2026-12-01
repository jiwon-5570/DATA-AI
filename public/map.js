import {metric, formatNumber} from './data.js';

const colors = ['#D6EFEB','#B3E0D9','#7FC9BF','#45A99F','#1B857E'];
const noData = '#E2E9EC';

const escape = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function color(district, topic, range) {
  const value = metric(district,topic);
  if (value===null) return noData;
  const grade = Math.floor(range?range[0]===range[1]?2:((value-range[0])/(range[1]-range[0]))*5:topic==='aging'?(value-22)/3.2:(value-43)/9);
  return colors[Math.max(0,Math.min(4,grade))];
}

let naverLoading;
let naverAuthFailed=false;
function loadNaver(id) {
  if (!naverLoading) naverLoading = new Promise((resolve,reject)=>{
    naverAuthFailed=false;
    const script = document.createElement('script');
    const timer = setTimeout(()=>reject(new Error('지도 연결 시간 초과')),7000);
    script.src = 'https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=' + encodeURIComponent(id);
    window.navermap_authFailure = ()=>{
      naverAuthFailed=true;
      document.dispatchEvent(new Event('city-map-auth-failed'));
    };
    script.onload = ()=>{ clearTimeout(timer); window.naver?.maps ? resolve(window.naver.maps) : reject(new Error('지도 연결 실패')); };
    script.onerror = ()=>{clearTimeout(timer); reject(new Error('지도 연결 실패'));};
    document.head.append(script);
  });
  return naverLoading;
}

let zoom = 1;
let liveMap;
export function mountMap(container, districts, topic, selected, choose, clientId, topicDetails, input) {
  if (liveMap) { liveMap.destroy(); liveMap = null; }
  const unit = topicDetails.unit;
  const points=districts.filter(district=>Number.isFinite(district.lat)&&Number.isFinite(district.lng));
  const plotted=points.length?points:districts.filter(district=>district.shape);
  if (!plotted.length) {
    container.innerHTML='<div class="empty">위치를 표시할 수 있는 자료가 없습니다. 위도·경도 열을 매핑하거나 GeoJSON을 등록하면 지도에 표시할 수 있습니다. 지역별 값은 상세 표에서 확인하세요.</div>';
    return;
  }
  const values=plotted.map(district=>metric(district,topic)).filter(value=>value!==null);
  const range=input==='custom'&&values.length?[Math.min(...values),Math.max(...values)]:null;
  const fill = district => color(district,topic,range);
  const schematic=input==='sample'||!points.length;
  const label=schematic?(input==='sample'?'행정동 시연 도식':'남구 행정동 도식 · 등록 지표'):'등록 자료 좌표 도식';
  const west=points.length?Math.min(...points.map(district=>district.lng)):128.55;
  const east=points.length?Math.max(...points.map(district=>district.lng)):128.62;
  const south=points.length?Math.min(...points.map(district=>district.lat)):35.82;
  const north=points.length?Math.max(...points.map(district=>district.lat)):35.86;
  const project=(value,min,max,a,b)=>max===min?(a+b)/2:a+(b-a)*(value-min)/(max-min);
  container.innerHTML = `<div class="map-scene"><div class="map-label"><span></span> ${label}</div>
    <div class="map-drawing"><svg viewBox="0 0 570 373" aria-label="${label}">
      <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e1eae8" stroke-width="1"/></pattern></defs>
      <rect width="570" height="373" fill="url(#grid)"/>
      ${schematic?`<path d="M390 -5 Q552 36 526 99T563 198 M0 260 Q98 304 153 370 M260 0 Q219 53 188 176T167 373" fill="none" stroke="#bfdedb" stroke-width="14" opacity=".56"/>`:''}
      <g class="map-shapes">${plotted.map(district=>{
        const x=schematic?district.x:project(district.lng,west,east,48,512);
        const y=schematic?district.y:project(district.lat,south,north,320,55);
        const active=district.name===selected;
        return `<g tabindex="0" role="button" data-district="${escape(district.name)}" aria-label="${escape(district.name)} ${formatNumber(metric(district,topic))}">
        <title>${escape(district.name)} · ${formatNumber(metric(district,topic))}</title>
        ${schematic?`<polygon points="${district.shape}" fill="${fill(district)}" stroke="${active?'#173a57':'#f5fbfa'}" stroke-width="${active?3:2}"/>`:`<circle cx="${x}" cy="${y}" r="${active?11:7}" fill="${fill(district)}" stroke="${active?'#173a57':'#43657d'}" stroke-width="${active?3:1}"/>`}
        ${schematic||plotted.length<=20||active?`<text x="${x}" y="${schematic?y:y-14}" text-anchor="middle" class="${schematic&&fill(district)===colors[4]?'bright':''}">${escape(district.name)}</text>`:''}</g>`;
      }).join('')}</g>
      <text x="532" y="33" class="north">N</text><path d="M535 40l-6 14 6-3 6 3z" fill="#5b7885"/>
    </svg></div></div><div class="map-tools" aria-label="지도 도구"><button type="button" data-zoom="+" aria-label="지도 확대">+</button><button type="button" data-zoom="-" aria-label="지도 축소">−</button><button type="button" data-zoom="reset" aria-label="지도 초기화">⟳</button></div>
    <div class="map-scale"><span>낮음</span>${colors.map(fill=>`<i style="background:${fill}"></i>`).join('')}<span>높음</span><i style="background:${noData}"></i><span>자료 없음</span></div>`;
  const drawing = container.querySelector('.map-drawing');
  const fixedCenter=[(north+south)/2,(east+west)/2];
  let resetMap;
  if (plotted.length<districts.length) container.querySelector('.map-label').append(' · '+plotted.length+'/'+districts.length+'곳 표시');
  const setScale = () => {drawing.style.transform = 'scale('+zoom+')';};
  setScale();
  for (const group of container.querySelectorAll('[data-district]')) {
    group.addEventListener('click',()=>choose(group.dataset.district));
    group.addEventListener('keydown',event=>{ if (['Enter',' '].includes(event.key)) {event.preventDefault();choose(group.dataset.district);} });
  }
  for (const button of container.querySelectorAll('[data-zoom]')) button.onclick = ()=>{
    const delta = button.dataset.zoom;
    if (liveMap) {
      if (delta==='reset') resetMap?.();
      else liveMap.setZoom(Math.max(10,Math.min(18,liveMap.getZoom()+(delta==='+'?1:-1))));
    } else {
      zoom = delta==='reset'?1:Math.max(.8,Math.min(1.8,zoom+(delta==='+'?.2:-.2)));
      setScale();
    }
  };
  if (!clientId || !points.length) return;
  const scene = container.querySelector('.map-scene');
  loadNaver(clientId).then(maps=>{
    if (!scene.isConnected) return;
    const base = document.createElement('div');
    base.className = 'naver-base';
    base.style.width = '100%';
    base.style.height = '100%';
    base.style.opacity = '0';
    base.style.pointerEvents = 'none';
    scene.prepend(base);
    let nextMap;
    let settled=false;
    let tileTimer;
    const fallback = () => {
      if (settled) return;
      settled=true;
      clearTimeout(tileTimer);
      nextMap?.destroy();
      if (liveMap===nextMap) liveMap=null;
      base.remove();
      scene.classList.remove('map-live');
      scene.querySelector('.map-label').innerHTML = '<span></span> 네이버 지도 연결 오류 · '+label;
    };
    document.addEventListener('city-map-auth-failed',fallback,{once:true});
    try {
      nextMap = new maps.Map(base,{
        center:new maps.LatLng(...fixedCenter),
        zoom:13,
        mapTypeId:maps.MapTypeId.NORMAL
      });
      base.style.width='100%';
      base.style.height='100%';
      nextMap.setSize(new maps.Size(scene.clientWidth,scene.clientHeight));
      resetMap = () => {
        if (input==='sample') {
          nextMap.setCenter(new maps.LatLng(...fixedCenter));
          nextMap.setZoom(13);
        } else if (east!==west || north!==south) {
          nextMap.fitBounds({south,west,north,east},{top:30,right:30,bottom:30,left:30,maxZoom:15});
        } else {
          nextMap.setCenter(new maps.LatLng(...fixedCenter));
          nextMap.setZoom(15);
        }
      };
      resetMap();
      liveMap = nextMap;
      tileTimer=setTimeout(fallback,8000);
      maps.Event.addListener(nextMap,'tilesloaded',()=>{
        if (settled) return;
        settled=true;
        clearTimeout(tileTimer);
        base.style.opacity='1';
        base.style.pointerEvents='auto';
        scene.classList.add('map-live');
        scene.querySelector('.map-label').innerHTML = '<span></span> 네이버 지도';
      });
      if (naverAuthFailed) { fallback(); return; }
      for (const district of points) {
        const value = metric(district,topic);
        const marker = new maps.Marker({map:nextMap,position:new maps.LatLng(district.lat,district.lng),title:district.name,
          icon:{content:`<button class="geo-marker ${selected===district.name?'active':''}" style="--marker:${fill(district)}" aria-label="${escape(district.name)}">${escape(district.name)} <b>${value===null?'—':formatNumber(value)+escape(unit)}</b></button>`,
            anchor:new maps.Point(43,14)}});
        maps.Event.addListener(marker,'click',()=>choose(district.name));
      }
    } catch { fallback(); }
  }).catch(()=>{ if (scene.isConnected) scene.querySelector('.map-label').innerHTML='<span></span> 네이버 지도 연결 오류 · '+label; });
}
