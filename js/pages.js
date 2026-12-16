async function loadHome(){
 try{
  renderLoading("trendingGrid",6);
  renderLoading("topGrid",6);
  renderLoading("movieHomeGrid",6);
  renderLoading("tvHomeGrid",6);
  renderContinue();
  const [trending,topRated,movies,tv]=await Promise.all([
   api("/trending/all/day"),
   api("/movie/top_rated?language=en-US&page=1"),
   api("/movie/popular?language=en-US&page=1"),
   api("/tv/popular?language=en-US&page=1")
  ]);
  const trend=quality(trending.results||[]);
  const top=highestRated(quality(topRated.results||[]));
  const ml=highestRated(quality(movies.results||[]));
  const tl=highestRated(quality(tv.results||[]));
  render("trendingGrid",trend.slice(0,6));
  render("topGrid",top.slice(0,6));
  render("movieHomeGrid",ml.slice(0,6));
  render("tvHomeGrid",tl.slice(0,6));
  setupHero(trend.length?trend:top);
  buildRecommendations(trend,top);
  updateApiStatus();
 }catch(e){
  console.error("HOME ERROR:",e);
  showApiError("trendingGrid");
  toast("Could not load Home");
 }
}

function buildRecommendations(trending,top){
 const watched=getHistory();
 const saved=getList();
 const preferredIds=[...watched,...saved].slice(0,8).map(x=>x.id);
 const items=[...trending,...top].filter(x=>!preferredIds.includes(x.id));
 const unique=[];
 const seen=new Set();
 for(const item of items){
  const key=(item.media_type||(item.name?"tv":"movie"))+":"+item.id;
  if(seen.has(key))continue;
  seen.add(key);
  unique.push(item);
 }
 render("recommendedGrid",unique.slice(0,6));
}

const TMDB_GENRE_MAP={
 28:"Action",12:"Adventure",16:"Animation",35:"Comedy",80:"Crime",99:"Documentary",
 18:"Drama",10751:"Family",14:"Fantasy",36:"History",27:"Horror",10402:"Music",
 9648:"Mystery",10749:"Romance",878:"Sci-Fi",10770:"TV Movie",53:"Thriller",
 10752:"War",37:"Western",10759:"Action & Adventure",10762:"Kids",10763:"News",
 10764:"Reality",10765:"Sci-Fi & Fantasy",10766:"Soap",10767:"Talk",10768:"War & Politics"
};

function setupHero(items){
 if(!items.length)return;
 const heroItems=items.slice(0,8);
 let index=0;
 clearInterval(state.heroTimer);
 const carousel=document.getElementById("heroCarousel");
 const image=document.getElementById("heroImage");
 const content=document.getElementById("heroContent");
 const dotsEl=document.getElementById("heroDots");
 const progressBar=document.getElementById("heroProgressBar");
 const HERO_INTERVAL=9000;

 function restartProgress(){
  if(!progressBar)return;
  progressBar.style.transition="none";
  progressBar.style.width="0%";
  void progressBar.offsetWidth;
  progressBar.style.transition=`width ${HERO_INTERVAL}ms linear`;
  progressBar.style.width="100%";
 }

 function renderDots(){
  if(!dotsEl)return;
  dotsEl.innerHTML=heroItems.map((_,i)=>`<button class="heroDot ${i===index?"active":""}" data-idx="${i}" aria-label="Slide ${i+1}"></button>`).join("");
  dotsEl.querySelectorAll(".heroDot").forEach(btn=>{
   btn.onclick=()=>{
    const target=Number(btn.dataset.idx);
    if(target!==index)goTo(target,target>index?"next":"prev");
   };
  });
 }

 function update(direction="next"){
  const item=heroItems[index];
  state.hero=item;

  if(content){
   content.classList.remove("hero-anim-next","hero-anim-prev");
   void content.offsetWidth;
   content.classList.add(direction==="prev"?"hero-anim-prev":"hero-anim-next");
  }

  image.classList.remove("loaded","hero-img-next","hero-img-prev");
  image.onload=()=>{
   image.classList.add("loaded",direction==="prev"?"hero-img-prev":"hero-img-next");
  };
  image.src=backdropUrl(item.backdrop_path)||posterUrl(item.poster_path);

  const vote=Number(item.vote_average||0);
  const matchPct=Math.min(99,Math.max(74,Math.round(vote*10+12)));
  const matchEl=document.getElementById("heroMatchBadge");
  if(matchEl){matchEl.innerHTML=`<i data-lucide="sparkles"></i><span>${matchPct}% Match</span>`;}

  document.getElementById("heroTitle").textContent=item.title||item.name||"Featured";
  document.getElementById("heroDescription").textContent=item.overview||"Discover something new.";
  const date=item.release_date||item.first_air_date||"";
  document.getElementById("heroYear").textContent=date.substring(0,4)||"—";

  const ratingEl=document.getElementById("heroRating");
  if(ratingEl)ratingEl.innerHTML=`<i data-lucide="star" class="iconFill"></i><span>${vote.toFixed(1)}</span>`;

  document.getElementById("heroType").textContent=item.name||item.media_type==="tv"?"TV Series":"Movie";
  const langEl=document.getElementById("heroLang");
  if(langEl)langEl.textContent=(item.original_language||"EN").toUpperCase();

  const genresEl=document.getElementById("heroGenres");
  if(genresEl){
   const gNames=(item.genre_ids||[]).map(id=>TMDB_GENRE_MAP[id]).filter(Boolean).slice(0,3);
   genresEl.innerHTML=gNames.map(g=>`<span class="heroGenrePill">${safe(g)}</span>`).join("");
  }

  const listBtn=document.getElementById("heroList");
  if(listBtn){
   const type=item.media_type||(item.name?"tv":"movie");
   const saved=typeof isSaved==="function"&&isSaved(item,type);
   listBtn.innerHTML=`<i data-lucide="${saved?"check":"plus"}"></i><span>${saved?"In My List":"My List"}</span>`;
  }

  renderDots();
  restartProgress();
  refreshIcons(carousel);
 }

 function goTo(nextIdx,dir="next"){
  index=(nextIdx+heroItems.length)%heroItems.length;
  update(dir);
  clearInterval(state.heroTimer);
  state.heroTimer=setInterval(()=>goTo(index+1,"next"),HERO_INTERVAL);
 }

 const prevBtn=document.getElementById("heroPrevBtn");
 const nextBtn=document.getElementById("heroNextBtn");
 if(prevBtn)prevBtn.onclick=()=>goTo(index-1,"prev");
 if(nextBtn)nextBtn.onclick=()=>goTo(index+1,"next");

 if(carousel&&!carousel.dataset.swipeBound){
  carousel.dataset.swipeBound="1";
  let startX=0,dragging=false;
  carousel.addEventListener("pointerdown",e=>{
   if(e.target.closest("button"))return;
   startX=e.clientX;dragging=true;
  });
  carousel.addEventListener("pointerup",e=>{
   if(!dragging)return;
   dragging=false;
   const dx=e.clientX-startX;
   if(Math.abs(dx)>45){goTo(dx<0?index+1:index-1,dx<0?"next":"prev");}
  });
  carousel.addEventListener("pointercancel",()=>{dragging=false;});
 }

 update("next");
 state.heroTimer=setInterval(()=>goTo(index+1,"next"),HERO_INTERVAL);
}

document.getElementById("heroPlay").onclick=()=>{
 if(!state.hero)return toast("Still loading...");
 state.hero.media_type==="tv"||state.hero.name?playTV(state.hero,1,1):playMovie(state.hero);
};
document.getElementById("heroList").onclick=()=>{
 if(!state.hero)return;
 toggleList(state.hero);
 const type=state.hero.media_type||(state.hero.name?"tv":"movie");
 const saved=isSaved(state.hero,type);
 const listBtn=document.getElementById("heroList");
 if(listBtn){listBtn.innerHTML=`<i data-lucide="${saved?"check":"plus"}"></i><span>${saved?"In My List":"My List"}</span>`;refreshIcons(listBtn);}
};
document.getElementById("heroInfo").onclick=()=>{if(state.hero)openDetails(register(state.hero));};
document.getElementById("heroWatchParty").onclick=()=>{
 if(!state.hero)return toast("Still loading...");
 if(typeof openWatchTogetherWithItem==="function")openWatchTogetherWithItem(state.hero);
 else if(typeof openWatchTogetherModal==="function")openWatchTogetherModal();
};

function buildDiscover(type,targetPage=1,includeRegion=true){
 const p=new URLSearchParams();
 p.set("language","en-US");
 p.set("page",targetPage);
 p.set("sort_by",type==="movie"?state.movieSort:state.tvSort);
 p.set("include_adult","false");
 p.set("vote_count.gte",(!state.provider&&!state.genre)?(type==="movie"?"100":"50"):"0");
 if(state.genre)p.set("with_genres",state.genre);
 if(state.provider){
  if(includeRegion)p.set("watch_region",REGION);
  p.set("with_watch_providers",state.provider);
  p.set("with_watch_monetization_types","flatrate");
 }
 return "/discover/"+type+"?"+p.toString();
}

async function loadMovies(requestedPage=1){
 if(state.loadingMovies)return;
 state.loadingMovies=true;
 state.moviePage=requestedPage;
 renderLoading("moviesGrid",12);
 try{
  let data=await api(buildDiscover("movie",requestedPage,true));
  if((!data.results||!data.results.length)&&state.provider)data=await api(buildDiscover("movie",requestedPage,false));
  const items=quality(data.results||[]);
  state.movieTotalPages=Math.min(data.total_pages||1,500);
  render("moviesGrid",items,{badge:"MOVIE"});
  renderPagination("moviesPagination",state.moviePage,state.movieTotalPages,"loadMovies");
  document.getElementById("movieFilterStatus").textContent="Page "+state.moviePage+" of "+state.movieTotalPages+" • "+items.length+" titles";
 }catch(e){console.error(e);showApiError("moviesGrid");}
 finally{state.loadingMovies=false;}
}

async function loadTV(requestedPage=1){
 if(state.loadingTV)return;
 state.loadingTV=true;
 state.tvPage=requestedPage;
 renderLoading("tvGrid",12);
 try{
  let data=await api(buildDiscover("tv",requestedPage,true));
  if((!data.results||!data.results.length)&&state.provider)data=await api(buildDiscover("tv",requestedPage,false));
  const items=quality(data.results||[]);
  state.tvTotalPages=Math.min(data.total_pages||1,500);
  render("tvGrid",items,{badge:"TV"});
  renderPagination("tvPagination",state.tvPage,state.tvTotalPages,"loadTV");
  document.getElementById("tvFilterStatus").textContent="Page "+state.tvPage+" of "+state.tvTotalPages+" • "+items.length+" shows";
 }catch(e){console.error(e);showApiError("tvGrid");}
 finally{state.loadingTV=false;}
}

function showApiError(id){
 const el=document.getElementById(id);
 if(el)el.innerHTML=`<div class="empty"><div class="emptyIcon">⚠</div>Could not load this section.<br><br>Check your API configuration or connection.</div>`;
}

function changeMovieSort(){state.movieSort=document.getElementById("movieSort").value;loadMovies(1);}
function changeTVSort(){state.tvSort=document.getElementById("tvSort").value;loadTV(1);}

function renderPagination(containerId,currentPage,totalPages,onSelectFn){
 const el=document.getElementById(containerId);
 if(!el)return;
 if(totalPages<=1){el.innerHTML="";return;}
 let html=`<button class="pageBtn" ${currentPage===1?"disabled":""} onclick="${onSelectFn}(${currentPage-1})">‹</button>`;
 const start=Math.max(1,currentPage-2);
 const end=Math.min(totalPages,currentPage+2);
 if(start>1){
  html+=`<button class="pageBtn" onclick="${onSelectFn}(1)">1</button>`;
  if(start>2)html+=`<span class="pageDots">…</span>`;
 }
 for(let i=start;i<=end;i++){
  html+=`<button class="pageBtn ${i===currentPage?"active":""}" onclick="${onSelectFn}(${i})">${i}</button>`;
 }
 if(end<totalPages){
  if(end<totalPages-1)html+=`<span class="pageDots">…</span>`;
  html+=`<button class="pageBtn" onclick="${onSelectFn}(${totalPages})">${totalPages}</button>`;
 }
 html+=`<button class="pageBtn" ${currentPage===totalPages?"disabled":""} onclick="${onSelectFn}(${currentPage+1})">›</button>`;
 el.innerHTML=html;
}

function setProvider(button){
 state.provider=button.dataset.provider||"";
 const page=document.getElementById("page-"+state.page);
 if(page)page.querySelectorAll("[data-provider]").forEach(x=>x.classList.toggle("active",x.dataset.provider===state.provider));
 if(state.page==="movies")loadMovies(1);
 if(state.page==="tv")loadTV(1);
}

function setGenre(button){
 state.genre=button.dataset.genre||"";
 const page=document.getElementById("page-"+state.page);
 if(page)page.querySelectorAll("[data-genre]").forEach(x=>x.classList.toggle("active",x.dataset.genre===state.genre));
 if(state.page==="movies")loadMovies(1);
 if(state.page==="tv")loadTV(1);
}

function clearFilters(){
 state.provider="";state.genre="";
 const page=document.getElementById("page-"+state.page);
 if(page){
  page.querySelectorAll("[data-provider]").forEach(x=>x.classList.toggle("active",x.dataset.provider===""));
  page.querySelectorAll("[data-genre]").forEach(x=>x.classList.toggle("active",x.dataset.genre===""));
 }
 if(state.page==="movies")loadMovies(1);
 if(state.page==="tv")loadTV(1);
}

async function search(query){
 query=query.trim();
 if(!query)return;
 navigate("search");
 const grid=document.getElementById("searchGrid");
 grid.innerHTML=`<div class="empty">Searching for "<b>${safe(query)}</b>"...</div>`;
 try{
  const data=await api("/search/multi?query="+encodeURIComponent(query)+"&language=en-US&page=1&include_adult=false");
  let items=(data.results||[]).filter(x=>x.media_type==="movie"||x.media_type==="tv");
  if(state.searchType!=="all")items=items.filter(x=>x.media_type===state.searchType);
  render("searchGrid",highestRated(items).slice(0,60));
 }catch(e){console.error(e);grid.innerHTML=`<div class="empty">Search failed.</div>`;}
}

function setSearchType(button){
 state.searchType=button.dataset.searchType;
 document.querySelectorAll(".searchChip").forEach(x=>x.classList.toggle("active",x===button));
 const input=document.getElementById("searchInput");
 if(input.value.trim())search(input.value);
}

function populateSeasons(show){
 const select=document.getElementById("seasonSelect");
 if(!select)return;
 const seasons=(show.seasons||[]).filter(x=>x.season_number>0);
 select.innerHTML=seasons.map(x=>`<option value="${x.season_number}">Season ${x.season_number} - ${x.episode_count} Episodes</option>`).join("");
 refreshCustomSelect(select);
 if(seasons.length)loadEpisodes(show.id);
}

async function loadEpisodes(id){
 const select=document.getElementById("seasonSelect");
 const container=document.getElementById("episodes");
 if(!select||!container)return;
 const season=Number(select.value);
 container.innerHTML=`<div class="empty">Loading episodes...</div>`;
 try{
  const data=await api("/tv/"+id+"/season/"+season+"?language=en-US");
  const episodes=data.episodes||[];
  if(!episodes.length){container.innerHTML=`<div class="empty">No episodes found.</div>`;return;}
  container.innerHTML=episodes.map(e=>{
   const image=posterUrl(e.still_path);
   return `<div class="episode" onclick="playEpisode(${id},${season},${e.episode_number})">${image?`<img class="episodeImage" src="${image}" loading="lazy" alt="">`:`<div class="episodeImage"></div>`}<div><div class="episodeName">${safe(e.name||"Episode "+e.episode_number)}</div><div class="episodeMeta">Episode ${e.episode_number} • <span class="rating">★ ${Number(e.vote_average||0).toFixed(1)}</span></div></div></div>`;
  }).join("");
 }catch(e){console.error(e);container.innerHTML=`<div class="empty">Could not load episodes.</div>`;}
}

function playEpisode(id,season,episode){if(state.details)playTV(state.details,season,episode);}

async function randomFromGenre(){
 if(!state.details)return;
 try{
  const type=state.details.media_type||"movie";
  const genres=(state.details.genres||[]).map(g=>g.id).slice(0,2);
  const path="/discover/"+type+"?language=en-US&sort_by=popularity.desc"+(genres.length?"&with_genres="+genres.join("|"):"");
  const data=await api(path);
  const results=(data.results||[]).filter(x=>x.id!==state.details.id);
  if(!results.length)return toast("No similar titles found");
  openDetails(register(results[Math.floor(Math.random()*results.length)]));
 }catch{toast("Could not find similar titles");}
}

function closeCustomSelects(except){document.querySelectorAll(".customSelect.open").forEach(w=>{if(w!==except)w.classList.remove("open");});}

function refreshCustomSelect(select){
 if(!select)return;
 const wrap=select.closest(".customSelect");
 if(!wrap)return;
 const button=wrap.querySelector(".customSelectButton");
 const menu=wrap.querySelector(".customSelectMenu");
 if(!button||!menu)return;
 const selected=select.options[select.selectedIndex];
 const label=button.querySelector(".customSelectLabel");
 if(label)label.textContent=selected?selected.textContent.trim():"Select...";
 menu.innerHTML=[...select.options].map((option,index)=>`<button type="button" class="customSelectOption ${index===select.selectedIndex?"selected":""}" data-index="${index}"><span>${safe(option.textContent.trim())}</span></button>`).join("");
 menu.querySelectorAll(".customSelectOption").forEach(optionButton=>{
  optionButton.addEventListener("click",()=>{
   select.selectedIndex=Number(optionButton.dataset.index);
   select.dispatchEvent(new Event("change",{bubbles:true}));
   refreshCustomSelect(select);
   wrap.classList.remove("open");
  });
 });
}

function enhanceCustomSelect(select){
 if(!select||select.dataset.customized==="true")return;
 const wrap=document.createElement("div");
 wrap.className="customSelect";
 if(select.classList.contains("seasonSelect"))wrap.classList.add("seasonCustom");
 select.parentNode.insertBefore(wrap,select);
 wrap.appendChild(select);
 select.dataset.customized="true";
 select.classList.add("nativeSelectHidden");
 const button=document.createElement("button");
 button.type="button";
 button.className="customSelectButton";
 button.innerHTML=`<span class="customSelectLabel"></span><i class="customSelectArrow"></i>`;
 wrap.appendChild(button);
 const menu=document.createElement("div");
 menu.className="customSelectMenu";
 wrap.appendChild(menu);
 button.addEventListener("click",e=>{
  e.stopPropagation();
  const wasOpen=wrap.classList.contains("open");
  closeCustomSelects(wrap);
  wrap.classList.toggle("open",!wasOpen);
 });
 select.addEventListener("change",()=>refreshCustomSelect(select));
 refreshCustomSelect(select);
}

function enhanceCustomSelects(root=document){
 const selects=root instanceof HTMLSelectElement?[root]:root.querySelectorAll("select");
 selects.forEach(enhanceCustomSelect);
}

document.addEventListener("click",()=>closeCustomSelects());
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCustomSelects();});
enhanceCustomSelects();

function openSettings(){applySettings();updateStats();document.getElementById("settingsOverlay").classList.add("active");}
function closeSettings(){document.getElementById("settingsOverlay").classList.remove("active");}

document.querySelectorAll(".settingsTab").forEach(button=>{
 button.addEventListener("click",()=>{
  document.querySelectorAll(".settingsTab").forEach(x=>x.classList.toggle("active",x===button));
  document.querySelectorAll(".settingPanel").forEach(x=>x.classList.toggle("active",x.id==="settings-"+button.dataset.settings));
 });
});

document.querySelectorAll(".themeButton").forEach(button=>{
 button.addEventListener("click",()=>{
  const s=getSettings();s.theme=button.dataset.theme;saveSettings(s);applySettings();toast("Theme changed");
 });
});

function exportData(){
 const payload={exportedAt:new Date().toISOString(),settings:getSettings(),profiles:loadProfiles(),currentProfile:getCurrentProfileId(),profileData:{}};
 loadProfiles().forEach(p=>{
  payload.profileData[p.id]={
   list:JSON.parse(localStorage.getItem("localstream_"+p.id+"_list")||"[]"),
   continue:JSON.parse(localStorage.getItem("localstream_"+p.id+"_continue")||"[]"),
   history:JSON.parse(localStorage.getItem("localstream_"+p.id+"_history")||"[]")
  };
 });
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;a.download="localstream-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();
 URL.revokeObjectURL(url);
 toast("Backup exported");
}

function resetEverything(){
 if(!confirm("This will delete all LocalStream profiles, history, lists and settings. Continue?"))return;
 Object.keys(localStorage).forEach(key=>{if(key.startsWith("localstream_"))localStorage.removeItem(key);});
 location.reload();
}

function updateStats(){
 const a=document.getElementById("statProfiles"),b=document.getElementById("statList"),c=document.getElementById("statHistory"),d=document.getElementById("statCache");
 if(a)a.textContent=loadProfiles().length;
 if(b)b.textContent=getList().length;
 if(c)c.textContent=getHistory().length;
 if(d)d.textContent=Object.keys(localStorage).filter(k=>k.startsWith("localstream_cache_")).length;
}

async function updateApiStatus(){
 const el=document.getElementById("apiStatus");
 const select=document.getElementById("metadataSource");
 const selected=localStorage.getItem("localstream_api_source")||"auto";
 if(select)select.value=selected;
 if(!el)return;
 el.textContent="Checking "+(selected==="imdb"?"IMDb":selected==="tmdb"?"TMDB":selected==="watchmode"?"Watchmode":"metadata APIs")+"...";
 try{
  if(selected==="imdb"){await imdbApi("/title/auto-complete?q=Inception");el.textContent="IMDb / RapidAPI connected";return;}
  if(selected==="tmdb"){await tmdbApi("/configuration");el.textContent="TMDB connected";return;}
  if(selected==="watchmode"){await watchmodeApi("/sources/");el.textContent="Watchmode connected";return;}
  try{await tmdbApi("/configuration");el.textContent="Auto • TMDB ready";return;}catch{}
  try{await imdbApi("/title/auto-complete?q=Inception");el.textContent="Auto • IMDb ready";return;}catch{}
  try{await watchmodeApi("/sources/");el.textContent="Auto • Watchmode ready";return;}catch{}
  el.textContent="No metadata API available";
 }catch(e){el.textContent=(selected==="imdb"?"IMDb / RapidAPI":selected.toUpperCase())+" unavailable";console.error(e);}
}

document.addEventListener("keydown",e=>{
 if(e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA"||e.target.tagName==="SELECT")return;
 if(e.key==="Escape"){
  if(document.getElementById("shortcutsOverlay")?.classList.contains("active"))closeShortcutsModal();
  else if(document.getElementById("player").classList.contains("active"))closePlayer();
  else if(document.getElementById("profileOverlay").classList.contains("active"))closeProfiles();
  else if(document.getElementById("settingsOverlay").classList.contains("active"))closeSettings();
  else if(state.details)closeDetails();
 }
 if(e.key==="?"){e.preventDefault();openShortcutsModal();return;}
 if(e.key==="ArrowRight"||e.key==="ArrowLeft"||e.key==="ArrowDown"||e.key==="ArrowUp"){
  if(!document.getElementById("player")?.classList.contains("active")){
   const focusables=[...document.querySelectorAll(".page.active .card, .page.active button, .details.active button, .details.active .episode, .proSideBtn, .navButton")].filter(el=>el.offsetParent!==null);
   if(focusables.length){
    const idx=focusables.indexOf(document.activeElement);
    if(idx>=0){
     e.preventDefault();
     const step=(e.key==="ArrowRight"||e.key==="ArrowDown")?1:-1;
     const next=focusables[(idx+step+focusables.length)%focusables.length];
     next?.focus({preventScroll:false});
     return;
    }
   }
  }
 }
 if(state.mode==="anime")return;
 if(e.key==="/"){e.preventDefault();document.getElementById("miniSearch").focus();}
 if(e.key.toLowerCase()==="h")navigate("home");
 if(e.key.toLowerCase()==="m")navigate("movies");
 if(e.key.toLowerCase()==="t")navigate("tv");
 if(e.key.toLowerCase()==="l")navigate("mylist");
 if(e.key.toLowerCase()==="s")openSettings();
});

function openShortcutsModal(){
 const el=document.getElementById("shortcutsOverlay");
 if(el){el.classList.add("active");refreshIcons(el);}
}
function closeShortcutsModal(){document.getElementById("shortcutsOverlay")?.classList.remove("active");}
document.getElementById("shortcutsOverlay")?.addEventListener("click",e=>{if(e.target.id==="shortcutsOverlay")closeShortcutsModal();});
window.addEventListener("scroll",()=>{
 const btn=document.getElementById("scrollTopBtn");
 if(btn)btn.classList.toggle("hidden",window.scrollY<420);
},{passive:true});

document.getElementById("searchInput").addEventListener("keydown",e=>{if(e.key==="Enter")search(e.target.value);});
document.getElementById("miniSearch").addEventListener("keydown",e=>{if(e.key==="Enter")search(e.target.value);});

document.getElementById("animeEndpointType")?.addEventListener("change",e=>{
 const val=e.target.value;
 const idInp=document.getElementById("animeDirectId");
 const epInp=document.getElementById("animeDirectEp");
 if(val==="s2"){if(epInp)epInp.style.display="none";if(idInp)idInp.placeholder="ID (e.g. 136197)";}
 else{if(epInp)epInp.style.display="block";if(idInp)idInp.placeholder=val==="mal"?"MAL ID (e.g. 21)":"AniList ID (e.g. 21)";}
});

document.getElementById("animeSearchInput")?.addEventListener("input",e=>{
 const q=e.target.value.trim();
 clearTimeout(state.animeSearchTimer);
 state.animeSearchTimer=setTimeout(()=>{
  state.animeSearchTerm=q;state.animeSearchPage=1;state.animeSearchResults=[];state.animeSearchHasMore=Boolean(q);
  if(!q){renderAnimeCatalog(state.animeRecent);updateAnimeLoadSentinel();return;}
  loadAniListCatalog(q,1,false);
 },350);
});

document.querySelectorAll(".navButton").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.page)));
document.querySelectorAll("[data-mobile-page]").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.mobilePage)));

["profileOverlay","settingsOverlay"].forEach(id=>{
 const el=document.getElementById(id);
 el.addEventListener("click",e=>{
  if(e.target===el){if(id==="profileOverlay")closeProfiles();if(id==="settingsOverlay")closeSettings();}
 });
});

(function migrateOldStorage(){
 const id=getCurrentProfileId();
 [["localstream_list","list"],["localstream_continue","continue"],["localstream_history","history"]].forEach(([oldKey,newKey])=>{
  if(!localStorage.getItem("localstream_"+id+"_"+newKey)&&localStorage.getItem(oldKey)){
   localStorage.setItem("localstream_"+id+"_"+newKey,localStorage.getItem(oldKey));
  }
 });
})();

async function fetchAniList(query,variables={}){
 const res=await fetch(ANILIST_URL,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query,variables})});
 if(!res.ok)throw new Error("AniList "+res.status);
 return res.json();
}

async function loadAniListCatalog(searchTerm="",page=1,append=false){
 const grid=document.getElementById("animeCatalogGrid");
 if(!grid)return;
 if(!append){state.animeSearchRequests++;state.animeSearchLoading=true;renderLoading("animeCatalogGrid",12);}
 const gql=`query ($page:Int,$search:String,$sort:[MediaSort]){Page(page:$page,perPage:24){pageInfo{hasNextPage currentPage}media(type:ANIME,search:$search,sort:$sort,isAdult:false){id title{english romaji} coverImage{large} bannerImage episodes averageScore seasonYear format description(asHtml:false)}}}`;
 const vars={page,sort:searchTerm?["SEARCH_MATCH"]:["TRENDING_DESC","POPULARITY_DESC"]};
 if(searchTerm)vars.search=searchTerm;
 try{
  const json=await fetchAniList(gql,vars);
  if(searchTerm!==state.animeSearchTerm)return;
  const list=json?.data?.Page?.media||[];
  state.animeSearchResults=append?[...state.animeSearchResults,...list]:list;
  state.animeSearchPage=page;
  state.animeSearchHasMore=Boolean(json?.data?.Page?.pageInfo?.hasNextPage);
  grid.innerHTML=state.animeSearchResults.map(m=>{
   const title=m.title?.english||m.title?.romaji||"Untitled Anime";
   const poster=m.coverImage?.large||"";
   const eps=Number(m.episodes)||0;
   const score=m.averageScore?(m.averageScore/10).toFixed(1):"—";
   return `<article class="card" role="button" tabindex="0" onclick="openAniListSeries(${Number(m.id)})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openAniListSeries(${Number(m.id)})}">${poster?`<img class="poster" src="${safe(poster)}" loading="lazy" alt="${safe(title)}">`:`<div class="poster"></div>`}<div class="badge">${eps?`${eps} EPISODES`:safe(m.format||"ANIME")}</div><div class="cardInfo"><div class="cardTitle">${safe(title)}</div><div class="cardMeta"><span>${safe(m.seasonYear||"")}</span><span class="rating">★ ${score}</span><span>${safe(m.format||"TV")}</span></div></div></article>`;
  }).join("")||`<div class="empty"><div class="emptyIcon">◌</div>No anime found.</div>`;
  updateAnimeLoadSentinel();
 }catch(e){
  if(searchTerm!==state.animeSearchTerm)return;
  console.error(e);
  grid.innerHTML=`<div class="empty"><div class="emptyIcon">⚠</div>Failed to load anime catalog.</div>`;
  state.animeSearchHasMore=false;
  updateAnimeLoadSentinel();
 }finally{
  if(!append){state.animeSearchRequests=Math.max(0,state.animeSearchRequests-1);state.animeSearchLoading=state.animeSearchRequests>0;updateAnimeLoadSentinel();if(!state.animeSearchLoading&&state.mode==="anime")maybeLoadAnimeNextPage();}
 }
}

async function openAniListSeries(id){
 const panel=document.getElementById("animeSeriesPanel");
 const grid=document.getElementById("animeEpisodesGrid");
 const titleEl=document.getElementById("animeDetailTitle");
 const item=state.animeSearchResults.find(x=>Number(x.id)===Number(id));
 if(!item)return toast("Could not find that anime");
 const title=item.title?.english||item.title?.romaji||"Anime";
 const poster=item.coverImage?.extraLarge||item.coverImage?.large||"";
 const total=Number(item.episodes)||1;
 state.animeCurrentSeries={id:String(item.id),title,poster,endpoint:"ani",format:item.format||"TV"};
 state.animeEpisodes=Array.from({length:Math.min(total,300)},(_,i)=>({number:i+1}));
 titleEl.textContent=title;
 document.getElementById("animeDetailPoster").src=poster;
 document.getElementById("animeDetailBackdrop").src=item.bannerImage||poster;
 document.getElementById("animeDetailDesc").textContent=(item.description||"No description available.").replace(/<[^>]*>/g,"").replace(/&#039;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,"&");
 document.getElementById("animeDetailMeta").textContent=`${item.format||"Anime"} • ${item.seasonYear||""} • AniList catalog`;
 document.getElementById("animeEpCount").textContent=`${total} ${item.format==="MOVIE"?"movie":"episodes"}`;
 document.querySelector("#animeSeriesPanel .detailButtons .primary").textContent=item.format==="MOVIE"?"▶ Play Movie":"▶ Play Episode 1";
 grid.innerHTML=state.animeEpisodes.map((ep,idx)=>`<button class="animeEpCard" data-ep-idx="${idx}" onclick="playAniListEpisode(${idx})"><strong>${item.format==="MOVIE"?"Play Movie":`Episode ${idx+1}`}</strong><span>${item.format==="MOVIE"?"Feature film":title}</span></button>`).join("");
 panel.classList.remove("hidden");
 document.getElementById("animeBrowseView")?.classList.add("hidden");
 window.scrollTo({top:0,behavior:"smooth"});
}

function playAniListEpisode(idx){
 const series=state.animeCurrentSeries;
 if(!series||!state.animeEpisodes[idx])return toast("Episode unavailable");
 const epNum=idx+1;
 const lang=document.getElementById("animeLangSelect")?.value||"sub";
 state.animePlayback={mode:"direct",endpoint:"ani",id:series.id,epNum,lang,title:series.title};
 document.querySelectorAll(".animeEpCard").forEach((el,i)=>el.classList.toggle("active",i===idx));
 const kind=series.format==="MOVIE"?"Movie":`Episode ${epNum}`;
 openAnimePlayer(buildMegaPlayUrl({endpoint:"ani",id:series.id,ep:epNum,lang}),`${series.title} • ${kind} (${lang.toUpperCase()})`);
}

applySettings();
updateProfileButton();
renderContinue();
renderMyList();
renderHistory();
loadHome();
if(window.location.pathname.endsWith("/anime"))setAppMode("anime",false);
else setAppMode("main",true);

const LS_ACCOUNTS="localstream_accounts_v1";
const LS_ACCOUNT_CURRENT="localstream_account_current_v1";
const LS_ACCOUNT_AUTH="localstream_account_auth_v1";
let accountAuthMode="create";
let profileChannel=null;
let activePublicProfile=null;
let watchTogetherRoom=null;

function accountLoad(){try{const x=JSON.parse(localStorage.getItem(LS_ACCOUNTS)||"[]");return Array.isArray(x)?x:[]}catch{return[]}}
function accountSave(x){localStorage.setItem(LS_ACCOUNTS,JSON.stringify(x))}
function accountCurrentId(){return localStorage.getItem(LS_ACCOUNT_CURRENT)||""}
function accountCurrent(){const id=accountCurrentId();return accountLoad().find(x=>x.id===id)||null}
function accountHash(text){return crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)).then(b=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join(""))}
function accountInitials(name){return String(name||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"?"}
function accountDate(ts){try{return new Date(ts).toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"})}catch{return "Unknown"}}
function accountPublic(a){return{id:a.id,username:a.username,joinedAt:a.joinedAt,recent:Array.isArray(a.recent)?a.recent.slice(0,12):[],watchCount:Number(a.watchCount||0)}}
function migrateProfilesToAccount(){
 const accounts=accountLoad();
 if(accounts.length)return;
 let old=[];try{old=JSON.parse(localStorage.getItem("localstream_profiles")||"[]")}catch{}
 if(!Array.isArray(old)||!old.length)return;
 const p=old[0];
 const a={id:"acc_"+Date.now()+"_"+Math.random().toString(36).slice(2,8),username:String(p.name||"Profile1").replace(/[^a-zA-Z0-9_]/g,"").slice(0,20)||"Profile1",passwordHash:"",joinedAt:Date.now(),recent:[],watchCount:0};
 accountSave([a]);localStorage.setItem(LS_ACCOUNT_CURRENT,a.id);localStorage.setItem(LS_ACCOUNT_AUTH,"1");
}
function hasAccount(){return !!accountCurrent()}
function openAccountAuth(mode="create"){
 accountAuthMode=mode;document.getElementById("authTitle").textContent=mode==="login"?"Log in to LocalStream":"Create your LocalStream profile";document.getElementById("authSubtitle").textContent=mode==="login"?"Use your username and password to continue.":"Choose one username and password for this profile.";document.getElementById("authSubmit").textContent=mode==="login"?"Log In":"Create Profile";document.getElementById("authSwitchText").textContent=mode==="login"?"Need a profile?":"Already have a profile?";document.getElementById("authSwitchButton").textContent=mode==="login"?"Create one":"Log in";document.getElementById("authConfirmField").style.display=mode==="login"?"none":"block";document.getElementById("authUsername").value="";document.getElementById("authPassword").value="";document.getElementById("authConfirm").value="";document.getElementById("accountAuthOverlay").classList.add("active");
}
function closeAccountAuth(){document.getElementById("accountAuthOverlay").classList.remove("active")}
function toggleAuthMode(){openAccountAuth(accountAuthMode==="login"?"create":"login")}
async function submitAccountAuth(){
 const username=document.getElementById("authUsername").value.trim();const password=document.getElementById("authPassword").value;const confirm=document.getElementById("authConfirm").value;const accounts=accountLoad();
 if(!/^[a-zA-Z0-9_]{3,20}$/.test(username))return toast("Username must be 3-20 letters, numbers or underscores");
 if(password.length<6)return toast("Password must be at least 6 characters");
 if(accountAuthMode==="create"){
  if(password!==confirm)return toast("Passwords do not match");
  if(accounts.some(x=>x.username.toLowerCase()===username.toLowerCase()))return toast("That username is already taken");
  const a={id:"acc_"+Date.now()+"_"+Math.random().toString(36).slice(2,8),username,passwordHash:await accountHash(password),joinedAt:Date.now(),recent:[],watchCount:0};
  delete a.password;accounts.push(a);accountSave(accounts);localStorage.setItem(LS_ACCOUNT_CURRENT,a.id);localStorage.setItem(LS_ACCOUNT_AUTH,"1");closeAccountAuth();syncAccountToProfile();updateProfileButton();renderPublicProfiles();toast("Profile created");
 }else{
  const h=await accountHash(password);const a=accounts.find(x=>x.username.toLowerCase()===username.toLowerCase()&&x.passwordHash===h);if(!a)return toast("Invalid username or password");localStorage.setItem(LS_ACCOUNT_CURRENT,a.id);localStorage.setItem(LS_ACCOUNT_AUTH,"1");closeAccountAuth();syncAccountToProfile();updateProfileButton();renderPublicProfiles();toast("Logged in as "+a.username);
 }
}
function syncAccountToProfile(){
 const a=accountCurrent();if(!a)return;
 let profiles=loadProfiles();let p=profiles.find(x=>x.id===a.id);if(!p){p={id:a.id,name:a.username,emoji:"▶"};profiles=[p];saveProfiles(profiles)}else{p.name=a.username;p.emoji=p.emoji||"▶";saveProfiles(profiles)}localStorage.setItem("localstream_current_profile",a.id);
}
function ensureAccount(){
 migrateProfilesToAccount();
 if(!accountCurrent()){const auth=localStorage.getItem(LS_ACCOUNT_AUTH);if(!auth)openAccountAuth("create");return false}
 syncAccountToProfile();return true;
}
function renderPublicProfiles(query=""){
 const grid=document.getElementById("publicProfileGrid");if(!grid)return;const q=String(query).trim().toLowerCase();const list=accountLoad().filter(a=>!q||a.username.toLowerCase().includes(q));
 document.getElementById("profileSearchNotice").textContent=list.length?`${list.length} profile${list.length===1?"":"s"} found`:(q?"No profiles found":"Profiles on this browser");
 grid.innerHTML=list.map(a=>`<article class="accountCard" onclick="openPublicProfile('${a.id}')"><div class="accountAvatar">${safe(accountInitials(a.username))}</div><div class="accountInfo"><div class="accountName">${safe(a.username)}</div><div class="accountHandle">@${safe(a.username)}</div><div class="accountJoined">Joined ${safe(accountDate(a.joinedAt))}</div></div><div class="accountArrow">›</div></article>`).join("")||`<div class="empty"><div class="emptyIcon">◎</div>No matching profiles.</div>`;
}
function showProfileBrowse(){document.getElementById("profilesBrowse").classList.add("active");document.getElementById("profileView").classList.remove("active");activePublicProfile=null}
function openPublicProfile(id){const a=accountLoad().find(x=>x.id===id);if(!a)return;activePublicProfile=a;document.getElementById("profilesBrowse").classList.remove("active");document.getElementById("profileView").classList.add("active");renderPublicProfile(a)}
function renderPublicProfile(a){
 const current=accountCurrent();const own=current&&current.id===a.id;const recent=Array.isArray(a.recent)?a.recent.slice(0,8):[];
 document.getElementById("profileViewContent").innerHTML=`<div class="profileHeader"><div class="profileBigAvatar">${safe(accountInitials(a.username))}</div><div class="profileHeaderInfo"><h1>${safe(a.username)}</h1><p>@${safe(a.username)} · Joined ${safe(accountDate(a.joinedAt))}</p></div><div class="profileHeaderActions">${own?`<button class="secondary" onclick="logoutAccount()">Log Out</button>`:`<button class="primary" onclick="openWatchTogether('${a.id}')">▶ Watch Together</button>`}</div></div><div class="profileStats"><div class="profileStat"><strong>${Number(a.watchCount||0)}</strong><span>Titles Watched</span></div><div class="profileStat"><strong>${recent.length}</strong><span>Recent Activity</span></div><div class="profileStat"><strong>${safe(accountDate(a.joinedAt))}</strong><span>Joined</span></div></div><div class="profileSection"><h2>Recently Watched</h2><div class="profileRecent">${recent.length?recent.map(x=>{const poster=posterUrl(x.poster_path);return `<article class="card" onclick="openProfileRecent('${a.id}','${encodeURIComponent(x.title||"")}','${x.id||0}','${x.media_type||"movie"}','${x.season||""}','${x.episode||""}')">${poster?`<img class="poster" src="${poster}" alt="">`:`<div class="poster"></div>`}<div class="cardInfo"><div class="cardTitle">${safe(x.title||"Unknown")}</div><div class="cardMeta">${x.media_type==="tv"?`S${x.season||1} E${x.episode||1}`:"Movie"}</div></div></article>`}).join(""):`<div class="empty">No public watch history yet.</div>`}</div></div>`;
}
function openProfileRecent(accountId,encodedTitle,id,type,season,episode){const a=accountLoad().find(x=>x.id===accountId);if(!a)return;const item={id:Number(id),title:type==="movie"?decodeURIComponent(encodedTitle):undefined,name:type==="tv"?decodeURIComponent(encodedTitle):undefined,poster_path:(a.recent.find(x=>String(x.id)===String(id))||{}).poster_path,media_type:type};if(type==="tv")playTV(item,Number(season)||1,Number(episode)||1);else playMovie(item)}
function openProfileAccountSettings(){const a=accountCurrent();if(!a)return openAccountAuth("login");openPublicProfile(a.id)}
function logoutAccount(){localStorage.removeItem(LS_ACCOUNT_CURRENT);localStorage.removeItem(LS_ACCOUNT_AUTH);if(profileChannel)profileChannel.close();openAccountAuth("login");toast("Logged out")}
function addAccountWatch(data){const a=accountCurrent();if(!a)return;const accounts=accountLoad();const x=accounts.find(y=>y.id===a.id);if(!x)return;x.watchCount=Number(x.watchCount||0)+1;x.recent=[{id:data.id,title:data.title,poster_path:data.poster_path,media_type:data.type||"movie",season:data.season,episode:data.episode,time:Date.now()},...(x.recent||[]).filter(y=>!(y.id===data.id&&y.media_type===(data.type||"movie")))].slice(0,12);accountSave(accounts);if(activePublicProfile&&activePublicProfile.id===x.id)renderPublicProfile(x)}
function openWatchTogether(id){
 const target=accountLoad().find(x=>x.id===id);const me=accountCurrent();if(!target||!me)return;
 watchTogetherRoom={code:Math.random().toString(36).slice(2,8).toUpperCase(),targetId:id,targetUsername:target.username,host:true};
 document.getElementById("watchTogetherBody").innerHTML=`<div class="profileNotice"><span class="onlineDot"></span>Room ready. Share this code with ${safe(target.username)}.</div><div class="watchRoom"><div><div style="color:var(--muted);font-size:9px">ROOM CODE</div><div class="watchRoomCode">${watchTogetherRoom.code}</div></div><button class="secondary" onclick="navigator.clipboard?.writeText('${watchTogetherRoom.code}');toast('Room code copied')">Copy</button></div><div class="profileActions"><button class="primary" onclick="hostCurrentTitle('${id}')">Use Current Title</button><button class="secondary" onclick="joinWatchTogetherPrompt()">Join Room</button></div>`;document.getElementById("watchTogetherOverlay").classList.add("active");
}
function joinWatchTogetherPrompt(){const code=prompt("Enter the Watch Together room code");if(!code)return;toast("Room "+code.toUpperCase()+" is ready for this browser session")}
function hostCurrentTitle(targetId){const c=getContinue()[0]||getHistory()[0];if(!c)return toast("Start watching a title first");watchTogetherSend({type:"play",id:c.id,title:c.title,poster_path:c.poster_path,media_type:c.media_type,season:c.season,episode:c.episode,room:watchTogetherRoom?.code,targetId});toast("Watch Together title shared")}
function watchTogetherSend(data){try{if(!profileChannel)profileChannel=new BroadcastChannel("localstream_watch_together");profileChannel.postMessage(data)}catch{}}
function closeWatchTogether(){document.getElementById("watchTogetherOverlay").classList.remove("active")}
function initProfileSocial(){
 try{profileChannel=new BroadcastChannel("localstream_watch_together");profileChannel.onmessage=e=>{const d=e.data||{};if(d.type!=="play")return;if(confirm("A Watch Together room wants to play "+(d.title||"a title")+". Start it?")){const item={id:d.id,title:d.media_type==="movie"?d.title:undefined,name:d.media_type==="tv"?d.title:undefined,poster_path:d.poster_path,media_type:d.media_type};d.media_type==="tv"?playTV(item,d.season||1,d.episode||1):playMovie(item)}}}catch{}
}
function initProfileEnhancement(){
 const ps=document.getElementById("profileSearchInput");if(ps)ps.addEventListener("input",e=>renderPublicProfiles(e.target.value));
 document.getElementById("watchTogetherOverlay")?.addEventListener("click",e=>{if(e.target.id==="watchTogetherOverlay")closeWatchTogether()});
 ensureAccount();renderPublicProfiles();initProfileSocial();
 const oldPlayMovie=window.playMovie,oldPlayTV=window.playTV;
 window.playMovie=async function(item){const r=await oldPlayMovie(item);try{addAccountWatch({id:item.id,title:item.title||item.name,poster_path:item.poster_path,type:"movie"})}catch{}return r};
 window.playTV=async function(item,season=1,episode=1){const r=await oldPlayTV(item,season,episode);try{addAccountWatch({id:item.id,title:item.name||item.title,poster_path:item.poster_path,type:"tv",season,episode})}catch{}return r};
}
const oldNavigate=window.navigate;window.navigate=function(page,syncUrl=true){if(page==="profiles"){state.details=null;document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));document.getElementById("detailsView")?.classList.remove("active");document.getElementById("detailsView")&&(document.getElementById("detailsView").style.display="none");document.getElementById("page-profiles")?.classList.add("active");state.page="profiles";document.querySelectorAll(".navButton").forEach(x=>x.classList.toggle("active",x.dataset.page===page));document.querySelectorAll("[data-mobile-page]").forEach(x=>x.classList.toggle("active",x.dataset.mobilePage===page));renderPublicProfiles();window.scrollTo({top:0,behavior:"smooth"});return}return oldNavigate(page,syncUrl)};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initProfileEnhancement);else initProfileEnhancement();
