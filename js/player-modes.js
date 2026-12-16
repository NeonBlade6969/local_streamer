(function () {
  const LS_AMBIENT = "localstream_ambient_light";
  let cinemaIdleTimer = null;

  function isAmbientEnabled() {
    const val = localStorage.getItem(LS_AMBIENT);
    return val === null ? true : val === "1";
  }

  window.updatePlayerModeUI = function () {
    const player = document.getElementById("player");
    if (!player) return;

    const ambientOn = isAmbientEnabled();
    player.classList.toggle("ambient-on", ambientOn);

    const isCinema = player.classList.contains("cinema-mode");
    const isPiP = player.classList.contains("pip-mode");

    document.getElementById("btnAmbientLight")?.classList.toggle("active", ambientOn);
    document.getElementById("ambientDefaultToggle")?.classList.toggle("active", ambientOn);
    document.getElementById("btnCinemaMode")?.classList.toggle("active", isCinema);
    document.getElementById("btnPiPMode")?.classList.toggle("active", isPiP);

    document.querySelectorAll(".pipOnlyBtn").forEach((el) => {
      el.classList.toggle("hidden", !isPiP);
    });
    const backBtn = document.querySelector(".playerBackBtn");
    if (backBtn) backBtn.classList.toggle("hidden", isPiP);

    if (typeof refreshIcons === "function") refreshIcons(document.getElementById("playerBar"));
  };

  window.toggleAmbientLight = function () {
    const next = !isAmbientEnabled();
    localStorage.setItem(LS_AMBIENT, next ? "1" : "0");
    window.updatePlayerModeUI();
    if (typeof toast === "function") {
      toast(next ? "Ambient Light enabled" : "Ambient Light disabled");
    }
  };

  function resetCinemaIdle() {
    const player = document.getElementById("player");
    if (!player || !player.classList.contains("cinema-mode")) return;
    player.classList.remove("cinema-idle");
    clearTimeout(cinemaIdleTimer);
    cinemaIdleTimer = setTimeout(() => {
      if (player.classList.contains("cinema-mode")) {
        player.classList.add("cinema-idle");
      }
    }, 2600);
  }

  window.toggleCinemaMode = function () {
    const player = document.getElementById("player");
    if (!player) return;
    if (player.classList.contains("pip-mode")) {
      player.classList.remove("pip-mode");
      player.style.left = "";
      player.style.top = "";
      player.style.right = "";
      player.style.bottom = "";
      document.body.style.overflow = "hidden";
    }
    const next = !player.classList.contains("cinema-mode");
    player.classList.toggle("cinema-mode", next);
    player.classList.remove("cinema-idle");
    if (next) resetCinemaIdle();
    else clearTimeout(cinemaIdleTimer);
    window.updatePlayerModeUI();
    if (typeof toast === "function") {
      toast(next ? "Cinema Mode active" : "Exited Cinema Mode");
    }
  };

  window.togglePiPMode = async function () {
    const player = document.getElementById("player");
    if (!player) return;

    // Try native video PiP if a <video> element exists in DOM
    const vid = document.querySelector("video");
    if (vid && document.pictureInPictureEnabled && !player.classList.contains("pip-mode")) {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else {
          await vid.requestPictureInPicture();
          return;
        }
      } catch (e) {}
    }

    if (player.classList.contains("cinema-mode")) {
      player.classList.remove("cinema-mode", "cinema-idle");
      clearTimeout(cinemaIdleTimer);
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    const next = !player.classList.contains("pip-mode");
    player.classList.toggle("pip-mode", next);
    if (next) {
      document.body.style.overflow = "";
    } else {
      player.style.left = "";
      player.style.top = "";
      player.style.right = "";
      player.style.bottom = "";
      document.body.style.overflow = "hidden";
    }
    window.updatePlayerModeUI();
  };

  function initPiPDrag() {
    const player = document.getElementById("player");
    const bar = document.getElementById("playerBar");
    if (!player || !bar) return;

    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    bar.addEventListener("pointerdown", (e) => {
      if (!player.classList.contains("pip-mode")) return;
      if (e.target.closest("button, select")) return;
      dragging = true;
      const rect = player.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      bar.setPointerCapture(e.pointerId);
    });

    bar.addEventListener("pointermove", (e) => {
      if (!dragging || !player.classList.contains("pip-mode")) return;
      const x = Math.max(12, Math.min(window.innerWidth - player.offsetWidth - 12, e.clientX - offsetX));
      const y = Math.max(12, Math.min(window.innerHeight - player.offsetHeight - 12, e.clientY - offsetY));
      player.style.left = x + "px";
      player.style.top = y + "px";
      player.style.right = "auto";
      player.style.bottom = "auto";
    });

    bar.addEventListener("pointerup", () => { dragging = false; });
    bar.addEventListener("pointercancel", () => { dragging = false; });
  }

  document.addEventListener("mousemove", resetCinemaIdle);
  document.addEventListener("touchstart", resetCinemaIdle, { passive: true });

  document.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable)) return;
    const player = document.getElementById("player");
    if (!player || !player.classList.contains("active")) return;

    if (e.key === "Escape") {
      if (player.classList.contains("cinema-mode")) toggleCinemaMode();
      else if (player.classList.contains("pip-mode")) togglePiPMode();
    } else if (e.key === "c" || e.key === "C") {
      toggleCinemaMode();
    } else if (e.key === "a" || e.key === "A") {
      toggleAmbientLight();
    } else if (e.key === "p" || e.key === "P") {
      togglePiPMode();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initPiPDrag();
      window.updatePlayerModeUI();
    });
  } else {
    initPiPDrag();
    window.updatePlayerModeUI();
  }
})();
