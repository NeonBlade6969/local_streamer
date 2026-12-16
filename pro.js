(function () {
  const LS_PRO_KEY = "localstream_pro_mode";
  const LS_ANIME_WATCHED = "localstream_anime_watched_v1";
  const LS_SIDEBAR_COLLAPSED = "localstream_sidebar_collapsed";

  let activeMediaContext = null;
  let animeSortMode = "TRENDING_DESC";
  let animeGenreFilter = "";
  let animeEpPage = 0;
  const EP_CHUNK_SIZE = 50;

  window.getActiveMediaContext = function () {
    return activeMediaContext;
  };

  window.toggleProSidebar = function (force) {
    const isMobile = window.innerWidth <= 960;
    if (isMobile) {
      const open = typeof force === "boolean" ? force : !document.documentElement.classList.contains("pro-sidebar-mobile-open");
      document.documentElement.classList.toggle("pro-sidebar-mobile-open", open);
    } else {
      const collapsed = typeof force === "boolean" ? !force : !document.documentElement.classList.contains("pro-sidebar-collapsed");
      document.documentElement.classList.toggle("pro-sidebar-collapsed", collapsed);
      localStorage.setItem(LS_SIDEBAR_COLLAPSED, collapsed ? "1" : "0");
    }
    if (typeof refreshIcons === "function") refreshIcons();
  };

  if (localStorage.getItem(LS_SIDEBAR_COLLAPSED) === "1") {
    document.documentElement.classList.add("pro-sidebar-collapsed");
  }

  window.isProMode = function () {
    if (localStorage.getItem(LS_PRO_KEY) === "1") return true;
    try {
      const s = JSON.parse(localStorage.getItem("localstream_settings") || "{}");
      return Boolean(s.proMode);
    } catch {
      return false;
    }
  };

  function syncProUI() {
    const on = window.isProMode();
    document.documentElement.classList.toggle("pro-mode", on);
    const badge = document.getElementById("proHeaderBadge");
    if (badge) badge.classList.toggle("hidden", !on);
    if (typeof updateToggle === "function") {
      updateToggle("proModeToggle", on);
      updateToggle("proModeToggleInterface", on);
    }
  }

  window.toggleProMode = function () {
    const next = !window.isProMode();
    localStorage.setItem(LS_PRO_KEY, next ? "1" : "0");
    if (typeof getSettings === "function" && typeof saveSettings === "function") {
      const s = getSettings();
      s.proMode = next;
      saveSettings(s);
    }
    syncProUI();
    if (typeof toast === "function") {
      toast(next ? "Switched to Pro Local Streamer" : "Switched to Standard LocalStream");
    }
    if (typeof refreshIcons === "function") refreshIcons();
  };

  syncProUI();

  const origApplySettings = window.applySettings;
  if (typeof origApplySettings === "function") {
    window.applySettings = function () {
      origApplySettings.apply(this, arguments);
      syncProUI();
    };
  }

  function updateProSidebarActive(pageId) {
    document.querySelectorAll(".proSideBtn[data-pro-page]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.proPage === pageId);
    });
  }

  window.proNav = function (page) {
    if (typeof state !== "undefined" && state.mode === "anime" && typeof setAppMode === "function") {
      setAppMode("main", true);
    }
    if (typeof navigate === "function") {
      navigate(page, true);
    }
    updateProSidebarActive(page);
    if (window.innerWidth <= 960) window.toggleProSidebar(false);
  };

  window.proNavAnime = function () {
    if (typeof setAppMode === "function") {
      setAppMode("anime", true);
    }
    updateProSidebarActive("anime");
    if (window.innerWidth <= 960) window.toggleProSidebar(false);
  };

  const origNavigate = window.navigate;
  if (typeof origNavigate === "function") {
    window.navigate = function (page, syncUrl = true) {
      updateProSidebarActive(page);
      return origNavigate.apply(this, arguments);
    };
  }

  const origSetAppMode = window.setAppMode;
  if (typeof origSetAppMode === "function") {
    window.setAppMode = function (targetMode, push = true) {
      const res = origSetAppMode.apply(this, arguments);
      if (targetMode === "anime") {
        updateProSidebarActive("anime");
      } else if (typeof state !== "undefined") {
        updateProSidebarActive(state.page || "home");
      }
      return res;
    };
  }

  function buildServerUrl(server, ctx, startAt = 0) {
    if (!ctx || !ctx.tmdbId) return "";
    const id = ctx.tmdbId;
    const t = Math.max(0, Math.floor(Number(startAt) || 0));
    const vidlinkQs = `primaryColor=675cff&secondaryColor=171a23&iconColor=ffffff&autoplay=true&nextbutton=true${t > 0 ? `&startAt=${t}` : ""}`;
    const vidfastQs = `autoPlay=true&theme=675cff${t > 0 ? `&startAt=${t}` : ""}`;

    if (ctx.type === "tv") {
      const s = ctx.season || 1;
      const e = ctx.episode || 1;
      if (server === "vidlink") return `https://vidlink.pro/tv/${id}/${s}/${e}?${vidlinkQs}`;
      if (server === "vidfast") return `https://player.vidfast.vc/tv/${id}/${s}/${e}?${vidfastQs}&nextButton=true`;
      if (server === "vidsrc") return `https://vidsrc.to/embed/tv/${id}/${s}/${e}`;
      if (server === "vidsrccc") return `https://vidsrc.cc/v2/embed/tv/${id}/${s}/${e}`;
      if (server === "superembed") return `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`;
      if (server === "embedsu") return `https://embed.su/embed/tv/${id}/${s}/${e}`;
      if (server === "2embed") return `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}`;
      return `https://api.codespecters.com/embed/tv/${id}/${s}/${e}?apikey=${CODESPECTERS_KEY}`;
    } else {
      if (server === "vidlink") return `https://vidlink.pro/movie/${id}?${vidlinkQs}`;
      if (server === "vidfast") return `https://player.vidfast.vc/movie/${id}?${vidfastQs}`;
      if (server === "vidsrc") return `https://vidsrc.to/embed/movie/${id}`;
      if (server === "vidsrccc") return `https://vidsrc.cc/v2/embed/movie/${id}`;
      if (server === "superembed") return `https://multiembed.mov/?video_id=${id}&tmdb=1`;
      if (server === "embedsu") return `https://embed.su/embed/movie/${id}`;
      if (server === "2embed") return `https://www.2embed.cc/embed/${id}`;
      return `https://api.codespecters.com/embed/movie/${id}?apikey=${CODESPECTERS_KEY}`;
    }
  }

  window.seekActivePlayerTo = function (sec) {
    const t = Math.max(0, Math.floor(Number(sec) || 0));
    const frame = document.getElementById("playerFrame");
    if (!frame) return;
    const server = document.getElementById("playerServerSelect")?.value || "codespecters";
    if (activeMediaContext && (server === "vidlink" || server === "vidfast")) {
      const url = buildServerUrl(server, activeMediaContext, t);
      if (url && frame.src !== url) frame.src = url;
    } else if (frame.contentWindow) {
      try {
        frame.contentWindow.postMessage({ type: "seek", currentTime: t, time: t }, "*");
        frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [t, true] }), "*");
      } catch {}
    }
  };

  window.switchPlayerServer = function (server, fromSync = false, startAt = 0) {
    if (!activeMediaContext) return;
    activeMediaContext.server = server;
    if (!fromSync) localStorage.setItem("localstream_preferred_server", server);
    const url = buildServerUrl(server, activeMediaContext, startAt);
    if (!url) return;
    const frame = document.getElementById("playerFrame");
    if (frame) frame.src = url;
    if (typeof refreshCustomSelect === "function") {
      const sel = document.getElementById("playerServerSelect");
      if (sel) refreshCustomSelect(sel);
    }
    if (typeof toast === "function" && !fromSync) toast("Switched to " + server);
    if (!fromSync && typeof window.wtOnLocalMediaChange === "function") {
      window.wtOnLocalMediaChange({ ...activeMediaContext, server });
    }
  };

  const origPlayMovie = window.playMovie;
  if (typeof origPlayMovie === "function") {
    window.playMovie = async function (item) {
      const res = await origPlayMovie.apply(this, arguments);
      const tmdbId = await playbackTmdbId(item);
      const pref = localStorage.getItem("localstream_preferred_server") || "vidlink";
      activeMediaContext = tmdbId ? { type: "movie", tmdbId, title: item.title || item.name, server: pref } : null;
      const sel = document.getElementById("playerServerSelect");
      if (sel) {
        sel.value = pref;
        sel.classList.toggle("hidden", !activeMediaContext);
        if (typeof refreshCustomSelect === "function") refreshCustomSelect(sel);
      }
      if (activeMediaContext && pref !== "codespecters") {
        const frame = document.getElementById("playerFrame");
        if (frame) frame.src = buildServerUrl(pref, activeMediaContext, 0);
      }
      return res;
    };
  }

  const origPlayTV = window.playTV;
  if (typeof origPlayTV === "function") {
    window.playTV = async function (item, season = 1, episode = 1) {
      const res = await origPlayTV.apply(this, arguments);
      const tmdbId = await playbackTmdbId(item);
      const pref = localStorage.getItem("localstream_preferred_server") || "vidlink";
      activeMediaContext = tmdbId ? { type: "tv", tmdbId, season, episode, title: item.name || item.title, server: pref } : null;
      const sel = document.getElementById("playerServerSelect");
      if (sel) {
        sel.value = pref;
        sel.classList.toggle("hidden", !activeMediaContext);
        if (typeof refreshCustomSelect === "function") refreshCustomSelect(sel);
      }
      if (activeMediaContext && pref !== "codespecters") {
        const frame = document.getElementById("playerFrame");
        if (frame) frame.src = buildServerUrl(pref, activeMediaContext, 0);
      }
      return res;
    };
  }

  const origOpenAnimePlayer = window.openAnimePlayer;
  if (typeof origOpenAnimePlayer === "function") {
    window.openAnimePlayer = function (url, title) {
      activeMediaContext = null;
      document.getElementById("playerServerSelect")?.classList.add("hidden");
      return origOpenAnimePlayer.apply(this, arguments);
    };
  }

  const origOpenDetails = window.openDetails;
  if (typeof origOpenDetails === "function") {
    window.openDetails = async function (key) {
      await origOpenDetails.apply(this, arguments);
      if (!window.isProMode() || !state?.details || !state.details.id) return;

      const type = state.details.media_type === "tv" ? "tv" : "movie";
      try {
        const extra = await tmdbApi(`/${type}/${state.details.id}?language=en-US&append_to_response=credits,videos,recommendations`);
        const container = document.getElementById("detailsContent");
        if (!container || !extra) return;

        if (extra.tagline) {
          const titleEl = container.querySelector(".detailTitle");
          if (titleEl && !container.querySelector(".proTagline")) {
            titleEl.insertAdjacentHTML("afterend", `<div class="proTagline">"${safe(extra.tagline)}"</div>`);
          }
        }

        const videos = extra.videos?.results || [];
        const trailer = videos.find((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"));
        if (trailer) {
          const btns = container.querySelector(".detailButtons");
          if (btns && !btns.querySelector(".proTrailerBtn")) {
            const btn = document.createElement("button");
            btn.className = "secondary proTrailerBtn";
            btn.innerHTML = `<i data-lucide="film"></i><span>Trailer</span>`;
            btn.onclick = () => {
              activeMediaContext = null;
              document.getElementById("playerServerSelect")?.classList.add("hidden");
              openPlayer(`https://www.youtube.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1`, `${extra.title || extra.name} • Trailer`);
            };
            btns.appendChild(btn);
            if (typeof refreshIcons === "function") refreshIcons(btn);
          }
        }

        const runtime = extra.runtime
          ? `${extra.runtime} min`
          : extra.episode_run_time?.[0]
          ? `${extra.episode_run_time[0]} min/ep`
          : extra.number_of_seasons
          ? `${extra.number_of_seasons} Seasons`
          : "—";
        const studio = (extra.production_companies?.[0]?.name || extra.networks?.[0]?.name || "—");
        const votes = extra.vote_count ? `${Number(extra.vote_count).toLocaleString()} votes` : "—";
        const status = extra.status || "Released";

        if (!container.querySelector(".proInfoGrid")) {
          const infoHtml = `
            <div class="proInfoGrid">
              <div class="proInfoTile"><span>Status</span><strong>${safe(status)}</strong></div>
              <div class="proInfoTile"><span>Runtime</span><strong>${safe(runtime)}</strong></div>
              <div class="proInfoTile"><span>Community</span><strong>${safe(votes)}</strong></div>
              <div class="proInfoTile"><span>Studio / Network</span><strong>${safe(studio)}</strong></div>
            </div>
          `;
          const overviewEl = container.querySelector(".detailOverview");
          if (overviewEl) overviewEl.insertAdjacentHTML("afterend", infoHtml);
        }

        const cast = (extra.credits?.cast || []).slice(0, 14);
        if (cast.length && !container.querySelector(".proCastSection")) {
          const castHtml = `
            <div class="proCastSection">
              <h3>Top Cast</h3>
              <div class="proCastStrip">
                ${cast.map((c) => `
                  <div class="proCastCard">
                    ${c.profile_path ? `<img src="https://image.tmdb.org/t/p/w185${c.profile_path}" loading="lazy" alt="${safe(c.name)}">` : `<img src="" alt="" style="opacity:.2">`}
                    <div class="proCastName">${safe(c.name)}</div>
                    <div class="proCastRole">${safe(c.character || "")}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          `;
          container.insertAdjacentHTML("beforeend", castHtml);
        }

        const recs = (extra.recommendations?.results || []).slice(0, 10);
        if (recs.length && !container.querySelector("#proDetailRecs")) {
          const recHtml = `
            <div class="section" style="margin-top:28px">
              <div class="sectionHeader"><h2>More Like This</h2></div>
              <div id="proDetailRecs" class="grid"></div>
            </div>
          `;
          container.insertAdjacentHTML("beforeend", recHtml);
          render("proDetailRecs", recs.map((r) => ({ ...r, media_type: r.media_type || type })));
        }
      } catch (e) {}
    };
  }

  function loadAnimeWatchedMap() {
    try {
      return JSON.parse(localStorage.getItem(LS_ANIME_WATCHED) || "{}");
    } catch {
      return {};
    }
  }

  function markAnimeEpisodeWatched(seriesId, epNum, epIdx, title, poster) {
    if (!seriesId) return;
    const map = loadAnimeWatchedMap();
    const key = String(seriesId);
    const prev = map[key] || { watched: [], lastEp: 1, lastIdx: 0 };
    if (!prev.watched.includes(epNum)) prev.watched.push(epNum);
    prev.lastEp = epNum;
    prev.lastIdx = epIdx;
    prev.title = title || prev.title;
    prev.poster = poster || prev.poster;
    prev.updatedAt = Date.now();
    map[key] = prev;
    localStorage.setItem(LS_ANIME_WATCHED, JSON.stringify(map));
  }

  function renderAnimeEpisodeChunk(episodes, isAniList, seriesTitle, seriesId) {
    const grid = document.getElementById("animeEpisodesGrid");
    const rangesEl = document.getElementById("animeEpRanges");
    if (!grid) return;

    const watchedInfo = loadAnimeWatchedMap()[String(seriesId)] || { watched: [] };
    const watchedSet = new Set(watchedInfo.watched || []);

    if (rangesEl) {
      if (episodes.length > EP_CHUNK_SIZE) {
        const chunks = Math.ceil(episodes.length / EP_CHUNK_SIZE);
        rangesEl.innerHTML = Array.from({ length: chunks }, (_, c) => {
          const start = c * EP_CHUNK_SIZE + 1;
          const end = Math.min((c + 1) * EP_CHUNK_SIZE, episodes.length);
          return `<button class="animeEpRangeBtn ${c === animeEpPage ? "active" : ""}" onclick="selectAnimeEpRange(${c})">${start}–${end}</button>`;
        }).join("");
      } else {
        rangesEl.innerHTML = "";
      }
    }

    const startIdx = animeEpPage * EP_CHUNK_SIZE;
    const slice = episodes.slice(startIdx, startIdx + EP_CHUNK_SIZE);

    grid.innerHTML = slice.map((ep, localIdx) => {
      const idx = startIdx + localIdx;
      const epNum = ep.number || ep.episode || ep.ep_num || (idx + 1);
      const epTitle = ep.title || ep.name || (isAniList ? seriesTitle : "Episode " + epNum);
      const isWatched = watchedSet.has(Number(epNum));
      const fn = isAniList ? `playAniListEpisode(${idx})` : `playAnimeEpisodeIndex(${idx})`;
      return `
        <button class="animeEpCard ${isWatched ? "watched" : ""}" data-ep-idx="${idx}" onclick="${fn}">
          <div class="animeEpTop"><strong>Episode ${safe(epNum)}</strong><i data-lucide="${isWatched ? "check-circle-2" : "play"}"></i></div>
          <span>${safe(epTitle)}</span>
        </button>
      `;
    }).join("");
    if (typeof refreshIcons === "function") refreshIcons(grid);
  }
  window.renderAnimeEpisodeChunk = renderAnimeEpisodeChunk;

  window.startAnimeWatchParty = function () {
    const series = state.animeCurrentSeries;
    if (!series) {
      if (typeof openWatchTogetherModal === "function") openWatchTogetherModal();
      return;
    }
    if (typeof window.wtCreateRoom === "function" && !window.wtIsRoomActive?.()) {
      window.wtCreateRoom(null);
    }
    if (typeof playSelectedAnime === "function") playSelectedAnime();
    if (typeof window.togglePlayerWatchParty === "function") window.togglePlayerWatchParty(true);
  };

  window.selectAnimeEpRange = function (chunkIdx) {
    animeEpPage = chunkIdx;
    const series = state.animeCurrentSeries;
    if (!series) return;
    renderAnimeEpisodeChunk(state.animeEpisodes || [], series.endpoint === "ani", series.title, series.id);
  };

  window.filterAnimeEpisodes = function (val) {
    const num = Number(val);
    const episodes = state.animeEpisodes || [];
    if (!num || num < 1 || !episodes.length) {
      animeEpPage = 0;
      const series = state.animeCurrentSeries;
      if (series) renderAnimeEpisodeChunk(episodes, series.endpoint === "ani", series.title, series.id);
      return;
    }
    const targetChunk = Math.floor((num - 1) / EP_CHUNK_SIZE);
    animeEpPage = Math.max(0, Math.min(targetChunk, Math.ceil(episodes.length / EP_CHUNK_SIZE) - 1));
    const series = state.animeCurrentSeries;
    if (series) renderAnimeEpisodeChunk(episodes, series.endpoint === "ani", series.title, series.id);
    const btn = document.querySelector(`.animeEpCard[data-ep-idx="${num - 1}"]`);
    if (btn) btn.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  window.resumeSelectedAnime = function () {
    const series = state.animeCurrentSeries;
    if (!series) return;
    const info = loadAnimeWatchedMap()[String(series.id)];
    if (!info) return playSelectedAnime();
    const idx = Math.max(0, Number(info.lastIdx || 0));
    if (series.endpoint === "ani") playAniListEpisode(idx);
    else playAnimeEpisodeIndex(idx);
  };

  window.loadAniListCatalog = async function (searchTerm = "", page = 1, append = false) {
    const grid = document.getElementById("animeCatalogGrid");
    if (!grid) return;
    if (!append) {
      state.animeSearchRequests++;
      state.animeSearchLoading = true;
      renderLoading("animeCatalogGrid", 12);
    }

    const gql = `
      query ($page:Int,$search:String,$sort:[MediaSort],$genre:[String],$status:MediaStatus,$format:MediaFormat){
        Page(page:$page,perPage:24){
          pageInfo{hasNextPage currentPage}
          media(type:ANIME,search:$search,sort:$sort,genre_in:$genre,status:$status,format:$format,isAdult:false){
            id
            title{english romaji}
            coverImage{large extraLarge}
            bannerImage
            episodes
            duration
            status
            genres
            averageScore
            seasonYear
            format
            studios(isMain:true){nodes{name}}
            trailer{id site}
            description(asHtml:false)
          }
        }
      }
    `;

    const vars = {
      page,
      sort: searchTerm ? ["SEARCH_MATCH"] : animeSortMode === "MOVIE" ? ["POPULARITY_DESC"] : animeSortMode === "RELEASING" ? ["TRENDING_DESC"] : [animeSortMode || "TRENDING_DESC"]
    };
    if (searchTerm) vars.search = searchTerm;
    if (animeGenreFilter) vars.genre = [animeGenreFilter];
    if (animeSortMode === "RELEASING") vars.status = "RELEASING";
    if (animeSortMode === "MOVIE") vars.format = "MOVIE";

    try {
      const json = await fetchAniList(gql, vars);
      if (searchTerm !== state.animeSearchTerm) return;
      const list = json?.data?.Page?.media || [];
      state.animeSearchResults = append ? [...state.animeSearchResults, ...list] : list;
      state.animeSearchPage = page;
      state.animeSearchHasMore = Boolean(json?.data?.Page?.pageInfo?.hasNextPage);
      grid.innerHTML = state.animeSearchResults.map((m) => {
        const title = m.title?.english || m.title?.romaji || "Untitled Anime";
        const poster = m.coverImage?.large || "";
        const eps = Number(m.episodes) || 0;
        const score = m.averageScore ? (m.averageScore / 10).toFixed(1) : "—";
        const watched = loadAnimeWatchedMap()[String(m.id)];
        const badgeText = watched ? `EP ${watched.lastEp} WATCHED` : eps ? `${eps} EPISODES` : safe(m.format || "ANIME");
        return `
          <article class="card" role="button" tabindex="0" onclick="openAniListSeries(${Number(m.id)})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openAniListSeries(${Number(m.id)})}">
            ${poster ? `<img class="poster" src="${safe(poster)}" loading="lazy" alt="${safe(title)}">` : `<div class="poster"></div>`}
            <div class="badge">${badgeText}</div>
            <div class="cardInfo">
              <div class="cardTitle">${safe(title)}</div>
              <div class="cardMeta"><span>${safe(m.seasonYear || "")}</span><span class="rating"><i data-lucide="star" class="iconFill"></i> ${score}</span><span>${safe(m.format || "TV")}</span></div>
            </div>
          </article>
        `;
      }).join("") || `<div class="empty"><div class="emptyIcon"><i data-lucide="sparkles"></i></div>No anime found.</div>`;
      if (typeof refreshIcons === "function") refreshIcons(grid);
      if (typeof updateAnimeLoadSentinel === "function") updateAnimeLoadSentinel();
    } catch (e) {
      if (searchTerm !== state.animeSearchTerm) return;
      grid.innerHTML = `<div class="empty"><div class="emptyIcon"><i data-lucide="alert-triangle"></i></div>Failed to load anime catalog.</div>`;
      if (typeof refreshIcons === "function") refreshIcons(grid);
      state.animeSearchHasMore = false;
      if (typeof updateAnimeLoadSentinel === "function") updateAnimeLoadSentinel();
    } finally {
      if (!append) {
        state.animeSearchRequests = Math.max(0, state.animeSearchRequests - 1);
        state.animeSearchLoading = state.animeSearchRequests > 0;
        if (typeof updateAnimeLoadSentinel === "function") updateAnimeLoadSentinel();
      }
    }
  };

  window.setAnimeSort = function (btn) {
    document.querySelectorAll("#animeSortTabs .filterChip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    animeSortMode = btn.dataset.animeSort || "TRENDING_DESC";
    if (animeSortMode === "ANIKOTO") {
      if (typeof loadRecentAnime === "function") loadRecentAnime(true);
    } else {
      loadAniListCatalog(state.animeSearchTerm || "", 1, false);
    }
  };

  window.setAnimeGenre = function (btn) {
    document.querySelectorAll("#animeGenreTabs .filterChip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    animeGenreFilter = btn.dataset.animeGenre || "";
    if (animeSortMode === "ANIKOTO") {
      animeSortMode = "TRENDING_DESC";
      document.querySelectorAll("#animeSortTabs .filterChip").forEach((b) => b.classList.toggle("active", b.dataset.animeSort === "TRENDING_DESC"));
    }
    loadAniListCatalog(state.animeSearchTerm || "", 1, false);
  };

  let activeAnimeTrailerKey = "";
  window.playAnimeTrailer = function () {
    if (!activeAnimeTrailerKey) return;
    activeMediaContext = null;
    document.getElementById("playerServerSelect")?.classList.add("hidden");
    openPlayer(`https://www.youtube.com/embed/${encodeURIComponent(activeAnimeTrailerKey)}?autoplay=1`, `${state.animeCurrentSeries?.title || "Anime"} • Trailer`);
  };

  const origOpenAniListSeries = window.openAniListSeries;
  window.openAniListSeries = async function (id) {
    animeEpPage = 0;
    const item = state.animeSearchResults.find((x) => Number(x.id) === Number(id));
    if (!item) return origOpenAniListSeries ? origOpenAniListSeries(id) : null;

    const title = item.title?.english || item.title?.romaji || "Anime";
    const poster = item.coverImage?.extraLarge || item.coverImage?.large || "";
    const total = Number(item.episodes) || 1;
    state.animeCurrentSeries = { id: String(item.id), title, poster, endpoint: "ani", format: item.format || "TV" };
    state.animeEpisodes = Array.from({ length: Math.min(total, 1500) }, (_, i) => ({ number: i + 1 }));

    document.getElementById("animeDetailTitle").textContent = title;
    document.getElementById("animeDetailPoster").src = poster;
    document.getElementById("animeDetailBackdrop").src = item.bannerImage || poster;
    document.getElementById("animeDetailDesc").textContent = (item.description || "No description available.").replace(/<[^>]*>/g, "").replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

    const studio = item.studios?.nodes?.[0]?.name || "";
    const score = item.averageScore ? `★ ${(item.averageScore / 10).toFixed(1)}` : "";
    const dur = item.duration ? `${item.duration}m` : "";
    document.getElementById("animeDetailMeta").textContent = [item.format || "Anime", item.seasonYear, score, dur, studio, item.status].filter(Boolean).join(" • ");

    const badgesEl = document.getElementById("animeDetailBadges");
    if (badgesEl) {
      badgesEl.innerHTML = (item.genres || []).slice(0, 5).map((g) => `<span class="genreBadge">${safe(g)}</span>`).join("");
    }

    const trailerBtn = document.getElementById("animeTrailerBtn");
    if (item.trailer?.site === "youtube" && item.trailer?.id) {
      activeAnimeTrailerKey = item.trailer.id;
      trailerBtn?.classList.remove("hidden");
    } else {
      activeAnimeTrailerKey = "";
      trailerBtn?.classList.add("hidden");
    }

    const watched = loadAnimeWatchedMap()[String(item.id)];
    const resumeBtn = document.getElementById("animeResumeBtn");
    if (resumeBtn) {
      if (watched && watched.lastEp) {
        resumeBtn.innerHTML = `<i data-lucide="rotate-ccw"></i><span>Resume Ep ${watched.lastEp}</span>`;
        resumeBtn.classList.remove("hidden");
      } else {
        resumeBtn.classList.add("hidden");
      }
    }

    document.getElementById("animeEpCount").textContent = `${total} ${item.format === "MOVIE" ? "movie" : "episodes"}`;
    const primaryPlayBtn = document.querySelector("#animeSeriesPanel .detailButtons .primary");
    if (primaryPlayBtn) {
      primaryPlayBtn.innerHTML = `<i data-lucide="play" class="iconFill"></i><span>${item.format === "MOVIE" ? "Play Movie" : "Play Episode 1"}</span>`;
    }
    if (typeof refreshIcons === "function") refreshIcons(document.getElementById("animeSeriesPanel"));

    renderAnimeEpisodeChunk(state.animeEpisodes, true, title, item.id);
    document.getElementById("animeSeriesPanel")?.classList.remove("hidden");
    document.getElementById("animeBrowseView")?.classList.add("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const origPlayAniListEp = window.playAniListEpisode;
  if (typeof origPlayAniListEp === "function") {
    window.playAniListEpisode = function (idx) {
      const series = state.animeCurrentSeries;
      if (series) {
        markAnimeEpisodeWatched(series.id, idx + 1, idx, series.title, series.poster);
        const btn = document.querySelector(`.animeEpCard[data-ep-idx="${idx}"]`);
        if (btn) btn.classList.add("watched");
      }
      return origPlayAniListEp.apply(this, arguments);
    };
  }

  const origPlayAnimeEpIdx = window.playAnimeEpisodeIndex;
  if (typeof origPlayAnimeEpIdx === "function") {
    window.playAnimeEpisodeIndex = function (idx) {
      const series = state.animeCurrentSeries;
      const ep = state.animeEpisodes?.[idx];
      if (series && ep) {
        const epNum = ep.number || ep.episode || ep.ep_num || (idx + 1);
        markAnimeEpisodeWatched(series.id, epNum, idx, series.title, series.poster);
        const btn = document.querySelector(`.animeEpCard[data-ep-idx="${idx}"]`);
        if (btn) btn.classList.add("watched");
      }
      return origPlayAnimeEpIdx.apply(this, arguments);
    };
  }

  document.addEventListener("keydown", function (e) {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable)) {
      return;
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (typeof state !== "undefined" && state.mode === "anime") {
        document.getElementById("animeSearchInput")?.focus();
      } else {
        document.getElementById("miniSearch")?.focus();
      }
    } else if ((e.key === "n" || e.key === "N") && document.getElementById("player")?.classList.contains("active")) {
      if (typeof state !== "undefined" && state.animePlayback && typeof playNextAnimeEpisode === "function") {
        playNextAnimeEpisode();
      }
    }
  });
})();
