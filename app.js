(() => {
  "use strict";

  const STORAGE_KEY = "lumitube_local_videos_v1";
  const $ = (id) => document.getElementById(id);
  const published = [];
  let localVideos = loadLocalVideos();
  let toastTimer;

  function loadLocalVideos() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function saveLocalVideos() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localVideos));
    render();
    renderAdminList();
  }

  function allVideos() {
    return [...published, ...localVideos];
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function render() {
    const query = $("searchInput").value.trim().toLocaleLowerCase("pt-BR");
    const category = $("categoryFilter").value;
    const videos = allVideos().filter((video) => {
      const haystack = [video.title, video.category, video.description].join(" ").toLocaleLowerCase("pt-BR");
      return (!query || haystack.includes(query)) && (!category || video.category === category);
    });
    $("resultCount").textContent = videos.length + (videos.length === 1 ? " vídeo" : " vídeos");
    $("videoGrid").innerHTML = videos.map((video) => {
      const poster = video.poster
        ? '<img src="' + escapeHtml(video.poster) + '" alt="" loading="lazy" onerror="this.remove()">'
        : '<span class="poster-fallback">▶</span>';
      return '<article class="video-card" data-play="' + escapeHtml(video.id) + '">' +
        '<div class="poster">' + poster + '<div class="play-overlay"><span>▶</span></div></div>' +
        '<div class="video-meta"><h3>' + escapeHtml(video.title) + '</h3><p>' +
        escapeHtml(video.category || "Sem categoria") +
        (video.duration ? " · " + escapeHtml(video.duration) : "") + '</p></div></article>';
    }).join("");
    $("emptyState").classList.toggle("hidden", allVideos().length > 0);
    $("videoGrid").classList.toggle("hidden", videos.length === 0);
    if (allVideos().length && videos.length === 0) {
      $("videoGrid").innerHTML = "";
      $("emptyState").classList.remove("hidden");
      $("emptyState").querySelector("h3").textContent = "Nenhum vídeo encontrado";
      $("emptyState").querySelector("p").textContent = "Tente outra busca ou categoria.";
      $("emptyAdd").classList.add("hidden");
    } else {
      $("emptyState").querySelector("h3").textContent = "Sua biblioteca está pronta";
      $("emptyState").querySelector("p").textContent = "Adicione o primeiro vídeo pelo botão Administração.";
      $("emptyAdd").classList.remove("hidden");
    }
    updateCategories();
  }

  function updateCategories() {
    const select = $("categoryFilter");
    const current = select.value;
    const categories = [...new Set(allVideos().map((v) => v.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, "pt-BR"));
    select.innerHTML = '<option value="">Todas as categorias</option>' +
      categories.map((category) => '<option value="' + escapeHtml(category) + '">' + escapeHtml(category) + '</option>').join("");
    select.value = categories.includes(current) ? current : "";
  }

  function renderAdminList() {
    $("adminCount").textContent = String(localVideos.length);
    $("adminList").innerHTML = localVideos.length ? localVideos.map((video) =>
      '<div class="admin-item"><div><strong>' + escapeHtml(video.title) + '</strong><small>' +
      escapeHtml(video.category || "Sem categoria") + '</small></div><div class="admin-item-actions">' +
      '<button class="button button-outline" data-edit="' + escapeHtml(video.id) + '">Editar</button>' +
      '<button class="button button-outline" data-delete="' + escapeHtml(video.id) + '">Excluir</button></div></div>'
    ).join("") : '<p class="small-note">Nenhum vídeo adicionado neste navegador.</p>';
  }

  function resetForm() {
    $("videoForm").reset();
    $("videoId").value = "";
    $("saveVideo").textContent = "Salvar vídeo";
  }

  function editVideo(id) {
    const video = localVideos.find((item) => item.id === id);
    if (!video) return;
    $("videoId").value = video.id;
    $("videoTitle").value = video.title || "";
    $("videoCategory").value = video.category || "";
    $("videoDuration").value = video.duration || "";
    $("videoUrl").value = video.url || "";
    $("videoPoster").value = video.poster || "";
    $("videoDescription").value = video.description || "";
    $("saveVideo").textContent = "Atualizar vídeo";
    $("videoTitle").focus();
  }

  let fantasyLinks = new Map();

  function normalizeFantasyKey(value) {
    try {
      const parsed = new URL(value, window.location.href);
      parsed.hash = "";
      return parsed.href.replace(/\/$/, "");
    } catch {
      return String(value || "").trim().replace(/\/$/, "");
    }
  }

  function resolveFantasyUrl(url) {
    const exact = fantasyLinks.get(normalizeFantasyKey(url));
    if (exact) return exact;
    try {
      const requested = new URL(url, window.location.href);
      const requestedPath = decodeURIComponent(requested.pathname).replace(/\/$/, "");
      for (const [fantasyKey, realUrl] of fantasyLinks.entries()) {
        const candidate = new URL(fantasyKey, window.location.href);
        if (decodeURIComponent(candidate.pathname).replace(/\/$/, "") === requestedPath) return realUrl;
      }
    } catch {
      // Mantém o endereço original quando não for possível comparar as URLs.
    }
    return url;
  }

  function isFantasyUrl(url) {
    try {
      return new URL(url, window.location.href).hostname.toLowerCase() === "lumitube-resolver.netlify.app";
    } catch {
      return false;
    }
  }

  function normalizeDriveUrl(url) {
    try {
      const parsed = new URL(url);
      if (!/(^|\.)drive\.google\.com$/i.test(parsed.hostname)) return null;
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = match ? match[1] : parsed.searchParams.get("id");
      return id ? "https://drive.google.com/file/d/" + encodeURIComponent(id) + "/preview" : url;
    } catch {
      return url;
    }
  }

  function isMkvVideo(url, video) {
    const candidates = [url, video && video.title];
    return candidates.some((value) => {
      if (!value) return false;
      try {
        const parsed = new URL(value, window.location.href);
        return /\.mkv$/i.test(decodeURIComponent(parsed.pathname));
      } catch {
        return /\.mkv(?:[?#]|$)/i.test(String(value));
      }
    });
  }

  function driveMediaUrl(url) {
    try {
      const parsed = new URL(url);
      if (!/(^|\.)drive\.google\.com$/i.test(parsed.hostname)) return url;
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = match ? match[1] : parsed.searchParams.get("id");
      return id
        ? "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(id)
        : url;
    } catch {
      return url;
    }
  }

  function isDirectMediaUrl(url, video) {
    const candidates = [url, video && video.title];
    return candidates.some((value) => {
      if (!value) return false;
      try {
        const parsed = new URL(value, window.location.href);
        return /\.(mkv|mp4|m4v|webm|ogg|mov|ts|m2ts|avi|flv)$/i.test(decodeURIComponent(parsed.pathname));
      } catch {
        return /\.(mkv|mp4|m4v|webm|ogg|mov|ts|m2ts|avi|flv)(?:[?#]|$)/i.test(String(value));
      }
    });
  }

  function playerSource(url, video) {
    const resolvedUrl = resolveFantasyUrl(url);
    if (isFantasyUrl(url) && resolvedUrl === url) {
      return {
        type: "error",
        message: "Link fantasia não localizado. O arquivo mapa_links.json precisa estar publicado na raiz do site do LUMITUBE."
      };
    }

    try {
      const parsed = new URL(resolvedUrl);
      const isDrive = /(^|\.)drive\.google\.com$/i.test(parsed.hostname);

      if (isMkvVideo(url, video)) {
        return { type: "vplayer", src: driveMediaUrl(resolvedUrl), format: "MKV", isDrive };
      }

      if (isDirectMediaUrl(url, video) && !isDrive) {
        return { type: "movi", src: resolvedUrl, format: "vídeo", isDrive: false };
      }

      const drive = normalizeDriveUrl(resolvedUrl);
      if (drive && isDrive) return { type: "iframe", src: drive };

      if (/(^|\.)youtube\.com$/i.test(parsed.hostname) || parsed.hostname === "youtu.be") {
        let id = parsed.hostname === "youtu.be" ? parsed.pathname.slice(1) : parsed.searchParams.get("v");
        const shorts = parsed.pathname.match(/\/shorts\/([^/]+)/);
        if (shorts) id = shorts[1];
        if (id) return { type: "iframe", src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) };
      }
    } catch {}

    if (/\.(mp4|m4v|webm|ogg|mov|ts|m2ts)([?#].*)?$/i.test(resolvedUrl)) {
      return { type: "video", src: resolvedUrl };
    }
    return { type: "iframe", src: resolvedUrl };
  }

  let moviPlayerPromise = null;
  let vplayerModulesPromise = null;
  let activeVPlayerRoot = null;
  let playerRequestId = 0;

  function loadVPlayer() {
    if (!vplayerModulesPromise) {
      vplayerModulesPromise = Promise.all([
        import("https://esm.sh/react@19.2.8"),
        import("https://esm.sh/react-dom@19.2.8/client?external=react"),
        import("https://esm.sh/@vplayer/react@0.4.5?external=react,react-dom")
      ]).then(([ReactModule, ReactDOMModule, VPlayerModule]) => ({
        React: ReactModule.default,
        createRoot: ReactDOMModule.createRoot,
        VideoPlayer: VPlayerModule.VideoPlayer
      })).catch((error) => {
        vplayerModulesPromise = null;
        throw error;
      });
    }
    return vplayerModulesPromise;
  }

  function showDriveFallback(host, video, requestId, message) {
    if (requestId !== playerRequestId || !$("playerDialog").open) return;
    if (activeVPlayerRoot) {
      try { activeVPlayerRoot.unmount(); } catch {}
      activeVPlayerRoot = null;
    }
    host.innerHTML = "";
    const box = document.createElement("div");
    box.style.cssText = "padding:22px;color:var(--text,#fff);font-size:13px;line-height:1.6";
    const title = document.createElement("strong");
    title.textContent = "O VPlayer não conseguiu acessar o fluxo do Google Drive.";
    const detail = document.createElement("p");
    detail.textContent = String(message || "O navegador pode estar bloqueando a leitura por CORS.").slice(0, 700);
    const fallbackUrl = normalizeDriveUrl(resolveFantasyUrl(video.url));
    if (fallbackUrl && /drive\\.google\\.com/i.test(fallbackUrl)) {
      const notice = document.createElement("div");
      notice.style.cssText = "padding:8px 14px;color:var(--text,#fff);font-size:12px;background:rgba(0,0,0,.72)";
      notice.textContent = "Reprodução pelo Google Drive. A seleção de faixas internas pode não estar disponível.";
      const frame = document.createElement("iframe");
      frame.src = fallbackUrl;
      frame.title = video.title;
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.loading = "eager";
      frame.style.cssText = "display:block;width:100%;height:calc(100% - 34px);border:0";
      host.append(notice, frame);
      return;
    }
    box.append(title, detail);
    host.appendChild(box);
  }

  function loadMoviPlayer() {
    if (!moviPlayerPromise) {
      moviPlayerPromise = import("https://cdn.jsdelivr.net/npm/movi-player/dist/element.js")
        .then(() => customElements.whenDefined("movi-player"))
        .catch((error) => {
          moviPlayerPromise = null;
          throw error;
        });
    }
    return moviPlayerPromise;
  }

  async function playVideo(id) {
    const video = allVideos().find((item) => item.id === id);
    if (!video) return;

    const requestId = ++playerRequestId;
    $("playerTitle").textContent = video.title;
    $("playerDescription").textContent = video.description || "";
    const source = playerSource(video.url, video);
    const host = $("playerHost");

    if (activeVPlayerRoot) {
      try { activeVPlayerRoot.unmount(); } catch {}
      activeVPlayerRoot = null;
    }
    host.innerHTML = "";
    host.style.padding = "";
    host.style.color = "";
    $("playerDialog").showModal();

    if (source.type === "error") {
      host.textContent = source.message;
      host.style.padding = "24px";
      host.style.color = "var(--text, #fff)";
      return;
    }

    if (source.type === "vplayer") {
      const loading = document.createElement("div");
      loading.className = "player-loading";
      loading.textContent = "Carregando VPlayer e identificando as faixas do MKV...";
      host.appendChild(loading);
      try {
        const modules = await loadVPlayer();
        if (requestId !== playerRequestId || !$("playerDialog").open) return;
        host.innerHTML = "";
        activeVPlayerRoot = modules.createRoot(host);
        activeVPlayerRoot.render(modules.React.createElement(modules.VideoPlayer, {
          src: source.src,
          type: "video/x-matroska",
          title: video.title,
          embeddedTracks: true,
          autoplay: true,
          lang: "pt-BR",
          persistPreferences: true,
          onError: (message) => showDriveFallback(host, video, requestId, message)
        }));
        window.setTimeout(() => {
          if (requestId !== playerRequestId || !$("playerDialog").open || !activeVPlayerRoot) return;
          const playerElement = host.querySelector("video");
          if (playerElement && playerElement.error) {
            showDriveFallback(host, video, requestId, playerElement.error.message || "Falha ao ler o vídeo remoto.");
          }
        }, 18000);
      } catch (error) {
        console.error("LUMITUBE / VPlayer:", error);
        showDriveFallback(host, video, requestId, error && error.message ? error.message : error);
      }
      return;
    }

    if (source.type === "movi") {
      const loading = document.createElement("div");
      loading.className = "player-loading";
      loading.textContent = "Preparando reprodução " + source.format + "...";
      host.appendChild(loading);

      try {
        await loadMoviPlayer();
        if (requestId !== playerRequestId || !$("playerDialog").open) return;

        host.innerHTML = "";
        const player = document.createElement("movi-player");
        player.setAttribute("src", source.src);
        player.setAttribute("controls", "");
        player.setAttribute("autoplay", "");
        player.setAttribute("playsinline", "");
        player.setAttribute("preload", "metadata");
        player.setAttribute("crossorigin", "anonymous");
        player.setAttribute("probesize", "8mb");
        player.setAttribute("theme", "dark");
        player.style.width = "100%";
        player.style.height = "100%";
        player.style.display = "block";

        let fallbackStarted = false;
        let playerReady = false;
        let lastPlayerError = "";

        const showPlaybackError = (message) => {
          if (fallbackStarted || requestId !== playerRequestId || !$("playerDialog").open) return;
          fallbackStarted = true;
          host.innerHTML = "";
          const errorBox = document.createElement("div");
          errorBox.style.padding = "22px";
          errorBox.style.color = "var(--text, #fff)";
          errorBox.style.fontSize = "13px";
          errorBox.style.lineHeight = "1.6";
          const title = document.createElement("strong");
          title.textContent = "Não foi possível iniciar o vídeo no Movi-Player.";
          const explanation = document.createElement("p");
          explanation.textContent = String(message || "Verifique se o servidor permite HTTP Range e CORS. O endereço original foi mantido; não foi convertido para Google Drive.");
          errorBox.append(title, explanation);
          host.appendChild(errorBox);
        };

        const useFallback = (message) => {
          if (fallbackStarted || requestId !== playerRequestId || !$("playerDialog").open) return;
          const fallbackUrl = normalizeDriveUrl(resolveFantasyUrl(video.url));
          if (source.isDrive && fallbackUrl && /drive\.google\.com/i.test(fallbackUrl)) {
            fallbackStarted = true;
            host.innerHTML = '<iframe src="' + escapeHtml(fallbackUrl) + '" title="' + escapeHtml(video.title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="eager"></iframe>';
            return;
          }
          if (source.format !== "MKV" && /\.(mp4|m4v|webm|ogg)([?#].*)?$/i.test(source.src)) {
            fallbackStarted = true;
            host.innerHTML = '<video controls playsinline autoplay src="' + escapeHtml(source.src) + '"></video>';
            return;
          }
          showPlaybackError(message || lastPlayerError);
        };

        const markPlayerReady = () => { playerReady = true; };
        player.addEventListener("loadedmetadata", markPlayerReady, { once: true });
        player.addEventListener("canplay", markPlayerReady, { once: true });
        player.addEventListener("playing", markPlayerReady, { once: true });

        player.addEventListener("errordisplay", (event) => {
          const detail = event.detail || {};
          lastPlayerError = detail.message || detail.title || "Falha de leitura do fluxo remoto.";
          console.error("LUMITUBE / Movi-Player:", detail);
          useFallback(lastPlayerError);
        });

        player.addEventListener("error", (event) => {
          const detail = event.detail && (event.detail.message || event.detail);
          lastPlayerError = typeof detail === "string" ? detail : "Falha ao carregar a mídia. Verifique CORS e suporte a HTTP Range.";
          console.error("LUMITUBE / Movi-Player:", detail || event);
          useFallback(lastPlayerError);
        });

        host.appendChild(player);

        window.setTimeout(() => {
          if (requestId !== playerRequestId || !$("playerDialog").open || playerReady || player.readyState > 0) return;
          useFallback(lastPlayerError || "O servidor não entregou os dados do vídeo. O Movi-Player precisa de respostas HTTP 206 para Range e de Access-Control-Allow-Origin para acesso entre domínios.");
        }, 25000);
      } catch (error) {
        console.error("LUMITUBE: não foi possível carregar Movi-Player.", error);
        if (requestId !== playerRequestId) return;
        const fallbackUrl = normalizeDriveUrl(resolveFantasyUrl(video.url));
        if (source.isDrive && fallbackUrl && /drive\.google\.com/i.test(fallbackUrl)) {
          host.innerHTML = '<iframe src="' + escapeHtml(fallbackUrl) + '" title="' + escapeHtml(video.title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="eager"></iframe>';
        } else {
          host.textContent = "Não foi possível carregar o Movi-Player. Verifique a conexão com o serviço.";
          host.style.padding = "24px";
        }
      }
      return;
    }

    host.innerHTML = source.type === "video"
      ? '<video controls autoplay playsinline src="' + escapeHtml(source.src) + '"></video>'
      : '<iframe src="' + escapeHtml(source.src) + '" title="' + escapeHtml(video.title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="eager"></iframe>';
  }

  function exportCatalog() {
    const data = JSON.stringify({ version: 1, videos: localVideos }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "lumitube-catalogo.json";
    anchor.click();
    URL.revokeObjectURL(url);
    showToast("Catálogo exportado.");
  }

  async function importCatalog(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const videos = Array.isArray(data) ? data : data.videos;
      if (!Array.isArray(videos)) throw new Error("Formato inválido");
      const clean = videos.filter((v) => v && typeof v.title === "string" && typeof v.url === "string")
        .map((v) => ({
          id: String(v.id || crypto.randomUUID()),
          title: v.title.slice(0, 120),
          category: String(v.category || "").slice(0, 50),
          duration: String(v.duration || "").slice(0, 20),
          url: v.url,
          poster: String(v.poster || ""),
          description: String(v.description || "").slice(0, 600)
        }));
      localVideos = clean;
      saveLocalVideos();
      showToast(clean.length + " vídeos importados.");
    } catch {
      showToast("Não foi possível importar: JSON inválido.");
    }
    $("importCatalog").value = "";
  }

  async function loadPublishedCatalog() {
    const catalogTask = fetch("./catalog.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (data && Array.isArray(data.videos)) published.push(...data.videos);
      })
      .catch(() => {
        // O catálogo vazio é válido durante a configuração inicial.
      });

    const mapTask = fetch("./mapa_links.json", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("mapa_links.json não encontrado");
        return response.json();
      })
      .then((data) => {
        if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Formato inválido do mapa de links");
        fantasyLinks = new Map();
        Object.entries(data).forEach(([fantasyUrl, realUrl]) => {
          if (typeof realUrl === "string" && realUrl.trim()) {
            fantasyLinks.set(normalizeFantasyKey(fantasyUrl), realUrl.trim());
          }
        });
      })
      .catch((error) => {
        fantasyLinks = new Map();
        console.warn("LUMITUBE: falha ao carregar mapa_links.json.", error);
      });

    await Promise.all([catalogTask, mapTask]);
  }

  $("videoForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const id = $("videoId").value || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const video = {
      id,
      title: $("videoTitle").value.trim(),
      category: $("videoCategory").value.trim(),
      duration: $("videoDuration").value.trim(),
      url: $("videoUrl").value.trim(),
      poster: $("videoPoster").value.trim(),
      description: $("videoDescription").value.trim()
    };
    if (!video.title || !video.url) return;
    const index = localVideos.findIndex((item) => item.id === id);
    if (index >= 0) localVideos[index] = video;
    else localVideos.push(video);
    saveLocalVideos();
    resetForm();
    showToast("Vídeo salvo neste navegador.");
  });

  $("adminList").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit]");
    const del = event.target.closest("[data-delete]");
    if (edit) editVideo(edit.dataset.edit);
    if (del && confirm("Excluir este vídeo deste navegador?")) {
      localVideos = localVideos.filter((video) => video.id !== del.dataset.delete);
      saveLocalVideos();
      resetForm();
      showToast("Vídeo excluído.");
    }
  });

  $("videoGrid").addEventListener("click", (event) => {
    const card = event.target.closest("[data-play]");
    if (card) playVideo(card.dataset.play);
  });

  $("adminOpen").addEventListener("click", () => $("adminDialog").showModal());
  $("emptyAdd").addEventListener("click", () => $("adminDialog").showModal());
  $("adminClose").addEventListener("click", () => $("adminDialog").close());
  $("playerClose").addEventListener("click", () => {
    if (activeVPlayerRoot) {
      try { activeVPlayerRoot.unmount(); } catch {}
      activeVPlayerRoot = null;
    }
    $("playerHost").innerHTML = "";
    $("playerDialog").close();
  });
  $("playerDialog").addEventListener("close", () => {
    if (activeVPlayerRoot) {
      try { activeVPlayerRoot.unmount(); } catch {}
      activeVPlayerRoot = null;
    }
    $("playerHost").innerHTML = "";
  });
  $("cancelEdit").addEventListener("click", resetForm);
  $("exportCatalog").addEventListener("click", exportCatalog);
  $("importCatalog").addEventListener("change", (event) => importCatalog(event.target.files[0]));
  $("searchInput").addEventListener("input", render);
  $("categoryFilter").addEventListener("change", render);

  loadPublishedCatalog().then(render);
  renderAdminList();
})();