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
    pendingRequests: [], // [{ peerId, username }]
    sideTab: "chat", // "chat" | "browse" | "peers"
    sidebarOpen: true,
    heartbeatTimer: null,
    clockTimer: null,
    lobbyError: "",
    miniQuery: "",
    miniMode: "tmdb", // "tmdb" | "anime"
    miniResults: [],
    miniLoading: false,
    syncState: {
      playing: false,
      positionSec: 0,
      updatedAt: Date.now(),
      media: null, // { kind: "tmdb"|"anime", type, tmdbId, title, poster_path, season, episode, server, animeUrl }
      hostPeerId: ""
    },
    applyingRemoteMedia: false
  };

  window.wtIsRoomActive = function () {
    return Boolean(wt.roomCode && wt.peer && !wt.peer.destroyed);
  };

  function isRoomActive() {
    return window.wtIsRoomActive();
  }

  function getDefaultName() {
    try {
      if (typeof currentProfile === "function") {
        const p = currentProfile();
        if (p && p.name) return p.name;
      }
    } catch {}
    return "Viewer-" + Math.random().toString(36).slice(2, 5).toUpperCase();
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

  function sendToPeer(peerId, payload) {
    const entry = wt.connections.get(peerId);
    if (entry && entry.conn && entry.conn.open) {
      try { entry.conn.send(payload); } catch {}
    }
  }

  function addChatMessage(msg) {
    wt.messages.push(msg);
    if (wt.messages.length > 150) wt.messages.shift();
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

  function getPeerRoster() {
    const myId = wt.peer?.id || "self";
    const list = [{ peerId: myId, username: wt.username, isHost: wt.isHost }];
    wt.connections.forEach((entry, pid) => {
      if (pid !== myId) {
        list.push({ peerId: pid, username: entry.username || "Guest", isHost: Boolean(entry.isHost) });
      }
    });
    return list;
  }

  function isNameTaken(candidateName, excludePeerId = null) {
    const norm = String(candidateName || "").trim().toLowerCase();
    if (!norm) return true;
    if (wt.username.trim().toLowerCase() === norm && excludePeerId !== wt.peer?.id) return true;
    for (const [pid, entry] of wt.connections.entries()) {
      if (pid !== excludePeerId && String(entry.username || "").trim().toLowerCase() === norm) {
        return true;
      }
    }
    return false;
  }

  function tryPostMessageEmbedControl(playing, pos) {
    const frame = document.getElementById("playerFrame");
    if (!frame || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: playing ? "playVideo" : "pauseVideo" }), "*");
      frame.contentWindow.postMessage({ type: playing ? "play" : "pause", currentTime: pos }, "*");
    } catch {}
  }

  function updateBadgesAndBars() {
    const active = isRoomActive();
    const roster = active ? getPeerRoster() : [];
    const count = Math.max(1, roster.length);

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

  async function applyRemoteMedia(media) {
    if (!media) return;
    wt.applyingRemoteMedia = true;
    try {
      if (media.kind === "anime" && media.animeUrl) {
        if (typeof openPlayer === "function") {
          openPlayer(media.animeUrl, media.title || "Anime Stream");
        }
      } else if (media.tmdbId) {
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
      }
      wt.sidebarOpen = true;
      updateBadgesAndBars();
    } finally {
      setTimeout(() => { wt.applyingRemoteMedia = false; }, 450);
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
        const reqName = String(data.username || "Guest").trim().slice(0, 20);
        if (isNameTaken(reqName, fromPeerId)) {
          sendToPeer(fromPeerId, {
            type: "name-taken",
            reason: `Display name "${reqName}" is already taken in this room. Please choose another name.`
          });
          setTimeout(() => {
            const entry = wt.connections.get(fromPeerId);
            try { entry?.conn?.close(); } catch {}
            wt.connections.delete(fromPeerId);
          }, 150);
          return;
        }
        wt.connections.set(fromPeerId, {
          conn: wt.connections.get(fromPeerId)?.conn,
          username: reqName,
          isHost: false,
          joinedAt: Date.now()
        });
        addSystemMessage(`${reqName} joined the watch party`);
        const roster = getPeerRoster();
        sendToPeer(fromPeerId, {
          type: "welcome",
          roomCode: wt.roomCode,
          syncState: {
            ...wt.syncState,
            positionSec: currentSyncPosition(),
            updatedAt: Date.now()
          },
          peers: roster,
          history: wt.messages.slice(-40)
        });
        broadcastToAll({ type: "peers", peers: roster }, fromPeerId);
        renderPartyPanels();
        renderWatchTogetherModalIfOpen();
      }
      return;
    }

    if (data.type === "name-taken") {
      wt.lobbyError = data.reason || "Display name already taken in this room.";
      if (typeof toast === "function") toast(wt.lobbyError);
      cleanupPeer(true);
      window.openWatchTogetherModal();
      return;
    }

    if (data.type === "welcome") {
      wt.lobbyError = "";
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
      renderWatchTogetherModalIfOpen();
      return;
    }

    if (data.type === "peers") {
      wt.connections.clear();
      (data.peers || []).forEach((p) => {
        if (p.peerId === wt.peer?.id) {
          wt.isHost = Boolean(p.isHost);
        } else {
          wt.connections.set(p.peerId, { username: p.username, isHost: p.isHost });
        }
      });
      updateBadgesAndBars();
      renderPartyPanels();
      renderWatchTogetherModalIfOpen();
      return;
    }

    if (data.type === "host-request") {
      if (wt.isHost) {
        const reqUser = data.username || "A viewer";
        if (!wt.pendingRequests.some((r) => r.peerId === fromPeerId)) {
          wt.pendingRequests.push({ peerId: fromPeerId, username: reqUser });
        }
        addSystemMessage(`${reqUser} requested Host ownership`);
        if (typeof toast === "function") toast(`${reqUser} requested Host ownership — check Party panel`);
        renderPartyPanels();
        renderWatchTogetherModalIfOpen();
      }
      return;
    }

    if (data.type === "host-request-declined") {
      if (typeof toast === "function") toast("Host declined the ownership transfer request");
      addSystemMessage("Host declined your ownership request");
      return;
    }

    if (data.type === "host-transfer") {
      const newHostId = data.newHostPeerId;
      const newHostName = data.newHostName || "New Host";
      wt.isHost = wt.peer?.id === newHostId;
      wt.pendingRequests = [];
      wt.connections.forEach((entry, pid) => {
        entry.isHost = pid === newHostId;
      });
      addSystemMessage(`👑 ${newHostName} is now the Room Host`);
      if (typeof toast === "function") {
        toast(wt.isHost ? "You are now the Room Host!" : `${newHostName} is now the Host`);
      }
      updateBadgesAndBars();
      renderPartyPanels();
      renderWatchTogetherModalIfOpen();
      return;
    }

    if (data.type === "suggest-media") {
      if (wt.isHost) broadcastToAll(data, fromPeerId);
      addChatMessage({
        id: "sug_" + Date.now(),
        suggestion: data.media,
        sender: data.sender || "Peer",
        time: Date.now()
      });
      if (wt.isHost && typeof toast === "function") {
        toast(`${data.sender} suggested: ${data.media?.title}`);
      }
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
      const prevPlaying = wt.syncState.playing;
      const prevMedia = wt.syncState.media;

      if (wt.isHost && data.type === "sync-action") {
        wt.syncState = data.syncState;
        broadcastToAll(data, fromPeerId);
      } else if (!wt.isHost) {
        wt.syncState = data.syncState || wt.syncState;
        if (data.peers) {
          wt.connections.clear();
          data.peers.forEach((p) => {
            if (p.peerId === wt.peer?.id) wt.isHost = Boolean(p.isHost);
            else wt.connections.set(p.peerId, { username: p.username, isHost: p.isHost });
          });
        }
        const nextMedia = wt.syncState.media;
        const mediaChanged = nextMedia && (!prevMedia ||
          prevMedia.kind !== nextMedia.kind ||
          prevMedia.tmdbId !== nextMedia.tmdbId ||
          prevMedia.type !== nextMedia.type ||
          prevMedia.season !== nextMedia.season ||
          prevMedia.episode !== nextMedia.episode ||
          prevMedia.server !== nextMedia.server ||
          prevMedia.animeUrl !== nextMedia.animeUrl);

        if (mediaChanged) {
          applyRemoteMedia(nextMedia);
          if (typeof toast === "function") toast(`Host started: ${nextMedia.title}`);
        } else {
          if (data.forceSeek && typeof window.seekActivePlayerTo === "function") {
            window.seekActivePlayerTo(wt.syncState.positionSec);
            if (typeof toast === "function") toast(`Synced to ${formatClock(wt.syncState.positionSec)}`);
          } else if (prevPlaying !== wt.syncState.playing) {
            tryPostMessageEmbedControl(wt.syncState.playing, wt.syncState.positionSec);
          }
        }
      }
      if (data.systemNote) addSystemMessage(data.systemNote);
      updateBadgesAndBars();
    }
  }

  function cleanupPeer(keepError = false) {
    clearInterval(wt.heartbeatTimer);
    clearInterval(wt.clockTimer);
    wt.connections.forEach((entry) => { try { entry.conn?.close(); } catch {} });
    wt.connections.clear();
    if (wt.hostConn) { try { wt.hostConn.close(); } catch {} wt.hostConn = null; }
    if (wt.peer) { try { wt.peer.destroy(); } catch {} wt.peer = null; }
    wt.roomCode = "";
    wt.isHost = false;
    wt.messages = [];
    wt.pendingRequests = [];
    if (!keepError) wt.lobbyError = "";
    updateBadgesAndBars();
  }

  function renderWatchTogetherModalIfOpen() {
    if (document.getElementById("watchTogetherOverlay")?.classList.contains("active")) {
      renderWatchTogetherModal();
    }
  }

  window.wtCreateRoom = function (customMedia = null) {
    if (typeof Peer === "undefined") {
      return typeof toast === "function" && toast("PeerJS library is still loading...");
    }
    const nameInput = document.getElementById("wtDisplayNameInput");
    const chosenName = (nameInput?.value || getDefaultName()).trim().slice(0, 20);
    if (!chosenName) return typeof toast === "function" && toast("Enter a display name first");

    cleanupPeer();
    wt.username = chosenName;

    const code = genRoomCode();
    wt.roomCode = code;
    wt.isHost = true;

    const ctx = customMedia || (typeof window.getActiveMediaContext === "function" ? window.getActiveMediaContext() : null);
    wt.syncState = {
      playing: Boolean(ctx),
      positionSec: 0,
      updatedAt: Date.now(),
      hostPeerId: PEER_PREFIX + code,
      media: ctx ? { kind: "tmdb", ...ctx, server: document.getElementById("playerServerSelect")?.value || "codespecters" } : null
    };

    const peer = new Peer(PEER_PREFIX + code, { debug: 0 });
    wt.peer = peer;

    peer.on("open", () => {
      addSystemMessage(`Room ${code} created. You are Host (${wt.username}).`);
      startClockLoop();
      updateBadgesAndBars();
      renderWatchTogetherModalIfOpen();
      renderPartyPanels();
      if (typeof toast === "function") toast(`Watch Party ${code} is live!`);
    });

    peer.on("connection", (conn) => {
      wt.connections.set(conn.peer, { conn, username: "Joining...", isHost: false });
      conn.on("data", (data) => handleIncomingPacket(data, conn.peer));
      conn.on("close", () => {
        const entry = wt.connections.get(conn.peer);
        wt.connections.delete(conn.peer);
        wt.pendingRequests = wt.pendingRequests.filter((r) => r.peerId !== conn.peer);
        if (entry?.username && entry.username !== "Joining...") {
          addSystemMessage(`${entry.username} left the party`);
        }
        broadcastToAll({ type: "peers", peers: getPeerRoster() });
        updateBadgesAndBars();
        renderPartyPanels();
        renderWatchTogetherModalIfOpen();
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
    const chosenName = (nameInput?.value || getDefaultName()).trim().slice(0, 20);
    if (!chosenName) return typeof toast === "function" && toast("Enter a unique display name");

    cleanupPeer();
    wt.username = chosenName;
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
        renderWatchTogetherModalIfOpen();
        renderPartyPanels();
      });
      conn.on("data", (data) => handleIncomingPacket(data, conn.peer));
      conn.on("close", () => {
        if (!wt.lobbyError) {
          addSystemMessage("Host disconnected");
          if (typeof toast === "function") toast("Disconnected from Watch Party");
          cleanupPeer();
          renderWatchTogetherModalIfOpen();
        }
      });
      conn.on("error", () => {
        if (typeof toast === "function") toast("Could not connect to room " + code);
      });
    });

    peer.on("error", (err) => {
      if (err.type === "peer-unavailable") {
        wt.lobbyError = `Room ${code} was not found or is offline.`;
        if (typeof toast === "function") toast(wt.lobbyError);
        cleanupPeer(true);
        renderWatchTogetherModalIfOpen();
      }
    });
  };

  window.wtLeaveRoom = function () {
    cleanupPeer();
    renderWatchTogetherModalIfOpen();
    renderPartyPanels();
    if (typeof toast === "function") toast("Left Watch Party");
  };

  window.wtTransferHost = function (targetPeerId) {
    if (!isRoomActive() || !wt.isHost) return;
    const target = wt.connections.get(targetPeerId);
    if (!target) return;
    const newHostName = target.username || "Viewer";
    wt.isHost = false;
    wt.pendingRequests = [];
    wt.connections.forEach((entry, pid) => {
      entry.isHost = pid === targetPeerId;
    });
    broadcastToAll({ type: "host-transfer", newHostPeerId: targetPeerId, newHostName });
    addSystemMessage(`👑 You transferred Host ownership to ${newHostName}`);
    updateBadgesAndBars();
    renderPartyPanels();
    renderWatchTogetherModalIfOpen();
  };

  window.wtRequestHost = function () {
    if (!isRoomActive() || wt.isHost) return;
    broadcastToAll({ type: "host-request", username: wt.username });
    addSystemMessage("Requested Host ownership...");
    if (typeof toast === "function") toast("Ownership request sent to Host");
  };

  window.wtRespondHostRequest = function (peerId, accept) {
    wt.pendingRequests = wt.pendingRequests.filter((r) => r.peerId !== peerId);
    if (accept) {
      window.wtTransferHost(peerId);
    } else {
      sendToPeer(peerId, { type: "host-request-declined" });
      renderPartyPanels();
      renderWatchTogetherModalIfOpen();
    }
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
    tryPostMessageEmbedControl(nextPlaying, pos);
    const note = `${wt.username} ${nextPlaying ? "started playing" : "paused"} at ${formatClock(pos)}`;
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
    if (typeof window.seekActivePlayerTo === "function") window.seekActivePlayerTo(pos);
    const note = `${wt.username} jumped ${deltaSec > 0 ? "+" : ""}${deltaSec}s to ${formatClock(pos)}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", forceSeek: true, syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtJumpToInput = function () {
    if (!isRoomActive()) return;
    const inp = document.getElementById("wtJumpInput");
    const raw = String(inp?.value || "").trim();
    if (!raw) return;
    const parts = raw.split(":").map(Number);
    let sec = 0;
    if (parts.some(isNaN)) return typeof toast === "function" && toast("Use MM:SS or seconds (e.g. 12:30)");
    if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) sec = parts[0] * 60 + parts[1];
    else sec = parts[0];
    sec = Math.max(0, Math.floor(sec));
    if (inp) inp.value = "";
    wt.syncState = { ...wt.syncState, positionSec: sec, updatedAt: Date.now() };
    if (typeof window.seekActivePlayerTo === "function") window.seekActivePlayerTo(sec);
    const note = `${wt.username} jumped to ${formatClock(sec)}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", forceSeek: true, syncState: wt.syncState, systemNote: note });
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
    if (typeof window.seekActivePlayerTo === "function") window.seekActivePlayerTo(pos);
    broadcastToAll({ type: "sync-action", forceSeek: true, syncState: wt.syncState, systemNote: `${wt.username} synced everyone to ${formatClock(pos)}` });
    if (typeof toast === "function") toast("Synced all peers to " + formatClock(pos));
    updateBadgesAndBars();
  };

  window.wtOnHostPlayerEvent = function (evt) {
    if (!isRoomActive() || !wt.isHost || wt.applyingRemoteMedia || !evt) return;
    const ct = Math.max(0, Number(evt.currentTime || 0));
    const expected = currentSyncPosition();
    const drifted = Math.abs(ct - expected) > 3.5;

    if (evt.event === "timeupdate") {
      if (!drifted) {
        wt.syncState.positionSec = ct;
        wt.syncState.updatedAt = Date.now();
        return;
      }
      wt.syncState = { ...wt.syncState, positionSec: ct, updatedAt: Date.now() };
      broadcastToAll({ type: "sync-action", forceSeek: true, syncState: wt.syncState, systemNote: `Host skipped to ${formatClock(ct)}` });
      updateBadgesAndBars();
      return;
    }

    const nextPlaying = evt.event === "play" ? true : evt.event === "pause" ? false : wt.syncState.playing;
    wt.syncState = { ...wt.syncState, playing: nextPlaying, positionSec: ct, updatedAt: Date.now() };
    const isSeek = evt.event === "seeked" || drifted;
    const note = evt.event === "seeked" ? `Host skipped to ${formatClock(ct)}` : undefined;
    broadcastToAll({ type: "sync-action", forceSeek: isSeek, syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtOnLocalMediaChange = function (ctx) {
    if (!isRoomActive() || !wt.isHost || wt.applyingRemoteMedia || !ctx) return;
    wt.syncState = {
      playing: true,
      positionSec: 0,
      updatedAt: Date.now(),
      media: {
        kind: "tmdb",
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

  window.wtOnLocalAnimeChange = function (info) {
    if (!isRoomActive() || !wt.isHost || wt.applyingRemoteMedia || !info || !info.url) return;
    wt.syncState = {
      playing: true,
      positionSec: 0,
      updatedAt: Date.now(),
      media: {
        kind: "anime",
        title: info.title || "Anime Stream",
        animeUrl: info.url
      }
    };
    const note = `Host started ${info.title || "Anime"}`;
    addSystemMessage(note);
    broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
    updateBadgesAndBars();
  };

  window.wtMiniSearch = async function (query) {
    wt.miniQuery = String(query || "").trim();
    wt.miniLoading = true;
    renderPartyPanels();
    try {
      if (wt.miniMode === "anime") {
        const gql = `query ($search:String){Page(page:1,perPage:10){media(type:ANIME,search:$search,sort:TRENDING_DESC,isAdult:false){id title{english romaji} coverImage{large} episodes averageScore format}}}`;
        const json = await fetchAniList(gql, wt.miniQuery ? { search: wt.miniQuery } : {});
        wt.miniResults = (json?.data?.Page?.media || []).map((m) => ({
          kind: "anime",
          id: m.id,
          title: m.title?.english || m.title?.romaji || "Anime",
          poster_path: m.coverImage?.large || "",
          meta: `${m.format || "TV"} • ${m.episodes || "?"} eps`
        }));
      } else {
        const path = wt.miniQuery
          ? `/search/multi?query=${encodeURIComponent(wt.miniQuery)}&language=en-US&page=1&include_adult=false`
          : `/trending/all/day`;
        const data = await api(path);
        wt.miniResults = (data.results || [])
          .filter((x) => x.media_type === "movie" || x.media_type === "tv" || x.title || x.name)
          .slice(0, 10)
          .map((x) => ({
            kind: "tmdb",
            id: x.id,
            type: x.media_type === "tv" || x.name ? "tv" : "movie",
            title: x.title || x.name || "Untitled",
            poster_path: x.poster_path || "",
            meta: `${x.media_type === "tv" || x.name ? "TV" : "Movie"} • ★ ${Number(x.vote_average || 0).toFixed(1)}`
          }));
      }
    } catch (e) {
      wt.miniResults = [];
    } finally {
      wt.miniLoading = false;
      renderPartyPanels();
    }
  };

  window.wtSetMiniMode = function (mode) {
    wt.miniMode = mode;
    window.wtMiniSearch(wt.miniQuery);
  };

  window.wtPickMiniItem = async function (idx) {
    const item = wt.miniResults[idx];
    if (!item) return;

    let mediaPayload;
    if (item.kind === "anime") {
      const lang = document.getElementById("animeLangSelect")?.value || "sub";
      const animeUrl = typeof buildMegaPlayUrl === "function"
        ? buildMegaPlayUrl({ endpoint: "ani", id: item.id, ep: 1, lang })
        : `https://megaplay.buzz/stream/ani/${item.id}/1/${lang}`;
      mediaPayload = { kind: "anime", title: `${item.title} • Episode 1 (${lang.toUpperCase()})`, animeUrl };
    } else {
      mediaPayload = {
        kind: "tmdb",
        type: item.type,
        tmdbId: item.id,
        title: item.title,
        poster_path: item.poster_path,
        season: 1,
        episode: 1,
        server: document.getElementById("playerServerSelect")?.value || "codespecters"
      };
    }

    if (wt.isHost) {
      await applyRemoteMedia(mediaPayload);
      wt.syncState = {
        playing: true,
        positionSec: 0,
        updatedAt: Date.now(),
        media: mediaPayload
      };
      const note = `Host switched to ${mediaPayload.title}`;
      addSystemMessage(note);
      broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
      updateBadgesAndBars();
      window.closeWatchTogether();
    } else {
      broadcastToAll({ type: "suggest-media", sender: wt.username, media: mediaPayload });
      addChatMessage({
        id: "sug_" + Date.now(),
        suggestion: mediaPayload,
        sender: wt.username,
        time: Date.now()
      });
      if (typeof toast === "function") toast("Suggested to Host!");
    }
  };

  window.wtLoadSuggestedMedia = async function (encoded) {
    if (!wt.isHost) return;
    try {
      const mediaPayload = JSON.parse(decodeURIComponent(encoded));
      await applyRemoteMedia(mediaPayload);
      wt.syncState = { playing: true, positionSec: 0, updatedAt: Date.now(), media: mediaPayload };
      const note = `Host accepted suggestion: ${mediaPayload.title}`;
      addSystemMessage(note);
      broadcastToAll({ type: "sync-action", syncState: wt.syncState, systemNote: note });
      updateBadgesAndBars();
      window.closeWatchTogether();
    } catch {}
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
    if (tab === "browse" && !wt.miniResults.length && !wt.miniLoading) {
      window.wtMiniSearch("");
    } else {
      renderPartyPanels();
    }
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

  function buildHostRequestsBanner() {
    if (!wt.isHost || !wt.pendingRequests.length) return "";
    return wt.pendingRequests.map((r) => `
      <div class="wtReqBanner">
        <span><strong>${safe(r.username)}</strong> wants Host ownership</span>
        <div class="wtReqBtns">
          <button class="wtMiniBtn primary" onclick="wtRespondHostRequest('${r.peerId}', true)">Approve</button>
          <button class="wtMiniBtn" onclick="wtRespondHostRequest('${r.peerId}', false)">Decline</button>
        </div>
      </div>
    `).join("");
  }

  function buildMiniBrowseHTML(searchInputId) {
    return `
      <div class="wtMiniBrowser">
        <div class="wtMiniModeRow">
          <button class="wtMiniModeBtn ${wt.miniMode === "tmdb" ? "active" : ""}" onclick="wtSetMiniMode('tmdb')">Movies &amp; TV</button>
          <button class="wtMiniModeBtn ${wt.miniMode === "anime" ? "active" : ""}" onclick="wtSetMiniMode('anime')">Anime</button>
        </div>
        <form class="wtMiniSearchForm" onsubmit="event.preventDefault();wtMiniSearch(document.getElementById('${searchInputId}').value)">
          <input id="${searchInputId}" value="${safe(wt.miniQuery)}" placeholder="Search to ${wt.isHost ? "switch stream" : "suggest to host"}..." autocomplete="off">
          <button type="submit" class="primary"><i data-lucide="search"></i></button>
        </form>
        <div class="wtMiniResults">
          ${wt.miniLoading
            ? `<div class="wtChatEmpty"><i data-lucide="loader"></i><span>Searching catalog...</span></div>`
            : wt.miniResults.length
              ? wt.miniResults.map((item, idx) => `
                  <div class="wtMiniCard" onclick="wtPickMiniItem(${idx})">
                    ${item.poster_path ? `<img src="${safe(posterUrl(item.poster_path))}" alt="">` : `<div class="wtMiniPosterFallback"></div>`}
                    <div class="wtMiniCardInfo">
                      <strong>${safe(item.title)}</strong>
                      <span>${safe(item.meta)}</span>
                    </div>
                    <span class="wtMiniActionPill">${wt.isHost ? "Play" : "Suggest"}</span>
                  </div>
                `).join("")
              : `<div class="wtChatEmpty"><i data-lucide="film"></i><span>No results found.</span></div>`
          }
        </div>
      </div>
    `;
  }

  function buildChatAndPeersHTML(inputId) {
    if (wt.sideTab === "browse") {
      return buildMiniBrowseHTML(inputId + "_browse");
    }

    if (wt.sideTab === "peers") {
      const roster = getPeerRoster();
      return `
        ${buildHostRequestsBanner()}
        <div class="wtPeersList">
          ${roster.map((p) => `
            <div class="wtPeerRow">
              <div class="wtPeerAvatar">${safe((p.username || "G").slice(0, 2).toUpperCase())}</div>
              <div class="wtPeerInfo">
                <strong>${safe(p.username)} ${p.peerId === wt.peer?.id ? "(You)" : ""}</strong>
                <span>${p.isHost ? "Room Host · Full Sync Control" : "Synced Viewer"}</span>
              </div>
              ${p.isHost
                ? `<span class="wtHostCrown" title="Host"><i data-lucide="crown"></i></span>`
                : wt.isHost
                  ? `<button class="wtMiniBtn" onclick="wtTransferHost('${p.peerId}')" title="Transfer Host Ownership"><i data-lucide="crown"></i><span>Make Host</span></button>`
                  : `<span class="onlineDot"></span>`
              }
            </div>
          `).join("")}
        </div>
        <div class="wtSideFooterActions">
          ${!wt.isHost ? `<button class="secondary" onclick="wtRequestHost()"><i data-lucide="crown"></i><span>Request Host Ownership</span></button>` : ""}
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
          if (m.suggestion) {
            const enc = encodeURIComponent(JSON.stringify(m.suggestion));
            return `
              <div class="wtSuggestMsg">
                <div><strong>${safe(m.sender)}</strong> suggested <b>${safe(m.suggestion.title)}</b></div>
                ${wt.isHost ? `<button class="wtMiniBtn primary" onclick="wtLoadSuggestedMedia('${enc}')"><i data-lucide="play" class="iconFill"></i><span>Load for Party</span></button>` : ""}
              </div>
            `;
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
      ${buildHostRequestsBanner()}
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
      const mediaTitle = wt.syncState.media?.title || "No title loaded yet — use Switch Title!";
      body.innerHTML = `
        <div class="wtActiveBanner">
          <div class="wtBannerTop">
            <div>
              <div class="wtLabel">ACTIVE P2P ROOM · ${wt.isHost ? "YOU ARE HOST" : "SYNCED VIEWER"}</div>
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
          <button class="wtSideTab ${wt.sideTab === "browse" ? "active" : ""}" data-wt-tab="browse" onclick="switchWtSideTab('browse')"><i data-lucide="compass"></i><span>Switch Title</span></button>
          <button class="wtSideTab ${wt.sideTab === "peers" ? "active" : ""}" data-wt-tab="peers" onclick="switchWtSideTab('peers')"><i data-lucide="users"></i><span>People (${getPeerRoster().length})</span></button>
        </div>
        <div id="wtModalLiveContainer" class="wtModalLiveContainer"></div>
      `;
      renderPartyPanels();
    } else {
      body.innerHTML = `
        <div class="wtLobby">
          ${wt.lobbyError ? `<div class="wtErrorNotice"><i data-lucide="alert-circle"></i><span>${safe(wt.lobbyError)}</span></div>` : ""}
          <div class="wtField">
            <label>Your Unique Display Name</label>
            <input id="wtDisplayNameInput" maxlength="20" value="${safe(wt.username || getDefaultName())}" placeholder="Enter a unique name...">
          </div>
          <div class="wtLobbyGrid">
            <div class="wtLobbyCard">
              <div class="wtLobbyIcon"><i data-lucide="radio"></i></div>
              <h3>Host a Watch Party</h3>
              <p>Create an instant peer-to-peer room with live playback sync, movie switcher &amp; chat. Zero backend needed.</p>
              <button class="primary" onclick="wtCreateRoom()"><i data-lucide="plus-circle"></i><span>Create P2P Room</span></button>
            </div>
            <div class="wtLobbyCard">
              <div class="wtLobbyIcon"><i data-lucide="log-in"></i></div>
              <h3>Join a Room</h3>
              <p>Enter a friend's room code (e.g. LS-7K9P) to auto-sync streams and chat together.</p>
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
