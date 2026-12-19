const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s)),els=['#a','#b'].map($);
const names={CSTL:'Замок',RTWC:'Городской центр',HOUS:'Дом',WCTW:'Сторожевая башня',WALL:'Каменная стена',TWAL:'Укреплённая стена',GT:'Ворота',BG:'Мост',ARRG:'Стрельбище',BRKS:'Казармы',BLAC:'Кузница',CRCH:'Монастырь',DOCK:'Пристань',PORT:'Порт',SIWS:'Осадная мастерская',FARM:'Ферма',MILL:'Мельница',MRKT:'Рынок',STBL:'Конюшня',TDWS:'Торговая мастерская',FTRA:'Рыболовная ловушка',UNIV:'Университет',WNDR:'Чудо света',TERR:'Руины',CATH:'Собор',SMIL:'Лесопилка',MINE:'Горный лагерь',SPEC:'Храмовый комплекс',PAV:'Шатёр',MSQU:'Мечеть',HTAT:'Дозорная башня',HTOF:'Дозорная башня',HPYR:'Пирамида',HDOR:'Купол Скалы',HGPR:'Великая пирамида',YERT:'Юрта'};
const groups=['Город','Укрепления','Военные здания','Хозяйство','Причалы и мосты','Памятники','Шатры и юрты'];
const textile=[72,82,79,104,464,109,70,68,71,689,624,717,712,605,606,690,655];
const order=[82,79,109,464,104,130,64,45,12,70,71,141,142,234,235,236,598,72,117,155,84,137,276,599,655,690,689,712,605];
const scores=i=>order.includes(i)?order.indexOf(i):1000+i;
const simple={72:'Частокол',598:'Аванпост',235:'Защитная башня',236:'Донжон',566:'Сторожевая башня',109:'Городской центр',50:'Ферма'};
for(let o of records){
 let n=o.name,k=Object.keys(names).find(k=>n.startsWith(k));
 o.title=simple[o.id]||names[k]||n;
 if(k==='GT')o.title+=n[3]==='B'?' · открыты':' · закрыты';
 if(k==='BG'&&n[3]==='D')o.title+=' · пролом';
 let gi=['CSTL','GT','WCTW','WALL','TWAL','HTAT','HTOF'].includes(k)?1:['BRKS','ARRG','SIWS','STBL'].includes(k)?2:['FARM','MILL','BLAC','MINE','SMIL','TDWS','MRKT'].includes(k)?3:['BG','FTRA','PORT','DOCK'].includes(k)?4:['YERT','PAV'].includes(k)?6:['CATH','SPEC','MSQU','HPYR','HDOR','HGPR','WNDR','TERR'].includes(k)?5:0;
 o.category=groups[gi];o.url=images[o.img];
}
records.sort((a,b)=>scores(a.id)-scores(b.id));
let byId=Object.fromEntries(records.map(o=>[o.id,o])),subset=records,selected=null,models=null,angle=45,pitch=28,zoom=1,past=null,version=0;
const storageKey='OpenAoK-PovGallery-v1',loaded={},cache={};
const singleModels={
 464:{name:'Дом',url:'house-464/House-464.html',caption:'Дом и колодец по спрайту',hint:'Потяните дом, чтобы проверить форму скатов и положение колодца.'},
 104:{name:'Монастырь',url:'monastery-104/Monastery-104.html',caption:'Монастырь по спрайту',hint:'Поверните монастырь, чтобы рассмотреть барабан, апсиду и портал.'}
};
for(const item of familyItems){
 const {id,base}=item;
 if(detailed[id])continue;
 const link=singleModels[base]?.url||({79:'tower-79/Tower-79.html',82:'castle-82/Castle-82.html',109:'town-109/Town-109.html'})[base]||'all/'+base+'.html';
 singleModels[id]={name:item.title,url:link,caption:item.title+' · '+item.score.toFixed(1).replace('.',',')+'%',hint:'Силуэт в ракурсе игры. Скрытые стороны реконструированы.'};
 if(!familyFits[base]){
  const source=detailed[base];
  detailed[id]={get:(_,rgba)=>source.get(0,rgba),draw:source.draw};
  continue
 }
 detailed[id]={
  get:(_,rgba)=>{
   const model=familyEngine(byId[base],rgba,{...cache,[base]:cache[id]},familyFits[base]);
   return {mesh:model.get(),render:model.draw}
  },
  draw:(m,...args)=>m.render(m.mesh,...args)
 }
}
let votes={82:'А',79:'А',109:'А',464:'А',104:'А'};
const atlas=document.createElement('a');
atlas.href='all/index.html';atlas.textContent='Сравнить все 115';
atlas.style.cssText='color:inherit;margin-right:10px';
$('#overview').before(atlas);
try{
 const stored=JSON.parse(localStorage.getItem(storageKey)||'{}')||{};
 votes={...stored};
 if(votes[464]&&!localStorage.getItem(storageKey+'-house464')){
  localStorage.setItem(storageKey+'-house464-original',votes[464]);
  delete votes[464];
  localStorage.setItem(storageKey,JSON.stringify(votes))
 }
 // Первоначальный выбор из обсуждения. Последующие изменения в галерее сохраняются.
 localStorage.setItem(storageKey+'-house464','1');
 for(const [id,key] of [[82,'-castleA'],[79,'-towerA'],[109,'-townA'],[464,'-houseApproved'],[104,'-monasteryApproved']]){
  if(localStorage.getItem(storageKey+key))continue;
  votes[id]='А';
  localStorage.setItem(storageKey,JSON.stringify(votes));
  localStorage.setItem(storageKey+key,'1')
 }
}catch{}
const pic=async id=>{
 if(!loaded[id])loaded[id]=(async()=>{
  const o=byId[id],image=new Image();image.src=o.url;await image.decode();
  const c=document.createElement('canvas');c.width=o.w;c.height=o.h;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
  cache[id]={w:o.w,h:o.h,data:ctx.getImageData(0,0,o.w,o.h).data};
 })();return loaded[id]
};
function refresh(){
 const f=$('#filter').value,term=$('#search').value.trim().toLowerCase();
 subset=records.filter(o=>(!f||f===o.category||f==='picked'&&votes[o.id]||f==='todo'&&!votes[o.id])&&(!term||[o.id,o.name,o.title].join(' ').toLowerCase().includes(term)));
 $('#count').textContent=subset.length+' / '+records.length;
 $('#list').innerHTML=subset.map(o=>'<button class="entry" data-id="'+o.id+'"><img alt="" loading="lazy"><span>'+o.title+'<small>'+o.name+' · '+o.id+'</small></span><b>'+(votes[o.id]||'')+'</b></button>').join('')||'<p style="padding:12px">Ничего не найдено</p>';
 all('.entry').forEach(e=>{e.firstChild.src=byId[e.dataset.id].url;e.onclick=()=>{if(overview)toggleGrid(false);show(byId[e.dataset.id]);$('aside').classList.remove('open')}});
 $('#prev').disabled=$('#next').disabled=subset.length<2;
 mark();
}
function mark(){
 const i=subset.indexOf(selected);
 $('#index').textContent=i<0?'—':(i+1)+' / '+subset.length;
 all('.entry').forEach(e=>e.classList.toggle('active',Number(e.dataset.id)===selected?.id));
 all('[data-pick]').forEach(e=>{
  const match=votes[selected?.id]===e.dataset.pick;
  e.setAttribute('aria-pressed',match);e.classList.toggle('on',match);e.closest('article').classList.toggle('chosen',match);
  const single=singleModels[selected?.id],panel=e.closest('article'),key=e.dataset.pick;
  e.style.display=single&&key==='Б'?'none':'';
  panel.querySelector('.letter').style.display=single?'none':'';
  const label=single?(key==='А'?single.name+' с текстурами':'Форма'):'Вариант '+key;
  panel.querySelector('canvas').setAttribute('aria-label',label+', потяните для вращения');
  e.textContent=(match?'✓ Выбран ':'Выбрать ')+(single?single.name.toLowerCase():key)
 });
 const count=records.filter(o=>votes[o.id]).length;
 $('#total').textContent='Выбрано '+count+' из '+records.length;
 $('#save').disabled=!count
}
function report(error){$('#load').hidden=false;$('#load').textContent='Не удалось показать здание. '+error.message;console.error(error)}
const note=$('#description').textContent;
const captions=all('.head h2,.action span'),defaults=captions.map(e=>e.textContent);
const singleLabels=o=>['С текстурами',singleModels[o.id].caption,'Без текстур','Та же модель без текстур'];
const townLabels=['Открытый частокол','А · Колья с поперечными связями','Плетёные панели','Б · Закрытые пролёты под навесом'];
const towerLabels=['Раскосы','А · Глухие стены с деревянным каркасом','Бойницы','Б · Узкие проёмы в задних стенах'];
const castleLabels=['Каменная лестница','А · Каменный спуск и люк во дворе','Деревянный настил','Б · Настил и перила во дворе'];
async function show(o){
 if(!o)return;
 const ver=++version;
 const preview=detailed[o.id];
 if(angle===45&&pitch===(detailed[selected?.id]?30:28))pitch=preview?30:28;
 $('.tab button').dataset.view=preview?'45,30':'45,28';
 $('#castleLink').hidden=!preview;
 $('#castleLink').href=singleModels[o.id]?singleModels[o.id].url:o.id===109?'town-109/Town-109.html':o.id===79?'tower-79/Tower-79.html':'castle-82/Castle-82.html';
 captions.forEach((e,i)=>e.textContent=(singleModels[o.id]?singleLabels(o):o.id===109?townLabels:o.id===79?towerLabels:o.id===82?castleLabels:defaults)[i]);
 selected=o;models=null;mark();zoom=1;
 $('#load').hidden=true;
 $('#category').textContent=o.category;$('#name').textContent=o.title;
 $('#code').textContent=o.name+'   /   ID '+o.id;
 $('#src').src=o.url;$('#meta').textContent=o.w+' × '+o.h+' px  ·  '+new Set(o.slp).size+' SLP';
 $('#src').title='SLP '+[...new Set(o.slp)].join(', ');
 $('#description').textContent=singleModels[o.id]?singleModels[o.id].hint+' «Сверить с 2D» открывает сравнение и наложение.':o.id===109?'Сравните задние пролёты в ракурсе «Сзади». Кнопка «Сверить с 2D» открывает модель рядом с исходным спрайтом.':o.id===79?'Нажмите «Сзади», чтобы сравнить раскосы и бойницы. Кнопка «Сверить с 2D» открывает наложение спрайта на модель.':o.id===82?'Варианты отличаются двором. Нажмите «Сверху» или поверните модели. По ссылке «Сверить с 2D» можно наложить оригинал на модель.':o.id===445?'В архиве для CATH лежит плоская площадка с надписью Church 4. Оба собора реконструированы с использованием камня и кровли других зданий.':o.id===50?'Оригинал фермы — тайл местности. В игре его повторяют на всей площади поля. Для поворота потяните любую модель.':note;
 try{
  await Promise.all([...textile,o.id].map(pic));
  if(ver!==version)return;
  const first=preview&&singleModels[o.id]?preview.get(0,cache[o.id].data):null;
  models=first?[first,first]:[0,1].map(t=>preview?preview.get(t,cache[o.id].data):prepare(geometry(o,t)));draw()
 }catch(e){report(e)}
}
function draw(quick=false){
 $('#angles').textContent=Math.round(angle)%360+'° / '+Math.round(pitch)+'°';
 all('[data-view]').forEach(e=>e.classList.toggle('on',e.dataset.view===angle+','+pitch));
 if(!models||overview)return;
 let L=Infinity,R=-Infinity,U=Infinity,D=-Infinity;
 const u=sin(rad(angle)),v=cos(rad(angle)),c=sin(rad(pitch)),d=cos(rad(pitch));
 const preview=detailed[selected.id];
 if(!preview)for(let m of models)for(let f of m.faces)for(let p of f.p){
   const x=p[0]*v-p[1]*u,y=(p[0]*u+p[1]*v)*c-p[2]*d;
   L=Math.min(L,x);R=Math.max(R,x);U=Math.min(U,y);D=Math.max(D,y)
 }
 const width=Math.max(1,els[0].clientWidth);
 const ratio=preview?Math.min(quick?.65:1.45,(quick?285:800)/width):quick?.84:Math.min(2.1,1170/width);
 const w=Math.max(4,Math.round(els[0].clientWidth*ratio)),h=Math.max(4,Math.round(els[0].clientHeight*ratio));
 els.forEach((canvas,i)=>{
  const pixels=preview?preview.draw(models[i],w,h,{yaw:angle,tilt:pitch,zoom,ground:false,clay:!!singleModels[selected.id]&&i===1}):render(models[i],cache,w,h,angle,pitch,zoom,[L,R,U,D]);
  canvas.width=w;canvas.height=h;canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
 })
}
let request=0,settle;
function redraw(fast=false){
 if(request)cancelAnimationFrame(request);clearTimeout(settle);
 request=requestAnimationFrame(()=>{request=0;draw(fast)});
 if(fast)settle=setTimeout(()=>redraw(),180)
}
function preset(a,p){angle=(a%360+360)%360;pitch=clamp(p,3,90);redraw()}
function step(delta){
 if(!subset.length)return;
 let n=subset.indexOf(selected);show(subset[(n+delta+subset.length)%subset.length]);
 $('.entry.active')?.scrollIntoView({block:'nearest'})
}
function choose(value){
 if(singleModels[selected?.id]&&value==='Б')return;
 if(!selected||overview)return;
 const k=selected.id;if(votes[k]===value)delete votes[k];else votes[k]=value;
 try{localStorage.setItem(storageKey,JSON.stringify(votes))}catch{}
 const keep=$('#list').scrollTop;refresh();$('#list').scrollTop=keep
}
function changeZoom(f){zoom=clamp(zoom*f,.5,2.5);redraw(true)}
function original(){
 const img=$('#modal img');img.src=selected.url;img.style.width=Math.min(1080,selected.w*4+56)+'px';$('#modal').hidden=false
}
for(const e of els){
 let drag;
 e.onpointerdown=event=>{drag=[event.clientX,event.clientY,angle,pitch];e.setPointerCapture(event.pointerId)};
 e.onpointermove=event=>{if(drag){angle=(drag[2]-(event.clientX-drag[0])*.55+3600)%360;pitch=clamp(drag[3]+(event.clientY-drag[1])*.38,3,90);redraw(true)}};
 e.onlostpointercapture=()=>{drag=null;redraw()};
 e.onwheel=event=>{event.preventDefault();changeZoom(Math.exp(-event.deltaY*.0012))};
 e.ondblclick=()=>$('#reset').click()
}
$('#filter').innerHTML='<option value="">Все категории</option>'+groups.map(g=>'<option>'+g+'</option>').join('')+'<option value="picked">С выбором</option><option value="todo">Без выбора</option>';
$('#search').oninput=$('#filter').onchange=()=>{refresh();if(overview){makeGrid();window.scrollTo(0,0)}else if(subset.length)show(subset[0]);else toggleGrid(true)};
$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);
$('#menu').onclick=()=>$('aside').classList.toggle('open');
$('#minus').onclick=()=>changeZoom(1/1.17);$('#plus').onclick=()=>changeZoom(1.17);
$('#reset').onclick=()=>{zoom=1;preset(45,detailed[selected?.id]?30:28)};
$('#src').onclick=$('#enlarge').onclick=original;
$('#src').onkeydown=e=>{if(e.key==='Enter')original()};
$('#modal').onclick=()=>$('#modal').hidden=true;
all('[data-view]').forEach(e=>e.onclick=()=>preset(...e.dataset.view.split(',').map(Number)));
all('[data-pick]').forEach(e=>e.onclick=()=>choose(e.dataset.pick));
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){$('#modal').hidden=true;$('aside').classList.remove('open');return}
 if(overview||!$('#modal').hidden||['INPUT','SELECT'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.code==='KeyT'){if(pitch===90)preset(...(past||[45,28]));else{past=[angle,pitch];preset(angle,90)}}
 if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1);
 if(e.code==='Digit1')choose('А');if(e.code==='Digit2')choose('Б')
});
$('#save').onclick=()=>{
 const rows=records.filter(o=>votes[o.id]).map(o=>[o.id,o.name,o.title,votes[o.id]].join('\t'));
 const url=URL.createObjectURL(new Blob(['\ufeffID\tКод\tЗдание\tВариант\r\n'+rows.join('\r\n')],{type:'text/plain;charset=utf-8'}));
 const a=document.createElement('a');a.download='POV-выбор.txt';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
};
new ResizeObserver(()=>redraw()).observe(els[0].parentElement);
let overview=false,observer=null;
const thumbCache=new Map();
async function thumbs(o){
 if(!thumbCache.has(o.id)){
  await Promise.all([...textile,o.id].map(pic));
  const urls=[0,1].map(v=>{
   const can=document.createElement('canvas'),size=310;
   can.width=can.height=size;
   const preview=detailed[o.id];
   const pixels=preview?preview.draw(preview.get(singleModels[o.id]?0:v,cache[o.id].data),size,size,{yaw:45,tilt:30,ground:false,clay:singleModels[o.id]&&v===1}):render(prepare(geometry(o,v)),cache,size,size,45,28,1.025);
   can.getContext('2d').putImageData(new ImageData(pixels,size,size),0,0);
   return can.toDataURL('image/webp',.93)
  });thumbCache.set(o.id,urls)
 }
 return thumbCache.get(o.id)
}
function makeGrid(){
 observer?.disconnect();
 const grid=$('#grid');grid.replaceChildren();
 if(!subset.length){grid.textContent='Нет совпадений. Измените запрос или категорию.';return}
 observer=new IntersectionObserver(entries=>{
  for(const {target:t,isIntersecting} of entries){
   if(!isIntersecting)continue;
   observer.unobserve(t);
   const o=byId[t.dataset.ref];
   thumbs(o).then(urls=>{
    if(!t.isConnected)return;
    for(let i=0;i<2;i++){
     const el=t.querySelectorAll('img')[i+1];el.style.width='100%';el.style.height='100%';el.src=urls[i]
    }
    t.dataset.ready='1'
   }).catch(report)
  }
 },{rootMargin:'180px'});
 for(const o of subset){
  const t=document.createElement('button');t.className='mini';t.dataset.ref=o.id;
  t.innerHTML='<span class="caption">'+o.title+'<small>'+o.name+' · '+o.id+'</small></span><i><img alt="Оригинал"></i><i><img alt="'+(singleModels[o.id]?'Модель':'А')+'"></i><i><img alt="'+(singleModels[o.id]?'Форма':'Б')+'"></i><em>Оригинал</em>'+['А','Б'].map(v=>'<em class="'+(votes[o.id]===v?'sel':'')+'">'+(votes[o.id]===v?'✓ ':'')+(singleModels[o.id]?(v==='А'?'Модель':'Форма'):v)+'</em>').join('');
  t.querySelector('img').src=o.url;
  t.onclick=()=>{toggleGrid(false);show(o);$('.entry.active')?.scrollIntoView({block:'nearest'});window.scrollTo(0,0)};
  grid.append(t);observer.observe(t)
 }
}
function toggleGrid(state){
 overview=state;
 $('#detail').hidden=overview;$('#overviewPage').hidden=!overview;
 $('#overview').textContent=overview?'К модели':'Все пары';
 $('#overview').setAttribute('aria-pressed',overview);
 if(overview)makeGrid();else{observer?.disconnect();redraw()}
 window.scrollTo(0,0)
}
$('#overview').onclick=()=>toggleGrid(!overview);
refresh();show(records[0]);
