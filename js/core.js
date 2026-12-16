const CFG=window.LOCALSTREAM_CONFIG||{};
const TMDB_TOKEN=CFG.TMDB_TOKEN||"";
const CODESPECTERS_KEY=CFG.CODESPECTERS_KEY||"";
const WATCHMODE_KEY=CFG.WATCHMODE_KEY||"";
const IMDB_RAPIDAPI_KEY=CFG.IMDB_RAPIDAPI_KEY||"";
const IMDB_RAPIDAPI_HOST=CFG.IMDB_RAPIDAPI_HOST||"imdb236.p.rapidapi.com";

const TMDB=CFG.TMDB_BASE_URL||"https://api.themoviedb.org/3";
const WATCHMODE=CFG.WATCHMODE_BASE_URL||"https://api.watchmode.com/v1";
const ANIKOTO_API=CFG.ANIKOTO_API_URL||"/api/anikoto?path=";
const ANILIST_URL=CFG.ANILIST_GRAPHQL_URL||"https://graphql.anilist.co";

async function anikotoFetch(endpoint){
 const clean=endpoint.replace(/^\/+/,"");
 const res=await fetch(ANIKOTO_API+encodeURIComponent(clean));
 if(!res.ok)throw new Error("Anikoto HTTP "+res.status);
 return res.json();
}
const MEGAPLAY_DOMAIN=CFG.MEGAPLAY_DOMAIN||"https://megaplay.buzz";

const IMG=CFG.TMDB_IMG_W500||"https://image.tmdb.org/t/p/w500";
const IMG_SMALL=CFG.TMDB_IMG_W342||"https://image.tmdb.org/t/p/w342";
const BACKDROP=CFG.TMDB_BACKDROP_W1280||"https://image.tmdb.org/t/p/w1280";

const REGION=CFG.DEFAULT_REGION||"IN";

const state={
 page:"home",
 mode:"main",
 details:null,
 hero:null,
 catalog:new Map(),
 provider:"",
 genre:"",
 moviePage:1,
 movieTotalPages:1,
 tvPage:1,
 tvTotalPages:1,
 movieSort:"popularity.desc",
 tvSort:"popularity.desc",
 searchType:"all",
 heroTimer:null,
 watchmodeSources:null,
 loadingMovies:false,
 loadingTV:false,
 cache:new Map(),
 animeRecent:[],
 animeRecentPage:1,
 animeRecentHasMore:true,
 animeSearchTerm:"",
 animeSearchPage:1,
 animeSearchHasMore:false,
 animeSearchResults:[],
 animeSearchTimer:null,
 animeLoadingMore:false,
 animeInitialLoading:false,
 animeSearchLoading:false,
 animeSearchRequests:0,
 animeRetryAfter:0,
 animeCurrentSeries:null,
 animeEpisodes:[],
 animePlayback:null
};

function getRouteBasePath(){
 const p=window.location.pathname;
 if(p.endsWith("/anime"))return p.slice(0,-6);
 if(p.endsWith("/main"))return p.slice(0,-5);
 return p.replace(/\/$/,"");
}

function updateRouteUrl(targetMode,push=true){
 const base=getRouteBasePath();
 const newPath=base+"/"+targetMode;
 if(push&&window.location.pathname!==newPath){
  try{window.history.pushState({mode:targetMode},"",newPath);}catch(e){}
 }
}

window.refreshIcons=function(root){
 try{if(window.lucide&&typeof window.lucide.createIcons==="function")window.lucide.createIcons(root?{root}:undefined);}catch(e){}
};

window.goHome=function(){
 if(document.getElementById("player")?.classList.contains("active")&&!document.getElementById("player")?.classList.contains("pip-mode")){
  if(typeof closePlayer==="function")closePlayer();
 }
 if(state.mode==="anime")setAppMode("main",true);
 if(typeof navigate==="function")navigate("home",true);
 if(typeof toggleProSidebar==="function"&&window.innerWidth<=960)toggleProSidebar(false);
};

function setAppMode(targetMode,push=true){
 state.mode=targetMode==="anime"?"anime":"main";
 updateRouteUrl(state.mode,push);
 const btn=document.getElementById("animeModeBtn");
 const navLinks=document.getElementById("mainNavLinks");
 const miniSearch=document.getElementById("mainMiniSearch");
 const mobileNav=document.getElementById("mobileNavBar");
 if(state.mode==="anime"){
  if(btn){btn.innerHTML=`<i data-lucide="arrow-left"></i><span>Main Mode</span>`;btn.classList.add("active");refreshIcons(btn);}
  if(navLinks)navLinks.classList.add("hidden");
  if(miniSearch)miniSearch.classList.add("hidden");
  if(mobileNav)mobileNav.classList.add("hidden");
  state.details=null;
  const d=document.getElementById("detailsView");
  if(d){d.classList.remove("active");d.style.display="none";}
  document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));
  document.getElementById("page-anime")?.classList.add("active");
  state.page="anime";
  if(!state.animeRecent.length){loadRecentAnime(false);}
 }else{
  if(btn){btn.innerHTML=`<i data-lucide="sparkles"></i><span>Anime only!</span>`;btn.classList.remove("active");refreshIcons(btn);}
  if(navLinks)navLinks.classList.remove("hidden");
  if(miniSearch)miniSearch.classList.remove("hidden");
  if(mobileNav)mobileNav.classList.remove("hidden");
  navigate("home",false);
 }
}

function toggleAnimeMode(){setAppMode(state.mode==="anime"?"main":"anime",true);}

window.addEventListener("popstate",()=>{
 if(window.location.pathname.endsWith("/anime"))setAppMode("anime",false);
 else setAppMode("main",false);
});

function buildMegaPlayUrl(opts){
 const lang=opts.lang||"sub";
 if(opts.endpoint==="mal")return `${MEGAPLAY_DOMAIN}/stream/mal/${encodeURIComponent(opts.id)}/${encodeURIComponent(opts.ep||1)}/${lang}`;
 if(opts.endpoint==="ani")return `${MEGAPLAY_DOMAIN}/stream/ani/${encodeURIComponent(opts.id)}/${encodeURIComponent(opts.ep||1)}/${lang}`;
 return `${MEGAPLAY_DOMAIN}/stream/s-2/${encodeURIComponent(opts.embedId)}/${lang}`;
}

async function loadRecentAnime(force=false){
 const grid=document.getElementById("animeCatalogGrid");
 if(!grid)return;
 state.animeInitialLoading=true;
 if(!state.animeSearchTerm)renderLoading("animeCatalogGrid",12);
 try{
  if(force){state.animeRecent=[];state.animeRecentPage=1;state.animeRecentHasMore=true;}
  await fetchAnimePage(state.animeRecentPage);
  if(!state.animeSearchTerm)renderAnimeCatalog(state.animeRecent);
 }catch(e){
  console.error(e);
  grid.innerHTML=`<div class="empty"><div class="emptyIcon">⚠</div>Could not load recent anime from Anikoto API.<br><br>You can still play directly using an Anikoto, MAL, or AniList ID above.</div>`;
 }finally{
  state.animeInitialLoading=false;
  if(state.mode==="anime")maybeLoadAnimeNextPage();
 }
}

async function fetchAnimePage(page){
 const perPage=24;
 const cacheKey=`anikoto:recent:${page}:${perPage}`;
 let result=getCached(cacheKey);
 if(!result){
  result=await anikotoFetch(`recent-anime?page=${page}&per_page=${perPage}`);
  setCached(cacheKey,result,5*60*1000);
 }
 const items=Array.isArray(result)?result:(result.results||result.anime||result.data?.results||result.data?.anime||result.data||[]);
 const list=Array.isArray(items)?items:[];
 const known=new Set(state.animeRecent.map(x=>String(x.id||x.anime_id||x.slug||"")));
 state.animeRecent.push(...list.filter(x=>!known.has(String(x.id||x.anime_id||x.slug||""))));
 const pagination=result.pagination||result.data?.pagination||{};
 const lastPage=Number(pagination.last_page??pagination.total_pages??pagination.totalPages??0);
 state.animeRecentHasMore=Boolean(pagination.has_next_page??pagination.hasNextPage??(lastPage?page<lastPage:list.length>=perPage));
 state.animeRecentPage=page;
 updateAnimeLoadSentinel();
}

async function loadMoreAnime(){
 if(!document.getElementById("animeSeriesPanel")?.classList.contains("hidden"))return;
 if(state.animeLoadingMore||state.animeInitialLoading||state.animeSearchLoading||Date.now()<state.animeRetryAfter)return;
 if(state.animeSearchTerm){
  if(!state.animeSearchHasMore)return;
  state.animeLoadingMore=true;
  updateAnimeLoadSentinel("Loading search results…");
  try{await loadAniListCatalog(state.animeSearchTerm,state.animeSearchPage+1,true);}
  finally{state.animeLoadingMore=false;updateAnimeLoadSentinel();maybeLoadAnimeNextPage();}
  return;
 }
 if(!state.animeRecentHasMore)return;
 state.animeLoadingMore=true;
 updateAnimeLoadSentinel("Loading more anime…");
 try{
  await fetchAnimePage(state.animeRecentPage+1);
  if(!state.animeSearchTerm)renderAnimeCatalog(state.animeRecent);
 }catch(e){
  console.error(e);
  state.animeRetryAfter=Date.now()+5000;
  updateAnimeLoadSentinel("Could not load more. Scroll to retry.");
  toast("Could not load more anime");
 }finally{state.animeLoadingMore=false;updateAnimeLoadSentinel();maybeLoadAnimeNextPage();}
}

function updateAnimeLoadSentinel(message){
 const sentinel=document.getElementById("animeLoadMore");
 if(!sentinel)return;
 const hasMore=state.animeSearchTerm?state.animeSearchHasMore:state.animeRecentHasMore;
 sentinel.textContent=message||(hasMore?"Scroll to load more":"");
 sentinel.style.display=hasMore||message?"block":"none";
}

function initAnimeInfiniteScroll(){
 const sentinel=document.getElementById("animeLoadMore");
 if(!sentinel||!window.IntersectionObserver)return;
 const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))loadMoreAnime();},{rootMargin:"500px 0px"});
 observer.observe(sentinel);
}
initAnimeInfiniteScroll();

function maybeLoadAnimeNextPage(){
 const sentinel=document.getElementById("animeLoadMore");
 if(state.mode==="anime"&&document.getElementById("animeSeriesPanel")?.classList.contains("hidden")&&sentinel&&sentinel.style.display!=="none"&&sentinel.getBoundingClientRect().top<window.innerHeight+500)loadMoreAnime();
}

function pickRandomAnime(){
 const searched=Boolean(state.animeSearchTerm);
 const list=searched?state.animeSearchResults:state.animeRecent;
 if(!list.length)return toast(searched?"Search for anime first":"Anime are still loading");
 const item=list[Math.floor(Math.random()*list.length)];
 if(searched){openAniListSeries(item.id);return;}
 const id=item.id||item.anime_id||item.slug||"";
 if(!id)return toast("That title cannot be opened");
 openAnimeSeries(encodeURIComponent(String(id)),encodeURIComponent(String(item.title||item.name||item.jname||"Anime")),encodeURIComponent(String(item.poster||item.image||item.cover||item.thumbnail||"")));
}

function renderAnimeCatalog(items){
 const grid=document.getElementById("animeCatalogGrid");
 if(!grid)return;
 if(!items.length){grid.innerHTML=`<div class="empty"><div class="emptyIcon">◌</div>No anime found.</div>`;return;}
 grid.innerHTML=items.map(item=>{
  const id=item.id||item.anime_id||item.slug||"";
  const title=item.title||item.name||item.jname||"Untitled Anime";
  const poster=item.poster||item.image||item.cover||item.thumbnail||"";
  const count=value=>typeof value==="number"&&Number.isFinite(value)?String(value):typeof value==="string"&&/^\d+$/.test(value.trim())?value.trim():"";
  const subCount=count(item.sub)||count(item.episodes?.sub)||count(item.episode_count?.sub);
  const dubCount=count(item.dub)||count(item.episodes?.dub)||count(item.episode_count?.dub);
  const badgeText=[subCount?"SUB "+subCount:"",dubCount?"DUB "+dubCount:""].filter(Boolean).join(" • ")||"ANIME";
  return `<article class="card" onclick="openAnimeSeries('${encodeURIComponent(String(id))}','${encodeURIComponent(String(title))}','${encodeURIComponent(String(poster))}')">${poster?`<img class="poster" src="${safe(poster)}" loading="lazy" alt="${safe(title)}">`:`<div class="poster"></div>`}<div class="badge">${safe(badgeText)}</div><div class="cardInfo"><div class="cardTitle">${safe(title)}</div><div class="cardMeta"><span>${safe(item.type||"TV")}</span><span>${safe(item.duration||"")}</span></div></div></article>`;
 }).join("");
}

async function openAnimeSeries(encodedId,encodedTitle,encodedPoster){
 const seriesId=decodeURIComponent(encodedId);
 const fallbackTitle=decodeURIComponent(encodedTitle);
 const fallbackPoster=decodeURIComponent(encodedPoster);
 if(!seriesId)return toast("Invalid series ID");
 const panel=document.getElementById("animeSeriesPanel");
 const epGrid=document.getElementById("animeEpisodesGrid");
 panel.classList.remove("hidden");
 document.getElementById("animeBrowseView")?.classList.add("hidden");
 document.getElementById("animeDetailTitle").textContent=fallbackTitle;
 document.getElementById("animeDetailPoster").src=fallbackPoster||"";
 document.getElementById("animeDetailBackdrop").src=fallbackPoster||"";
 document.getElementById("animeDetailDesc").textContent="Loading episode list from Anikoto...";
 document.getElementById("animeDetailMeta").textContent="Fetching...";
 epGrid.innerHTML=`<div class="empty">Loading episodes...</div>`;
 window.scrollTo({top:0,behavior:"smooth"});
 try{
  const cacheKey="anikoto:series:"+seriesId;
  let data=getCached(cacheKey);
  if(!data){data=await anikotoFetch("series/"+encodeURIComponent(seriesId));setCached(cacheKey,data,10*60*1000);}
  const payload=data.data||data;
  const info=data.anime||payload.anime||data.info||payload.info||payload;
  const title=info.title||info.name||fallbackTitle;
  const poster=info.poster||info.image||fallbackPoster;
  const desc=(info.description||info.synopsis||info.overview||"No description available.").replace(/<[^>]*>/g,"").replace(/&#039;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,"&");
  const episodes=data.episodes||payload.episodes||info.episodes||[];
  state.animeCurrentSeries={id:seriesId,title,poster,endpoint:"s2"};
  state.animeEpisodes=episodes;
  document.getElementById("animeDetailTitle").textContent=title;
  if(poster){document.getElementById("animeDetailPoster").src=poster;document.getElementById("animeDetailBackdrop").src=poster;}
  document.getElementById("animeDetailDesc").textContent=desc;
  document.getElementById("animeDetailMeta").textContent=`${episodes.length} Episodes • Anikoto Catalog`;
  document.getElementById("animeEpCount").textContent=`${episodes.length} total`;
  const badgesEl=document.getElementById("animeDetailBadges");
  if(badgesEl){
   const genres=Array.isArray(info.genres)?info.genres:[];
   badgesEl.innerHTML=genres.slice(0,5).map(g=>`<span class="genreBadge">${safe(g)}</span>`).join("")||`<span class="genreBadge">ANIME</span><span class="genreBadge">SUB / DUB</span>`;
  }
  document.getElementById("animeTrailerBtn")?.classList.add("hidden");
  const watchedMap=JSON.parse(localStorage.getItem("localstream_anime_watched_v1")||"{}");
  const watched=watchedMap[String(seriesId)];
  const resumeBtn=document.getElementById("animeResumeBtn");
  if(resumeBtn){
   if(watched&&watched.lastEp){
    resumeBtn.innerHTML=`<i data-lucide="rotate-ccw"></i><span>Resume Ep ${watched.lastEp}</span>`;
    resumeBtn.classList.remove("hidden");
   }else{
    resumeBtn.classList.add("hidden");
   }
  }
  const primaryPlayBtn=document.querySelector("#animeSeriesPanel .detailButtons .primary");
  if(primaryPlayBtn)primaryPlayBtn.innerHTML=`<i data-lucide="play" class="iconFill"></i><span>Play Episode 1</span>`;
  refreshIcons(panel);
  if(!episodes.length){epGrid.innerHTML=`<div class="empty">No episodes available for this title.</div>`;return;}
  if(typeof window.renderAnimeEpisodeChunk==="function"){
   window.renderAnimeEpisodeChunk(episodes,false,title,seriesId);
  }else{
   epGrid.innerHTML=episodes.map((ep,idx)=>{
    const epNum=ep.number||ep.episode||ep.ep_num||(idx+1);
    const epTitle=ep.title||ep.name||("Episode "+epNum);
    return `<button class="animeEpCard" data-ep-idx="${idx}" onclick="playAnimeEpisodeIndex(${idx})"><strong>Episode ${safe(epNum)}</strong><span>${safe(epTitle)}</span></button>`;
   }).join("");
  }
 }catch(e){
  console.error(e);
  epGrid.innerHTML=`<div class="empty">Could not load episodes from Anikoto API.</div>`;
  toast("Failed to load anime episodes");
 }
}

function closeAnimeSeries(){
 document.getElementById("animeSeriesPanel")?.classList.add("hidden");
 document.getElementById("animeBrowseView")?.classList.remove("hidden");
 state.animeCurrentSeries=null;
 state.animeEpisodes=[];
}

function playSelectedAnime(){
 if(state.animeCurrentSeries?.endpoint==="ani")return playAniListEpisode(0);
 playAnimeEpisodeIndex(0);
}

function playAnimeEpisodeIndex(idx){
 const ep=state.animeEpisodes[idx];
 if(!ep)return toast("Episode unavailable");
 const embedId=ep.episode_embed_id||ep.embed_id||ep.id;
 const lang=document.getElementById("animeLangSelect")?.value||"sub";
 const epNum=ep.number||ep.episode||ep.ep_num||(idx+1);
 const seriesTitle=state.animeCurrentSeries?.title||"Anime";
 const directEmbed=ep.embed_url?.[lang]||ep.embedUrl?.[lang]||"";
 if(!embedId&&!/^https?:\/\//i.test(directEmbed))return toast("Episode stream is unavailable");
 document.querySelectorAll(".animeEpCard").forEach((el,i)=>el.classList.toggle("active",i===idx));
 state.animePlayback={mode:"series",endpoint:"s2",embedId,index:idx,epNum,lang,title:seriesTitle};
 const url=/^https?:\/\//i.test(directEmbed)?directEmbed:buildMegaPlayUrl({endpoint:"s2",embedId,lang});
 openAnimePlayer(url,`${seriesTitle} • Episode ${epNum} (${lang.toUpperCase()})`);
}

function playDirectAnime(){
 const endpoint=document.getElementById("animeEndpointType")?.value||"s2";
 const rawId=(document.getElementById("animeDirectId")?.value||"").trim();
 const epNum=Number(document.getElementById("animeDirectEp")?.value||1)||1;
 const lang=document.getElementById("animeLangSelect")?.value||"sub";
 if(!rawId)return toast("Enter an ID first");
 state.animePlayback={mode:"direct",endpoint,id:rawId,embedId:rawId,epNum,lang,title:`Anime #${rawId}`};
 const url=buildMegaPlayUrl({endpoint,id:rawId,embedId:rawId,ep:epNum,lang});
 const label=endpoint==="s2"?`MegaPlay • ID ${rawId} (${lang.toUpperCase()})`:`MegaPlay (${endpoint.toUpperCase()}) • ID ${rawId} • EP ${epNum} (${lang.toUpperCase()})`;
 openAnimePlayer(url,label);
}

function openAnimePlayer(url,title){
 const langSel=document.getElementById("playerAnimeLang");
 const nextBtn=document.getElementById("playerNextEpBtn");
 const progBadge=document.getElementById("playerProgressBadge");
 if(langSel&&state.animePlayback){langSel.value=state.animePlayback.lang||"sub";langSel.classList.remove("hidden");}
 if(nextBtn)nextBtn.classList.remove("hidden");
 if(progBadge){progBadge.textContent="00:00 / 00:00";progBadge.classList.remove("hidden");}
 openPlayer(url,title);
 if(typeof window.wtOnLocalAnimeChange==="function"){
  window.wtOnLocalAnimeChange({url,title,playback:state.animePlayback,series:state.animeCurrentSeries});
 }
}

function switchActiveAnimeLang(newLang){
 if(!state.animePlayback)return;
 state.animePlayback.lang=newLang;
 const mainLang=document.getElementById("animeLangSelect");
 if(mainLang)mainLang.value=newLang;
 if(state.animePlayback.mode==="series"){playAnimeEpisodeIndex(state.animePlayback.index);}
 else{
  const url=buildMegaPlayUrl({endpoint:state.animePlayback.endpoint,id:state.animePlayback.id,embedId:state.animePlayback.embedId,ep:state.animePlayback.epNum,lang:newLang});
  const label=state.animePlayback.endpoint==="s2"?`MegaPlay • ID ${state.animePlayback.id} (${newLang.toUpperCase()})`:`MegaPlay (${state.animePlayback.endpoint.toUpperCase()}) • ID ${state.animePlayback.id} • EP ${state.animePlayback.epNum} (${newLang.toUpperCase()})`;
  openAnimePlayer(url,label);
 }
}

function playNextAnimeEpisode(){
 if(!state.animePlayback)return;
 if(state.animePlayback.mode==="series"){
  const nextIdx=state.animePlayback.index+1;
  if(nextIdx<state.animeEpisodes.length)playAnimeEpisodeIndex(nextIdx);
  else toast("Reached the last available episode");
 }else if(state.animePlayback.endpoint==="mal"||state.animePlayback.endpoint==="ani"){
  const nextEp=state.animePlayback.epNum+1;
  state.animePlayback.epNum=nextEp;
  const epInput=document.getElementById("animeDirectEp");
  if(epInput)epInput.value=nextEp;
  const url=buildMegaPlayUrl({endpoint:state.animePlayback.endpoint,id:state.animePlayback.id,ep:nextEp,lang:state.animePlayback.lang});
  openAnimePlayer(url,`MegaPlay (${state.animePlayback.endpoint.toUpperCase()}) • ID ${state.animePlayback.id} • EP ${nextEp} (${state.animePlayback.lang.toUpperCase()})`);
 }else{
  toast("Next episode requires a series list or MAL/AniList ID");
 }
}

function formatSeconds(sec){
 const s=Math.max(0,Math.floor(Number(sec)||0));
 return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
}

window.addEventListener("message",function(event){
 let data=event.data;
 if(typeof data==="string"){try{data=JSON.parse(data);}catch(e){return;}}
 if(!data||typeof data!=="object")return;
 const badge=document.getElementById("playerProgressBadge");

 // VidLink MEDIA_DATA progress storage
 if(event.origin==="https://vidlink.pro"&&data.type==="MEDIA_DATA"&&data.data){
  try{localStorage.setItem("vidLinkProgress",JSON.stringify(data.data));}catch(e){}
 }

 // VidLink & VidFast PLAYER_EVENT tracking + P2P Host sync
 if(data.type==="PLAYER_EVENT"&&data.data){
  const ev=data.data.event;
  const ct=Number(data.data.currentTime||0);
  const dur=Number(data.data.duration||0);
  if(badge&&dur>0){
   const pct=` (${Math.round((ct/dur)*100)}%)`;
   badge.textContent=`${formatSeconds(ct)} / ${formatSeconds(dur)}${pct}`;
   badge.classList.remove("hidden");
  }
  if(typeof window.wtOnHostPlayerEvent==="function"&&(ev==="play"||ev==="pause"||ev==="seeked"||ev==="timeupdate")){
   window.wtOnHostPlayerEvent({event:ev,currentTime:ct,duration:dur});
  }
 }

 if(data.channel==="megacloud"){
  if(data.event==="time"&&badge){const pct=data.percent!=null?` (${Math.round(data.percent)}%)`:"";badge.textContent=`${formatSeconds(data.time)} / ${formatSeconds(data.duration)}${pct}`;}
  if(data.event==="complete"){toast("Episode completed — playing next");playNextAnimeEpisode();}
  if(data.event==="error")toast("MegaPlay reported a playback error");
 }
 if(data.type==="watching-log"&&badge){
  const pct=data.duration?` (${Math.round((data.currentTime/data.duration)*100)}%)`:"";
  badge.textContent=`${formatSeconds(data.currentTime)} / ${formatSeconds(data.duration)}${pct}`;
 }
});

const defaultSettings={theme:"purple",accentIntensity:50,autoplay:true,remember:true,compact:false,animations:true,uiScale:100};

function getSettings(){
 try{return {...defaultSettings,...JSON.parse(localStorage.getItem("localstream_settings")||"{}")};}
 catch{return {...defaultSettings};}
}

function saveSettings(settings){localStorage.setItem("localstream_settings",JSON.stringify(settings));}

function applySettings(){
 const s=getSettings();
 const root=document.documentElement;
 root.classList.remove("light","amoled","compact");
 const colors={purple:["#675cff","#9a63ff"],red:["#e04457","#ff7180"],blue:["#3194ff","#66b8ff"],green:["#24b978","#55e4a2"],orange:["#f07c32","#ffad63"],pink:["#e85dcb","#ff8ce9"]};
 if(s.theme==="light")root.classList.add("light");
 else if(s.theme==="amoled")root.classList.add("amoled");
 if(s.compact)root.classList.add("compact");
 if(colors[s.theme]){root.style.setProperty("--accent",colors[s.theme][0]);root.style.setProperty("--accent2",colors[s.theme][1]);}
 const intensity=Number(s.accentIntensity)/100;
 root.style.setProperty("--accentGlow",hexToRgba(getComputedStyle(root).getPropertyValue("--accent").trim(),.10+.35*intensity));
 root.style.setProperty("--uiScale",Number(s.uiScale)/100);
 updateToggle("autoplayToggle",s.autoplay);
 updateToggle("rememberToggle",s.remember);
 updateToggle("compactToggle",s.compact);
 updateToggle("animationsToggle",s.animations);
 const range=document.getElementById("accentIntensity");if(range)range.value=s.accentIntensity;
 const scale=document.getElementById("uiScale");if(scale)scale.value=s.uiScale;
 document.querySelectorAll(".themeButton").forEach(x=>x.classList.toggle("active",x.dataset.theme===s.theme));
 const clampedScale=Math.max(.85,Math.min(1.15,Number(s.uiScale)/100));
 document.body.style.zoom="";
 const appEl=document.querySelector(".app");
 if(appEl)appEl.style.zoom=clampedScale;
 updateStats();
}

function hexToRgba(hex,a){
 const h=hex.replace("#","");
 const bigint=parseInt(h,16);
 return `rgba(${(bigint>>16)&255},${(bigint>>8)&255},${bigint&255},${a})`;
}

function updateToggle(id,on){const el=document.getElementById(id);if(el)el.classList.toggle("on",!!on);}
function changeAccentIntensity(v){const s=getSettings();s.accentIntensity=Number(v);saveSettings(s);applySettings();}
function changeUIScale(v){const s=getSettings();s.uiScale=Number(v);saveSettings(s);applySettings();}
function toggleSetting(key){const s=getSettings();s[key]=!s[key];saveSettings(s);applySettings();}
