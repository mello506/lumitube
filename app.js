(() => {
  "use strict";

  const STORAGE_KEY = "lumitube_local_videos_v1";
  const DRAFT_STORAGE_KEY = "lumitube_shared_catalog_draft_v1";
  const DRAFT_SYNC_KEY = "lumitube_catalog_initial_sync_v2";
  const COLLECTION_META_KEY = "lumitube_collection_metadata_v1";
  const PAGE_PARAMS = new URLSearchParams(window.location.search);
  const IS_ADMIN = PAGE_PARAMS.get("modo") === "admin";
  const COLLECTION_TAB_NAME = String(PAGE_PARAMS.get("colecao") || "").trim();
  const COLLECTION_TAB_TYPE = String(PAGE_PARAMS.get("tipo") || "FILMES").toUpperCase();
  const IS_COLLECTION_TAB = Boolean(COLLECTION_TAB_NAME);
  const GITHUB_REPO = "mello506/lumitube";
  const CPANEL_UPLOAD_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
  const CPANEL_MAP_FILES = [
    {type:"FILMES",source:"mapa_links.json",target:"mapa_links_filmes.json"},
    {type:"SERIES",source:"mapa_links_series.json",target:"mapa_links_series.json"},
    {type:"NOVELAS",source:"mapa_links_novelas.json",target:"mapa_links_novelas.json"},
    {type:"DESENHOS",source:"mapa_links_desenhos.json",target:"mapa_links_desenhos.json"},
    {type:"ANIMES",source:"mapa_links_animes.json",target:"mapa_links_animes.json"}
  ];
  const CATALOG_FILES = { FILMES:"catalog_filmes.json", SERIES:"catalog_series.json", NOVELAS:"catalog_novelas.json", DESENHOS:"catalog_desenhos.json", ANIMES:"catalog_animes.json" };
  const CONTENT_TYPES = Object.keys(CATALOG_FILES);
  const $ = (id) => document.getElementById(id);
  const published = [];
  let publishedSeries = [];
  let publishedSeriesByType = { SERIES:[], NOVELAS:[], DESENHOS:[], ANIMES:[] };
  let activeSeasonNumber = 1;
  let activeCollectionSeriesId = "";
  let localVideos = (IS_ADMIN || IS_COLLECTION_TAB) ? loadDraftVideos() : [];
  let activeMain = IS_COLLECTION_TAB && COLLECTION_TAB_TYPE !== "FILMES" ? "SERIES" : "FILMES", activeSeriesType = CONTENT_TYPES.includes(COLLECTION_TAB_TYPE) && COLLECTION_TAB_TYPE !== "FILMES" ? COLLECTION_TAB_TYPE : "SERIES", activeMode = IS_COLLECTION_TAB ? "collection" : "", activeValue = COLLECTION_TAB_NAME, activeView = IS_COLLECTION_TAB ? "results" : "home";
  let toastTimer;
  let collectionMetadata = {};

  function normalizeVideo(video) {
    const item = { ...video };
    item.type = CONTENT_TYPES.includes(String(item.type || "").toUpperCase()) ? String(item.type).toUpperCase() : "FILMES";
    item.collection = String(item.collection || "");
    item.genre = String(item.genre || item.category || "");
    item.category = item.genre;
    item.featured = item.featured === true;
    const first = String(item.title || "").trim().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").charAt(0).toUpperCase();
    item.letter = String(item.letter || first || "#").toUpperCase().slice(0,1);
    if (!/^[A-Z]$/.test(item.letter)) item.letter = "#";
    return item;
  }
  function displayVideoTitle(video) {
    const title = String(video && video.title || "").trim();
    const year = String(video && (video.year || video.ano) || "").trim();
    if (!/^\d{4}$/.test(year) || new RegExp("(?:^|\\D)" + year + "(?:$|\\D)").test(title)) return title;
    return title + " (" + year + ")";
  }

  function currentType() { return activeMain === "FILMES" ? "FILMES" : activeSeriesType; }

  function loadDraftVideos() {
    try {
      const value = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value.map(normalizeVideo) : [];
    } catch {
      return [];
    }
  }

  function saveLocalVideos() {
    if (!IS_ADMIN) return;
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(localVideos));
    render();
    renderAdminList();
    renderCollectionManager();
  }

  function allVideos() {
    if (IS_ADMIN) return localVideos;
    if (IS_COLLECTION_TAB && localVideos.length) {
      const merged = new Map(published.map(video => [String(video.id), normalizeVideo(video)]));
      localVideos.forEach(localVideo => {
        const local = normalizeVideo(localVideo);
        const remote = merged.get(String(local.id));
        if (!remote) {
          merged.set(String(local.id), local);
          return;
        }
        merged.set(String(local.id), {
          ...remote,
          ...local,
          collection: String(local.collection || remote.collection || ""),
          poster: String(local.poster || remote.poster || ""),
          genre: String(local.genre || remote.genre || ""),
          description: String(local.description || remote.description || ""),
          url: String(local.url || remote.url || "")
        });
      });
      return [...merged.values()];
    }
    return published;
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
    const status = $("adminActionStatus");
    if (status && IS_ADMIN) {
      status.textContent = message;
      status.classList.remove("hidden");
      status.classList.toggle("status-error", /falha|inválid|informe|não foi possível|limite atingido/i.test(message));
      status.classList.toggle("status-success", !status.classList.contains("status-error"));
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 6500);
  }

  function collectionMetaFor(name) {
    return collectionMetadata[String(name || "").trim()] || { description: "", fanart: "" };
  }

  function collectionMovieCard(video) {
    const poster=video.poster?'<img src="'+escapeHtml(video.poster)+'" alt="" loading="lazy" onerror="this.remove()">':'<span class="poster-fallback">▶</span>';
    if(video.type!=="FILMES")return '<article class="video-card series-catalog-card" data-open-series="'+escapeHtml(video.id)+'"><div class="poster">'+poster+'<div class="play-overlay"><span>›</span></div></div><div class="video-meta"><h3>'+escapeHtml(displayVideoTitle(video))+'</h3><p>'+escapeHtml(({SERIES:"Série",DESENHOS:"Desenho",ANIMES:"Anime",NOVELAS:"Novela"}[video.type]||video.type))+'</p></div></article>';
    return '<article class="video-card" data-play="'+escapeHtml(video.id)+'"><div class="poster">'+poster+'<div class="play-overlay"><span>▶</span></div></div><div class="video-meta"><h3>'+escapeHtml(displayVideoTitle(video))+'</h3></div></article>';
  }
  function publishedSeriesVideos(type=activeSeriesType){return (publishedSeriesByType[type]||[]).map(item=>normalizeVideo({id:item.id,title:item.title,year:item.year,poster:item.poster,fanart:item.fanart,genre:item.genres,description:item.description,type:item.type||type,collection:item.collection||"",featured:item.featured===true,is_series:true}));}
  function findPublishedSeries(id,type=""){const types=type?[type]:Object.keys(publishedSeriesByType);for(const key of types){const found=(publishedSeriesByType[key]||[]).find(item=>String(item.id)===String(id));if(found)return found;}return null;}
  function allCollectionItems(){const flat=allVideos().map(normalizeVideo).filter(video=>video.type==="FILMES"||!video.is_series);const series=Object.keys(publishedSeriesByType).flatMap(type=>publishedSeriesVideos(type));return [...flat,...series];}

  function renderCollectionDetail(videos, name) {
    const meta = collectionMetaFor(name);
    const art = meta.fanart
      ? '<img class="collection-hero-art" src="' + escapeHtml(meta.fanart) + '" alt="" onerror="this.remove()">'
      : '<div class="collection-hero-placeholder"></div>';
    const description = meta.description
      ? '<p>' + escapeHtml(meta.description) + '</p>'
      : '<p>Explore os filmes desta coleção.</p>';
    const back='<div class="collection-page-toolbar"><button class="button button-outline" type="button" data-close-collection>← Voltar ao LUMITUBE</button></div>';
    const cards=videos.map(collectionMovieCard).join("");
    const count=videos.length+(videos.length===1?" conteúdo":" conteúdos");
    return back+'<section class="collection-hero">'+art+'<div class="collection-hero-shade"></div><div class="collection-hero-copy"><span class="eyebrow">COLEÇÃO</span><h2>'+escapeHtml(name)+'</h2>'+description+'<span class="collection-film-count">'+count+'</span></div></section><section class="collection-posters-section" aria-label="Conteúdos da coleção"><div class="collection-posters-heading"><h2>Conteúdos da coleção</h2></div><div class="collection-movie-grid">'+cards+'</div></section>';
  }

  function episodeThumbnailUrl(series, episode) {
    const category = series.type || activeSeriesType;
    const number = Number(episode.thumbnail);
    if (!Number.isInteger(number) || number < 1) return "";
    const digits = category === "NOVELAS" ? 3 : 2;
    return "https://luminart.online/Add-on-v19/3-SRS-ICON/SRS-TUBE/" + String(number).padStart(digits, "0") + "-thumb.png";
  }

  function renderSeriesDetail(series) {
    const seasons=Array.isArray(series.seasons)?series.seasons:[];
    if(!seasons.some(season=>Number(season.number)===activeSeasonNumber)) activeSeasonNumber=seasons.length?Number(seasons[0].number):1;
    const season=seasons.find(item=>Number(item.number)===activeSeasonNumber)||seasons[0];
    const art=series.fanart
      ? '<img class="collection-hero-art" src="'+escapeHtml(series.fanart)+'" alt="" onerror="this.remove()">'
      : '<div class="collection-hero-placeholder"></div>';
    const categoryLabel=({SERIES:"SÉRIE",DESENHOS:"DESENHO",ANIMES:"ANIME",NOVELAS:"NOVELA"}[series.type||activeSeriesType]||"SÉRIE");
    const description=series.description?'<p>'+escapeHtml(series.description)+'</p>':'<p>Explore as temporadas e os episódios desta obra.</p>';
    const episodeCount=seasons.reduce((n,item)=>n+(item.episodes||[]).length,0);
    const seasonOptions=seasons.map(item=>'<option value="'+Number(item.number)+'" '+(Number(item.number)===Number(season?.number)?'selected':'')+'>Temporada T'+String(item.number).padStart(2,"0")+'</option>').join("");
    const episodes=season?(season.episodes||[]).slice().sort((a,b)=>Number(a.number)-Number(b.number)):[];
    const cards=episodes.map(episode=>{
      const thumb=episodeThumbnailUrl(series,episode);
      const episodeDigits=(series.type||activeSeriesType)==="NOVELAS"?3:2;
      const episodeNumber="EP "+String(episode.number).padStart(episodeDigits,"0")+(episode.number_end&&Number(episode.number_end)!==Number(episode.number)?"–"+String(episode.number_end).padStart(episodeDigits,"0"):"");
      const poster=thumb
        ? '<img src="'+escapeHtml(thumb)+'" alt="'+escapeHtml(episode.title||episodeNumber)+'" loading="lazy" onerror="this.parentElement.innerHTML=\'<span class="poster-fallback">▶</span>\'">'
        : '<span class="poster-fallback">▶</span>';
      return '<button class="video-card series-episode-poster" type="button" data-series-episode="'+escapeHtml(episode.id)+'"><div class="poster">'+poster+'<div class="play-overlay"><span>▶</span></div></div><div class="video-meta"><h3>'+escapeHtml(episode.title||"Episódio")+'</h3></div></button>';
    }).join("");
    const back=activeCollectionSeriesId?'<button class="button button-outline" type="button" data-back-collection-series>← Voltar à coleção</button>':'<button class="button button-outline" type="button" data-back-series>← Voltar ao catálogo</button>';
    return '<div class="collection-page-toolbar">'+back+'</div>'+
      '<section class="collection-hero">'+art+'<div class="collection-hero-shade"></div><div class="collection-hero-copy"><span class="eyebrow">'+categoryLabel+'</span><h2>'+escapeHtml(series.title)+'</h2>'+description+'<span class="collection-film-count">'+episodeCount+(episodeCount===1?' arquivo':' arquivos')+'</span></div></section>'+
      '<section class="collection-posters-section series-episodes-section"><div class="series-season-picker"><h2>Temporadas e episódios</h2><select id="publicSeriesSeason" aria-label="Selecionar temporada" '+(seasons.length?'':'disabled')+'>'+ (seasonOptions||'<option>Sem temporadas</option>')+'</select></div>'+
      '<div class="collection-movie-grid series-episode-posters">'+(cards||'<p class="selection-empty">Esta temporada ainda não possui episódios cadastrados.</p>')+'</div></section>';
  }

  function openCollectionTab(name) {
    const url = new URL(window.location.href);
    url.searchParams.delete("modo");
    url.searchParams.set("colecao", name);
    url.searchParams.set("tipo", currentType());
    const tab = window.open(url.toString(), "_blank");
    if (!tab) showToast("O navegador bloqueou a nova aba. Permita pop-ups para o LUMITUBE.");
  }

  function closeCollectionTab() {
    if (window.opener && !window.opener.closed) window.close();
    else window.location.href = "./";
  }

  function render() {
    if (IS_COLLECTION_TAB) document.body.classList.add("collection-standalone");
    const query = IS_COLLECTION_TAB ? "" : $("searchInput").value.trim().toLocaleLowerCase("pt-BR");
    const type=currentType();
    const seriesMode=activeMain!=="FILMES";
    const pool=seriesMode?[...allVideos().map(normalizeVideo).filter(v=>v.type===type&&!v.is_series),...publishedSeriesVideos(type)]:allVideos().map(normalizeVideo).filter(v=>v.type===type);
    const collectionItems=activeMode==="collection"&&activeValue?allCollectionItems().filter(item=>item.collection===activeValue):[];
    const searching=Boolean(query);
    let videos=[];
    if(searching) {
      videos=pool.filter(v=>[v.title,v.year,v.collection,v.genre,v.description].join(" ").toLocaleLowerCase("pt-BR").includes(query));
    } else if(activeView==="results" && activeMode==="catalog") {
      videos=pool.slice();
    } else if(activeView==="results" && activeValue && activeMode!=="series") {
      videos=pool.filter(v=>activeMode==="collection"?v.collection===activeValue:activeMode==="genre"?v.genre===activeValue:activeMode==="letter"?v.letter===activeValue:false);
    }
    const selectedSeries=activeCollectionSeriesId?findPublishedSeries(activeCollectionSeriesId):(seriesMode&&activeMode==="series"&&activeView==="results"?findPublishedSeries(activeValue,activeSeriesType):null);
    const showResults=searching || (activeView==="results" && !selectedSeries);
    const showCollectionDetail=!searching&&activeMode==="collection"&&activeView==="results"&&!activeCollectionSeriesId;
    const showSeriesDetail=Boolean(selectedSeries)&&!searching;
    document.body.classList.toggle("series-standalone",showSeriesDetail&&!IS_COLLECTION_TAB);
    renderFeaturedHome(!searching && activeView==="home");
    $("videoGrid").innerHTML=seriesMode
      ? videos.map(v=>{
          const poster=v.poster?'<img src="'+escapeHtml(v.poster)+'" alt="" loading="lazy" onerror="this.remove()">':'<span class="poster-fallback">▶</span>';
          const count=(findPublishedSeries(v.id,type)?.seasons||[]).reduce((n,season)=>n+(season.episodes||[]).length,0);
          return '<article class="video-card series-catalog-card" data-open-series="'+escapeHtml(v.id)+'"><div class="poster">'+poster+'<div class="play-overlay"><span>›</span></div></div><div class="video-meta"><h3>'+escapeHtml(displayVideoTitle(v))+'</h3><p>'+escapeHtml((v.genre||"Série")+(v.year?" · "+v.year:"")+" · "+count+" episódio(s)")+'</p></div></article>';
        }).join("")
      : videos.map(v=>{
          const poster=v.poster?'<img src="'+escapeHtml(v.poster)+'" alt="" loading="lazy" onerror="this.remove()">':'<span class="poster-fallback">▶</span>';
          const details=[v.collection,v.genre,v.duration].filter(Boolean).join(" · ");
          return '<article class="video-card" data-play="'+escapeHtml(v.id)+'"><div class="poster">'+poster+'<div class="play-overlay"><span>▶</span></div></div><div class="video-meta"><h3>'+escapeHtml(displayVideoTitle(v))+'</h3><p>'+escapeHtml(details||type)+'</p></div></article>';
        }).join("");
    $("videoGrid").classList.toggle("hidden",!showResults||videos.length===0||showCollectionDetail||showSeriesDetail);
    $("collectionDetail").innerHTML=showSeriesDetail?renderSeriesDetail(selectedSeries):showCollectionDetail?renderCollectionDetail(collectionItems,activeValue):"";
    $("collectionDetail").classList.toggle("hidden",!showCollectionDetail&&!showSeriesDetail);
    $("selectionView").classList.toggle("hidden",showResults || showSeriesDetail || activeView==="home");
    $("resultsToolbar").classList.toggle("hidden",!showResults);
    $("emptyState").classList.toggle("hidden",!showResults||(showCollectionDetail?collectionItems.length>0:videos.length>0));
    $("resultCount").textContent=showSeriesDetail
      ? (selectedSeries.seasons||[]).reduce((n,season)=>n+(season.episodes||[]).length,0)+" arquivos"
      : showCollectionDetail?collectionItems.length+(collectionItems.length===1?" conteúdo":" conteúdos"):showResults?videos.length+(videos.length===1?" vídeo":" vídeos"):"";
    const hasCatalog=seriesMode?pool.length>0:allVideos().length>0;
    $("emptyState").querySelector("h3").textContent=hasCatalog?"Nenhum conteúdo encontrado":(IS_ADMIN?"Biblioteca pronta para cadastro":"Biblioteca em preparação");
    $("emptyState").querySelector("p").textContent=hasCatalog?"Não há resultados para esta seleção.":(IS_ADMIN?"Adicione conteúdos e publique os catálogos.":"O administrador ainda não publicou conteúdos.");
    $("emptyAdd").classList.toggle("hidden",!IS_ADMIN||!showResults||videos.length>0);
    $("libraryTitle").textContent=searching?"Resultados da busca":(activeMain==="FILMES"?"Filmes":({SERIES:"Séries",NOVELAS:"Novelas",DESENHOS:"Desenhos",ANIMES:"Animes"}[activeSeriesType]));
    $("selectionLabel").textContent=searching?"Busca: "+$("searchInput").value.trim():(showSeriesDetail?"Série: "+selectedSeries.title:(activeMode==="letter"?"Letra ":activeMode==="genre"?"Gênero: ":"Coleção: ")+activeValue);
    $("backToSelection").textContent=searching?"← Voltar ao catálogo":(showCollectionDetail?"← Voltar às coleções":"← Voltar às opções");
    renderNavigation(pool,searching);
  }

  function renderFeaturedHome(show) {
    const section=$("featuredHome");
    section.classList.toggle("hidden",!show);
    if(!show)return;
    const all=allVideos().map(normalizeVideo);
    const videos=activeMain==="FILMES"?all:all.filter(video=>video.type===activeSeriesType);
    const pick=items=>{
      const selected=items.filter(v=>v.featured);
      return (selected.length?selected:items).slice(0,10);
    };
    const movies=pick(videos.filter(v=>v.type==="FILMES"));
    const series=pick(videos.filter(v=>v.type!=="FILMES"));
    const card=v=>{
      const poster=v.poster
        ? '<img src="'+escapeHtml(v.poster)+'" alt="'+escapeHtml(v.title)+'" loading="lazy" onerror="this.remove()">'
        : '<div class="featured-poster-placeholder"><span>▶</span><strong>'+escapeHtml(displayVideoTitle(v))+'</strong></div>';
      const action=v.type==="FILMES"?'data-play="'+escapeHtml(v.id)+'"':'data-open-series="'+escapeHtml(v.id)+'" data-series-type="'+escapeHtml(v.type)+'"';
      return '<article class="featured-card" '+action+'><div class="poster">'+poster+'</div><div class="video-meta"><h3>'+escapeHtml(displayVideoTitle(v))+'</h3></div></article>';
    };
    $("featuredMovies").innerHTML=movies.map(card).join("");
    $("featuredSeries").innerHTML=series.map(card).join("");
    $("featuredMoviesRow").classList.toggle("hidden",movies.length===0);
    $("featuredSeriesRow").classList.toggle("hidden",series.length===0);
    section.classList.toggle("hidden",movies.length===0&&series.length===0);
  }

  function renderNavigation(pool,searching) {
    document.querySelectorAll("[data-main]").forEach(b=>b.classList.toggle("active",b.dataset.main===activeMain));
    const sub=$("subNav");
    if(activeMain==="FILMES"){sub.innerHTML="";sub.classList.add("hidden");}
    else {
      sub.classList.remove("hidden");
      sub.innerHTML=[["SERIES","Séries"],["NOVELAS","Novelas"],["DESENHOS","Desenhos"],["ANIMES","Animes"]].map(([t,l])=>'<button type="button" class="catalog-chip '+(activeSeriesType===t?"active":"")+'" data-series-type="'+t+'">'+l+'</button>').join("");
    }
    $("detailNav").innerHTML=[["collection","Coleções"],["genre","Gêneros"],["letter","Alfabético"]].map(([m,l])=>'<button type="button" class="catalog-chip '+(activeMode===m&&activeView!=="home"?"active":"")+'" data-mode="'+m+'">'+l+'</button>').join("");
    if(searching)return;
    const view=$("selectionView");
    if(activeView==="home") {
      view.innerHTML="";
      view.classList.add("hidden");
      return;
    }
    const navigationPool=activeMode==="collection"?allCollectionItems():pool;
    const source=activeMode==="collection"?navigationPool.map(v=>v.collection):activeMode==="genre"?pool.map(v=>v.genre):pool.map(v=>v.letter);
    const options=[...new Set(source.filter(Boolean))].sort((x,y)=>x.localeCompare(y,"pt-BR"));
    const title=activeMode==="collection"?"Escolha uma coleção":activeMode==="genre"?"Escolha um gênero":"Escolha uma letra";
    const choices=activeMode==="collection"
      ? '<div class="collection-choice-grid">'+options.map(name=>{
          const meta=collectionMetaFor(name);
          const count=navigationPool.filter(video=>video.collection===name).length;
          const image=meta.fanart?'<img src="'+escapeHtml(meta.fanart)+'" alt="" loading="lazy" onerror="this.remove()">':'';
          return '<button class="collection-choice-card" type="button" data-value="'+escapeHtml(name)+'">'+image+'<span class="collection-choice-shade"></span><strong>'+escapeHtml(name)+'</strong><small>'+count+(count===1?' filme':' filmes')+'</small></button>';
        }).join("")+'</div>'
      : '<div class="selection-options selection-options-list">'+options.map(v=>'<button class="selection-choice" type="button" data-value="'+escapeHtml(v)+'"><strong>'+escapeHtml(v)+'</strong><span>›</span></button>').join("")+'</div>';
    view.innerHTML='<div class="selection-intro"><button class="back-home" type="button" data-home>← Voltar às categorias</button><h3>'+title+'</h3><p>'+options.length+(options.length===1?" opção disponível":" opções disponíveis")+'</p></div>'+
      (options.length?choices:'<div class="selection-empty">Ainda não há opções cadastradas nesta categoria.</div>');
  }

  function selectMain(main){
    if(main==="FILMES"){
      activeMain="FILMES";activeMode="";activeValue="";activeView="home";
    }else{
      activeMain="SERIES";
      activeSeriesType=["SERIES","DESENHOS","ANIMES","NOVELAS"].includes(main)?main:"SERIES";
      activeMode="catalog";activeValue="";activeView="results";
    }
    activeSeasonNumber=1;
    activeCollectionSeriesId="";
    render();
  }
  function selectMode(mode){activeMode=mode;activeValue="";activeView="chooser";render();}

  let adminPage = 0;
  const ADMIN_PAGE_SIZE = 30;

  function renderAdminList() {
    if (!IS_ADMIN) return;
    const query = ($("adminSearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const type = $("adminFilterType")?.value || "TODOS";
    const filtered = localVideos.map(normalizeVideo)
      .filter(video => type === "TODOS" || video.type === type)
      .filter(video => !query || [video.title,video.year,video.id,video.collection,video.genre].join(" ").toLocaleLowerCase("pt-BR").includes(query))
      .sort((a,b) => a.title.localeCompare(b.title,"pt-BR"));
    const totalPages=Math.max(1,Math.ceil(filtered.length/ADMIN_PAGE_SIZE));
    adminPage=Math.min(adminPage,totalPages-1);
    const start=adminPage*ADMIN_PAGE_SIZE, pageItems=filtered.slice(start,start+ADMIN_PAGE_SIZE);
    const films=localVideos.filter(v=>v.type==="FILMES").length;
    const others=localVideos.length-films;
    const filmHighlights=localVideos.filter(v=>v.type==="FILMES"&&v.featured).length;
    const otherHighlights=localVideos.filter(v=>v.type!=="FILMES"&&v.featured).length;
    $("adminCount").textContent=localVideos.length.toLocaleString("pt-BR");
    $("adminTotal").textContent=localVideos.length.toLocaleString("pt-BR");
    $("adminFilmsTotal").textContent=films.toLocaleString("pt-BR");
    $("adminSeriesTotal").textContent=others.toLocaleString("pt-BR");
    $("adminHighlightsTotal").textContent=(filmHighlights+otherHighlights).toLocaleString("pt-BR");
    $("adminHighlightSummary").textContent="Filmes: "+filmHighlights+"/10 · Séries e outros: "+otherHighlights+"/10";
    $("adminResultsInfo").textContent=filtered.length?"Exibindo "+(start+1)+"–"+Math.min(start+ADMIN_PAGE_SIZE,filtered.length)+" de "+filtered.length.toLocaleString("pt-BR")+" resultados":"Nenhum resultado encontrado";
    $("adminPageInfo").textContent="Página "+(adminPage+1)+" de "+totalPages;
    $("adminPrev").disabled=adminPage===0;
    $("adminNext").disabled=adminPage>=totalPages-1;
    $("adminHighlights").innerHTML=localVideos.filter(v=>v.featured).sort((a,b)=>a.title.localeCompare(b.title,"pt-BR"))
      .map(v=>'<span class="admin-highlight-chip">'+escapeHtml(displayVideoTitle(v))+'<button type="button" data-feature="'+escapeHtml(v.id)+'" aria-label="Remover destaque">×</button></span>').join("")
      ||'<span class="small-note">Nenhum destaque selecionado.</span>';
    $("adminList").innerHTML=pageItems.length?pageItems.map(video=>
      '<div class="admin-item"><div class="admin-item-main"><strong>'+escapeHtml(displayVideoTitle(video))+'</strong><small>'+
      escapeHtml(video.id+" · "+video.type+" · "+(video.genre||"Sem gênero"))+'</small></div><div class="admin-item-actions">'+
      '<button class="button '+(video.featured?'button-featured':'button-outline')+'" data-feature="'+escapeHtml(video.id)+'">'+(video.featured?'★ Destaque':'☆ Destacar')+'</button>'+
      '<button class="button button-outline" data-edit="'+escapeHtml(video.id)+'">Editar</button>'+
      '<button class="button button-outline button-delete" data-delete="'+escapeHtml(video.id)+'">Excluir</button></div></div>'
    ).join(""):'<p class="small-note admin-no-results">Nenhum conteúdo corresponde à pesquisa.</p>';
  }


  let collectionSelectedIds = new Set();
  const SERIES_DRAFT_KEY="lumitube_series_admin_draft_v1";
  function loadSeriesDraftForCollections(){try{const draft=JSON.parse(localStorage.getItem(SERIES_DRAFT_KEY)||"null");return Array.isArray(draft)?draft:publishedSeries;}catch{return publishedSeries;}}
  function saveSeriesDraftFromCollections(items){localStorage.setItem(SERIES_DRAFT_KEY,JSON.stringify(items));}

  function renderCollectionManager() {
    if (!IS_ADMIN || !$("collectionFilmList")) return;
    const name = $("collectionName").value.trim();
    const query = $("collectionSearch").value.trim().toLocaleLowerCase("pt-BR");
    const seriesItems=loadSeriesDraftForCollections();
    const allItems=[...localVideos.map(normalizeVideo),...seriesItems.map(item=>normalizeVideo({id:item.id,title:item.title,year:item.year,poster:item.poster,genre:item.genres,type:"SERIES",collection:item.collection||""}))];
    const names=[...new Set(allItems.map(v=>String(v.collection||"").trim()).filter(Boolean))].sort((x,y)=>x.localeCompare(y,"pt-BR"));
    $("collectionNames").innerHTML=names.map(value=>'<option value="'+escapeHtml(value)+'"></option>').join("");
    const items=allItems.filter(video=>!query||[video.title,video.year,video.id,video.type,video.collection].join(" ").toLocaleLowerCase("pt-BR").includes(query)).sort((a,b)=>a.title.localeCompare(b.title,"pt-BR"));
    $("collectionFilmList").innerHTML = items.length ? items.map(video => {
      const checked = collectionSelectedIds.has(video.id);
      const current = video.collection ? "Coleção atual: " + video.collection : "Sem coleção";
      return '<label class="collection-assignment"><input type="checkbox" data-collection-video="' + escapeHtml(video.id) + '"' + (checked ? ' checked' : '') + '><span><strong>' + escapeHtml(displayVideoTitle(video)) + '</strong><small>' + escapeHtml(video.type + " · " + current) + '</small></span></label>';
    }).join("") : '<p class="small-note admin-no-results">Nenhum conteúdo encontrado.</p>';
    $("collectionSelectedCount").textContent = collectionSelectedIds.size + " selecionado(s) · " + items.length + " conteúdo(s) exibido(s)";
    $("saveCollection").disabled = !name;
    $("clearCollection").disabled = !name || !allItems.some(video => video.collection === name);
  }

  function loadCollectionSelection() {
    const name = $("collectionName").value.trim();
    const seriesItems=loadSeriesDraftForCollections();
    collectionSelectedIds=new Set([...localVideos.filter(video=>video.collection===name&&name).map(video=>video.id),...seriesItems.filter(series=>series.collection===name&&name).map(series=>series.id)]);
    const meta = collectionMetaFor(name);
    $("collectionDescription").value = meta.description || "";
    $("collectionFanartUrl").value = meta.fanart || "";
    const preview = $("collectionFanartPreview");
    preview.src = meta.fanart || "";
    preview.classList.toggle("hidden", !meta.fanart);
    preview.onerror = () => preview.classList.add("hidden");
    preview.onload = () => preview.classList.remove("hidden");
    renderCollectionManager();
  }

  function saveCollectionAssignments() {
    const name = $("collectionName").value.trim();
    if (!name) {
      showToast("Informe o nome da coleção.");
      $("collectionName").focus();
      return;
    }
    const fanartValue = $("collectionFanartUrl").value.trim();
    if (fanartValue) {
      let parsedFanart;
      try { parsedFanart = new URL(fanartValue, window.location.href); }
      catch { showToast("Endereço da fanart inválido."); $("collectionFanartUrl").focus(); return; }
      if (parsedFanart.protocol !== "https:") {
        showToast("A fanart deve usar um endereço HTTPS.");
        $("collectionFanartUrl").focus();
        return;
      }
    }
    collectionMetadata[name] = {
      description: $("collectionDescription").value.trim().slice(0, 800),
      fanart: fanartValue
    };
    localStorage.setItem(COLLECTION_META_KEY, JSON.stringify(collectionMetadata));
    let assigned=0,removed=0;
    localVideos.forEach(video=>{if(collectionSelectedIds.has(video.id)){if(video.collection!==name)assigned++;video.collection=name;}else if(video.collection===name){video.collection="";removed++;}});
    const seriesItems=loadSeriesDraftForCollections();
    seriesItems.forEach(series=>{if(collectionSelectedIds.has(series.id)){if(series.collection!==name)assigned++;series.collection=name;}else if(series.collection===name){series.collection="";removed++;}});
    saveSeriesDraftFromCollections(seriesItems);
    saveLocalVideos();
    loadCollectionSelection();
    showToast("SUCESSO: coleção \"" + name + "\" salva. " + collectionSelectedIds.size + " conteúdo(s) vinculado(s); " + assigned + " novo(s) e " + removed + " removido(s).");
  }


  function clearCollectionAssignments() {
    const name = $("collectionName").value.trim();
    if (!name) return;
    let removed=0;
    localVideos.forEach(video=>{if(video.collection===name){video.collection="";removed++;}});
    const seriesItems=loadSeriesDraftForCollections();
    seriesItems.forEach(series=>{if(series.collection===name){series.collection="";removed++;}});
    saveSeriesDraftFromCollections(seriesItems);
    collectionSelectedIds.clear();
    saveLocalVideos();
    renderCollectionManager();
    showToast(removed + " conteúdo(s) retirado(s) da coleção.");
  }

  function resetForm() {
    $("videoForm").reset();
    $("videoId").value = "";
    $("videoFeatured").checked = false;
    $("saveVideo").textContent = "Salvar vídeo";
  }

  function editVideo(id) {
    if (!IS_ADMIN) return;
    const video = localVideos.find((item) => item.id === id);
    if (!video) return;
    $("videoId").value = video.id;
    $("videoTitle").value = video.title || "";
    $("videoType").value = video.type || "FILMES";
    $("videoCollection").value = video.collection || "";
    $("videoCategory").value = video.genre || video.category || "";
    $("videoLetter").value = video.letter || "";
    $("videoDuration").value = video.duration || "";
    $("videoUrl").value = video.url || "";
    $("videoPoster").value = video.poster || "";
    $("videoDescription").value = video.description || "";
    $("videoFeatured").checked = video.featured === true;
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
        message: "Link fantasia não localizado. Verifique o mapa independente da categoria correspondente na raiz do LUMITUBE."
      };
    }

    try {
      const parsed = new URL(resolvedUrl);
      const isDrive = /(^|\.)drive\.google\.com$/i.test(parsed.hostname);

      if (isMkvVideo(url, video)) {
        // Links do Google Drive devem permanecer no fluxo /view -> /preview.
        // O endpoint /uc?export=download não é usado como fonte do player.
        if (isDrive) {
          const pathParts = parsed.pathname.split("/").filter(Boolean);
          const fileMarkerIndex = pathParts.indexOf("d");
          const driveId = pathParts.includes("file") && fileMarkerIndex >= 0
            ? pathParts[fileMarkerIndex + 1]
            : parsed.searchParams.get("id");
          if (driveId) return { type: "movi-drive", driveId };
          return { type: "iframe", src: normalizeDriveUrl(resolvedUrl) };
        }
        // Para MKV hospedado fora do Drive, usa o endereço direto sem conversão.
        return { type: "shaka", src: resolvedUrl, format: "MKV", isDrive: false };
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

  const DRIVE_OAUTH_CLIENT_ID = "677744368523-2ommng2lpjksk47ln4ne7meo5upnj1hq.apps.googleusercontent.com";
  const DRIVE_OAUTH_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
  const DRIVE_TOKEN_KEY = "lumitube_drive_access_token_v1";
  let driveTokenClient = null;
  let driveAccessToken = null;
  let driveTokenExpiresAt = 0;
  let pendingDrivePlayback = null;

  function restoreDriveToken() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRIVE_TOKEN_KEY) || "null");
      if (saved && saved.token && saved.expiresAt > Date.now() + 60000) {
        driveAccessToken = saved.token;
        driveTokenExpiresAt = saved.expiresAt;
        return true;
      }
    } catch {}
    try { sessionStorage.removeItem(DRIVE_TOKEN_KEY); } catch {}
    driveAccessToken = null;
    driveTokenExpiresAt = 0;
    return false;
  }

  function saveDriveToken(response) {
    driveAccessToken = response.access_token;
    driveTokenExpiresAt = Date.now() + Math.max(60, (Number(response.expires_in) || 3600) - 120) * 1000;
    try {
      sessionStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify({
        token: driveAccessToken,
        expiresAt: driveTokenExpiresAt
      }));
    } catch {}
  }

  function showDriveAuthPrompt(video, driveId, host, requestId, message) {
    if (requestId !== playerRequestId || !$("playerDialog").open) return;
    host.innerHTML = "";
    const panel = document.createElement("div");
    panel.style.cssText = "height:100%;min-height:230px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;color:var(--text,#fff)";
    const title = document.createElement("strong");
    title.textContent = "Conectar ao Google Drive";
    const detail = document.createElement("p");
    detail.style.cssText = "max-width:520px;margin:0;color:var(--muted,#aab3c2);font-size:13px;line-height:1.55";
    detail.textContent = message || "Autorize o LUMITUBE a ler este vídeo do seu Google Drive. O arquivo será transmitido diretamente para o player, sem ser enviado a outro servidor.";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-primary";
    button.textContent = "Autorizar e reproduzir";
    button.addEventListener("click", () => playDriveMkv(video, driveId, host, requestId));
    panel.append(title, detail, button);
    host.appendChild(panel);
  }

  function initDriveTokenClient() {
    if (driveTokenClient) return driveTokenClient;
    if (!window.google || !google.accounts || !google.accounts.oauth2) return null;

    driveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: DRIVE_OAUTH_CLIENT_ID,
      scope: DRIVE_OAUTH_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          const pending = pendingDrivePlayback;
          pendingDrivePlayback = null;
          if (pending) showDriveAuthPrompt(
            pending.video, pending.driveId, pending.host, pending.requestId,
            "O Google não autorizou o acesso (" + (response.error || "sem token") + "). Clique para tentar novamente."
          );
          showToast("Não foi possível autorizar o acesso ao Google Drive.");
          return;
        }
        saveDriveToken(response);
        const pending = pendingDrivePlayback;
        pendingDrivePlayback = null;
        if (pending) mountDriveMkv(
          pending.video, pending.driveId, pending.host, pending.requestId
        );
      },
      error_callback: (error) => {
        const pending = pendingDrivePlayback;
        pendingDrivePlayback = null;
        if (pending) showDriveAuthPrompt(
          pending.video, pending.driveId, pending.host, pending.requestId,
          "A autorização foi interrompida. Clique para tentar novamente."
        );
        console.error("LUMITUBE / Google OAuth:", error);
      }
    });
    return driveTokenClient;
  }

  async function mountDriveMkv(video, driveId, host, requestId) {
    if (requestId !== playerRequestId || !$("playerDialog").open || !driveAccessToken) return;
    const loading = document.createElement("div");
    loading.className = "player-loading";
    loading.textContent = "Conectando ao Google Drive e preparando o vídeo...";
    host.innerHTML = "";
    host.appendChild(loading);

    try {
      await loadMoviPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;
      host.innerHTML = "";
      const player = document.createElement("movi-player");
      player.setAttribute("controls", "");
      player.setAttribute("playsinline", "");
      player.setAttribute("preload", "metadata");
      player.setAttribute("theme", "dark");
      player.setAttribute("title", video.title || "LUMITUBE");
      player.setAttribute("headers", JSON.stringify({
        Authorization: "Bearer " + driveAccessToken
      }));
      player.style.cssText = "display:block;width:100%;height:100%;min-height:100%;--movi-primary-color:var(--accent);--movi-bg-color:#05070b;--movi-text-color:#f4f6fb";
      player.addEventListener("error", (event) => {
        console.error("LUMITUBE / Movi-Player Drive:", event.detail || event);
        showToast("O Movi-Player não conseguiu ler este arquivo do Drive. Verifique a autorização e as permissões do vídeo.");
      });
      player.addEventListener("errordisplay", (event) => {
        console.error("LUMITUBE / Movi-Player Drive:", event.detail || event);
      });
      host.appendChild(player);
      player.src = "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(driveId) + "?alt=media";
    } catch (error) {
      console.error("LUMITUBE: falha ao iniciar Movi-Player para Google Drive.", error);
      if (requestId !== playerRequestId) return;
      showDriveAuthPrompt(
        video, driveId, host, requestId,
        "Não foi possível carregar o componente Movi-Player. Verifique a conexão e tente novamente."
      );
    }
  }

  function playDriveMkv(video, driveId, host, requestId) {
    if (requestId !== playerRequestId || !$("playerDialog").open) return;
    if (restoreDriveToken()) {
      mountDriveMkv(video, driveId, host, requestId);
      return;
    }
    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      showDriveAuthPrompt(
        video, driveId, host, requestId,
        "O serviço de autenticação do Google ainda está carregando. Clique novamente em Autorizar e reproduzir."
      );
      return;
    }
    const tokenClient = initDriveTokenClient();
    if (!tokenClient) {
      showDriveAuthPrompt(video, driveId, host, requestId);
      return;
    }
    pendingDrivePlayback = { video, driveId, host, requestId };
    try {
      tokenClient.requestAccessToken({ prompt: driveAccessToken ? "" : "consent" });
    } catch (error) {
      pendingDrivePlayback = null;
      console.error("LUMITUBE / Google OAuth:", error);
      showDriveAuthPrompt(video, driveId, host, requestId);
    }
  }

  let moviPlayerPromise = null;
  let shakaPlayerPromise = null;
  let activeShakaPlayer = null;
  let activeShakaUi = null;
  let playerRequestId = 0;

  function loadShakaPlayer() {
    if (!shakaPlayerPromise) {
      shakaPlayerPromise = new Promise((resolve, reject) => {
        if (window.shaka && window.shaka.Player) {
          resolve(window.shaka);
          return;
        }
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/shaka-player@5.4.0/dist/shaka-player.experimental.js";
        script.async = true;
        script.onload = () => {
          if (window.shaka && window.shaka.Player) resolve(window.shaka);
          else reject(new Error("A biblioteca Shaka Player foi carregada, mas não inicializou."));
        };
        script.onerror = () => reject(new Error("Não foi possível carregar o Shaka Player experimental."));
        document.head.appendChild(script);
      }).catch((error) => {
        shakaPlayerPromise = null;
        throw error;
      });
    }
    return shakaPlayerPromise;
  }

  function destroyShakaPlayer() {
    if (activeShakaUi) {
      try { activeShakaUi.destroy(); } catch {}
      activeShakaUi = null;
    }
    if (activeShakaPlayer) {
      try { activeShakaPlayer.destroy(); } catch {}
      activeShakaPlayer = null;
    }
  }

  function describeShakaError(error) {
    const parts = [];
    if (error && error.code) parts.push("Código Shaka: " + error.code);
    if (error && error.message) parts.push("Mensagem: " + error.message);
    const data = error && Array.isArray(error.data) ? error.data : [];
    if (data[0]) parts.push("Endereço solicitado: " + String(data[0]));
    if (data[1]) {
      const original = data[1];
      parts.push("Erro original: " + (original && original.message ? original.message : String(original)));
    }
    if (data[2] !== undefined) parts.push("Tipo de requisição: " + String(data[2]));
    return parts.join("\\n") || String(error || "Erro de rede sem detalhes.");
  }

  function showShakaError(host, message, requestId) {
    if (requestId !== playerRequestId || !$("playerDialog").open) return;
    destroyShakaPlayer();
    host.innerHTML = "";
    const box = document.createElement("div");
    box.style.cssText = "padding:22px;color:var(--text,#fff);font-size:13px;line-height:1.6";
    const title = document.createElement("strong");
    title.textContent = "O Shaka Player não conseguiu abrir este MKV.";
    const detail = document.createElement("p");
    detail.style.whiteSpace = "pre-wrap";
    detail.textContent = String(message || "Falha ao acessar o fluxo remoto.").slice(0, 1800);
    const note = document.createElement("p");
    note.textContent = "O Shaka precisa que a origem permita CORS e HTTP Range (resposta 206). Esta mensagem ajuda a identificar se o bloqueio vem do Google Drive ou do formato do arquivo.";
    box.append(title, detail, note);
    host.appendChild(box);
  }

  async function playWithShaka(source, video, host, requestId) {
    const loading = document.createElement("div");
    loading.className = "player-loading";
    loading.textContent = "Carregando Shaka Player experimental para MKV...";
    host.appendChild(loading);

    try {
      const shaka = await loadShakaPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) {
        throw new Error("Este navegador não oferece os recursos necessários para reprodução MKV via MediaSource Extensions.");
      }

      host.innerHTML = "";
      const container = document.createElement("div");
      container.className = "shaka-video-container";
      container.style.cssText = "position:relative;width:100%;height:100%;background:#000";
      const videoElement = document.createElement("video");
      videoElement.className = "shaka-video";
      videoElement.setAttribute("playsinline", "");
      videoElement.setAttribute("autoplay", "");
      videoElement.preload = "metadata";
      videoElement.style.cssText = "width:100%;height:100%;object-fit:contain";
      container.appendChild(videoElement);
      host.appendChild(container);

      const player = new shaka.Player();
      activeShakaPlayer = player;
      await player.attach(videoElement);
      if (requestId !== playerRequestId || !$("playerDialog").open) {
        destroyShakaPlayer();
        return;
      }

      player.addEventListener("error", (event) => {
        const error = event.detail || {};
        console.error("LUMITUBE / Shaka Player:", error);
        showShakaError(host, describeShakaError(error), requestId);
      });

      if (shaka.ui && shaka.ui.Overlay) {
        activeShakaUi = new shaka.ui.Overlay(player, container, videoElement);
        activeShakaUi.configure({
          controlPanelElements: [
            "play_pause", "time_and_duration", "spacer", "mute", "volume",
            "fullscreen", "overflow_menu"
          ],
          overflowMenuButtons: ["captions", "language", "playback_rate", "picture_in_picture"],
          enableTooltips: true
        });
      } else {
        videoElement.controls = true;
      }

      player.configure({
        streaming: { bufferingGoal: 30, rebufferingGoal: 2 },
        abr: { enabled: true }
      });

      await player.load(source.src, 0, "video/x-matroska");
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      const audioTracks = player.getVariantTracks().filter((track) => track.audioId !== null);
      const textTracks = player.getTextTracks();
      console.info("LUMITUBE / Shaka MKV carregado:", {
        audioTracks: audioTracks.length,
        textTracks: textTracks.length,
        variants: player.getVariantTracks().length
      });
    } catch (error) {
      console.error("LUMITUBE / Shaka Player:", error);
      showShakaError(host, describeShakaError(error), requestId);
    }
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
    let video = allVideos().find((item) => item.id === id);
    if (!video) {
      for (const series of Object.values(publishedSeriesByType).flat()) {
        for (const season of (series.seasons || [])) {
          const episode = (season.episodes || []).find(item => String(item.id) === String(id));
          if (episode) {
            video = {
              id:episode.id,
              title:episode.title || (series.title + " · Episódio " + episode.number),
              type:series.type||"SERIES",
              url:episode.url,
              poster:series.poster || "",
              description:series.description || "",
              duration:episode.duration || "",
              year:series.year || ""
            };
            break;
          }
        }
        if (video) break;
      }
    }
    if (!video) return;

    const requestId = ++playerRequestId;
    $("playerTitle").textContent = displayVideoTitle(video);
    $("playerDescription").textContent = video.description || "";
    const source = playerSource(video.url, video);
    const host = $("playerHost");

    destroyShakaPlayer();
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

    if (source.type === "movi-drive") {
      playDriveMkv(video, source.driveId, host, requestId);
      return;
    }

    if (source.type === "shaka") {
      await playWithShaka(source, video, host, requestId);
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
    if (!IS_ADMIN) return;
    const data = JSON.stringify({ version: 2, videos: localVideos.map(normalizeVideo) }, null, 2);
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
    if (!IS_ADMIN || !file) return;
    try {
      const data = JSON.parse(await file.text());
      const videos = Array.isArray(data) ? data : data.videos;
      if (!Array.isArray(videos)) throw new Error("Formato inválido");
      const clean = videos.filter((v) => v && typeof v.title === "string" && typeof v.url === "string")
        .map((v) => ({
          id: String(v.id || crypto.randomUUID()),
          title: v.title.slice(0, 120),
          category: String(v.genre || v.category || "").slice(0, 50),
          type: CONTENT_TYPES.includes(String(v.type||"").toUpperCase())?String(v.type).toUpperCase():"FILMES",
          collection: String(v.collection||"").slice(0,100),
          genre: String(v.genre||v.category||"").slice(0,50),
          letter: String(v.letter||"").slice(0,1).toUpperCase(),
          duration: String(v.duration || "").slice(0, 20),
          url: v.url,
          poster: String(v.poster || ""),
          description: String(v.description || "").slice(0, 600),
          featured: v.featured === true
        })).map(normalizeVideo);
      localVideos = clean;
      saveLocalVideos();
      showToast(clean.length + " vídeos importados.");
    } catch {
      showToast("Não foi possível importar: JSON inválido.");
    }
    $("importCatalog").value = "";
  }


  function encodeBase64Utf8(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function decodeBase64Utf8(value) {
    const binary = atob(String(value || "").replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  async function publishMapsToCpanel(token, report, categoryData) {
    for (const item of CPANEL_MAP_FILES) {
      report("Preparando mapa " + item.target + " para o cPanel...");
      const sourceUrl = "https://raw.githubusercontent.com/" + GITHUB_REPO + "/main/" + item.source + "?v=" + Date.now();
      const response = await fetch(sourceUrl, {cache:"no-store"});
      let mapData;
      if (response.ok) {
        mapData = await response.json();
      } else if (
        response.status === 404 &&
        categoryData[item.type] &&
        categoryData[item.type].videos.length === 0 &&
        categoryData[item.type].series.length === 0
      ) {
        mapData = {};
      } else {
        throw Error("Não foi possível obter " + item.source + " no GitHub (" + response.status + ").");
      }
      if (!mapData || Array.isArray(mapData) || typeof mapData !== "object") {
        throw Error("O conteúdo de " + item.source + " não é um mapa JSON válido.");
      }
      const form = new FormData();
      form.append("token", token);
      form.append("nome", item.target);
      form.append("arquivo", new Blob([JSON.stringify(mapData, null, 2) + "\n"], {type:"application/json"}), item.target);
      const uploaded = await fetch(CPANEL_UPLOAD_URL, {method:"POST", body:form});
      const result = await uploaded.json().catch(() => ({}));
      if (!uploaded.ok || result.sucesso !== true) {
        throw Error("Falha no cPanel ao atualizar " + item.target + " (" + uploaded.status + "): " + (result.mensagem || uploaded.statusText));
      }
      report("cPanel confirmado: " + item.target);
    }
  }

  async function publishCatalog() {
    const status=$("publishStatus"), report=m=>{if(status)status.textContent=m;console.info("LUMITUBE / publicação:",m);};
    if(!IS_ADMIN){report("Modo administrador não ativo.");return;}
    const tokenField=$("githubToken"), token=tokenField.value.trim();
    if(!token){report("ERRO: informe o token completo do GitHub.");alert("Informe o token completo do GitHub.");tokenField.focus();return;}
    const button=$("publishCatalog");button.disabled=true;button.textContent="Publicando...";
    try{
      const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
      const confirmed=[];const categoryData={};let total=0;let githubConfirmed=false;
      for(const type of CONTENT_TYPES){
        const path=CATALOG_FILES[type],url="https://api.github.com/repos/"+GITHUB_REPO+"/contents/"+path;
        report("Publicando catálogo "+type+"...");
        const current=await fetch(url,{headers,cache:"no-store"});
        if(!current.ok){const d=await current.json().catch(()=>({}));throw Error("Leitura de "+path+" ("+current.status+"): "+(d.message||current.statusText));}
        const file=await current.json(), videos=localVideos.map(normalizeVideo).filter(v=>v.type===type);
        const previous=JSON.parse(decodeBase64Utf8(file.content||""));
        const series=Array.isArray(previous.series)?previous.series:[];
        categoryData[type]={videos,series};
        const body={message:"Atualiza catálogo "+type+" do LUMITUBE",content:encodeBase64Utf8(JSON.stringify({version:2,category:type,updated_at:new Date().toISOString(),videos,series},null,2)),sha:file.sha};
        const saved=await fetch(url,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)});
        const sd=await saved.json().catch(()=>({}));
        if(!saved.ok)throw Error("Gravação de "+path+" recusada ("+saved.status+"): "+(sd.message||saved.statusText));
        const verify=await fetch(url+"?ref=main&verify="+Date.now(),{headers,cache:"no-store"});
        if(!verify.ok)throw Error("Não foi possível confirmar "+path+" ("+verify.status+").");
        const vf=await verify.json();if(!vf.content)throw Error("GitHub não retornou "+path+" para conferência.");
        const checked=JSON.parse(decodeBase64Utf8(vf.content)), ids=(checked.videos||[]).map(v=>String(v.id)).sort(), expected=videos.map(v=>String(v.id)).sort();
        const seriesIds=(checked.series||[]).map(v=>String(v.id)).sort(), expectedSeriesIds=series.map(v=>String(v.id)).sort();
        if(JSON.stringify(ids)!==JSON.stringify(expected)||JSON.stringify(seriesIds)!==JSON.stringify(expectedSeriesIds))throw Error("A conferência encontrou diferenças nos vídeos ou nas obras seriadas de "+path+".");
        confirmed.push(...checked.videos.map(normalizeVideo));total+=checked.videos.length;
      }
      const collectionRecords = Object.entries(collectionMetadata).map(([name,meta]) => ({
        name,
        description: String(meta.description || ""),
        fanart: String(meta.fanart || "")
      })).sort((a,b) => a.name.localeCompare(b.name,"pt-BR"));
      const collectionPath = "catalog_collections.json";
      const collectionUrl = "https://api.github.com/repos/" + GITHUB_REPO + "/contents/" + collectionPath;
      report("Publicando dados e fanarts das coleções...");
      const collectionCurrent = await fetch(collectionUrl, { headers, cache: "no-store" });
      if (!collectionCurrent.ok) {
        const detail = await collectionCurrent.json().catch(() => ({}));
        throw Error("Leitura de " + collectionPath + " (" + collectionCurrent.status + "): " + (detail.message || collectionCurrent.statusText));
      }
      const collectionFile = await collectionCurrent.json();
      const collectionBody = {
        message: "Atualiza fanarts e descrições das coleções do LUMITUBE",
        content: encodeBase64Utf8(JSON.stringify({version:1,updated_at:new Date().toISOString(),collections:collectionRecords},null,2)),
        sha: collectionFile.sha
      };
      const collectionSaved = await fetch(collectionUrl, {method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(collectionBody)});
      const collectionResult = await collectionSaved.json().catch(() => ({}));
      if (!collectionSaved.ok) throw Error("Gravação de " + collectionPath + " recusada (" + collectionSaved.status + "): " + (collectionResult.message || collectionSaved.statusText));
      const collectionVerify = await fetch(collectionUrl + "?ref=main&verify=" + Date.now(), {headers,cache:"no-store"});
      if (!collectionVerify.ok) throw Error("Não foi possível confirmar " + collectionPath + ".");
      const collectionVerified = await collectionVerify.json();
      if (!collectionVerified.content) throw Error("GitHub não retornou " + collectionPath + " para conferência.");
      const collectionChecked = JSON.parse(decodeBase64Utf8(collectionVerified.content));
      const checkedNames = (collectionChecked.collections || []).map(item=>String(item.name)).sort();
      const expectedNames = collectionRecords.map(item=>String(item.name)).sort();
      if (JSON.stringify(checkedNames)!==JSON.stringify(expectedNames)) throw Error("A conferência encontrou diferenças em " + collectionPath + ".");
      githubConfirmed=true;
      await publishMapsToCpanel(token, report, categoryData);
      published.splice(0,published.length,...confirmed);localVideos=[...confirmed];
      localStorage.setItem(COLLECTION_META_KEY, JSON.stringify(collectionMetadata));
      localStorage.setItem(DRAFT_STORAGE_KEY,JSON.stringify(localVideos));localStorage.setItem(DRAFT_SYNC_KEY,"1");tokenField.value="";
      render();renderAdminList();report("SUCESSO: "+total+" conteúdo(s) confirmados no GitHub e os cinco mapas atualizados no cPanel.");
      alert("Publicação concluída! "+total+" conteúdo(s) confirmados no GitHub e cinco mapas atualizados no cPanel.");
    }catch(error){
      const msg=String(error&&error.message?error.message:error);console.error("LUMITUBE / publicação:",error);
      const prefix=githubConfirmed?"GITHUB CONFIRMADO; FALHA NO ENVIO AO CPANEL: ":"FALHA NA PUBLICAÇÃO: ";
      report(prefix+msg);
      alert(prefix+msg+(githubConfirmed?"\n\nO GitHub já foi publicado. O token foi mantido para repetir a sincronização.":"\n\nOs catálogos não foram todos confirmados."));
    }finally{button.disabled=false;button.textContent="Publicar GitHub + cPanel";}
  }
  async function loadPublishedCatalog() {
    const tasks=CONTENT_TYPES.map(async type=>{
      const path=CATALOG_FILES[type],url="https://raw.githubusercontent.com/"+GITHUB_REPO+"/main/"+path+"?v="+Date.now();
      const response=await fetch(url,{cache:"no-store"});if(!response.ok)throw Error(path+" não encontrado");
      const data=await response.json();if(!data||!Array.isArray(data.videos))throw Error("Formato inválido em "+path);
      return data.videos.map(v=>normalizeVideo({...v,type}));
    });
    const seriesTask=Promise.all(Object.entries(CATALOG_FILES).filter(([type])=>type!=="FILMES").map(async([type,path])=>{
      const response=await fetch("https://raw.githubusercontent.com/"+GITHUB_REPO+"/main/"+path+"?v="+Date.now(),{cache:"no-store"});
      if(!response.ok)throw Error(path+" não encontrado");
      const data=await response.json();
      publishedSeriesByType[type]=Array.isArray(data.series)?data.series.map(item=>({...item,type})):[];
    })).catch(error=>{console.warn("LUMITUBE: falha ao carregar um ou mais catálogos de obras.",error);});
    const collectionTask=fetch("./catalog_collections.json?v="+Date.now(),{cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error("catalog_collections.json não encontrado");return r.json();})
      .then(data=>{
        const records=Array.isArray(data.collections)?data.collections:[];
        const remote={};
        records.forEach(item=>{if(item&&item.name)remote[String(item.name)]={description:String(item.description||""),fanart:String(item.fanart||"")};});
        if(IS_ADMIN || IS_COLLECTION_TAB){
          let saved={};
          try {
            const value=JSON.parse(localStorage.getItem(COLLECTION_META_KEY)||"null");
            if(value&&typeof value==="object"&&!Array.isArray(value))saved=value;
          } catch {}
          collectionMetadata={...remote,...saved};
          Object.entries(remote).forEach(([name,meta])=>{
            const local=saved[name]||{};
            collectionMetadata[name]={
              description:String(local.description||meta.description||""),
              fanart:String(local.fanart||meta.fanart||"")
            };
          });
          if (IS_ADMIN) localStorage.setItem(COLLECTION_META_KEY,JSON.stringify(collectionMetadata));
        } else collectionMetadata=remote;
      })
      .catch(e=>{collectionMetadata={};console.warn("LUMITUBE: falha ao carregar metadados das coleções.",e);});
    const mapTask=Promise.allSettled([
      fetch("./mapa_links.json?v="+Date.now(),{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("mapa_links.json não encontrado");return r.json();}),
      fetch("./mapa_links_series.json?v="+Date.now(),{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("mapa_links_series.json não encontrado");return r.json();}),
      fetch("./mapa_links_desenhos.json?v="+Date.now(),{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("mapa_links_desenhos.json não encontrado");return r.json();}),
      fetch("./mapa_links_animes.json?v="+Date.now(),{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("mapa_links_animes.json não encontrado");return r.json();}),
      fetch("./mapa_links_novelas.json?v="+Date.now(),{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("mapa_links_novelas.json não encontrado");return r.json();})
    ]).then(results=>{
      fantasyLinks=new Map();
      results.forEach((result,index)=>{
        if(result.status!=="fulfilled"){console.warn("LUMITUBE: mapa "+(index===0?"de filmes":"de séries")+" indisponível.",result.reason);return;}
        const data=result.value;
        if(!data||Array.isArray(data)||typeof data!=="object")return;
        Object.entries(data).forEach(([k,v])=>{if(typeof v==="string"&&v.trim())fantasyLinks.set(normalizeFantasyKey(k),v.trim());});
      });
    });
    const results=await Promise.allSettled(tasks),loaded=results.filter(r=>r.status==="fulfilled").flatMap(r=>r.value);
    published.splice(0,published.length,...loaded);
    if(IS_ADMIN){
      if(localStorage.getItem(DRAFT_SYNC_KEY)!=="1"){localVideos=[...published];localStorage.setItem(DRAFT_STORAGE_KEY,JSON.stringify(localVideos));localStorage.setItem(DRAFT_SYNC_KEY,"1");}
      else localVideos=localVideos.map(normalizeVideo);
      renderAdminList();
      renderCollectionManager();
    }
    const failed=results.filter(r=>r.status==="rejected");if(failed.length)console.warn("LUMITUBE: catálogos não carregados.",failed);
    await Promise.all([mapTask,collectionTask,seriesTask]);
    publishedSeries=publishedSeriesByType.SERIES||[];
    if (IS_ADMIN) renderCollectionManager();
  }

  $("videoForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!IS_ADMIN) return;
    const id = $("videoId").value || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const video = {
      id,
      title: $("videoTitle").value.trim(),
      type: $("videoType").value,
      collection: $("videoCollection").value.trim(),
      genre: $("videoCategory").value.trim(),
      category: $("videoCategory").value.trim(),
      letter: $("videoLetter").value.trim() || $("videoTitle").value.trim().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").charAt(0).toUpperCase(),
      duration: $("videoDuration").value.trim(),
      url: $("videoUrl").value.trim(),
      poster: $("videoPoster").value.trim(),
      description: $("videoDescription").value.trim(),
      featured: $("videoFeatured").checked
    };
    if (!video.title || !video.url) return;
    if(video.featured){
      const featuredType=video.type==="FILMES"?"FILMES":"SERIES";
      const currentCount=localVideos.filter(item=>item.id!==id&&item.featured&&(featuredType==="FILMES"?item.type==="FILMES":item.type!=="FILMES")).length;
      if(currentCount>=10){showToast("Limite atingido: já existem 10 "+(featuredType==="FILMES"?"filmes":"séries")+" em destaque.");$("videoFeatured").checked=false;return;}
    }
    const index = localVideos.findIndex((item) => item.id === id);
    if (index >= 0) localVideos[index] = video;
    else localVideos.push(video);
    saveLocalVideos();
    resetForm();
    $("adminEditor").open=false;
    showToast("SUCESSO: \"" + displayVideoTitle(video) + "\" salvo no rascunho administrativo.");
  });

  function toggleFeatured(id) {
    const video=localVideos.find(item=>item.id===id);
    if(!video)return;
    if(!video.featured){
      const count=localVideos.filter(item=>item.id!==id&&item.featured&&(video.type==="FILMES"?item.type==="FILMES":item.type!=="FILMES")).length;
      if(count>=10){showToast(video.type==="FILMES"?"Limite de 10 filmes em destaque atingido.":"Limite de 10 conteúdos de séries e outros em destaque atingido.");return;}
    }
    video.featured=!video.featured;
    saveLocalVideos();
    showToast(video.featured?"Destaque selecionado.":"Destaque removido.");
  }

  $("adminList").addEventListener("click",event=>{
    if(!IS_ADMIN)return;
    const feature=event.target.closest("[data-feature]");
    const edit=event.target.closest("[data-edit]");
    const del=event.target.closest("[data-delete]");
    if(feature)toggleFeatured(feature.dataset.feature);
    if(edit){editVideo(edit.dataset.edit);$("adminEditor").open=true;$("adminEditor").scrollIntoView({behavior:"smooth",block:"start"});}
    if(del&&confirm("Excluir este conteúdo do rascunho administrativo?")){
      localVideos=localVideos.filter(video=>video.id!==del.dataset.delete);
      saveLocalVideos();resetForm();showToast("Conteúdo excluído do rascunho.");
    }
  });
  $("adminHighlights").addEventListener("click",event=>{
    const feature=event.target.closest("[data-feature]");
    if(feature)toggleFeatured(feature.dataset.feature);
  });

  $("collectionName").addEventListener("change", loadCollectionSelection);
  $("collectionFanartUrl").addEventListener("input", () => {
    const preview = $("collectionFanartPreview");
    const value = $("collectionFanartUrl").value.trim();
    preview.classList.toggle("hidden", !value);
    if (value) preview.src = value;
    else preview.removeAttribute("src");
  });
  $("collectionSearch").addEventListener("input", () => {
    $("collectionFilmList").querySelectorAll("[data-collection-video]").forEach(input => {
      if (input.checked) collectionSelectedIds.add(input.dataset.collectionVideo);
      else collectionSelectedIds.delete(input.dataset.collectionVideo);
    });
    renderCollectionManager();
  });
  $("collectionFilmList").addEventListener("change", event => {
    const input = event.target.closest("[data-collection-video]");
    if (!input) return;
    if (input.checked) collectionSelectedIds.add(input.dataset.collectionVideo);
    else collectionSelectedIds.delete(input.dataset.collectionVideo);
    $("collectionSelectedCount").textContent = collectionSelectedIds.size + " selecionado(s)";
    $("saveCollection").disabled = !$("collectionName").value.trim();
  });
  $("saveCollection").addEventListener("click", saveCollectionAssignments);
  $("clearCollection").addEventListener("click", clearCollectionAssignments);

  $("adminSearch").addEventListener("input",()=>{adminPage=0;renderAdminList();});
  $("adminFilterType").addEventListener("change",()=>{adminPage=0;renderAdminList();});
  $("adminPrev").addEventListener("click",()=>{adminPage=Math.max(0,adminPage-1);renderAdminList();});
  $("adminNext").addEventListener("click",()=>{adminPage+=1;renderAdminList();});

  $("featuredHome").addEventListener("click",event=>{
    const seriesCard=event.target.closest("[data-open-series]");
    if(seriesCard){
      activeMain="SERIES";
      activeSeriesType=seriesCard.dataset.seriesType||"SERIES";
      activeMode="series";
      activeValue=seriesCard.dataset.openSeries;
      activeSeasonNumber=1;
      activeView="results";
      render();
      return;
    }
    const card=event.target.closest("[data-play]");
    if(card)playVideo(card.dataset.play);
  });

  $("collectionDetail").addEventListener("change",event=>{
    if(event.target.id==="publicSeriesSeason"){
      activeSeasonNumber=Number(event.target.value)||1;
      render();
    }
  });
  $("collectionDetail").addEventListener("click", event => {
    const episode=event.target.closest("[data-series-episode]");
    if(episode){playVideo(episode.dataset.seriesEpisode);return;}
    const seriesCard=event.target.closest("[data-open-series]");
    if(seriesCard){activeCollectionSeriesId=seriesCard.dataset.openSeries;activeSeasonNumber=1;render();return;}
    const backCollection=event.target.closest("[data-back-collection-series]");
    if(backCollection){activeCollectionSeriesId="";render();return;}
    const backSeries=event.target.closest("[data-back-series]");
    if(backSeries){activeMode="catalog";activeValue="";activeView="results";activeSeasonNumber=1;render();return;}
    const close = event.target.closest("[data-close-collection]");
    if (close) { closeCollectionTab(); return; }
    const card = event.target.closest("[data-play]");
    if (card) playVideo(card.dataset.play);
  });

  $("videoGrid").addEventListener("click", (event) => {
    const seriesCard=event.target.closest("[data-open-series]");
    if(seriesCard){
      activeMode="series";
      activeValue=seriesCard.dataset.openSeries;
      activeSeasonNumber=1;
      activeView="results";
      render();
      return;
    }
    const card = event.target.closest("[data-play]");
    if (card) playVideo(card.dataset.play);
  });

  if (IS_ADMIN) {
    const adminDialog = $("adminDialog");
    const toastNode = $("toast");
    const dialogHeader = adminDialog.querySelector(".dialog-header");
    if (dialogHeader && toastNode.parentElement !== adminDialog) {
      adminDialog.insertBefore(toastNode, dialogHeader.nextSibling);
    }
    $("adminOpen").hidden = false;
    $("emptyAdd").hidden = false;
    $("openAdminFilms").addEventListener("click", () => $("adminDialog").showModal());
    $("adminOpen").addEventListener("click", () => $("adminDialog").showModal());
    $("emptyAdd").addEventListener("click", () => $("adminDialog").showModal());
    // O aviso precisa ficar dentro do diálogo: elementos fora dele ficam atrás da camada modal.
    $("adminDialog").appendChild($("toast"));
    $("publishCatalog").addEventListener("click", publishCatalog);
    $("adminDialog").querySelector(".dialog-header h2").textContent = "Administração da biblioteca compartilhada";
  } else {
    $("adminOpen").hidden = true;
    $("emptyAdd").hidden = true;
  }
  $("adminClose").addEventListener("click", () => $("adminDialog").close());
  $("playerClose").addEventListener("click", () => {
    destroyShakaPlayer();
    $("playerHost").innerHTML = "";
    $("playerDialog").close();
  });
  $("playerDialog").addEventListener("close", () => {
    destroyShakaPlayer();
    $("playerHost").innerHTML = "";
  });
  $("cancelEdit").addEventListener("click", () => { if (IS_ADMIN) resetForm(); });
  $("exportCatalog").addEventListener("click", exportCatalog);
  $("importCatalog").addEventListener("change", (event) => importCatalog(event.target.files[0]));
  $("searchInput").addEventListener("input", render);
  $("mainNav").addEventListener("click",e=>{const b=e.target.closest("[data-main]");if(b)selectMain(b.dataset.main);});
  $("subNav").addEventListener("click",e=>{
    const t=e.target.closest("[data-series-type]");
    if(t){activeSeriesType=t.dataset.seriesType;activeMain="SERIES";activeMode="catalog";activeValue="";activeView="results";activeSeasonNumber=1;activeCollectionSeriesId="";render();}
  });
  $("detailNav").addEventListener("click",e=>{const m=e.target.closest("[data-mode]");if(m)selectMode(m.dataset.mode);});
  $("selectionView").addEventListener("click",e=>{
    const mode=e.target.closest("[data-mode]"),value=e.target.closest("[data-value]"),home=e.target.closest("[data-home]");
    if(mode)selectMode(mode.dataset.mode);
    else if(value){
      if(activeMode==="collection") openCollectionTab(value.dataset.value);
      else {activeValue=value.dataset.value;activeView="results";render();}
    }
    else if(home){activeMode="";activeValue="";activeView="home";render();}
  });
  $("backToSelection").addEventListener("click",()=>{
    if($("searchInput").value.trim()){$("searchInput").value="";activeView="home";activeMode="";activeValue="";}
    else activeView="chooser";
    render();
  });
  $("videoTitle").addEventListener("input",()=>{if(!$("videoLetter").value.trim())$("videoLetter").value=$("videoTitle").value.trim().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").charAt(0).toUpperCase();});

  if (IS_COLLECTION_TAB) document.body.classList.add("collection-standalone");
  loadPublishedCatalog().then(() => {
    if (IS_COLLECTION_TAB) {
      activeMode = "collection";
      activeValue = COLLECTION_TAB_NAME;
      activeView = "results";
      if (!CONTENT_TYPES.includes(COLLECTION_TAB_TYPE)) { activeMain = "FILMES"; activeSeriesType = "SERIES"; }
    }
    render();
  });
  renderAdminList();
})();