/* ==========================================================================
   LocalStream — Pro Edition - Figma Code
   App Shell Sync, Split Hero Queue, Horizontal Rails, 3D Spotlight Cards,
   Ctrl+K Unified Search & Live Page Search
   ========================================================================== */
(function () {
  const LS_FIGMA_PRO = "localstream_figma_pro_mode";
  const LS_FIGMA_INTRO = "localstream_figma_intro";
  const LS_RECENT_SEARCHES = "localstream_figma_recent_searches";
  const LS_WELCOME_DISMISSED = "localstream_figma_welcome_dismissed";

  let cmdType = "all";
  let cmdResults = [];
  let cmdSelectedIdx = -1;
  let cmdDebounce = null;
  let cmdRequestSeq = 0;
  let trendingCache = null;

  let pageSearchDebounce = null;
  let lastSearchRawItems = [];
  let lastSearchQuery = "";

  // --------------------------------------------------------------------------
  // Mode & Settings State
  // --------------------------------------------------------------------------
  window.isFigmaProMode = function () {
    if (localStorage.getItem(LS_FIGMA_PRO) === "1") return true;
    try {
      const s = JSON.parse(localStorage.getItem("localstream_settings") || "{}");
      return Boolean(s.figmaProMode);
    } catch {
      return false;
    }
  };

  function isFigmaIntroEnabled() {
    return localStorage.getItem(LS_FIGMA_INTRO) !== "0";
  }

  function syncAvatar() {
    const src = document.getElementById("profileButton");
    const dst = document.getElementById("fpProfileAvatar");
    if (src && dst) dst.textContent = src.textContent || "P1";
  }

  function syncFigmaProUI() {
    const on = window.isFigmaProMode();
    document.documentElement.classList.toggle("figma-pro-mode", on);

    if (typeof updateToggle === "function") {
      updateToggle("figmaProToggle", on);
      updateToggle("figmaProToggleInterface", on);
      updateToggle("figmaIntroToggle", isFigmaIntroEnabled());
    }

    syncAvatar();

    if (on) {
      const welcome = document.getElementById("fpWelcomeStrip");
      if (welcome) {
        welcome.classList.toggle("hidden", sessionStorage.getItem(LS_WELCOME_DISMISSED) === "1");
      }
      ensureSearchEnhancements();
      ensureHomeRailControls();
      populateHeroQueue();
      syncNavActive(typeof state !== "undefined" ? (state.mode === "anime" ? "anime" : state.page) : "home");
      observeCards();
      if (typeof refreshIcons === "function") {
        refreshIcons(document.getElementById("fpTopBar"));
        refreshIcons(document.getElementById("fpRail"));
      }
    }
  }

  window.dismissFpWelcome = function () {
    sessionStorage.setItem(LS_WELCOME_DISMISSED, "1");
    document.getElementById("fpWelcomeStrip")?.classList.add("hidden");
  };

  window.toggleFigmaProMode = function () {
    const next = !window.isFigmaProMode();
    localStorage.setItem(LS_FIGMA_PRO, next ? "1" : "0");

    if (typeof getSettings === "function" && typeof saveSettings === "function") {
      const s = getSettings();
      s.figmaProMode = next;
      if (next) s.proMode = true;
      saveSettings(s);
    }

    if (next && typeof window.isProMode === "function" && !window.isProMode()) {
      localStorage.setItem("localstream_pro_mode", "1");
      document.documentElement.classList.add("pro-mode");
      if (typeof updateToggle === "function") {
        updateToggle("proModeToggle", true);
        updateToggle("proModeToggleInterface", true);
      }
    }

    syncFigmaProUI();

    if (next) {
      if (isFigmaIntroEnabled()) playFigmaIntro();
      if (typeof toast === "function") {
        toast("Switched to Pro Edition - Figma Code · Press Ctrl+K to search");
      }
    } else {
      closeFigmaIntro(true);
      if (typeof toast === "function") {
        toast("Switched back to Standard / Pro LocalStream");
      }
    }
    if (typeof refreshIcons === "function") refreshIcons();
  };

  window.toggleFigmaIntro = function () {
    const next = !isFigmaIntroEnabled();
    localStorage.setItem(LS_FIGMA_INTRO, next ? "1" : "0");
    if (typeof updateToggle === "function") updateToggle("figmaIntroToggle", next);
    if (typeof toast === "function") {
      toast(next ? "Opening Intro Animation enabled" : "Opening Intro Animation disabled");
    }
  };

  // --------------------------------------------------------------------------
  // Opening Intro Reveal
  // --------------------------------------------------------------------------
  let introTimer = null;

  function playFigmaIntro() {
    const overlay = document.getElementById("figmaIntroOverlay");
    if (!overlay || !window.isFigmaProMode()) return;
    clearTimeout(introTimer);
    overlay.classList.remove("leaving");
    overlay.classList.add("active");
    const fill = overlay.querySelector(".fpIntroBarFill");
    if (fill) {
      fill.style.animation = "none";
      void fill.offsetWidth;
      fill.style.animation = "";
    }
    if (typeof refreshIcons === "function") refreshIcons(overlay);
    introTimer = setTimeout(() => closeFigmaIntro(false), 1200);
  }

  window.closeFigmaIntro = function (instant = false) {
    clearTimeout(introTimer);
    const overlay = document.getElementById("figmaIntroOverlay");
    if (!overlay) return;
    if (instant) {
      overlay.classList.remove("active", "leaving");
      return;
    }
    overlay.classList.add("leaving");
    setTimeout(() => {
      overlay.classList.remove("active", "leaving");
    }, 450);
  };

  // --------------------------------------------------------------------------
  // Split Hero "Up Next" Queue & Surprise Me
  // --------------------------------------------------------------------------
  async function getTrendingList() {
    if (trendingCache && trendingCache.length) return trendingCache;
    if (typeof api !== "function") return [];
    try {
      const data = await api("/trending/all/day?language=en-US");
      trendingCache = (data?.results || [])
        .filter((x) => x.media_type === "movie" || x.media_type === "tv")
        .slice(0, 12);
    } catch {
      trendingCache = [];
    }
    return trendingCache;
  }

  async function populateHeroQueue() {
    const listEl = document.getElementById("fpQueueList");
    if (!listEl || !window.isFigmaProMode()) return;
    const items = (await getTrendingList()).slice(0, 5);
    if (!items.length) {
      listEl.innerHTML = `<div class="fpCmdEmpty">Loading featured queue...</div>`;
      return;
    }
    listEl.innerHTML = items
      .map((item, idx) => {
        const title = item.title || item.name || "Untitled";
        const year = (item.release_date || item.first_air_date || "").slice(0, 4);
        const rating = item.vote_average ? Number(item.vote_average).toFixed(1) : "—";
        const poster = typeof posterUrl === "function" ? posterUrl(item.poster_path) : "";
        const type = item.media_type === "tv" ? "TV" : "MOVIE";
        return `
          <div class="fpQueueItem${idx === 0 ? " active" : ""}" onclick="fpOpenQueueItem(${idx})">
            ${poster ? `<img class="fpQueueThumb" src="${poster}" alt="" loading="lazy">` : `<div class="fpQueueThumb"></div>`}
            <div class="fpQueueMeta">
              <div class="fpQueueTitle">${safe(title)}</div>
              <div class="fpQueueSub">${type} · ★ ${rating}${year ? ` · ${year}` : ""}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  window.fpOpenQueueItem = async function (idx) {
    const items = await getTrendingList();
    const item = items[idx];
    if (!item) return;
    document.querySelectorAll(".fpQueueItem").forEach((el, i) => el.classList.toggle("active", i === idx));
    if (typeof register === "function" && typeof openDetails === "function") {
      openDetails(register(item));
    }
  };

  window.fpSurpriseMe = async function () {
    const items = await getTrendingList();
    if (!items.length) return typeof toast === "function" && toast("Loading catalog...");
    const pick = items[Math.floor(Math.random() * items.length)];
    if (typeof register === "function" && typeof openDetails === "function") {
      if (typeof toast === "function") toast("Picked: " + (pick.title || pick.name || "Random Title"));
      openDetails(register(pick));
    }
  };

  // --------------------------------------------------------------------------
  // Home Horizontal Bento Rail Controls
  // --------------------------------------------------------------------------
  function ensureHomeRailControls() {
    document.querySelectorAll("#page-home .section").forEach((sec) => {
      const header = sec.querySelector(".sectionHeader");
      const grid = sec.querySelector(".grid");
      if (!header || !grid || header.querySelector(".fpRailControls")) return;

      const wrap = document.createElement("div");
      wrap.className = "fpRailControls";
      wrap.innerHTML = `
        <button class="fpRailArrow" type="button" aria-label="Scroll left"><i data-lucide="chevron-left"></i></button>
        <button class="fpRailArrow" type="button" aria-label="Scroll right"><i data-lucide="chevron-right"></i></button>
      `;
      const [prevBtn, nextBtn] = wrap.querySelectorAll("button");
      prevBtn.onclick = () => grid.scrollBy({ left: -580, behavior: "smooth" });
      nextBtn.onclick = () => grid.scrollBy({ left: 580, behavior: "smooth" });
      header.appendChild(wrap);
      if (typeof refreshIcons === "function") refreshIcons(wrap);
    });
  }

  // --------------------------------------------------------------------------
  // Card Cascade Reveal, Quick Play Pill & 3D Spotlight Tilt
  // --------------------------------------------------------------------------
  let cardObserver = null;

  function revealCard(card, idx) {
    if (!card || card.dataset.fpObserved === "1") return;
    card.dataset.fpObserved = "1";
    card.style.setProperty("--fp-stagger", String(idx % 10));

    if (!card.querySelector(".fpCardQuickPlay")) {
      const pill = document.createElement("span");
      pill.className = "fpCardQuickPlay";
      pill.innerHTML = '<i data-lucide="play" class="iconFill" style="width:14px;height:14px"></i>';
      card.appendChild(pill);
      if (typeof refreshIcons === "function") refreshIcons(pill);
    }

    if (cardObserver) {
      card.classList.add("fp-will-reveal");
      cardObserver.observe(card);
    } else {
      card.classList.add("fp-revealed");
    }
  }

  function observeCards() {
    if (!window.isFigmaProMode()) return;
    if (!cardObserver && "IntersectionObserver" in window) {
      cardObserver = new IntersectionObserver(
        (entries) => {
          let batchIdx = 0;
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const el = entry.target;
              el.style.setProperty("--fp-stagger", String(batchIdx++ % 10));
              el.classList.remove("fp-will-reveal");
              el.classList.add("fp-revealed");
              cardObserver.unobserve(el);
            }
          });
        },
        { rootMargin: "60px 0px", threshold: 0.05 }
      );
    }
    document.querySelectorAll(".card").forEach((c, i) => revealCard(c, i));
  }

  const domObserver = new MutationObserver((mutations) => {
    if (!window.isFigmaProMode()) return;
    let idx = 0;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.classList.contains("card")) {
          revealCard(node, idx++);
        } else if (node.querySelectorAll) {
          node.querySelectorAll(".card").forEach((c) => revealCard(c, idx++));
        }
      }
    }
    syncAvatar();
  });

  // 3D Spotlight Cursor Tilt on .card
  document.addEventListener("mousemove", (e) => {
    if (!window.isFigmaProMode()) return;
    const card = e.target.closest?.(".card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rx = ((y / rect.height) - 0.5) * -8;
    const ry = ((x / rect.width) - 0.5) * 8;
    card.style.setProperty("--mx", `${x}px`);
    card.style.setProperty("--my", `${y}px`);
    card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
  }, { passive: true });

  document.addEventListener("mouseout", (e) => {
    if (!window.isFigmaProMode()) return;
    const card = e.target.closest?.(".card");
    if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
    card.style.removeProperty("--rx");
    card.style.removeProperty("--ry");
  });

  // --------------------------------------------------------------------------
  // Command Palette (Ctrl+K Live Instant Search)
  // --------------------------------------------------------------------------
  function getRecentSearches() {
    try {
      const list = JSON.parse(localStorage.getItem(LS_RECENT_SEARCHES) || "[]");
      return Array.isArray(list) ? list.slice(0, 8) : [];
    } catch {
      return [];
    }
  }

  function saveRecentSearch(term) {
    const clean = String(term || "").trim();
    if (!clean) return;
    const prev = getRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase());
    prev.unshift(clean);
    localStorage.setItem(LS_RECENT_SEARCHES, JSON.stringify(prev.slice(0, 8)));
  }

  window.clearFigmaRecentSearches = function () {
    localStorage.removeItem(LS_RECENT_SEARCHES);
    renderCmdEmptyOrDiscovery();
  };

  window.openFigmaCmdPalette = function (prefill = "") {
    if (!window.isFigmaProMode()) return;
    const overlay = document.getElementById("figmaCmdPalette");
    const input = document.getElementById("fpCmdInput");
    if (!overlay || !input) return;
    overlay.classList.add("active");
    if (prefill) input.value = prefill;
    updateCmdClearBtn();
    setTimeout(() => input.focus(), 20);
    if (input.value.trim()) runCmdSearch(input.value.trim());
    else renderCmdEmptyOrDiscovery();
    if (typeof refreshIcons === "function") refreshIcons(overlay);
  };

  window.closeFigmaCmdPalette = function () {
    document.getElementById("figmaCmdPalette")?.classList.remove("active");
    cmdSelectedIdx = -1;
  };

  window.clearFigmaCmdInput = function () {
    const input = document.getElementById("fpCmdInput");
    if (!input) return;
    input.value = "";
    updateCmdClearBtn();
    input.focus();
    renderCmdEmptyOrDiscovery();
  };

  window.setFigmaCmdType = function (type) {
    cmdType = type || "all";
    document.querySelectorAll(".fpCmdTab").forEach((b) => {
      b.classList.toggle("active", b.dataset.fpType === cmdType);
    });
    const q = document.getElementById("fpCmdInput")?.value.trim() || "";
    if (q) runCmdSearch(q);
    else renderCmdEmptyOrDiscovery();
  };

  function updateCmdClearBtn() {
    const input = document.getElementById("fpCmdInput");
    const btn = document.getElementById("fpCmdClearBtn");
    if (btn && input) btn.classList.toggle("hidden", !input.value.trim());
  }

  function rankResults(items, query) {
    const q = query.toLowerCase();
    return [...items].sort((a, b) => {
      const ta = (a.title || a.name || "").toLowerCase();
      const tb = (b.title || b.name || "").toLowerCase();
      const score = (t, item) => {
        let s = Number(item.popularity || 0) * 0.15 + Number(item.vote_average || 0) * 8;
        if (t === q) s += 500;
        else if (t.startsWith(q)) s += 250;
        else if (t.includes(q)) s += 100;
        return s;
      };
      return score(tb, b) - score(ta, a);
    });
  }

  async function fetchAniListQuick(query) {
    if (typeof ANILIST_URL === "undefined") return [];
    const gql = `query ($search: String) {
      Page(page: 1, perPage: 6) {
        media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
          id title { english romaji } coverImage { large } averageScore seasonYear format
        }
      }
    }`;
    try {
      const res = await fetch(ANILIST_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: gql, variables: { search: query } }),
      });
      if (!res.ok) return [];
      const json = await res.json();
      return (json?.data?.Page?.media || []).map((m) => ({
        _fpKind: "anime",
        id: m.id,
        title: m.title?.english || m.title?.romaji || "Anime",
        poster: m.coverImage?.large || "",
        vote_average: m.averageScore ? (m.averageScore / 10).toFixed(1) : "—",
        year: m.seasonYear || "",
        format: m.format || "ANIME",
      }));
    } catch {
      return [];
    }
  }

  async function renderCmdEmptyOrDiscovery() {
    const body = document.getElementById("fpCmdBody");
    if (!body) return;
    const recent = getRecentSearches();
    let html = "";

    if (recent.length) {
      html += `
        <div class="fpCmdSectionTitle">
          <span>Recent Searches</span>
          <button class="fpCmdSectionClear" onclick="clearFigmaRecentSearches()">Clear</button>
        </div>
        <div class="fpCmdChips">
          ${recent
            .map(
              (r) =>
                `<button class="fpCmdRecentChip" onclick="openFigmaCmdPalette(${JSON.stringify(r).replace(/"/g, "&quot;")})"><i data-lucide="clock" style="width:12px;height:12px"></i><span>${safe(r)}</span></button>`
            )
            .join("")}
        </div>
      `;
    }

    const trending = await getTrendingList();
    const list = trending
      .filter((x) => (cmdType === "all" || cmdType === "anime" ? true : x.media_type === cmdType))
      .slice(0, 8);
    cmdResults = list.map((x) => ({ ...x, _fpKind: "tmdb" }));
    cmdSelectedIdx = cmdResults.length ? 0 : -1;

    html += `<div class="fpCmdSectionTitle"><span>Trending Now</span></div>`;
    html += cmdResults.length
      ? cmdResults.map((item, i) => renderCmdRow(item, i)).join("")
      : `<div class="fpCmdEmpty">Type to search movies, TV shows, and anime instantly.</div>`;

    body.innerHTML = html;
    if (typeof refreshIcons === "function") refreshIcons(body);
  }

  async function runCmdSearch(query) {
    const body = document.getElementById("fpCmdBody");
    if (!body) return;
    const seq = ++cmdRequestSeq;
    body.innerHTML = `<div class="fpCmdEmpty">Searching "${safe(query)}"...</div>`;

    const promises = [];
    if (cmdType !== "anime" && typeof api === "function") {
      promises.push(
        api(`/search/multi?query=${encodeURIComponent(query)}&language=en-US&page=1&include_adult=false`)
          .then((d) =>
            (d?.results || [])
              .filter((x) => x.media_type === "movie" || x.media_type === "tv")
              .filter((x) => cmdType === "all" || x.media_type === cmdType)
              .map((x) => ({ ...x, _fpKind: "tmdb" }))
          )
          .catch(() => [])
      );
    } else {
      promises.push(Promise.resolve([]));
    }

    if (cmdType === "anime" || cmdType === "all") promises.push(fetchAniListQuick(query));
    else promises.push(Promise.resolve([]));

    const [tmdbItems, animeItems] = await Promise.all(promises);
    if (seq !== cmdRequestSeq) return;

    const rankedTmdb = rankResults(tmdbItems, query).slice(0, cmdType === "all" ? 10 : 16);
    cmdResults = cmdType === "anime" ? animeItems : [...rankedTmdb, ...animeItems.slice(0, 4)];
    cmdSelectedIdx = cmdResults.length ? 0 : -1;

    if (!cmdResults.length) {
      body.innerHTML = `<div class="fpCmdEmpty">No matches found for "${safe(query)}".</div>`;
      return;
    }

    body.innerHTML = `
      <div class="fpCmdSectionTitle"><span>${cmdResults.length} Instant Results</span></div>
      ${cmdResults.map((item, i) => renderCmdRow(item, i)).join("")}
    `;
    if (typeof refreshIcons === "function") refreshIcons(body);
  }

  function renderCmdRow(item, idx) {
    const selected = idx === cmdSelectedIdx ? " selected" : "";
    if (item._fpKind === "anime") {
      return `
        <div class="fpCmdItem${selected}" data-fp-idx="${idx}" onclick="selectFigmaCmdItem(${idx})">
          ${item.poster ? `<img class="fpCmdPoster" src="${item.poster}" alt="" loading="lazy">` : `<div class="fpCmdPoster"></div>`}
          <div class="fpCmdInfo">
            <div class="fpCmdTitle">${safe(item.title)}</div>
            <div class="fpCmdMeta">
              <span class="fpCmdBadge">ANIME</span>
              <span>★ ${item.vote_average}</span>
              ${item.year ? `<span>${item.year}</span>` : ""}
              <span>${safe(item.format || "")}</span>
            </div>
          </div>
        </div>
      `;
    }
    const title = item.title || item.name || "Untitled";
    const year = (item.release_date || item.first_air_date || "").slice(0, 4);
    const rating = item.vote_average ? Number(item.vote_average).toFixed(1) : "—";
    const poster = typeof posterUrl === "function" ? posterUrl(item.poster_path) : "";
    const typeLabel = item.media_type === "tv" ? "TV SHOW" : "MOVIE";

    return `
      <div class="fpCmdItem${selected}" data-fp-idx="${idx}" onclick="selectFigmaCmdItem(${idx})">
        ${poster ? `<img class="fpCmdPoster" src="${poster}" alt="" loading="lazy">` : `<div class="fpCmdPoster"></div>`}
        <div class="fpCmdInfo">
          <div class="fpCmdTitle">${safe(title)}</div>
          <div class="fpCmdMeta">
            <span class="fpCmdBadge">${typeLabel}</span>
            <span>★ ${rating}</span>
            ${year ? `<span>${year}</span>` : ""}
          </div>
        </div>
      </div>
    `;
  }

  window.selectFigmaCmdItem = function (idx) {
    const item = cmdResults[idx];
    if (!item) return;
    const q = document.getElementById("fpCmdInput")?.value.trim();
    if (q) saveRecentSearch(q);
    closeFigmaCmdPalette();

    if (item._fpKind === "anime") {
      if (typeof setAppMode === "function") setAppMode("anime", true);
      const animeInput = document.getElementById("animeSearchInput");
      if (animeInput) {
        animeInput.value = item.title;
        animeInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }

    if (typeof register === "function" && typeof openDetails === "function") {
      openDetails(register(item));
    }
  };

  // --------------------------------------------------------------------------
  // Upgraded #page-search (Mood Discovery + Live Search + Smart Sort/Filter)
  // --------------------------------------------------------------------------
  function ensureSearchEnhancements() {
    const page = document.getElementById("page-search");
    const grid = document.getElementById("searchGrid");
    if (!page || !grid) return;

    if (!document.getElementById("fpSearchMoods")) {
      const moods = document.createElement("div");
      moods.id = "fpSearchMoods";
      moods.className = "fpSearchMoods";
      const presets = ["Sci-Fi", "Spider-Man", "Cyberpunk", "Marvel", "Inception", "Interstellar", "Breaking Bad", "Batman"];
      moods.innerHTML = presets
        .map((p) => `<button class="fpMoodChip" type="button" onclick="search(${JSON.stringify(p).replace(/"/g, "&quot;")})">${p}</button>`)
        .join("");
      page.insertBefore(moods, grid);
    }

    if (!document.getElementById("fpSearchMetaBar")) {
      const bar = document.createElement("div");
      bar.id = "fpSearchMetaBar";
      bar.className = "fpSearchMetaBar";
      bar.innerHTML = `
        <div class="fpSearchCount" id="fpSearchCount">Type to search movies &amp; TV shows live</div>
        <div class="fpSearchControls">
          <select id="fpSearchSort" class="fpSearchPillSelect" onchange="applyFigmaSearchFilters()">
            <option value="relevance">Sort: Smart Relevance</option>
            <option value="rating">Sort: Highest Rated</option>
            <option value="newest">Sort: Newest First</option>
            <option value="popular">Sort: Most Popular</option>
          </select>
          <select id="fpSearchMinRating" class="fpSearchPillSelect" onchange="applyFigmaSearchFilters()">
            <option value="0">Rating: Any</option>
            <option value="7">Rating: 7.0+ ★</option>
            <option value="8">Rating: 8.0+ ★</option>
          </select>
        </div>
      `;
      page.insertBefore(bar, grid);
    }
  }

  window.applyFigmaSearchFilters = function () {
    if (!window.isFigmaProMode() || !lastSearchRawItems.length) return;
    const sortVal = document.getElementById("fpSearchSort")?.value || "relevance";
    const minRating = Number(document.getElementById("fpSearchMinRating")?.value || 0);

    let items = lastSearchRawItems.filter((x) => Number(x.vote_average || 0) >= minRating);
    if (typeof state !== "undefined" && state.searchType !== "all") {
      items = items.filter((x) => x.media_type === state.searchType);
    }

    if (sortVal === "relevance") items = rankResults(items, lastSearchQuery);
    else if (sortVal === "rating") items.sort((a, b) => Number(b.vote_average || 0) - Number(a.vote_average || 0));
    else if (sortVal === "newest") {
      items.sort((a, b) => String(b.release_date || b.first_air_date || "").localeCompare(String(a.release_date || a.first_air_date || "")));
    } else if (sortVal === "popular") {
      items.sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
    }

    const countEl = document.getElementById("fpSearchCount");
    if (countEl) {
      countEl.innerHTML = `Showing <b>${items.length}</b> results${lastSearchQuery ? ` for "<b>${safe(lastSearchQuery)}</b>"` : ""}`;
    }
    if (typeof render === "function") render("searchGrid", items.slice(0, 60));
  };

  const origSearch = window.search;
  if (typeof origSearch === "function") {
    window.search = async function (query) {
      if (!window.isFigmaProMode()) return origSearch.apply(this, arguments);
      query = String(query || "").trim();
      if (!query) return;
      ensureSearchEnhancements();
      lastSearchQuery = query;
      saveRecentSearch(query);

      if (typeof navigate === "function") navigate("search");
      const searchInput = document.getElementById("searchInput");
      if (searchInput && searchInput.value !== query) searchInput.value = query;

      const grid = document.getElementById("searchGrid");
      const countEl = document.getElementById("fpSearchCount");
      if (countEl) countEl.textContent = `Searching "${query}"...`;
      if (grid) grid.innerHTML = `<div class="empty">Searching for "<b>${safe(query)}</b>"...</div>`;

      try {
        const [p1, p2] = await Promise.all([
          api("/search/multi?query=" + encodeURIComponent(query) + "&language=en-US&page=1&include_adult=false"),
          api("/search/multi?query=" + encodeURIComponent(query) + "&language=en-US&page=2&include_adult=false").catch(() => ({ results: [] })),
        ]);
        const combined = [...(p1?.results || []), ...(p2?.results || [])];
        const seen = new Set();
        lastSearchRawItems = combined.filter((x) => {
          if (x.media_type !== "movie" && x.media_type !== "tv") return false;
          const k = `${x.media_type}:${x.id}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        window.applyFigmaSearchFilters();
      } catch (e) {
        console.error(e);
        if (grid) grid.innerHTML = `<div class="empty">Search failed.</div>`;
      }
    };
  }

  // --------------------------------------------------------------------------
  // TopBar & Rail Navigation Sync
  // --------------------------------------------------------------------------
  function syncNavActive(pageId) {
    document.querySelectorAll(".fpTopTab[data-fp-page], .fpRailBtn[data-fp-page]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.fpPage === pageId);
    });
  }

  const origNavigate = window.navigate;
  if (typeof origNavigate === "function") {
    window.navigate = function (page) {
      const res = origNavigate.apply(this, arguments);
      syncNavActive(page);
      return res;
    };
  }

  const origSetAppMode = window.setAppMode;
  if (typeof origSetAppMode === "function") {
    window.setAppMode = function (targetMode) {
      const res = origSetAppMode.apply(this, arguments);
      syncNavActive(targetMode === "anime" ? "anime" : (typeof state !== "undefined" ? state.page : "home"));
      return res;
    };
  }

  // --------------------------------------------------------------------------
  // Event Listeners & Initialization
  // --------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", () => {
    syncFigmaProUI();
    domObserver.observe(document.body, { childList: true, subtree: true });

    if (window.isFigmaProMode() && isFigmaIntroEnabled()) {
      playFigmaIntro();
    }

    const cmdInput = document.getElementById("fpCmdInput");
    if (cmdInput) {
      cmdInput.addEventListener("input", (e) => {
        updateCmdClearBtn();
        const q = e.target.value.trim();
        clearTimeout(cmdDebounce);
        if (!q) {
          renderCmdEmptyOrDiscovery();
          return;
        }
        cmdDebounce = setTimeout(() => runCmdSearch(q), 200);
      });

      cmdInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeFigmaCmdPalette();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          if (cmdResults.length) {
            cmdSelectedIdx = (cmdSelectedIdx + 1) % cmdResults.length;
            highlightCmdItem();
          }
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (cmdResults.length) {
            cmdSelectedIdx = (cmdSelectedIdx - 1 + cmdResults.length) % cmdResults.length;
            highlightCmdItem();
          }
        } else if (e.key === "Enter" && cmdSelectedIdx >= 0) {
          e.preventDefault();
          window.selectFigmaCmdItem(cmdSelectedIdx);
        }
      });
    }

    const pageSearchInput = document.getElementById("searchInput");
    if (pageSearchInput) {
      pageSearchInput.addEventListener("input", (e) => {
        if (!window.isFigmaProMode()) return;
        const q = e.target.value.trim();
        clearTimeout(pageSearchDebounce);
        if (q.length >= 2) {
          pageSearchDebounce = setTimeout(() => window.search(q), 260);
        }
      });
    }
  });

  function highlightCmdItem() {
    document.querySelectorAll(".fpCmdItem").forEach((el, i) => {
      el.classList.toggle("selected", i === cmdSelectedIdx);
      if (i === cmdSelectedIdx) el.scrollIntoView({ block: "nearest" });
    });
  }

  document.addEventListener("keydown", (e) => {
    if (!window.isFigmaProMode()) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      const overlay = document.getElementById("figmaCmdPalette");
      if (overlay?.classList.contains("active")) closeFigmaCmdPalette();
      else window.openFigmaCmdPalette();
      return;
    }

    if (e.key === "Escape") {
      if (document.getElementById("figmaIntroOverlay")?.classList.contains("active")) {
        closeFigmaIntro();
        return;
      }
      if (document.getElementById("figmaCmdPalette")?.classList.contains("active")) {
        closeFigmaCmdPalette();
        return;
      }
    }

    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (document.querySelector(".modalOverlay.active") || document.getElementById("figmaCmdPalette")?.classList.contains("active")) return;

    if (e.key === "/") {
      e.preventDefault();
      window.openFigmaCmdPalette();
    } else if (e.key.toLowerCase() === "h") {
      if (typeof proNav === "function") proNav("home");
    } else if (e.key.toLowerCase() === "m") {
      if (typeof proNav === "function") proNav("movies");
    } else if (e.key.toLowerCase() === "t") {
      if (typeof proNav === "function") proNav("tv");
    } else if (e.key.toLowerCase() === "a") {
      if (typeof proNavAnime === "function") proNavAnime();
    }
  });

  window.addEventListener(
    "scroll",
    () => {
      const btn = document.getElementById("figmaScrollTop");
      if (!btn) return;
      btn.classList.toggle("visible", window.isFigmaProMode() && window.scrollY > 360);
    },
    { passive: true }
  );

  if (document.readyState !== "loading") {
    syncFigmaProUI();
  }
})();