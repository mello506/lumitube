(() => {
  "use strict";

  const REPO = "mello506/lumitube";
  const CATALOG_PATH = "catalog_series.json";
  const DRAFT_KEY = "lumitube_series_admin_draft_v1";
  const SEQUENCE_KEY = "lumitube_series_last_id_v1";
  const $ = (id) => document.getElementById(id);
  let publishedCatalog = {version:2,category:"SERIES",videos:[],series:[]};
  let seriesItems = [];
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
    render();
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
      const saved = localStorage.getItem(DRAFT_KEY);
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

    $("seriesList").innerHTML = filtered.length ? filtered.map(item => {
      const poster = item.poster ? '<img src="' + escapeHtml(item.poster) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : "";
      const seasonMarkup = item.seasons.length ? item.seasons.map(season => {
        const episodesMarkup = season.episodes.length ? season.episodes.map(episode =>
          '<div class="series-episode" data-episode-row="' + escapeHtml(episode.id) + '">' +
            '<input data-episode-number value="' + escapeHtml(episode.number) + '" type="number" min="1" aria-label="Número do episódio">' +
            '<input data-episode-title value="' + escapeHtml(episode.title) + '" maxlength="140" aria-label="Título do episódio">' +
            '<input data-episode-url value="' + escapeHtml(episode.url) + '" type="url" aria-label="Link do episódio">' +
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
            '<input name="url" type="url" placeholder="Link fantasia / URL" required>' +
            '<input name="duration" maxlength="20" placeholder="Duração">' +
            '<button class="button button-primary" type="submit">Adicionar episódio</button>' +
          '</form></section>';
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

  $("seriesList").addEventListener("click", event => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.editSeries) return editSeries(target.dataset.editSeries);

    if (target.dataset.deleteSeries) {
      const id = target.dataset.deleteSeries;
      const item = seriesItems.find(series => series.id === id);
      if (!item) return;
      if (!window.confirm("Excluir a série " + item.title + " e todas as suas temporadas e episódios do rascunho?")) return;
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
      item.seasons = item.seasons.filter(entry => entry.id !== seasonId);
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
      episode.number = Math.max(1,Number(row.querySelector("[data-episode-number]").value) || 1);
      episode.title = row.querySelector("[data-episode-title]").value.trim();
      episode.url = row.querySelector("[data-episode-url]").value.trim();
      episode.duration = row.querySelector("[data-episode-duration]").value.trim();
      if (!episode.title || !episode.url) return setStatus("Informe título e link do episódio.",true);
      season.episodes.sort((a,b) => a.number - b.number);
      saveDraft();
      setStatus("Episódio atualizado no rascunho local.");
      return;
    }

    if (target.dataset.deleteEpisode) {
      const episodeId = target.dataset.deleteEpisode;
      const item = seriesItems.find(series => series.seasons.some(season => season.episodes.some(ep => ep.id === episodeId)));
      if (!item) return;
      item.seasons.forEach(season => { season.episodes = season.episodes.filter(ep => ep.id !== episodeId); });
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
      url:String(data.get("url") || "").trim(),
      duration:String(data.get("duration") || "").trim()
    };
    if (!episode.title || !episode.url) return setStatus("Informe título e link do episódio.",true);
    if (season.episodes.some(entry => entry.number === number)) return setStatus("Este número de episódio já existe nesta temporada.",true);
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
      const url = "https://api.github.com/repos/" + REPO + "/contents/" + CATALOG_PATH;
      const headers = {
        "Accept":"application/vnd.github+json",
        "Authorization":"Bearer " + token,
        "X-GitHub-Api-Version":"2022-11-28"
      };
      setPublishStatus("Lendo o catálogo atual para preservar os dados existentes...");
      const currentResponse = await fetch(url,{headers,cache:"no-store"});
      if (!currentResponse.ok) {
        const detail = await currentResponse.json().catch(() => ({}));
        throw new Error("Leitura do catálogo recusada (" + currentResponse.status + "): " + (detail.message || currentResponse.statusText));
      }
      const currentFile = await currentResponse.json();
      const binary = atob(String(currentFile.content || "").replace(/\s/g,""));
      const bytes = Uint8Array.from(binary,character => character.charCodeAt(0));
      const currentText = new TextDecoder().decode(bytes);
      const currentData = JSON.parse(currentText);
      const payload = {
        ...currentData,
        version:2,
        category:"SERIES",
        updated_at:new Date().toISOString(),
        videos:Array.isArray(currentData.videos) ? currentData.videos : [],
        series:seriesItems.map(normalizeSeries)
      };
      const encodedBytes = new TextEncoder().encode(JSON.stringify(payload,null,2));
      let binaryOutput = "";
      encodedBytes.forEach(byte => { binaryOutput += String.fromCharCode(byte); });
      const content = btoa(binaryOutput);
      setPublishStatus("Enviando catalog_series.json...");
      const saveResponse = await fetch(url,{
        method:"PUT",
        headers:{...headers,"Content-Type":"application/json"},
        body:JSON.stringify({
          message:"Atualiza cadastro manual de séries do LUMITUBE",
          content,
          sha:currentFile.sha
        })
      });
      const saved = await saveResponse.json().catch(() => ({}));
      if (!saveResponse.ok) throw new Error("Publicação recusada (" + saveResponse.status + "): " + (saved.message || saveResponse.statusText));
      setPublishStatus("Conferindo a publicação no GitHub...");
      const verifyResponse = await fetch(url + "?ref=main&verify=" + Date.now(),{headers,cache:"no-store"});
      if (!verifyResponse.ok) throw new Error("Não foi possível confirmar a publicação (" + verifyResponse.status + ").");
      const verifiedFile = await verifyResponse.json();
      const verifiedBinary = atob(String(verifiedFile.content || "").replace(/\s/g,""));
      const verifiedBytes = Uint8Array.from(verifiedBinary,character => character.charCodeAt(0));
      const verifiedData = JSON.parse(new TextDecoder().decode(verifiedBytes));
      const expectedIds = seriesItems.map(item => item.id).sort();
      const actualIds = (verifiedData.series || []).map(item => String(item.id)).sort();
      if (JSON.stringify(expectedIds) !== JSON.stringify(actualIds)) throw new Error("A conferência encontrou diferenças nos IDs publicados.");
      localStorage.removeItem(DRAFT_KEY);
      publishedCatalog = verifiedData;
      setPublishStatus("SUCESSO: " + actualIds.length + " série(s) publicadas e confirmadas em catalog_series.json.");
      setStatus("Publicação manual confirmada. O catálogo de séries foi atualizado no GitHub.");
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