(function () {
  const PEER_PREFIX = "localstream-wt-v1-";
  const WT_REACTIONS = ["🔥", "😂", "😮", "❤️", "👏"];

  const wt = {
    peer: null,
    isHost: false,
    roomCode: "",
    username: "",
    connections: new Map(), // peerId -> { conn, username, isHost, joinedAt }
    hostConn: null,
    messages: [],
    sideTab: "chat",
    sidebarOpen: true,
    heartbeatTimer: null,
    clockTimer: null,
    syncState: {
      playing: false,
      positionSec: 0,
      updatedAt: Date.now(),
      media: null
    },
    applyingRemoteMedia: false
  };

  function getDefaultName() {
    try {
      if (typeof currentProfile === "function") {
        const p = currentProfile();
        if (p && p.name) return p.name;
      }
    } catch {}
    return "Guest-" + Math.random().toString(36).slice(2, 5).toUpperCase();
  }

  function genRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "LS-";
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
  }

  function currentSyncPosition() {
    const st = wt.syncState;
    if (!st.playing) return st.positionSec || 0;
    const elapsed = (Date.now() - (st.updatedAt || Date.now())) / 1000;
    return Math.max(0, (st.positionSec || 0) + elapsed);
  }

  function getInviteUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set("room", wt.roomCode);
    return url.toString();
  }

  function isRoomActive() {
    return Boolean(wt.roomCode && wt.peer && !wt.peer.destroyed);
  }

  function broadcastToAll(payload, excludePeerId = null) {
    if (wt.isHost) {
      wt.connections.forEach((entry, pid) => {
        if (pid !== excludePeerId && entry.conn && entry.conn.open) {
          try { entry.conn.send(payload); } catch {}
        }
      });
    } else if (wt.hostConn && wt.hostConn.open) {
      try { wt.hostConn.send(payload); } catch {}
    }
  }

  function addChatMessage(msg) {
    wt.messages.push(msg);
    if (wt.messages.length > 120) wt.messages.shift();
    renderPartyPanels();
  }

  function addSystemMessage(text) {
    addChatMessage({
      id: "sys_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      system: true,
      text,
      time: Date.now()
    });
  }

  function updateBadgesAndBars() {
    const active = isRoomActive();
    const count = wt.isHost ? wt.connections.size + 1 : Math.max(1, wt.connections.size);

    document.getElementById("navWtLiveDot")?.classList.toggle("hidden", !active);
    document.getElementById("sidebarWtBadge")?.classList.toggle("hidden", !active);
    document.getElementById("wtSyncBar")?.classList.toggle("hidden", !active);
    document.getElementById("wtPlayerSidebar")?.classList.toggle("hidden", !active || !wt.sidebarOpen);

    const badge = document.getElementById("playerWtBadge");
    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle("hidden", !active);
    }
    const peerCountEl = document.getElementById("wtPeerCount");
    if (peerCountEl) peerCountEl.textContent = String(count);

    const codeEl = document.getElementById("wtSyncRoomCode");
    if (codeEl) codeEl.textContent = wt.roomCode || "—";

    const roleEl = document.getElementById("wtSyncRoleBadge");
    if (roleEl) {
      roleEl.textContent = wt.isHost ? "HOST" : "PEER";
      roleEl.classList.toggle("host", wt.isHost);
    }

    const statePill = document.getElementById("wtSyncStatePill");
    if (statePill) {
      statePill.textContent = wt.syncState.playing ? "SYNCED PLAYING" : "PAUSED";
      statePill.classList.toggle("playing", wt.syncState.playing);
    }

    const playBtn = document.getElementById("wtPlayPauseBtn");
    if (playBtn) {
      playBtn.innerHTML = wt.syncState.playing
        ? `<i data-lucide="pause"></i><span>Pause</span>`
        : `<i data-lucide="play" class="iconFill"></i><span>Sync Play</span>`;
      if (typeof refreshIcons === "function") refreshIcons(playBtn);
    }

    const clockEl = document.getElementById("wtSyncClock");
    if (clockEl) clockEl.textContent = formatClock(currentSyncPosition());
  }

  function startClockLoop() {
    clearInterval(wt.clockTimer);
    clearInterval(wt.heartbeatTimer);

    wt.clockTimer = setInterval(() => {
      if (!isRoomActive()) return;
      const clockEl = document.getElementById("wtSyncClock");
      if (clockEl) clockEl.textContent = formatClock(currentSyncPosition());
    }, 500);

    wt.heartbeatTimer = setInterval(() => {
      if (!isRoomActive() || !wt.isHost) return;
      broadcastToAll({
        type: "sync-heartbeat",
        syncState: {
          ...wt.syncState,
          positionSec: currentSyncPosition(),
          updatedAt: Date.now()
        },
        peers: getPeerRoster()
      });
    }, 2500);
  }

  function getPeerRoster() {
    const list = [{ peerId: wt.peer?.id || "host", username: wt.username, isHost: wt.isHost }];
    wt.connections.forEach((entry, pid) => {
      if (pid !== wt.peer?.id) {
        list.push({ peerId: pid, username: entry.username || "Guest", isHost: Boolean(entry.isHost) });
      }
    });
    return list;
  }

  async function applyRemoteMedia(media) {
    if (!media || !media.tmdbId) return;
    wt.applyingRemoteMedia = true;
    try {
      const item = {
        id: Number(media.tmdbId),
        tmdb_id: Number(media.tmdbId),
        title: media.type === "movie" ? media.title : undefined,
        name: media.type === "tv" ? media.title : undefined,
        poster_path: media.poster_path || "",
        media_type: media.type
      };
      if (media.type === "tv" && typeof playTV === "function") {
        await playTV(item, media.season || 1, media.episode || 1);
      } else if (typeof playMovie === "function") {
        await playMovie(item);
      }
      if (media.server && typeof switchPlayerServer === "function") {
        const sel = document.getElementById("playerServerSelect");
        if (sel) sel.value = media.server;
        switchPlayerServer(media.server, true);
      }
      wt.sidebarOpen = true;
      updateBadgesAndBars();
    } finally {
      setTimeout(() => { wt.applyingRemoteMedia = false; }, 400);
    }
  }

  function spawnFloatingReaction(emoji) {
    const layer = document.getElementById("wtReactionLayer");
    if (!layer) return;
    const el = document.createElement("div");
    el.className = "wtFloatingReaction";
    el.textContent = emoji;
    el.style.left = (15 + Math.random() * 70) + "%";
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  function handleIncomingPacket(data, fromPeerId) {
    if (!data || !data.type) return;

    if (data.type === "hello") {
      if (wt.isHost) {
        wt.connections.set(fromPeerId, {
          conn: wt.connections.get(fromPeerId)?.conn,
          username: data.username || "Guest",
          isHost: false,
          joinedAt: Date.now()
        });
        addSystemMessage(`${data.username || "Guest"} joined the watch party`);
        const roster = getPeerRoster();
        const conn = wt.connections.get(fromPeerId)?.conn;
        if (conn && conn.open) {
          conn.send({
            type: "welcome",
            roomCode: wt.roomCode,
            syncState: {
              ...wt.syncState,
              positionSec: currentSyncPosition(),
              updatedAt: Date.now()
            },
            peers: roster,
            history: wt.messages.slice(-30)
          });
        }
        broadcastToAll({ type: "peers", peers: roster }, fromPeerId);
        renderPartyPanels();
      }
      return;
    }

    if (data.type === "welcome") {
      wt.syncState = data.syncState || wt.syncState;
      wt.connections.clear();
      (data.peers || []).forEach((p) => {
        wt.connections.set(p.peerId, { username: p.username, isHost: p.isHost });
      });
      if (Array.isArray(data.history)) {
        wt.messages = data.history;
      }
      addSystemMessage(`Connected to room ${wt.roomCode}`);
      if (wt.syncState.media) {
        applyRemoteMedia(wt.syncState.media);
      }
      updateBadgesAndBars();
      renderPartyPanels();
      return;
    }

    if (data.type === "peers") {
      wt.connections.clear();
      (data.peers || []).forEach((p) => {
        wt.connections.set(p.peerId, { username: p.username, isHost: p.isHost });
      });
      updateBadgesAndBars();
      renderPartyPanels();
      return;
    }

    if (data.type === "chat") {
      if (wt.isHost) broadcastToAll(data, fromPeerId);
      addChatMessage(data.message);
      return;
    }

    if (data.type === "reaction") {
      if (wt.isHost) broadcastToAll(data, fromPeerId);
      spawnFloatingReaction(data.emoji);
      return;
    }

    if (data.type === "sync-action" || data.type === "sync-heartbeat") {
      if (wt.isHost && data.type === "sync-action") {
        wt.syncState = data.syncState;
        broadcastToAll(data, fromPeerId);
      } else if (!wt.isHost) {
        const prevMedia = wt.syncState.media;
        wt.syncState = data.syncState || wt.syncState;
        if (data.peers) {
          wt.connections.clear();
          data.peers.forEach((p) => wt.connections.set(p.peerId, { username: p.username, isHost: p.isHost }));
        }
        const nextMedia = wt.syncState.media;
        const mediaChanged = nextMedia && (!prevMedia ||
          prevMedia.tmdbId !== nextMedia.tmdbId ||
          prevMedia.type !== nextMedia.type ||
          prevMedia.season !== nextMedia.season ||
          prevMedia.episode !== nextMedia.episode ||
          prevMedia.server !== nextMedia.server);

        if (mediaChanged) {
          applyRemoteMedia(nextMedia);
          if (typeof toast === "function") toast(`Host synced: ${nextMedia.title}`);
        }
      }
      if (data.systemNote) addSystemMessage(data.systemNote);
      updateBadgesAndBars();
    }
  }

  function cleanupPeer() {
    clearInterval(wt.heartbeatTimer);
    clearInterval(wt.clockTimer);
    wt.connections.forEach((entry) => { try { entry.conn?.close(); } catch {} });
    wt.connections.clear();
    if (wt.hostConn) { try { wt.hostConn.close(); } catch {} wt.hostConn = null; }
    if (wt.peer) { try { wt.peer.destroy(); } catch {} wt.peer = null; }
    wt.roomCode = "";
    wt.isHost = false;
    wt.messages = [];
    updateBadgesAndBars();
  }

  window.wtCreateRoom = function (customMedia = null) {
    if (typeof Peer === "undefined") {
      return typeof toast === "function" && toast("PeerJS library is still loading...");
    }
    const nameInput = document.getElementById("wtDisplayNameInput");
    wt.username = (nameInput?.value || getDefaultName()).trim().slice(0, 20);
    cleanupPeer();

    const code = genRoomCode();
    wt.roomCode = code;
    wt.isHost = true;

    const ctx = customMedia || (typeof window.getActiveMediaContext === "function" ? window.getActiveMediaContext() : null);
    wt.syncState = {
      playing: false,
      positionSec: 0,
      updatedAt: Date.now(),
      media: ctx ? { ...ctx, server: document.getElementById("playerServerSelect")?.value || "codespecters" } : null
    };

    const peer = new Peer(PEER_PREFIX + code, { debug: 0 });
    wt.peer = peer;

    peer.on("open", () => {
      addSystemMessage(`Room ${code} created. Share the code or link!`);
      startClockLoop();
      updateBadgesAndBars();
      renderWatchTogetherModal();
      renderPartyPanels();
      if (typeof toast === "function") toast(`Watch Party ${code} is live!`);
    });

    peer.on("connection", (conn) => {
      wt.connections.set(conn.peer, { conn, username: "Joining...", isHost: false });
      conn.on("data", (data) => handleIncomingPacket(data, conn.peer));
      conn.on("close", () => {
        const entry = wt.connections.get(conn.peer);
        wt.connections.delete(conn.peer);
        if (entry?.username) addSystemMessage(`${entry.username} left the party`);
        broadcastToAll({ type: "peers", peers: getPeerRoster() });
        updateBadgesAndBars();
        renderPartyPanels();
      });
    });

    peer.on("error", (err) => {
      console.warn("PeerJS host error:", err);
      if (typeof toast === "function") toast("P2P connection issue: " + (err.type || "retrying"));
    });
  };

  window.wtJoinRoom = function (codeInput) {
    if (typeof Peer === "undefined") {
      return typeof toast === "function" && toast("PeerJS library is still loading...");
    }
    const rawCode = (codeInput || document.getElementById("wtJoinCodeInput")?.value || "").trim().toUpperCase();
    if (!rawCode) return typeof toast === "function" && toast("Enter a Room Code (e.g. LS-7K9P)");
    const code = rawCode.startsWith("LS-") ? rawCode : "LS-" + rawCode;

    const nameInput = document.getElementById("wtDisplayNameInput");
    wt.username = (nameInput?.value || getDefaultName()).trim().slice(0, 20);
    cleanupPeer();

    wt.roomCode = code;
    wt.isHost = false;

    const peer = new Peer({ debug: 0 });
    wt.peer = peer;

    peer.on("open", () => {
      const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
      wt.hostConn = conn;
      conn.on("open", () => {
        conn.send({ type: "hello", username: wt.username });
        startClockLoop();
        updateBadgesAndBars();
        renderWatchTogetherModal();
        renderPartyPanels();
        if (typeof toast === "function") toast(`Joined Watch Party ${code}`);
      });
      conn.on("data", (data) => handleIncomingPacket(data, conn.peer));
      conn.on("close", () => {
        addSystemMessage("Host ended the watch party");
        if (typeof toast === "function") toast("Host disconnected");
        cleanupPeer();
        renderWatchTogetherModal();
      });
      conn.on("error", () => {
        if (typeof toast === "function") toast("Could not connect to room " + code);
      });
    });

    peer.on("error", (err) => {
      if (err.type === "peer-unavailable") {
        if (typeof toast === "function") toast(`Room ${code} not found or offline`);
        cleanupPeer();
        renderWatchTogetherModal();
      }
    });
  };

  window.wtLeaveRoom = function () {
    cleanupPeer();
    renderWatchTogetherModal();
    renderPartyPanels();
    if (typeof toast === "function") toast("Left Watch Party");
  };

  window.wtTogglePlayPause = function () {
    if (!isRoomActive()) return;
    const pos = currentSyncPosition();
    const nextPlaying = !wt.syncState.playing;
    wt.syncState = {
      ...wt.syncState,
      playing: nextPlaying,
      positionSec: pos,
      updatedAt: Date.now()
    };
    const note = `${wt.username} ${nextPlaying ? "resumed" : "paused"} at ${formatClock(pos)}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtSyncSeek = function (deltaSec) {
    if (!isRoomActive()) return;
    const pos = Math.max(0, currentSyncPosition() + deltaSec);
    wt.syncState = {
      ...wt.syncState,
      positionSec: pos,
      updatedAt: Date.now()
    };
    const note = `${wt.username} jumped ${deltaSec > 0 ? "+" : ""}${deltaSec}s to ${formatClock(pos)}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtForceSyncNow = function () {
    if (!isRoomActive()) return;
    const pos = currentSyncPosition();
    wt.syncState = {
      ...wt.syncState,
      positionSec: pos,
      updatedAt: Date.now()
    };
    broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: `${wt.username} synced playback (${formatClock(pos)})` });
    if (typeof toast === "function") toast("Synced all peers to " + formatClock(pos));
    updateBadgesAndBars();
  };

  window.wtOnLocalMediaChange = function (ctx) {
    if (!isRoomActive() || !wt.isHost || wt.applyingRemoteMedia || !ctx) return;
    wt.syncState = {
      playing: true,
      positionSec: 0,
      updatedAt: Date.now(),
      media: {
        ...ctx,
        server: ctx.server || document.getElementById("playerServerSelect")?.value || "codespecters"
      }
    };
    const epStr = ctx.type === "tv" ? ` S${ctx.season || 1} E${ctx.episode || 1}` : "";
    const note = `Host started ${ctx.title || "a title"}${epStr}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtSendChat = function (inputId = "wtChatInput") {
    const input = document.getElementById(inputId);
    if (!input) return;
    const text = input.value.trim();
    if (!text || !isRoomActive()) return;
    input.value = "";
    const msg = {
      id: "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      sender: wt.username,
      isHost: wt.isHost,
      text,
      time: Date.now()
    };
    addChatMessage(msg);
    broadcastToAll({ type: "chat", message: msg });
  };

  window.wtSendReaction = function (emoji) {
    if (!isRoomActive()) return;
    spawnFloatingReaction(emoji);
    broadcastToAll({ type: "reaction", emoji });
  };

  window.switchWtSideTab = function (tab) {
    wt.sideTab = tab;
    document.querySelectorAll(".wtSideTab").forEach((b) => {
      b.classList.toggle("active", b.dataset.wtTab === tab);
    });
    renderPartyPanels();
  };

  window.togglePlayerWatchParty = function (force) {
    if (!isRoomActive()) {
      openWatchTogetherModal();
      return;
    }
    wt.sidebarOpen = typeof force === "boolean" ? force : !wt.sidebarOpen;
    updateBadgesAndBars();
    renderPartyPanels();
  };

  function buildChatAndPeersHTML(inputId) {
    if (wt.sideTab === "peers") {
      const roster = getPeerRoster();
      return `
        <div class="wtPeersList">
          ${roster.map((p) => `
            <div class="wtPeerRow">
              <div class="wtPeerAvatar">${safe((p.username || "G").slice(0, 2).toUpperCase())}</div>
              <div class="wtPeerInfo">
                <strong>${safe(p.username)} ${p.peerId === wt.peer?.id ? "(You)" : ""}</strong>
                <span>${p.isHost ? "Room Host · Authoritative Sync" : "Connected via WebRTC"}</span>
              </div>
              ${p.isHost ? `<span class="wtHostCrown"><i data-lucide="crown"></i></span>` : `<span class="onlineDot"></span>`}
            </div>
          `).join("")}
        </div>
        <div class="wtSideFooterActions">
          <button class="secondary" onclick="navigator.clipboard?.writeText('${getInviteUrl()}');toast('Invite link copied')"><i data-lucide="link"></i><span>Copy Invite Link</span></button>
          <button class="danger" onclick="wtLeaveRoom()"><i data-lucide="log-out"></i><span>Leave Room</span></button>
        </div>
      `;
    }

    const msgsHtml = wt.messages.length
      ? wt.messages.map((m) => {
          if (m.system) {
            return `<div class="wtSysMsg">${safe(m.text)}</div>`;
          }
          const t = new Date(m.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          return `
            <div class="wtChatMsg ${m.sender === wt.username ? "own" : ""}">
              <div class="wtChatMeta">
                <strong>${safe(m.sender)}</strong>
                ${m.isHost ? `<span class="wtMiniHost">HOST</span>` : ""}
                <span>${t}</span>
              </div>
              <div class="wtChatBubble">${safe(m.text)}</div>
            </div>
          `;
        }).join("")
      : `<div class="wtChatEmpty"><i data-lucide="message-circle"></i><span>Say hello to your watch party!</span></div>`;

    return `
      <div class="wtChatMessages" id="wtChatMessages_${inputId}">${msgsHtml}</div>
      <div class="wtReactionBar">
        ${WT_REACTIONS.map((r) => `<button class="wtReactBtn" onclick="wtSendReaction('${r}')">${r}</button>`).join("")}
      </div>
      <form class="wtChatForm" onsubmit="event.preventDefault();wtSendChat('${inputId}')">
        <input id="${inputId}" placeholder="Message the room..." maxlength="260" autocomplete="off">
        <button type="submit" class="primary" aria-label="Send"><i data-lucide="send"></i></button>
      </form>
    `;
  }

  function renderPartyPanels() {
    const sideBody = document.getElementById("wtSideBody");
    if (sideBody && isRoomActive()) {
      sideBody.innerHTML = buildChatAndPeersHTML("wtPlayerChatInput");
      const scroller = document.getElementById("wtChatMessages_wtPlayerChatInput");
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      if (typeof refreshIcons === "function") refreshIcons(sideBody);
    }

    const modalChat = document.getElementById("wtModalLiveContainer");
    if (modalChat && isRoomActive()) {
      modalChat.innerHTML = buildChatAndPeersHTML("wtModalChatInput");
      const scroller = document.getElementById("wtChatMessages_wtModalChatInput");
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      if (typeof refreshIcons === "function") refreshIcons(modalChat);
    }
  }

  function renderWatchTogetherModal() {
    const body = document.getElementById("watchTogetherBody");
    if (!body) return;

    if (isRoomActive()) {
      const mediaTitle = wt.syncState.media?.title || "No title loaded yet";
      body.innerHTML = `
        <div class="wtActiveBanner">
          <div class="wtBannerTop">
            <div>
              <div class="wtLabel">ACTIVE P2P ROOM</div>
              <div class="watchRoomCode">${safe(wt.roomCode)}</div>
            </div>
            <div class="wtBannerBtns">
              <button class="secondary" onclick="navigator.clipboard?.writeText('${safe(wt.roomCode)}');toast('Room code copied')"><i data-lucide="copy"></i><span>Copy Code</span></button>
              <button class="primary" onclick="navigator.clipboard?.writeText('${safe(getInviteUrl())}');toast('Invite link copied')"><i data-lucide="share-2"></i><span>Share Link</span></button>
            </div>
          </div>
          <div class="wtNowPlayingRow">
            <i data-lucide="film"></i>
            <span>Now Synced: <strong>${safe(mediaTitle)}</strong></span>
            ${wt.syncState.media ? `<button class="wtMiniBtn primary" onclick="closeWatchTogether();document.getElementById('player')?.classList.add('active')"><i data-lucide="play" class="iconFill"></i><span>Open Player</span></button>` : ""}
          </div>
        </div>
        <div class="wtModalTabs">
          <button class="wtSideTab ${wt.sideTab === "chat" ? "active" : ""}" data-wt-tab="chat" onclick="switchWtSideTab('chat')"><i data-lucide="message-square"></i><span>Chat Room</span></button>
          <button class="wtSideTab ${wt.sideTab === "peers" ? "active" : ""}" data-wt-tab="peers" onclick="switchWtSideTab('peers')"><i data-lucide="users"></i><span>Participants (${wt.isHost ? wt.connections.size + 1 : Math.max(1, wt.connections.size)})</span></button>
        </div>
        <div id="wtModalLiveContainer" class="wtModalLiveContainer"></div>
      `;
      renderPartyPanels();
    } else {
      body.innerHTML = `
        <div class="wtLobby">
          <div class="wtField">
            <label>Your Display Name</label>
            <input id="wtDisplayNameInput" maxlength="20" value="${safe(getDefaultName())}" placeholder="Enter your name...">
          </div>
          <div class="wtLobbyGrid">
            <div class="wtLobbyCard">
              <div class="wtLobbyIcon"><i data-lucide="radio"></i></div>
              <h3>Host a Watch Party</h3>
              <p>Create an instant peer-to-peer room with live playback sync &amp; chat. Zero server required.</p>
              <button class="primary" onclick="wtCreateRoom()"><i data-lucide="plus-circle"></i><span>Create P2P Room</span></button>
            </div>
            <div class="wtLobbyCard">
              <div class="wtLobbyIcon"><i data-lucide="log-in"></i></div>
              <h3>Join a Room</h3>
              <p>Enter a friend's room code (e.g. LS-7K9P) to sync streams and chat together.</p>
              <div class="wtJoinRow">
                <input id="wtJoinCodeInput" maxlength="10" placeholder="LS-XXXX" style="text-transform:uppercase">
                <button class="primary" onclick="wtJoinRoom()"><span>Join</span></button>
              </div>
            </div>
          </div>
        </div>
      `;
    }
    if (typeof refreshIcons === "function") refreshIcons(body);
  }

  window.openWatchTogetherModal = function () {
    renderWatchTogetherModal();
    document.getElementById("watchTogetherOverlay")?.classList.add("active");
  };

  window.openWatchTogether = function () {
    window.openWatchTogetherModal();
  };

  window.openWatchTogetherWithItem = async function (item) {
    if (!item) return window.openWatchTogetherModal();
    const isTv = item.media_type === "tv" || Boolean(item.name);
    const tmdbId = typeof playbackTmdbId === "function" ? await playbackTmdbId(item) : Number(item.id);
    const ctx = {
      type: isTv ? "tv" : "movie",
      tmdbId,
      title: item.title || item.name || "Featured",
      poster_path: item.poster_path || "",
      season: 1,
      episode: 1
    };
    if (!isRoomActive()) {
      window.wtCreateRoom(ctx);
    } else if (wt.isHost) {
      window.wtOnLocalMediaChange(ctx);
    }
    if (isTv && typeof playTV === "function") await playTV(item, 1, 1);
    else if (typeof playMovie === "function") await playMovie(item);
    wt.sidebarOpen = true;
    updateBadgesAndBars();
    renderPartyPanels();
  };

  window.startWatchPartyFromDetails = function () {
    if (typeof state !== "undefined" && state.details) {
      window.openWatchTogetherWithItem(state.details);
    } else {
      window.openWatchTogetherModal();
    }
  };

  window.closeWatchTogether = function () {
    document.getElementById("watchTogetherOverlay")?.classList.remove("active");
  };

  // Hook into playMovie & playTV so Host media switches sync to peers automatically
  function hookPlaybackForSync() {
    const origPlayMovie = window.playMovie;
    if (typeof origPlayMovie === "function") {
      window.playMovie = async function (item) {
        const res = await origPlayMovie.apply(this, arguments);
        if (isRoomActive() && wt.isHost && !wt.applyingRemoteMedia && item) {
          const tmdbId = typeof playbackTmdbId === "function" ? await playbackTmdbId(item) : Number(item.id);
          window.wtOnLocalMediaChange({
            type: "movie",
            tmdbId,
            title: item.title || item.name,
            poster_path: item.poster_path || ""
          });
        }
        return res;
      };
    }

    const origPlayTV = window.playTV;
    if (typeof origPlayTV === "function") {
      window.playTV = async function (item, season = 1, episode = 1) {
        const res = await origPlayTV.apply(this, arguments);
        if (isRoomActive() && wt.isHost && !wt.applyingRemoteMedia && item) {
          const tmdbId = typeof playbackTmdbId === "function" ? await playbackTmdbId(item) : Number(item.id);
          window.wtOnLocalMediaChange({
            type: "tv",
            tmdbId,
            season,
            episode,
            title: item.name || item.title,
            poster_path: item.poster_path || ""
          });
        }
        return res;
      };
    }
  }

  function checkUrlRoomParam() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("room");
    if (room && room.trim()) {
      setTimeout(() => {
        window.openWatchTogetherModal();
        const inp = document.getElementById("wtJoinCodeInput");
        if (inp) inp.value = room.trim().toUpperCase();
      }, 600);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      hookPlaybackForSync();
      checkUrlRoomParam();
    });
  } else {
    hookPlaybackForSync();
    checkUrlRoomParam();
  }
})();
