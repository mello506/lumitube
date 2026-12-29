(() => {
  "use strict";

  const REPO = "mello506/lumitube";
  const CATALOG_PATH = "catalog_series.json";
  const MAP_PATH = "mapa_links_series.json";
  const REDIRECTS_PATH = "redirects_series.txt";
  const LIST_PATH = "lista_fantasia_series.txt";
  const RESOLVER_BASE = "https://lumitube-resolver.netlify.app";
  const DRAFT_KEY = "lumitube_series_admin_draft_v1";
  const DRAFT_MAP_KEY = "lumitube_series_map_draft_v1";
  const SEQUENCE_KEY = "lumitube_series_last_id_v1";
  const $ = (id) => document.getElementById(id);
  let publishedCatalog = {version:2,category:"SERIES",videos:[],series:[]};
  let seriesItems = [];
  let seriesLinks = {};
  let catalogLoaded = false;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    })[char]);
  }

  function setStatus(message, isError = false) {
    const node = $("seriesAdminStatus");
    node.textContent = message;
    node.classList.toggle("error", isError);
  }

  function setPublishStatus(message) {
    $("seriesPublishStatus").textContent = message;
  }

  function saveDraft() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(seriesItems));
    localStorage.setItem(DRAFT_MAP_KEY, JSON.stringify(seriesLinks));
    render();
  }

  function makeEpisodeFantasyUrl(series, season, episodeNumber, format) {
    const extension=String(format||"mkv").toLowerCase().replace(/^\./,"") || "mkv";
    return RESOLVER_BASE + "/SERIES/" + encodeURIComponent(series.id) +
      "/T" + String(season.number).padStart(2,"0") +
      "/E" + String(episodeNumber).padStart(3,"0") + "." + extension;
  }

  function removeEpisodeMapping(episode) {
    if (episode && episode.url && Object.prototype.hasOwnProperty.call(seriesLinks,episode.url)) {
      delete seriesLinks[episode.url];
    }
  }

  function buildSeriesRedirects() {
    return Object.entries(seriesLinks).filter(([fantasy,real])=>fantasy&&real).map(([fantasy,real])=>{
      const path=new URL(fantasy).pathname;
      return path+" "+real+" 302!";
    }).sort((a,b)=>a.localeCompare(b,"pt-BR")).join("\n") + (Object.keys(seriesLinks).length?"\n":"");
  }

  function buildSeriesFantasyList() {
    return Object.keys(seriesLinks).filter(Boolean).sort((a,b)=>a.localeCompare(b,"pt-BR")).join("\n") + (Object.keys(seriesLinks).length?"\n":"");
  }

  function nextSeriesId() {
    const allKnown = [...publishedCatalog.series, ...seriesItems];
    const highestInCatalog = allKnown.reduce((max, item) => {
      const match = String(item.id || "").match(/^SRS-(\d{9})$/);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    const remembered = Number(localStorage.getItem(SEQUENCE_KEY)) || 0;
    const next = Math.max(highestInCatalog, remembered) + 1;
    localStorage.setItem(SEQUENCE_KEY, String(next));
    return "SRS-" + String(next).padStart(9, "0");
  }

  function nextSeasonNumber(item) {
    return item.seasons.reduce((max, season) => Math.max(max, Number(season.number) || 0), 0) + 1;
  }

  function nextEpisodeNumber(season) {
    return season.episodes.reduce((max, episode) => Math.max(max, Number(episode.number) || 0), 0) + 1;
  }

  function normalizeSeries(item) {
    return {
      id:String(item.id || ""),
      title:String(item.title || ""),
      year:String(item.year || ""),
      poster:String(item.poster || ""),
      fanart:String(item.fanart || ""),
      genres:String(item.genres || ""),
      description:String(item.description || ""),
      collection:String(item.collection || ""),
      seasons:Array.isArray(item.seasons) ? item.seasons.map(season => ({
        id:String(season.id || ""),
        number:Number(season.number) || 1,
        episodes:Array.isArray(season.episodes) ? season.episodes.map(episode => ({
          id:String(episode.id || ""),
          number:Number(episode.number) || 1,
          title:String(episode.title || ""),
          url:String(episode.url || ""),
          format:String(episode.format || (String(episode.url||"").match(/\.([a-z0-9]+)(?:[?#]|$)/i)||[])[1] || "mkv").toLowerCase(),
          duration:String(episode.duration || "")
        })) : []
      })).sort((a,b) => a.number - b.number) : []
    };
  }

  async function loadCollectionOptions(){
    const select=$("seriesCollection");
    try{const response=await fetch("./catalog_collections.json?v="+Date.now(),{cache:"no-store"});if(!response.ok)throw Error("Coleções indisponíveis");const data=await response.json();const names=(Array.isArray(data.collections)?data.collections:[]).map(item=>String(item.name||"").trim()).filter(Boolean);const current=select.value;select.innerHTML='<option value="">Sem coleção</option>'+[...new Set(names)].sort((x,y)=>x.localeCompare(y,"pt-BR")).map(name=>'<option value="'+escapeHtml(name)+'">'+escapeHtml(name)+'</option>').join("");if(current)select.value=current;}catch(error){console.warn("Falha ao carregar coleções.",error);}
  }
  async function loadCatalog() {
    setStatus("Carregando catálogo publicado...");
    await loadCollectionOptions();
    try {
      const response = await fetch("https://raw.githubusercontent.com/" + REPO + "/main/" + CATALOG_PATH + "?v=" + Date.now(), {cache:"no-store"});
      if (!response.ok) throw new Error("Não foi possível ler " + CATALOG_PATH + " (" + response.status + ").");
      const data = await response.json();
      publishedCatalog = {
        version:Number(data.version) || 2,
        category:"SERIES",
        updated_at:String(data.updated_at || ""),
        videos:Array.isArray(data.videos) ? data.videos : [],
        series:Array.isArray(data.series) ? data.series.map(normalizeSeries) : []
      };
      const mapResponse = await fetch("https://raw.githubusercontent.com/" + REPO + "/main/" + MAP_PATH + "?v=" + Date.now(),{cache:"no-store"});
      if (!mapResponse.ok) throw new Error("Não foi possível ler " + MAP_PATH + " (" + mapResponse.status + ").");
      const remoteMap = await mapResponse.json();
      if (!remoteMap || Array.isArray(remoteMap) || typeof remoteMap !== "object") throw new Error("Formato inválido em " + MAP_PATH + ".");
      const saved = localStorage.getItem(DRAFT_KEY);
      const savedMap = localStorage.getItem(DRAFT_MAP_KEY);
      seriesLinks = savedMap ? JSON.parse(savedMap) : remoteMap;
      if (!seriesLinks || Array.isArray(seriesLinks) || typeof seriesLinks !== "object") seriesLinks = remoteMap;
      seriesItems = saved ? JSON.parse(saved).map(normalizeSeries) : publishedCatalog.series.map(normalizeSeries);
      catalogLoaded = true;
      render();
      setStatus(saved ? "Rascunho local carregado. As alterações ainda não foram publicadas." : "Catálogo publicado carregado. Nenhuma alteração foi enviada ao GitHub.");
    } catch (error) {
      setStatus(error.message || String(error), true);
      $("seriesList").innerHTML = '<p class="series-empty">Não foi possível carregar o catálogo publicado. Verifique a conexão antes de cadastrar.</p>';
    }
  }

  function resetForm() {
    $("seriesForm").reset();
    $("seriesId").value = "";
    $("seriesFormHeading").textContent = "Nova série";
    $("seriesFormId").textContent = "Novo ID automático";
    $("saveSeries").textContent = "Salvar série no rascunho";
  }

  function editSeries(id) {
    const item = seriesItems.find(series => series.id === id);
    if (!item) return;
    $("seriesId").value = item.id;
    $("seriesTitle").value = item.title;
    $("seriesYear").value = item.year;
    $("seriesGenres").value = item.genres;
    $("seriesPoster").value = item.poster;
    $("seriesFanart").value = item.fanart;
    $("seriesDescription").value = item.description;
    $("seriesCollection").value = item.collection || "";
    $("seriesFormHeading").textContent = "Editar série";
    $("seriesFormId").textContent = item.id;
    $("saveSeries").textContent = "Atualizar série no rascunho";
    $("seriesForm").scrollIntoView({behavior:"smooth",block:"start"});
  }

  function render() {
    const query = $("seriesSearch").value.trim().toLocaleLowerCase("pt-BR");
    const filtered = seriesItems.filter(item => !query || [item.id,item.title,item.year,item.genres].join(" ").toLocaleLowerCase("pt-BR").includes(query));
    const seasons = seriesItems.reduce((sum,item) => sum + item.seasons.length,0);
    const episodes = seriesItems.reduce((sum,item) => sum + item.seasons.reduce((n,season) => n + season.episodes.length,0),0);
    $("seriesTotal").textContent = seriesItems.length.toLocaleString("pt-BR");
    $("seasonTotal").textContent = seasons.toLocaleString("pt-BR");
    $("episodeTotal").textContent = episodes.toLocaleString("pt-BR");

    const bulkSeries = $("bulkSeriesSelect");
    const bulkSeason = $("bulkSeasonSelect");
    const oldSeries = bulkSeries.value;
    const oldSeason = bulkSeason.value;
    bulkSeries.innerHTML = '<option value="">Selecione a série</option>' + seriesItems.map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + '</option>').join("");
    if (seriesItems.some(item => item.id === oldSeries)) bulkSeries.value = oldSeries;
    const chosenBulkSeries = seriesItems.find(item => item.id === bulkSeries.value);
    bulkSeason.innerHTML = '<option value="">Selecione a temporada</option>' + (chosenBulkSeries ? chosenBulkSeries.seasons : []).map(season => '<option value="' + escapeHtml(season.id) + '">Temporada T' + String(season.number).padStart(2,"0") + '</option>').join("");
    if (chosenBulkSeries && chosenBulkSeries.seasons.some(season => season.id === oldSeason)) bulkSeason.value = oldSeason;
    $("seriesList").innerHTML = filtered.length ? filtered.map(item => {
      const poster = item.poster ? '<img src="' + escapeHtml(item.poster) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : "";
      const seasonMarkup = item.seasons.length ? item.seasons.map(season => {
        const episodesMarkup = season.episodes.length ? season.episodes.map(episode =>
          '<div class="series-episode" data-episode-row="' + escapeHtml(episode.id) + '">' +
            '<input data-episode-number value="' + escapeHtml(episode.number) + '" type="number" min="1" aria-label="Número do episódio">' +
            '<input data-episode-title value="' + escapeHtml(episode.title) + '" maxlength="140" aria-label="Título do episódio">' +
            '<input data-episode-url value="' + escapeHtml(episode.url) + '" type="url" readonly aria-label="Link fantasia do episódio">' +
            '<input data-episode-drive-url value="' + escapeHtml(seriesLinks[episode.url] || "") + '" type="url" placeholder="Link real do Google Drive" aria-label="Link real do Google Drive">' +
            '<select data-episode-format aria-label="Formato do vídeo"><option value="mkv" '+((episode.format||"mkv")==="mkv"?"selected":"")+'>MKV</option><option value="mp4" '+(episode.format==="mp4"?"selected":"")+'>MP4</option></select>' +
            '<input data-episode-duration value="' + escapeHtml(episode.duration) + '" maxlength="20" aria-label="Duração">' +
            '<button class="button button-outline" type="button" data-save-episode="' + escapeHtml(episode.id) + '">Salvar</button>' +
            '<button class="button button-outline button-delete" type="button" data-delete-episode="' + escapeHtml(episode.id) + '">Excluir</button>' +
          '</div>'
        ).join("") : '<p class="small-note">Ainda não há episódios nesta temporada.</p>';
        return '<section class="series-season" data-season="' + escapeHtml(season.id) + '">' +
          '<div class="series-season-heading"><h4>Temporada T' + String(season.number).padStart(2,"0") + ' · ' + season.episodes.length + ' episódio(s)</h4>' +
          '<button class="button button-outline button-delete" type="button" data-delete-season="' + escapeHtml(season.id) + '">Excluir temporada</button></div>' +
          '<div class="series-episode-list">' + episodesMarkup + '</div>' +
          '<form class="series-add-episode" data-add-episode="' + escapeHtml(season.id) + '">' +
            '<input name="number" type="number" min="1" placeholder="Nº" required>' +
            '<input name="title" maxlength="140" placeholder="Título do episódio" required>' +
            '<input name="driveUrl" type="url" placeholder="Link real do Google Drive" required>' +
            '<select name="format" aria-label="Formato do vídeo"><option value="mkv" selected>MKV</option><option value="mp4">MP4</option></select>' +
            '<input name="duration" maxlength="20" placeholder="Duração">' +
            '<button class="button button-primary" type="submit">Adicionar episódio</button>' +
          '</form>' +
          '</section>';
      }).join("") : '<p class="series-empty">Esta série ainda não tem temporadas.</p>';
      return '<article class="series-card" data-series-card="' + escapeHtml(item.id) + '">' +
        '<div class="series-card-top"><div class="series-card-title">' + poster + '<div><h3>' + escapeHtml(item.title) + (item.year ? ' (' + escapeHtml(item.year) + ')' : '') + '</h3><p>' + escapeHtml(item.id + (item.genres ? ' · ' + item.genres : '')) + '</p></div></div>' +
        '<div class="series-card-actions"><button class="button button-outline" type="button" data-edit-series="' + escapeHtml(item.id) + '">Editar dados</button>' +
        '<button class="button button-outline button-delete" type="button" data-delete-series="' + escapeHtml(item.id) + '">Excluir série</button></div></div>' +
        '<div class="series-seasons">' + seasonMarkup + '</div>' +
        '<button class="button button-outline series-add-season" type="button" data-add-season="' + escapeHtml(item.id) + '">＋ Adicionar temporada</button>' +
      '</article>';
    }).join("") : '<p class="series-empty">' + (seriesItems.length ? "Nenhuma série corresponde à pesquisa." : "Nenhuma série cadastrada. Use o formulário acima para começar.") + '</p>';
  }

  $("seriesForm").addEventListener("submit", event => {
    event.preventDefault();
    if (!catalogLoaded) return setStatus("O catálogo ainda não foi carregado. Nenhum dado foi salvo.", true);
    const existingId = $("seriesId").value.trim();
    const item = normalizeSeries({
      id:existingId || nextSeriesId(),
      title:$("seriesTitle").value.trim(),
      year:$("seriesYear").value.trim(),
      genres:$("seriesGenres").value.trim(),
      poster:$("seriesPoster").value.trim(),
      fanart:$("seriesFanart").value.trim(),
      description:$("seriesDescription").value.trim(),
      collection:$("seriesCollection").value.trim(),
      seasons:existingId ? (seriesItems.find(series => series.id === existingId)?.seasons || []) : []
    });
    if (!item.title) return;
    const index = seriesItems.findIndex(series => series.id === item.id);
    if (index >= 0) seriesItems[index] = item;
    else seriesItems.push(item);
    seriesItems.sort((a,b) => a.title.localeCompare(b.title,"pt-BR"));
    saveDraft();
    resetForm();
    setStatus("Série " + item.id + " salva no rascunho local. Ainda não foi publicada.");
  });

  $("newSeries").addEventListener("click", resetForm);
  $("seriesSearch").addEventListener("input", render);
  $("bulkSeriesSelect").addEventListener("change", () => { $("bulkSeasonSelect").value = ""; render(); });
  $("bulkImportFile").addEventListener("change", async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try { $("bulkEpisodeLinks").value = await file.text(); setStatus("Arquivo " + file.name + " carregado. Confira série e temporada e clique em Importar episódios."); }
    catch (_) { setStatus("Não foi possível ler o arquivo selecionado.", true); }
  });
  $("bulkEpisodeForm").addEventListener("submit", event => {
    event.preventDefault();
    const item = seriesItems.find(entry => entry.id === $("bulkSeriesSelect").value);
    const season = item && item.seasons.find(entry => entry.id === $("bulkSeasonSelect").value);
    if (!item) return setStatus("Selecione a série.", true);
    if (!season) return setStatus("Selecione a temporada.", true);
    const result = addBulkEpisodes(item, season, $("bulkEpisodeLinks").value, $("bulkEpisodeFormat").value);
    if (result.added) { $("bulkEpisodeLinks").value = ""; $("bulkImportFile").value = ""; }
  });
  function addBulkEpisodes(item, season, sourceText, selectedFormat) {
    const lines = String(sourceText || "").split(/\\r?\\n/);
    const format = String(selectedFormat || "mkv").toLowerCase();
    const known = new Set(Object.values(seriesLinks).map(value => String(value).trim()));
    let number = nextEpisodeNumber(season), added = 0;
    const errors = [];
    for (let i=0;i<lines.length;i++) {
      const line=lines[i].trim();
      if (!line || line.startsWith("#")) continue;
      const split=line.indexOf("|");
      const title=split>=0 ? line.slice(0,split).trim() : "";
      const driveUrl=split>=0 ? line.slice(split+1).trim() : line;
      try { const u=new URL(driveUrl); if (!/^https?:$/.test(u.protocol)) throw Error(); }
      catch (_) { errors.push(i+1); continue; }
      if (known.has(driveUrl)) { errors.push(i+1+" (repetido)"); continue; }
      const episode={id:season.id+"-E"+String(number).padStart(3,"0"),number,title:title||("Episódio "+String(number).padStart(3,"0")),url:makeEpisodeFantasyUrl(item,season,number,format),format,duration:""};
      seriesLinks[episode.url]=driveUrl; known.add(driveUrl); season.episodes.push(episode); number++; added++;
    }
    if (!added) { setStatus("Nenhum episódio importado. Confira o arquivo: um link por linha.",true); return {added:0}; }
    season.episodes.sort((x,y)=>x.number-y.number); saveDraft();
    setStatus(added+" episódio(s) importado(s) para "+item.title+", T"+String(season.number).padStart(2,"0")+"."+(errors.length?" Linhas ignoradas: "+errors.join(", ")+".":""));
    return {added};
  }

  $("seriesList").addEventListener("click", event => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.editSeries) return editSeries(target.dataset.editSeries);

    if (target.dataset.deleteSeries) {
      const id = target.dataset.deleteSeries;
      const item = seriesItems.find(series => series.id === id);
      if (!item) return;
      if (!window.confirm("Excluir a série " + item.title + " e todas as suas temporadas e episódios do rascunho?")) return;
      item.seasons.forEach(season => season.episodes.forEach(removeEpisodeMapping));
      seriesItems = seriesItems.filter(series => series.id !== id);
      saveDraft();
      setStatus("Série removida do rascunho local. A publicação ainda não foi alterada.");
      return;
    }

    if (target.dataset.addSeason) {
      const item = seriesItems.find(series => series.id === target.dataset.addSeason);
      if (!item) return;
      const number = nextSeasonNumber(item);
      item.seasons.push({id:item.id + "-T" + String(number).padStart(2,"0"),number,episodes:[]});
      saveDraft();
      setStatus("Temporada T" + String(number).padStart(2,"0") + " adicionada ao rascunho.");
      return;
    }

    if (target.dataset.deleteSeason) {
      const seasonId = target.dataset.deleteSeason;
      const item = seriesItems.find(series => series.seasons.some(season => season.id === seasonId));
      if (!item) return;
      const season = item.seasons.find(entry => entry.id === seasonId);
      if (!window.confirm("Excluir a temporada T" + String(season.number).padStart(2,"0") + " e seus episódios do rascunho?")) return;
      item.seasons = item.seasons.filter(entry => {
        if (entry.id !== seasonId) return true;
        entry.episodes.forEach(removeEpisodeMapping);
        return false;
      });
      saveDraft();
      setStatus("Temporada removida do rascunho local.");
      return;
    }

    if (target.dataset.saveEpisode) {
      const row = target.closest("[data-episode-row]");
      const item = seriesItems.find(series => series.seasons.some(season => season.episodes.some(ep => ep.id === target.dataset.saveEpisode)));
      if (!item || !row) return;
      const season = item.seasons.find(entry => entry.episodes.some(ep => ep.id === target.dataset.saveEpisode));
      const episode = season.episodes.find(ep => ep.id === target.dataset.saveEpisode);
      const newNumber = Math.max(1,Number(row.querySelector("[data-episode-number]").value) || 1);
      if (season.episodes.some(ep => ep.id !== episode.id && Number(ep.number) === newNumber)) return setStatus("Este número de episódio já existe nesta temporada.",true);
      episode.title = row.querySelector("[data-episode-title]").value.trim();
      const oldFantasyUrl = episode.url;
      const previousDriveUrl = seriesLinks[oldFantasyUrl] || "";
      const driveUrl = row.querySelector("[data-episode-drive-url]").value.trim() || previousDriveUrl;
      episode.number = newNumber;
      episode.format = row.querySelector("[data-episode-format]").value;
      if (previousDriveUrl || driveUrl) episode.url = makeEpisodeFantasyUrl(item,season,newNumber,episode.format);
      episode.duration = row.querySelector("[data-episode-duration]").value.trim();
      if (!episode.title || !episode.url) return setStatus("Informe título e link fantasia do episódio.",true);
      if (driveUrl) seriesLinks[episode.url] = driveUrl;
      else delete seriesLinks[episode.url];
      if (oldFantasyUrl !== episode.url) delete seriesLinks[oldFantasyUrl];
      season.episodes.sort((a,b) => a.number - b.number);
      saveDraft();
      setStatus("Episódio atualizado no rascunho local.");
      return;
    }

    if (target.dataset.deleteEpisode) {
      const episodeId = target.dataset.deleteEpisode;
      const item = seriesItems.find(series => series.seasons.some(season => season.episodes.some(ep => ep.id === episodeId)));
      if (!item) return;
      item.seasons.forEach(season => {
        season.episodes = season.episodes.filter(ep => {
          if (ep.id !== episodeId) return true;
          removeEpisodeMapping(ep);
          return false;
        });
      });
      saveDraft();
      setStatus("Episódio removido do rascunho local.");
    }
  });

  $("seriesList").addEventListener("submit", event => {
    const form = event.target.closest("[data-add-episode]");
    if (!form) return;
    event.preventDefault();
    const seasonId = form.dataset.addEpisode;
    const item = seriesItems.find(series => series.seasons.some(season => season.id === seasonId));
    if (!item) return;
    const season = item.seasons.find(entry => entry.id === seasonId);
    const data = new FormData(form);
    const number = Number(data.get("number")) || nextEpisodeNumber(season);
    const episode = {
      id:season.id + "-E" + String(number).padStart(3,"0"),
      number,
      title:String(data.get("title") || "").trim(),
      url:makeEpisodeFantasyUrl(item,season,number,String(data.get("format")||"mkv")),
      format:String(data.get("format")||"mkv"),
      duration:String(data.get("duration") || "").trim()
    };
    const driveUrl=String(data.get("driveUrl") || "").trim();
    if (!episode.title || !driveUrl) return setStatus("Informe título e link real do Google Drive.",true);
    if (season.episodes.some(entry => entry.number === number)) return setStatus("Este número de episódio já existe nesta temporada.",true);
    seriesLinks[episode.url]=driveUrl;
    season.episodes.push(episode);
    season.episodes.sort((a,b) => a.number - b.number);
    saveDraft();
    setStatus("Episódio " + String(number).padStart(2,"0") + " adicionado ao rascunho.");
  });

  async function publishSeries() {
    const token = $("seriesGithubToken").value.trim();
    if (!token) {
      setPublishStatus("ERRO: informe o token do GitHub.");
      $("seriesGithubToken").focus();
      return;
    }
    const button = $("publishSeries");
    button.disabled = true;
    button.textContent = "Publicando...";
    try {
      const apiBase = "https://api.github.com/repos/" + REPO + "/contents/";
      const headers = {
        "Accept":"application/vnd.github+json",
        "Authorization":"Bearer " + token,
        "X-GitHub-Api-Version":"2022-11-28"
      };
      async function readRepoFile(path) {
        const response=await fetch(apiBase+encodeURIComponent(path).replace(/%2F/g,"/"),{headers,cache:"no-store"});
        if(response.status===404)return null;
        if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error("Leitura de "+path+" recusada ("+response.status+"): "+(detail.message||response.statusText));}
        return response.json();
      }
      function decodeRepoFile(file) {
        const binary=atob(String(file.content||"").replace(/\s/g,""));
        const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0));
        return new TextDecoder().decode(bytes);
      }
      function encodeRepoText(value) {
        const bytes=new TextEncoder().encode(value);
        let binary="";
        bytes.forEach(byte=>{binary+=String.fromCharCode(byte);});
        return btoa(binary);
      }
      async function writeRepoFile(path,value,message) {
        const current=await readRepoFile(path);
        const payload={message,content:encodeRepoText(value)};
        if(current&&current.sha)payload.sha=current.sha;
        const response=await fetch(apiBase+encodeURIComponent(path).replace(/%2F/g,"/"),{
          method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(payload)
        });
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error("Publicação de "+path+" recusada ("+response.status+"): "+(result.message||response.statusText));
        return result;
      }
      setPublishStatus("Lendo o catálogo de séries e os mapas independentes...");
      const currentFile = await readRepoFile(CATALOG_PATH);
      if(!currentFile)throw new Error(CATALOG_PATH+" não encontrado no GitHub.");
      const currentData = JSON.parse(decodeRepoFile(currentFile));
      const payload = {
        ...currentData,
        version:2,
        category:"SERIES",
        updated_at:new Date().toISOString(),
        videos:Array.isArray(currentData.videos) ? currentData.videos : [],
        series:seriesItems.map(normalizeSeries)
      };
      setPublishStatus("Publicando primeiro o mapa independente das séries...");
      await writeRepoFile(MAP_PATH,JSON.stringify(seriesLinks,null,2),"Atualiza mapa independente de links das séries");
      setPublishStatus("Gerando arquivo separado de regras para o Netlify...");
      await writeRepoFile(REDIRECTS_PATH,buildSeriesRedirects(),"Atualiza regras-fonte independentes de redirecionamento das séries");
      setPublishStatus("Gerando lista_fantasia_series.txt...");
      await writeRepoFile(LIST_PATH,buildSeriesFantasyList(),"Atualiza lista independente de links fantasia das séries");
      setPublishStatus("Publicando o catálogo de séries por último...");
      await writeRepoFile(CATALOG_PATH,JSON.stringify(payload,null,2),"Atualiza catálogo independente de séries do LUMITUBE");
      setPublishStatus("Conferindo catálogo e mapa publicados...");
      const verifiedFile=await readRepoFile(CATALOG_PATH);
      const verifiedData=JSON.parse(decodeRepoFile(verifiedFile));
      const verifiedMapFile=await readRepoFile(MAP_PATH);
      const verifiedMap=JSON.parse(decodeRepoFile(verifiedMapFile));
      const expectedIds = seriesItems.map(item => item.id).sort();
      const actualIds = (verifiedData.series || []).map(item => String(item.id)).sort();
      if (JSON.stringify(expectedIds) !== JSON.stringify(actualIds)) throw new Error("A conferência encontrou diferenças nos IDs publicados.");
      if (JSON.stringify(Object.keys(seriesLinks).sort()) !== JSON.stringify(Object.keys(verifiedMap).sort())) throw new Error("A conferência encontrou diferenças no mapa de links das séries.");
      localStorage.removeItem(DRAFT_KEY);
      localStorage.removeItem(DRAFT_MAP_KEY);
      publishedCatalog = verifiedData;
      seriesLinks = verifiedMap;
      setPublishStatus("SUCESSO: "+actualIds.length+" série(s), "+Object.keys(verifiedMap).length+" link(s), mapa e regras-fonte independentes publicados. As regras ainda precisam ser incorporadas ao _redirects ativo do Netlify.");
      setStatus("Catálogo de séries, mapa, lista fantasia e arquivo-fonte de redirecionamentos publicados separadamente.");
    } catch (error) {
      setPublishStatus("FALHA NA PUBLICAÇÃO: " + (error.message || String(error)));
    } finally {
      button.disabled = false;
      button.textContent = "Publicar séries no GitHub";
    }
  }

  $("publishSeries").addEventListener("click",publishSeries);
  loadCatalog();
})();