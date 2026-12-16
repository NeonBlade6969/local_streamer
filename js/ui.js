function posterUrl(path){
 if(!path)return "";
 return String(path).startsWith("http")?path:IMG+path;
}

function backdropUrl(path){
 if(!path)return "";
 return String(path).startsWith("http")?path:BACKDROP+path;
}

function register(item){
 const type=item.media_type||(item.name?"tv":"movie");
 const key=type+":"+item.id;
 state.catalog.set(key,{...item,media_type:type});
 return key;
}

function quality(items){return items.filter(x=>Number(x.vote_average||0)>=0);}

function highestRated(items){
 return [...items].sort((a,b)=>{
  const r=Number(b.vote_average||0)-Number(a.vote_average||0);
  return r||Number(b.vote_count||0)-Number(a.vote_count||0);
 });
}

function card(item,options={}){
 const key=register(item);
 const title=item.title||item.name||"Unknown";
 const date=item.release_date||item.first_air_date||"";
 const poster=posterUrl(item.poster_path);
 const list=getList();
 const saved=list.some(x=>x.id===item.id&&x.media_type===(item.media_type||(item.name?"tv":"movie")));
 const progress=options.progress||0;
 return `
 <article class="card" onclick="openDetails('${key}')">
  ${poster?`<img class="poster" src="${poster}" loading="lazy" alt="${safe(title)}">`:`<div class="poster"></div>`}
  ${options.badge?`<div class="badge">${safe(options.badge)}</div>`:""}
  <div class="cardOverlay" onclick="event.stopPropagation()">
   <div class="cardActions">
    <button class="quickPlay" onclick="quickPlay('${key}')" title="Play"><i data-lucide="play" class="iconFill"></i></button>
    <button class="quickList" onclick="toggleListByKey('${key}')" title="${saved?"Remove from My List":"Add to My List"}"><i data-lucide="${saved?"check":"plus"}"></i></button>
   </div>
  </div>
  <div class="cardInfo">
   <div class="cardTitle">${safe(title)}</div>
   <div class="cardMeta">
    <span>${safe(date.substring(0,4))}</span>
    <span class="rating"><i data-lucide="star" class="iconFill"></i> ${Number(item.vote_average||0).toFixed(1)}</span>
    ${item.media_type==="tv"?"<span>TV</span>":""}
   </div>
  </div>
  ${progress>0?`<div class="progress"><i style="width:${Math.min(100,progress)}%"></i></div>`:""}
 </article>`;
}

function skeletons(count=6){
 return Array.from({length:count},()=>`<div class="skeleton"><div class="skeletonPoster"></div><div class="skeletonLine"></div><div class="skeletonLine" style="width:55%"></div></div>`).join("");
}

function render(id,items,options={}){
 const el=document.getElementById(id);
 if(!el)return;
 el.innerHTML=items.length?items.map(x=>card(x,options)).join(""):`<div class="empty"><div class="emptyIcon"><i data-lucide="film"></i></div>Nothing found here yet.</div>`;
 refreshIcons(el);
}

function renderLoading(id,count=6){const el=document.getElementById(id);if(el)el.innerHTML=skeletons(count);}

let toastTimer;
function toast(message){
 const el=document.getElementById("toast");
 el.textContent=message;
 el.classList.add("show");
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>el.classList.remove("show"),2300);
}

function loadProfiles(){
 try{
  const p=JSON.parse(localStorage.getItem("localstream_profiles")||"[]");
  if(Array.isArray(p)&&p.length)return p;
 }catch{}
 const first=[{id:"p_"+Date.now(),name:"Profile 1",emoji:"▶"}];
 saveProfiles(first);
 return first;
}

function saveProfiles(v){localStorage.setItem("localstream_profiles",JSON.stringify(v));}

function getCurrentProfileId(){
 const profiles=loadProfiles();
 let id=localStorage.getItem("localstream_current_profile");
 if(!profiles.some(p=>p.id===id)){
  id=profiles[0].id;
  localStorage.setItem("localstream_current_profile",id);
 }
 return id;
}

function currentProfile(){const profiles=loadProfiles();return profiles.find(p=>p.id===getCurrentProfileId())||profiles[0];}
function pkey(name){return "localstream_"+getCurrentProfileId()+"_"+name;}
function getProfileArray(name){try{return JSON.parse(localStorage.getItem(pkey(name))||"[]");}catch{return [];}}
function setProfileArray(name,v){localStorage.setItem(pkey(name),JSON.stringify(v));}
function getList(){return getProfileArray("list");}
function setList(v){setProfileArray("list",v);}
function getContinue(){return getProfileArray("continue");}
function setContinue(v){setProfileArray("continue",v);}
function getHistory(){return getProfileArray("history");}
function setHistory(v){setProfileArray("history",v);}

function profileInitials(name){return String(name||"P").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();}

function updateProfileButton(){
 const p=currentProfile();
 const b=document.getElementById("profileButton");
 if(b){b.textContent=profileInitials(p.name);b.title="Profile: "+p.name+" • click to switch";}
}

function renderProfiles(){
 const profiles=loadProfiles();
 const current=getCurrentProfileId();
 const grid=document.getElementById("profileGrid");
 if(!grid)return;
 grid.innerHTML=profiles.map(p=>`<button class="profileCard" onclick="switchProfile('${p.id}')"><div class="profileFace">${safe(p.emoji||profileInitials(p.name))}</div><div class="profileName">${safe(p.name)}</div>${p.id===current?`<div class="profileActiveBadge">CURRENT</div>`:""}</button>`).join("");
}

function openProfiles(){renderProfiles();document.getElementById("profileOverlay").classList.add("active");}
function closeProfiles(){document.getElementById("profileOverlay").classList.remove("active");}

function addProfile(){
 const input=document.getElementById("newProfileName");
 const name=(input.value||"").trim();
 if(!name)return toast("Enter a profile name");
 const profiles=loadProfiles();
 if(profiles.length>=5)return toast("Maximum 5 profiles");
 profiles.push({id:"p_"+Date.now()+"_"+Math.random().toString(36).slice(2,7),name,emoji:["▶","★","◆","●","▲"][profiles.length%5]});
 saveProfiles(profiles);
 input.value="";
 renderProfiles();
 updateStats();
 toast("Profile created");
}

function switchProfile(id){
 if(!loadProfiles().some(p=>p.id===id))return;
 localStorage.setItem("localstream_current_profile",id);
 updateProfileButton();
 closeProfiles();
 renderContinue();
 renderMyList();
 renderHistory();
 if(state.mode==="main")navigate("home");
 toast("Switched to "+currentProfile().name);
}

function deleteCurrentProfile(){
 let profiles=loadProfiles();
 if(profiles.length<=1)return toast("You need at least one profile");
 const id=getCurrentProfileId();
 const name=currentProfile().name;
 profiles=profiles.filter(p=>p.id!==id);
 saveProfiles(profiles);
 ["list","continue","history"].forEach(k=>localStorage.removeItem("localstream_"+id+"_"+k));
 localStorage.setItem("localstream_current_profile",profiles[0].id);
 updateProfileButton();
 renderProfiles();
 renderContinue();
 renderMyList();
 renderHistory();
 updateStats();
 toast(name+" deleted");
}

function navigate(page,syncUrl=true){
 if(page==="anime"){setAppMode("anime",syncUrl);return;}
 if(state.mode==="anime"){
  state.mode="main";
  const btn=document.getElementById("animeModeBtn");
  if(btn){btn.innerHTML=`<i data-lucide="sparkles"></i><span>Anime only!</span>`;btn.classList.remove("active");refreshIcons(btn);}
  document.getElementById("mainNavLinks")?.classList.remove("hidden");
  document.getElementById("mainMiniSearch")?.classList.remove("hidden");
  document.getElementById("mobileNavBar")?.classList.remove("hidden");
 }
 if(syncUrl)updateRouteUrl("main",true);
 state.details=null;
 const d=document.getElementById("detailsView");
 d.classList.remove("active");
 d.style.display="none";
 document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));
 const target=document.getElementById("page-"+page);
 if(!target)return;
 target.classList.add("active");
 state.page=page;
 document.querySelectorAll(".navButton").forEach(x=>x.classList.toggle("active",x.dataset.page===page));
 document.querySelectorAll("[data-mobile-page]").forEach(x=>x.classList.toggle("active",x.dataset.mobilePage===page));
 if(page==="movies")loadMovies(1);
 if(page==="tv")loadTV(1);
 if(page==="mylist")renderMyList();
 if(page==="history")renderHistory();
 window.scrollTo({top:0,behavior:"smooth"});
}

async function openDetails(key){
 const item=state.catalog.get(key);
 if(!item)return toast("Title unavailable");
 document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));
 const details=document.getElementById("detailsView");
 details.classList.remove("active");
 details.style.display="none";
 try{
  const type=item.media_type==="tv"?"tv":"movie";
  const data=await api("/"+type+"/"+item.id+"?language=en-US");
  state.details={...data,media_type:type};
  const title=data.title||data.name||"Unknown";
  const poster=posterUrl(data.poster_path);
  const backdrop=backdropUrl(data.backdrop_path);
  const date=data.release_date||data.first_air_date||"";
  const saved=isSaved(data,type);
  const genres=(data.genres||[]).map(g=>`<span class="genreBadge">${safe(g.name)}</span>`).join("");
  document.getElementById("detailsContent").innerHTML=`
   <div class="detailHero">
    ${backdrop?`<img class="detailBackdrop" src="${backdrop}" alt="">`:""}
    <div class="detailShade"></div>
    <div class="detailContent">
     ${poster?`<img class="detailPoster" src="${poster}" alt="${safe(title)}">`:""}
     <div class="detailTitle">${safe(title)}</div>
     <div class="detailMeta">${safe(date.substring(0,4))} • <span class="rating"><i data-lucide="star" class="iconFill"></i> ${Number(data.vote_average||0).toFixed(1)}</span> • ${type==="tv"?"TV Show":"Movie"}</div>
     <div class="detailGenres">${genres}</div>
     <div class="detailOverview">${safe(data.overview||"No description available.")}</div>
     <div class="detailButtons">
      <button class="primary" onclick="playDetails()"><i data-lucide="play" class="iconFill"></i><span>${type==="tv"?"Play First Episode":"Play Movie"}</span></button>
      <button id="detailListButton" class="secondary" onclick="toggleDetailsList()"><i data-lucide="${saved?"check":"plus"}"></i><span>${saved?"In My List":"My List"}</span></button>
      <button class="secondary" onclick="startWatchPartyFromDetails()"><i data-lucide="users"></i><span>Watch Party</span></button>
      <button class="secondary" onclick="randomFromGenre()"><i data-lucide="dices"></i><span>Similar</span></button>
     </div>
     <div class="infoStrip">
      <div class="infoBox"><small>Rating</small><strong><i data-lucide="star" class="iconFill"></i> ${Number(data.vote_average||0).toFixed(1)}</strong></div>
      <div class="infoBox"><small>Votes</small><strong>${Number(data.vote_count||0).toLocaleString()}</strong></div>
      <div class="infoBox"><small>Type</small><strong>${type==="tv"?"TV Show":"Movie"}</strong></div>
      <div class="infoBox"><small>Language</small><strong>${safe(data.original_language||"Unknown").toUpperCase()}</strong></div>
     </div>
     <div class="clear"></div>
    </div>
   </div>
   ${type==="tv"?`<div class="seasons"><div class="seasonTop"><div><h2>Seasons & Episodes</h2></div><select id="seasonSelect" class="seasonSelect" onchange="loadEpisodes(${data.id})"></select></div><div id="episodes" class="episodes"><div class="empty">Loading episodes...</div></div></div>`:""}
  `;
  details.style.display="block";
  details.classList.add("active");
  refreshIcons(details);
  if(type==="tv"){enhanceCustomSelects(details);populateSeasons(data);}
  window.scrollTo({top:0,behavior:"smooth"});
 }catch(e){console.error(e);toast("Could not load title");}
}

function closeDetails(){
 const d=document.getElementById("detailsView");
 d.classList.remove("active");
 d.style.display="none";
 state.details=null;
 navigate("home");
}

function isSaved(item,type){return getList().some(x=>x.id===item.id&&x.media_type===type);}

function toggleList(item){
 const type=item.media_type||(item.name?"tv":"movie");
 const list=getList();
 const index=list.findIndex(x=>x.id===item.id&&x.media_type===type);
 if(index>=0){list.splice(index,1);toast("Removed from My List");}
 else{
  list.unshift({id:item.id,title:item.title,name:item.name,poster_path:item.poster_path,backdrop_path:item.backdrop_path,overview:item.overview,vote_average:item.vote_average,vote_count:item.vote_count,release_date:item.release_date,first_air_date:item.first_air_date,media_type:type,added:Date.now()});
  toast("Added to My List");
 }
 setList(list);
 renderMyList();
 updateStats();
 if(state.details){
  const b=document.getElementById("detailListButton");
  if(b){const s=isSaved(state.details,state.details.media_type);b.innerHTML=`<i data-lucide="${s?"check":"plus"}"></i><span>${s?"In My List":"My List"}</span>`;refreshIcons(b);}
 }
}

function toggleListByKey(key){const item=state.catalog.get(key);if(item)toggleList(item);}
function toggleDetailsList(){if(state.details)toggleList(state.details);}

function renderMyList(){
 const grid=document.getElementById("myListGrid");
 if(!grid)return;
 let list=getList();
 const sort=document.getElementById("myListSort")?.value||"added";
 if(sort==="rating")list=[...list].sort((a,b)=>Number(b.vote_average||0)-Number(a.vote_average||0));
 else if(sort==="az")list=[...list].sort((a,b)=>(a.title||a.name||"").localeCompare(b.title||b.name||""));
 else list=[...list];
 document.getElementById("myListProfileName").textContent=currentProfile().name;
 if(!list.length){grid.innerHTML=`<div class="empty"><div class="emptyIcon"><i data-lucide="heart"></i></div>Your list is empty.<br><br>Open a title and press + My List.</div>`;refreshIcons(grid);return;}
 render("myListGrid",list);
}

function rememberWatching(data){
 const settings=getSettings();
 const entry={id:data.id,title:data.title,poster_path:data.poster_path,media_type:data.type||"movie",season:data.season,episode:data.episode,time:Date.now()};
 if(settings.remember){
  const cont=getContinue().filter(x=>!(x.id===entry.id&&x.media_type===entry.media_type));
  cont.unshift(entry);
  setContinue(cont.slice(0,100));
 }
 const history=getHistory();
 history.unshift({...entry,watch_id:"w_"+Date.now()+"_"+Math.random().toString(36).slice(2,7)});
 setHistory(history.slice(0,1000));
 renderContinue();
 renderHistory();
 updateStats();
}

function renderContinue(){
 const grid=document.getElementById("continueGrid");
 if(!grid)return;
 const list=getContinue();
 const subtitle=document.getElementById("continueSubtitle");
 if(!list.length){
  grid.innerHTML=`<div class="empty"><div class="emptyIcon"><i data-lucide="play-circle"></i></div>Nothing here yet.<br><br>Start watching something and it will appear here.</div>`;
  refreshIcons(grid);
  if(subtitle)subtitle.textContent="Pick something to start watching";
  return;
 }
 if(subtitle)subtitle.textContent=list.length+" titles waiting for you";
 render("continueGrid",list.slice(0,6).map(x=>({id:x.id,title:x.media_type==="movie"?x.title:undefined,name:x.media_type==="tv"?x.title:undefined,poster_path:x.poster_path,media_type:x.media_type})));
}

function renderHistory(){
 const grid=document.getElementById("historyGrid");
 if(!grid)return;
 const list=getHistory();
 const sub=document.getElementById("historySubtitle");
 if(sub)sub.textContent=currentProfile().name+" • "+list.length+" entries";
 if(!list.length){grid.innerHTML=`<div class="empty"><div class="emptyIcon"><i data-lucide="history"></i></div>No watch history yet.</div>`;refreshIcons(grid);return;}
 grid.innerHTML=list.map((x,i)=>{
  const poster=posterUrl(x.poster_path);
  const when=new Date(x.time).toLocaleString();
  const ep=x.media_type==="tv"&&x.season?"S"+x.season+" E"+x.episode:"Movie";
  return `<article class="card" onclick="openHistoryItem(${i})">${poster?`<img class="poster" src="${poster}" loading="lazy" alt="${safe(x.title)}">`:`<div class="poster"></div>`}<div class="cardInfo"><div class="cardTitle">${safe(x.title||"Unknown")}</div><div class="historyMeta">${safe(ep)}<br>${safe(when)}</div></div></article>`;
 }).join("");
}

function openHistoryItem(index){
 const x=getHistory()[index];
 if(!x)return;
 const item={id:x.id,title:x.media_type==="movie"?x.title:undefined,name:x.media_type==="tv"?x.title:undefined,poster_path:x.poster_path,media_type:x.media_type};
 openDetails(register(item));
}

function clearHistory(){
 if(!confirm("Clear watch history for this profile?"))return;
 setHistory([]);
 renderHistory();
 updateStats();
 toast("Watch history cleared");
}

async function playbackTmdbId(item){
 if(Number(item?.tmdb_id))return Number(item.tmdb_id);
 if(isIMDbSelected()||item?._imdb||imdbTconst(item?.id)){
  const tconst=item?.imdb_id||imdbTconst(item?.id);
  const id=await imdbFindTmdbId(tconst);
  if(id){item.tmdb_id=id;return id;}
 }
 return Number(item?.id||0);
}

async function playMovie(item){
 state.animePlayback=null;
 document.getElementById("playerAnimeLang")?.classList.add("hidden");
 document.getElementById("playerNextEpBtn")?.classList.add("hidden");
 document.getElementById("playerProgressBadge")?.classList.add("hidden");
 const tmdbId=await playbackTmdbId(item);
 if(!tmdbId)return toast("Could not find a playable TMDB ID");
 rememberWatching({id:item.id,title:item.title||item.name,poster_path:item.poster_path,type:"movie"});
 openPlayer("https://api.codespecters.com/embed/movie/"+tmdbId+"?apikey="+CODESPECTERS_KEY,"Movie • "+(item.title||item.name||"Unknown"));
}

async function playTV(item,season=1,episode=1){
 state.animePlayback=null;
 document.getElementById("playerAnimeLang")?.classList.add("hidden");
 document.getElementById("playerNextEpBtn")?.classList.add("hidden");
 document.getElementById("playerProgressBadge")?.classList.add("hidden");
 const tmdbId=await playbackTmdbId(item);
 if(!tmdbId)return toast("Could not find a playable TMDB ID");
 rememberWatching({id:item.id,title:item.name||item.title,poster_path:item.poster_path,type:"tv",season,episode});
 openPlayer("https://api.codespecters.com/embed/tv/"+tmdbId+"/"+season+"/"+episode+"?apikey="+CODESPECTERS_KEY,"TV • "+(item.name||item.title||"Unknown")+" • S"+season+" E"+episode);
}

function playDetails(){
 if(!state.details)return;
 if(state.details.media_type==="tv")playTV(state.details,1,1);
 else playMovie(state.details);
}

function quickPlay(key){
 const item=state.catalog.get(key);
 if(!item)return;
 item.media_type==="tv"?playTV(item,1,1):playMovie(item);
}

function openPlayer(url,title){
 document.getElementById("playerFrame").src=url;
 document.getElementById("playerTitle").textContent=title;
 const p=document.getElementById("player");
 p.classList.add("active");
 if(!p.classList.contains("pip-mode"))document.body.style.overflow="hidden";
 if(typeof updatePlayerModeUI==="function")updatePlayerModeUI();
}

function closePlayer(){
 const p=document.getElementById("player");
 p.classList.remove("active","cinema-mode","pip-mode");
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 state.animePlayback=null;
 document.getElementById("playerAnimeLang")?.classList.add("hidden");
 document.getElementById("playerNextEpBtn")?.classList.add("hidden");
 document.getElementById("playerProgressBadge")?.classList.add("hidden");
 setTimeout(()=>{document.getElementById("playerFrame").src="";},250);
 document.body.style.overflow="";
 if(typeof updatePlayerModeUI==="function")updatePlayerModeUI();
}

function fullscreenPlayer(){
 const p=document.getElementById("player");
 if(!document.fullscreenElement){
  if(p.requestFullscreen)p.requestFullscreen();
 }else{
  document.exitFullscreen().catch(()=>{});
 }
}
