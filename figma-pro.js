/* ==========================================================================
   LocalStream — Pro Edition - Figma Code
   Upgraded Search (Ctrl+K Command Palette + Live Search), Tweens & UX
   ========================================================================== */
(function () {
  const LS_FIGMA_PRO = "localstream_figma_pro_mode";
  const LS_FIGMA_INTRO = "localstream_figma_intro";
  const LS_RECENT_SEARCHES = "localstream_figma_recent_searches";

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

  function syncFigmaProUI() {
    const on = window.isFigmaProMode();
    document.documentElement.classList.toggle("figma-pro-mode", on);

    if (typeof updateToggle === "function") {
      updateToggle("figmaProToggle", on);
      updateToggle("figmaProToggleInterface", on);
      updateToggle("figmaIntroToggle", isFigmaIntroEnabled());
    }

    const badge = document.getElementById("proHeaderBadge");
    if (badge) {
      if (on) {
        badge.textContent = "FIGMA PRO";
        badge.classList.remove("hidden");
      } else {
        badge.textContent = "PRO";
        if (typeof window.isProMode === "function") {
          badge.classList.toggle("hidden", !window.isProMode());
        }
      }
    }

    if (on) {
      ensureSearchMetaBar();
      syncDockActive(typeof state !== "undefined" ? (state.mode === "anime" ? "anime" : state.page) : "home");
      observeCards();
    }
  }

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
        toast("Switched off Pro Edition - Figma Code");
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
    introTimer = setTimeout(() => closeFigmaIntro(false), 1250);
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
  // Card Cascade Reveal & Quick Play Pill
  // --------------------------------------------------------------------------
  let cardObserver = null;

  function revealCard(card, idx) {
    if (!card || card.dataset.fpObserved === "1") return;
    card.dataset.fpObserved = "1";
    card.style.setProperty("--fp-stagger", String(idx % 12));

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
    if (input.value.trim()) {
      runCmdSearch(input.value.trim());
    } else {
      renderCmdEmptyOrDiscovery();
    }
    if (typeof refreshIcons === "function") refreshIcons(overlay);
  };

  window.closeFigmaCmdPalette = function () {
    const overlay = document.getElementById("figmaCmdPalette");
    if (overlay) overlay.classList.remove("active");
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
          id
          title { english romaji }
          coverImage { large }
          averageScore
          seasonYear
          format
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
      const list = json?.data?.Page?.media || [];
      return list.map((m) => ({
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

    if (!trendingCache && typeof api === "function") {
      try {
        const data = await api("/trending/all/day?language=en-US");
        trendingCache = (data?.results || [])
          .filter((x) => x.media_type === "movie" || x.media_type === "tv")
          .slice(0, 8);
      } catch {
        trendingCache = [];
      }
    }

    const list = (trendingCache || []).filter((x) =>
      cmdType === "all" || cmdType === "anime" ? true : x.media_type === cmdType
    );
    cmdResults = list.map((x) => ({ ...x, _fpKind: "tmdb" }));
    cmdSelectedIdx = cmdResults.length ? 0 : -1;

    html += `<div class="fpCmdSectionTitle"><span>Trending Now</span></div>`;
    if (cmdResults.length) {
      html += cmdResults.map((item, i) => renderCmdRow(item, i)).join("");
    } else {
      html += `<div class="fpCmdEmpty">Type to search movies, TV shows, and anime instantly.</div>`;
    }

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

    if (cmdType === "anime" || cmdType === "all") {
      promises.push(fetchAniListQuick(query));
    } else {
      promises.push(Promise.resolve([]));
    }

    const [tmdbItems, animeItems] = await Promise.all(promises);
    if (seq !== cmdRequestSeq) return;

    const rankedTmdb = rankResults(tmdbItems, query).slice(0, cmdType === "all" ? 10 : 16);
    const merged = cmdType === "anime" ? animeItems : [...rankedTmdb, ...animeItems.slice(0, 4)];
    cmdResults = merged;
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
  // Upgraded #page-search Live Search & Smart Filter Bar
  // --------------------------------------------------------------------------
  function ensureSearchMetaBar() {
    const page = document.getElementById("page-search");
    const grid = document.getElementById("searchGrid");
    if (!page || !grid || document.getElementById("fpSearchMetaBar")) return;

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
      ensureSearchMetaBar();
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
  // Dock & Navigation Sync
  // --------------------------------------------------------------------------
  function syncDockActive(pageId) {
    document.querySelectorAll(".fpDockBtn[data-fp-dock]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.fpDock === pageId);
    });
  }

  const origNavigate = window.navigate;
  if (typeof origNavigate === "function") {
    window.navigate = function (page) {
      const res = origNavigate.apply(this, arguments);
      syncDockActive(page);
      return res;
    };
  }

  const origSetAppMode = window.setAppMode;
  if (typeof origSetAppMode === "function") {
    window.setAppMode = function (targetMode) {
      const res = origSetAppMode.apply(this, arguments);
      syncDockActive(targetMode === "anime" ? "anime" : (typeof state !== "undefined" ? state.page : "home"));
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

    // Upgrade miniSearch click/focus in Figma Pro mode to open Command Palette
    const miniSearchWrap = document.getElementById("mainMiniSearch");
    const miniSearchInput = document.getElementById("miniSearch");
    if (miniSearchWrap) {
      miniSearchWrap.addEventListener("click", (e) => {
        if (!window.isFigmaProMode()) return;
        e.preventDefault();
        window.openFigmaCmdPalette(miniSearchInput?.value || "");
      });
    }

    // Live instant search on #searchInput in Figma Pro mode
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

  // Global keyboard shortcuts for Figma Pro mode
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

  // Scroll-to-top button visibility
  window.addEventListener(
    "scroll",
    () => {
      const btn = document.getElementById("figmaScrollTop");
      if (!btn) return;
      btn.classList.toggle("visible", window.isFigmaProMode() && window.scrollY > 360);
    },
    { passive: true }
  );

  // Sync on load in case script runs after DOMContentLoaded
  if (document.readyState !== "loading") {
    syncFigmaProUI();
  }
})();