(function () {
  const LS_COOKIE_KEY = "localstream_cookie_consent_v1";

  const LEGAL_DOCS = {
    legal: {
      title: "Legal Notices",
      updated: "Effective December 2026",
      html: `
        <h4>1. Platform Nature &amp; Third-Party Content</h4>
        <p>LocalStream is a client-side media discovery and organization interface. LocalStream does not host, upload, store, or distribute any video, audio, or copyrighted media files on its own servers.</p>
        <h4>2. External Metadata &amp; Embeds</h4>
        <p>Catalog metadata, posters, ratings, and cast details are retrieved directly from public APIs including The Movie Database (TMDB) and AniList. Embedded video streams are loaded from independent third-party providers selected by the user.</p>
        <h4>3. Disclaimer of Liability</h4>
        <p>All content is provided "as is" without warranties of any kind. LocalStream is not responsible for the availability, accuracy, or legality of external third-party streams or websites.</p>
      `
    },
    copyright: {
      title: "Copyright & DMCA Policy",
      updated: "Effective December 2026",
      html: `
        <h4>1. Intellectual Property Respect</h4>
        <p>LocalStream respects the intellectual property rights of creators, studios, and rights holders. All trademarks, movie titles, artwork, and logos displayed via TMDB or AniList belong to their respective owners.</p>
        <h4>2. No Media Hosting</h4>
        <p>Because LocalStream operates purely in your browser as an indexing interface and does not store media files, takedown requests regarding actual video streams must be directed to the respective third-party hosting providers.</p>
        <h4>3. Attribution</h4>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB. Anime catalog data is powered by AniList GraphQL and Anikoto API.</p>
      `
    },
    tos: {
      title: "Terms of Service",
      updated: "Effective December 2026",
      html: `
        <h4>1. Acceptance of Terms</h4>
        <p>By accessing or using LocalStream, you agree to be bound by these Terms of Service and all applicable local laws and regulations.</p>
        <h4>2. Permitted Use</h4>
        <p>LocalStream is intended for personal, non-commercial media browsing and synchronized Watch Together sessions with friends. You agree not to abuse, reverse-engineer, or disrupt third-party APIs or P2P signaling relays.</p>
        <h4>3. Watch Together Conduct</h4>
        <p>When using P2P Watch Together rooms, you are solely responsible for the messages and links you share in room chat. Harassment, spam, or unlawful activity is strictly prohibited.</p>
      `
    },
    security: {
      title: "Security & Privacy Policy",
      updated: "Effective December 2026",
      html: `
        <h4>1. Local-First Architecture</h4>
        <p>Your profiles, watchlists, watch history, theme preferences, and settings are stored exclusively in your browser's <code>localStorage</code>. LocalStream has no central user database and does not sell or track your viewing habits.</p>
        <h4>2. Peer-to-Peer (WebRTC) Encryption</h4>
        <p>Watch Together rooms use WebRTC DataChannels encrypted in transit via DTLS. Room codes and chat messages are exchanged directly between peers using ephemeral session IDs and are never persisted on a backend server.</p>
        <h4>3. Cookies &amp; Storage</h4>
        <p>We use essential browser storage to keep your preferences, Pro Mode state, and cookie consent choice. You can export or wipe all local data at any time from <strong>Settings &rarr; Data</strong>.</p>
      `
    }
  };

  window.switchLegalTab = function (tab) {
    const doc = LEGAL_DOCS[tab] || LEGAL_DOCS.legal;
    document.querySelectorAll(".legalTab").forEach((b) => {
      b.classList.toggle("active", b.dataset.legal === tab);
    });
    const body = document.getElementById("legalBody");
    if (body) {
      body.innerHTML = `
        <div class="legalDocHeader">
          <h3>${doc.title}</h3>
          <span class="legalUpdated">${doc.updated}</span>
        </div>
        <div class="legalDocText">${doc.html}</div>
      `;
    }
  };

  window.openLegalModal = function (tab = "legal") {
    window.switchLegalTab(tab);
    const overlay = document.getElementById("legalOverlay");
    if (overlay) {
      overlay.classList.add("active");
      if (typeof refreshIcons === "function") refreshIcons(overlay);
    }
  };

  window.closeLegalModal = function () {
    document.getElementById("legalOverlay")?.classList.remove("active");
  };

  window.showCookieBanner = function (force = false) {
    const consent = localStorage.getItem(LS_COOKIE_KEY);
    const banner = document.getElementById("cookieBanner");
    if (!banner) return;
    if (force || !consent) {
      banner.classList.remove("hidden");
      if (typeof refreshIcons === "function") refreshIcons(banner);
    }
  };

  window.acceptCookies = function (level = "all") {
    localStorage.setItem(LS_COOKIE_KEY, JSON.stringify({ level, acceptedAt: Date.now() }));
    document.getElementById("cookieBanner")?.classList.add("hidden");
    if (typeof toast === "function") {
      toast(level === "all" ? "Cookie preferences saved" : "Essential storage only enabled");
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    if (typeof refreshIcons === "function") refreshIcons();
    window.showCookieBanner(false);
    document.getElementById("legalOverlay")?.addEventListener("click", (e) => {
      if (e.target.id === "legalOverlay") window.closeLegalModal();
    });
  });
})();
