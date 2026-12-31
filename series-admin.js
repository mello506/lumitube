(() => {
  "use strict";

  const REPO = "mello506/lumitube";
  const RAW_BASE = "https://raw.githubusercontent.com/" + REPO + "/main/";
  const CPANEL_UPLOAD_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
  const RESOLVER_BASE = "https://lumitube-resolver.netlify.app";
  const DRAFT_KEY = "lumitube_unified_series_admin_draft_v2";
  const CATEGORY = {
    SRS: {code:"SRS",type:"SERIES",label:"Séries",catalog:"catalog_series.json",map:"mapa_links_series.json",list:"lista_fantasia_series.txt",redirects:"redirects_series.txt"},
    DSH: {code:"DSH",type:"DESENHOS",label:"Desenhos",catalog:"catalog_desenhos.json",map:"mapa_links_desenhos.json",list:"lista_fantasia_desenhos.txt",redirects:"redirects_desenhos.txt"},
    ANM: {code:"ANM",type:"ANIMES",label:"Animes",catalog:"catalog_animes.json",map:"mapa_links_animes.json",list:"lista_fantasia_animes.txt",redirects:"redirects_animes.txt"},
    NVL: {code:"NVL",type:"NOVELAS",label:"Novelas",catalog:"catalog_novelas.json",map:"mapa_links_novelas.json",list:"lista_fantasia_novelas.txt",redirects:"redirects_novelas.txt"}
  };
  const $ = id => document.getElementById(id);
  let activeCategory = null;
  let remoteCatalog = {version:2,videos:[],series:[]};
  let remoteMap = {};
  let works = [];
  let imported = null;
  let importedRecords = [];
  let catalogReady = false;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
  }
  function status(message,error=false) {
    const node=$("seriesAdminStatus");
    node.textContent=message;
    node.classList.toggle("error",error);
  }
  function publishStatus(message) { $("seriesPublishStatus").textContent=message; }
  function categoryFromMarker(marker) {
    const match=String(marker||"").trim().toUpperCase().match(/^(SRS|DSH|ANM|NVL)-/);
    return match ? CATEGORY[match[1]] : null;
  }
  function validMarker(marker,category) {
    const pattern = category.code==="DSH" ? /^DSH-\d{8}$/ :
      category.code==="SRS" ? /^SRS-[A-Z0-9][A-Z0-9-]{0,23}$/ :
      category.code==="ANM" ? /^ANM-.{1,24}$/ : /^NVL-.{1,24}$/;
    return pattern.test(marker);
  }
  function cleanObject(value) {
    return value && typeof value==="object" && !Array.isArray(value) ? value : {};
  }
  function getArray(data) {
    if (Array.isArray(data)) return data;
    for (const key of ["videos","records","items","episodes","links","catalog","works","series","entries","files"]) {
      if (Array.isArray(data && data[key])) return data[key];
    }
    return [];
  }
  function parseEpisodeMarker(value) {
    const match=String(value||"").match(/-S(\d{1,2})-EP-(\d{1,3})(?:-(\d{1,3}))?/i);
    return match ? {season:Number(match[1]),first:Number(match[2]),last:Number(match[3]||match[2])} : null;
  }
  function filenameFromRecord(record) {
    let value=String(record.source_file||record.filename||record.file||"").trim();
    if (!value && record.url) {
      try { value=decodeURIComponent(new URL(record.url,RESOLVER_BASE).pathname.split("/").pop()||""); } catch {}
    }
    return value || "Episódio";
  }
  function episodeTitle(record) {
    return filenameFromRecord(record).replace(/\.[^.]+$/,"").replace(/^S\d{1,2}E\d{1,3}(?:[-–]E?\d{1,3})?\s*[-_. ]*/i,"").replace(/[_]+/g," ").trim() || "Episódio";
  }
  function normalizeEpisode(record,workId,index) {
    const parsed=parseEpisodeMarker(record.id)||parseEpisodeMarker(record.marker)||null;
    const season=Number(record.season||record.season_number||(parsed&&parsed.season)||1);
    let first=parsed&&parsed.first, last=parsed&&parsed.last;
    const nums=Array.isArray(record.episodes)?record.episodes.map(Number).filter(Number.isFinite):[];
    if (first===undefined) first=nums.length?Math.min(...nums):Number(record.episode||record.number||index+1);
    if (last===undefined) last=nums.length?Math.max(...nums):first;
    const url=String(record.url||record.fantasy_url||record.link||"").trim();
    const source=filenameFromRecord(record);
    const format=(source.match(/\.([a-z0-9]+)$/i)||url.match(/\.([a-z0-9]+)(?:[?#]|$)/i)||[])[1]||"mkv";
    return {
      id:String(record.id||record.marker||workId+"-S"+String(season).padStart(2,"0")+"-EP-"+String(first).padStart(3,"0")),
      number:first,number_end:last,title:episodeTitle(record),url,format:format.toLowerCase(),
      duration:String(record.duration||""),thumbnail:Number(record.thumbnail)||first,
      source_file:source
    };
  }
  function buildSeasons(records,workId) {
    const groups=new Map();
    records.forEach((record,index)=>{
      const episode=normalizeEpisode(record,workId,index);
      const seasonMatch=parseEpisodeMarker(episode.id);
      const seasonNumber=Number(record.season||record.season_number||(seasonMatch&&seasonMatch.season)||1);
      if(!groups.has(seasonNumber))groups.set(seasonNumber,[]);
      groups.get(seasonNumber).push(episode);
    });
    return [...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([number,episodes])=>({
      id:workId+"-S"+String(number).padStart(2,"0"),
      number,
      episodes:episodes.sort((a,b)=>a.number-b.number)
    }));
  }
  function mergeLines(oldText,newText) {
    const lines=[...String(oldText||"").split(/\r?\n/),...String(newText||"").split(/\r?\n/)];
    const seen=new Set(),out=[];
    for(const line of lines){const value=line.trimEnd();if(!value.trim()||seen.has(value))continue;seen.add(value);out.push(value);}
    return out.join("\n")+(out.length?"\n":"");
  }
  function saveDraft() {
    const data={category:activeCategory&&activeCategory.code,works,remoteMap,imported,importedRecords};
    try{localStorage.setItem(DRAFT_KEY,JSON.stringify(data));}catch{}
    render();
  }
  function loadDraft() {
    try {
      const data=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");
      if(!data||!data.category)return false;
      activeCategory=CATEGORY[data.category]||null;
      works=Array.isArray(data.works)?data.works:[];
      remoteMap=cleanObject(data.remoteMap);
      imported=data.imported||null;
      importedRecords=Array.isArray(data.importedRecords)?data.importedRecords:[];
      return Boolean(activeCategory);
    } catch { return false; }
  }
  async function fetchJson(url) {
    const response=await fetch(url+"?v="+Date.now(),{cache:"no-store"});
    if(!response.ok)throw new Error("Não foi possível carregar "+url.split("/").pop()+" ("+response.status+").");
    return response.json();
  }
  async function loadCategory(category) {
    activeCategory=category;
    catalogReady=false;
    $("categoryDetected").textContent="Categoria identificada: "+category.label+" ("+category.code+"). Carregando catálogo e mapa publicados...";
    $("seriesFormId").textContent=category.code;
    try {
      const data=await fetchJson(RAW_BASE+category.catalog);
      remoteCatalog={...data,videos:Array.isArray(data.videos)?data.videos:[],series:Array.isArray(data.series)?data.series:[]};
      try { remoteMap=cleanObject(await fetchJson(RAW_BASE+category.map)); } catch { remoteMap={}; }
      works=remoteCatalog.series.map(item=>({...item,seasons:Array.isArray(item.seasons)?item.seasons:[]}));
      catalogReady=true;
      const saved=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");
      if(saved && saved.category===category.code) {
        activeCategory=category;
        works=Array.isArray(saved.works)?saved.works:remoteCatalog.series.map(item=>({...item,seasons:Array.isArray(item.seasons)?item.seasons:[]}));
        remoteMap=cleanObject(saved.remoteMap)||remoteMap;
        imported=saved.imported||null;
        importedRecords=Array.isArray(saved.importedRecords)?saved.importedRecords:[];
      } else {
        activeCategory=category;
        works=remoteCatalog.series.map(item=>({...item,seasons:Array.isArray(item.seasons)?item.seasons:[]}));
        imported=null;
        importedRecords=[];
      }
      render();
      status("Acervo "+category.label+" carregado. Os dados ainda não foram publicados.");
    } catch(error) {
      status(error.message||String(error),true);
      $("categoryDetected").textContent="Categoria "+category.label+" identificada, mas não foi possível carregar os arquivos publicados.";
    }
  }
  async function loadCollectionOptions() {
    try {
      const data=await fetchJson("./catalog_collections.json");
      const names=(Array.isArray(data.collections)?data.collections:[]).map(item=>String(item.name||"").trim()).filter(Boolean);
      $("seriesCollection").innerHTML='<option value="">Sem coleção</option>'+[...new Set(names)].sort((a,b)=>a.localeCompare(b,"pt-BR")).map(name=>'<option value="'+escapeHtml(name)+'">'+escapeHtml(name)+'</option>').join("");
    } catch {}
  }
  function findImportedRecords() {
    if(!imported||!activeCategory)return [];
    const marker=$("seriesId").value.trim().toUpperCase();
    const records=getArray(imported.catalog);
    return records.filter(record=>String(record.work_id||record.workId||record.id||"").toUpperCase()===marker ||
      String(record.id||"").toUpperCase().startsWith(marker+"-"));
  }
  function showImportSummary() {
    if(!activeCategory){$("upImportSummary").textContent="Digite um marcador válido antes de importar os arquivos.";return;}
    const required=[activeCategory.catalog,activeCategory.map,activeCategory.list,activeCategory.redirects];
    const found=imported?Object.keys(imported.files||{}):[];
    const missing=required.filter(name=>!found.includes(name));
    importedRecords=findImportedRecords();
    $("upImportSummary").textContent=missing.length
      ?"Arquivos recebidos: "+found.join(", ")+". Faltam: "+missing.join(", ")
      :"Quatro arquivos reconhecidos para "+activeCategory.label+". "+importedRecords.length+" registro(s) técnico(s) associados ao marcador.";
    $("upImportSummary").classList.toggle("error",missing.length>0);
    $("upEpisodePreview").innerHTML=importedRecords.length
      ? importedRecords.map(record=>'<div class="series-import-row"><strong>'+escapeHtml(record.id||"Sem marcador")+'</strong><span>'+escapeHtml(filenameFromRecord(record))+'</span><small>'+escapeHtml("Temporada "+String(record.season||((parseEpisodeMarker(record.id)||{}).season)||1))+'</small></div>').join("")
      : '<p class="small-note">Nenhum registro técnico foi associado. Confira se o marcador digitado corresponde ao campo work_id do catálogo importado.</p>';
    $("publishSeries").disabled=!(catalogReady&&missing.length===0&&importedRecords.length>0);
  }
  async function handleFiles(files) {
    if(!activeCategory){status("Informe primeiro um marcador válido: SRS-, DSH-, ANM- ou NVL-.",true);$("upImportFiles").value="";return;}
    const parsed={files:{},catalog:null,map:null,list:"",redirects:""};
    try {
      for(const file of files) {
        const name=file.name.toLowerCase();
        if(name===activeCategory.catalog.toLowerCase())parsed.catalog=JSON.parse(await file.text());
        else if(name===activeCategory.map.toLowerCase())parsed.map=JSON.parse(await file.text());
        else if(name===activeCategory.list.toLowerCase())parsed.list=await file.text();
        else if(name===activeCategory.redirects.toLowerCase())parsed.redirects=await file.text();
        else throw new Error("Arquivo não corresponde à categoria "+activeCategory.code+": "+file.name);
        parsed.files[file.name]=true;
      }
      const required=[activeCategory.catalog,activeCategory.map,activeCategory.list,activeCategory.redirects];
      const missing=required.filter(name=>!Object.keys(parsed.files).some(file=>file.toLowerCase()===name.toLowerCase()));
      if(missing.length)throw new Error("Faltam arquivos do UP: "+missing.join(", "));
      if(!parsed.catalog||!Array.isArray(getArray(parsed.catalog)))throw new Error("O catálogo importado não contém uma lista de registros reconhecível.");
      if(!parsed.map||Array.isArray(parsed.map)||typeof parsed.map!=="object")throw new Error("O mapa de links não possui formato JSON válido.");
      imported=parsed;
      importedRecords=findImportedRecords();
      showImportSummary();
      saveDraft();
      if(!importedRecords.length)throw new Error("Os quatro arquivos foram lidos, mas nenhum registro corresponde ao marcador "+$("seriesId").value+".");
      status("Quatro produtos do UP importados. Confira os episódios e preencha os metadados da obra.");
    } catch(error) {
      imported=null;importedRecords=[];showImportSummary();status(error.message||String(error),true);
    }
  }
  function render() {
    const query=$("seriesSearch").value.trim().toLocaleLowerCase("pt-BR");
    const filtered=works.filter(item=>!query||[item.id,item.title,item.year,item.genres].join(" ").toLocaleLowerCase("pt-BR").includes(query));
    const seasons=works.reduce((sum,item)=>sum+(item.seasons||[]).length,0);
    const episodes=works.reduce((sum,item)=>sum+(item.seasons||[]).reduce((n,s)=>n+(s.episodes||[]).length,0),0);
    $("seriesTotal").textContent=works.length.toLocaleString("pt-BR");
    $("seasonTotal").textContent=seasons.toLocaleString("pt-BR");
    $("episodeTotal").textContent=episodes.toLocaleString("pt-BR");
    $("seriesList").innerHTML=filtered.length?filtered.map(item=>{
      const count=(item.seasons||[]).reduce((n,s)=>n+(s.episodes||[]).length,0);
      const poster=item.poster?'<img src="'+escapeHtml(item.poster)+'" alt="" loading="lazy" onerror="this.remove()">':"";
      return '<article class="series-card"><div class="series-card-top"><div class="series-card-title">'+poster+'<div><h3>'+escapeHtml(item.title||"Sem título")+(item.year?" ("+escapeHtml(item.year)+")":"")+'</h3><p>'+escapeHtml(item.id+" · "+(item.genres||"Sem gênero")+" · "+count+" arquivo(s)")+'</p></div></div><div class="series-card-actions"><button class="button button-outline" type="button" data-edit-work="'+escapeHtml(item.id)+'">Editar dados</button></div></div><div class="series-seasons">'+(item.seasons||[]).map(season=>'<section class="series-season"><div class="series-season-heading"><h4>Temporada T'+String(season.number).padStart(2,"0")+' · '+(season.episodes||[]).length+' arquivo(s)</h4></div><div class="series-episode-list">'+(season.episodes||[]).map(ep=>'<div class="series-import-row"><strong>'+escapeHtml("EP-"+String(ep.number).padStart(3,"0")+(ep.number_end&&ep.number_end!==ep.number?"–"+String(ep.number_end).padStart(3,"0"):""))+'</strong><span>'+escapeHtml(ep.title||"Episódio")+'</span><small>'+escapeHtml(ep.format||"")+'</small></div>').join("")+'</div></section>').join("")+'</div></article>';
    }).join(""):'<p class="series-empty">'+(activeCategory?"Nenhuma obra cadastrada nesta categoria.":"Identifique uma categoria pelo marcador.")+'</p>';
    $("publishSeries").disabled=!(catalogReady&&activeCategory&&imported&&importedRecords.length>0);
  }
  function resetForm() {
    $("seriesForm").reset();
    $("seriesFeatured").checked=false;
    $("seriesFormHeading").textContent="Cadastro da obra";
    $("seriesId").readOnly=false;
  }
  function editWork(id) {
    const item=works.find(work=>work.id===id);
    if(!item)return;
    $("seriesId").value=item.id;
    $("seriesId").readOnly=true;
    $("seriesTitle").value=item.title||"";
    $("seriesYear").value=item.year||"";
    $("seriesGenres").value=item.genres||"";
    $("seriesPoster").value=item.poster||"";
    $("seriesFanart").value=item.fanart||"";
    $("seriesDescription").value=item.description||"";
    $("seriesCollection").value=item.collection||"";
    $("seriesFeatured").checked=item.featured===true;
    $("seriesFormHeading").textContent="Editar obra";
    $("seriesFormId").textContent=item.id;
    $("seriesForm").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function saveWork(event) {
    event.preventDefault();
    const marker=$("seriesId").value.trim().toUpperCase();
    const category=categoryFromMarker(marker);
    if(!category||!activeCategory||category.code!==activeCategory.code)return status("O marcador não corresponde à categoria carregada.",true);
    if(!validMarker(marker,category))return status("Formato inválido do marcador "+category.code+".",true);
    if(!catalogReady)return status("O catálogo da categoria ainda não foi carregado.",true);
    const records=findImportedRecords();
    const existing=works.find(item=>item.id===marker);
    if(!records.length&&!existing)return status("Importe os quatro arquivos do UP e associe os registros ao marcador antes de salvar.",true);
    const seasons=records.length?buildSeasons(records,marker):(existing.seasons||[]);
    if(!seasons.length)return status("Não foram identificadas temporadas e episódios nos registros importados.",true);
    const item={
      id:marker,title:$("seriesTitle").value.trim(),year:$("seriesYear").value.trim(),
      poster:$("seriesPoster").value.trim(),fanart:$("seriesFanart").value.trim(),
      genres:$("seriesGenres").value.trim(),description:$("seriesDescription").value.trim(),
      collection:$("seriesCollection").value.trim(),featured:$("seriesFeatured").checked,
      seasons
    };
    if(!item.title)return status("Informe o título da obra.",true);
    const index=works.findIndex(work=>work.id===marker);
    if(index>=0)works[index]=item;else works.push(item);
    works.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR"));
    $("seriesId").readOnly=true;
    $("seriesFormId").textContent=marker;
    saveDraft();
    status("Obra "+marker+" salva no rascunho da categoria "+category.label+".");
  }
  function buildVideoCard(item,category) {
    const first=String(item.title||"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").charAt(0).toUpperCase();
    return {id:item.id,title:item.title,type:category.type,year:item.year||"",poster:item.poster||"",fanart:item.fanart||"",genre:item.genres||"",category:item.genres||"",description:item.description||"",collection:item.collection||"",featured:item.featured===true,letter:first||"#",is_series:true};
  }
  function buildCatalogPayload() {
    const videos=Array.isArray(remoteCatalog.videos)?remoteCatalog.videos.slice():[];
    for(const item of works) {
      const card=buildVideoCard(item,activeCategory);
      const index=videos.findIndex(video=>String(video.id)===item.id);
      if(index>=0)videos[index]={...videos[index],...card};else videos.push(card);
    }
    return {...remoteCatalog,version:2,category:activeCategory.type,updated_at:new Date().toISOString(),videos,series:works};
  }
  async function uploadCategoryMapToCpanel(token, mapName, mapText) {
    const form = new FormData();
    form.append("token", token);
    form.append("nome", mapName);
    form.append("arquivo", new Blob([mapText], {type:"application/json"}), mapName);
    const response = await fetch(CPANEL_UPLOAD_URL, {method:"POST", body:form});
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.sucesso !== true) {
      throw Error("Falha no cPanel ao atualizar " + mapName + " (" + response.status + "): " + (result.mensagem || response.statusText));
    }
  }

  async function publish() {
    const token=$("seriesGithubToken").value.trim();
    if(!token)return publishStatus("ERRO: informe o token do GitHub.");
    if(!activeCategory||!catalogReady||!imported||!importedRecords.length)return publishStatus("ERRO: identifique a categoria e importe os quatro arquivos do UP.");
    const button=$("publishSeries");button.disabled=true;button.textContent="Publicando...";
    let githubConfirmed=false;
    try {
      const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
      const api="https://api.github.com/repos/"+REPO+"/contents/";
      async function readFile(path) {
        const response=await fetch(api+encodeURIComponent(path).replace(/%2F/g,"/"),{headers,cache:"no-store"});
        if(response.status===404)return null;
        if(!response.ok){const detail=await response.json().catch(()=>({}));throw Error("Leitura de "+path+" ("+response.status+"): "+(detail.message||response.statusText));}
        const file=await response.json();
        const bytes=Uint8Array.from(atob(String(file.content||"").replace(/\s/g,"")),c=>c.charCodeAt(0));
        return {sha:file.sha,text:new TextDecoder().decode(bytes)};
      }
      function encodeText(value) {
        const bytes=new TextEncoder().encode(value);let binary="";
        bytes.forEach(byte=>binary+=String.fromCharCode(byte));
        return btoa(binary);
      }
      async function writeFile(path,value,message) {
        const current=await readFile(path);
        const body={message,content:encodeText(value)};
        if(current&&current.sha)body.sha=current.sha;
        const response=await fetch(api+encodeURIComponent(path).replace(/%2F/g,"/"),{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw Error("Publicação de "+path+" ("+response.status+"): "+(result.message||response.statusText));
        return value;
      }
      publishStatus("Preparando catálogo "+activeCategory.catalog+"...");
      const payload=buildCatalogPayload();
      const currentMap=cleanObject(JSON.parse((await readFile(activeCategory.map))?.text||"{}"));
      const finalMap={...remoteMap,...currentMap,...cleanObject(imported.map)};
      const currentList=(await readFile(activeCategory.list))?.text||"";
      const currentRedirects=(await readFile(activeCategory.redirects))?.text||"";
      const finalList=mergeLines(mergeLines(currentList,imported.list),Object.keys(finalMap).join("\n"));
      const finalRedirects=mergeLines(mergeLines(currentRedirects,imported.redirects),"");
      publishStatus("Publicando mapa independente...");
      await writeFile(activeCategory.map,JSON.stringify(finalMap,null,2)+"\n","Atualiza mapa de links "+activeCategory.code+" do LUMITUBE");
      publishStatus("Publicando lista fantasia...");
      await writeFile(activeCategory.list,finalList,"Atualiza lista fantasia "+activeCategory.code+" do LUMITUBE");
      publishStatus("Publicando regras-fonte independentes...");
      await writeFile(activeCategory.redirects,finalRedirects,"Atualiza redirects independentes "+activeCategory.code+" do LUMITUBE");
      publishStatus("Publicando catálogo da categoria...");
      await writeFile(activeCategory.catalog,JSON.stringify(payload,null,2)+"\n","Atualiza catálogo "+activeCategory.code+" do LUMITUBE");
      publishStatus("Conferindo os quatro arquivos publicados...");
      const checks=await Promise.all([activeCategory.catalog,activeCategory.map,activeCategory.list,activeCategory.redirects].map(readFile));
      if(checks.some(file=>!file))throw Error("Um ou mais arquivos não foram encontrados na conferência final.");
      const verifiedCatalog=JSON.parse(checks[0].text);
      const ids=(verifiedCatalog.series||[]).map(item=>String(item.id)).sort();
      const expected=works.map(item=>String(item.id)).sort();
      if(JSON.stringify(ids)!==JSON.stringify(expected))throw Error("A conferência do catálogo encontrou diferenças nos marcadores das obras.");
      githubConfirmed=true;
      publishStatus("GitHub confirmado. Enviando mapa ao cPanel...");
      await uploadCategoryMapToCpanel(token, activeCategory.map, JSON.stringify(JSON.parse(checks[1].text), null, 2) + "\n");
      $("seriesGithubToken").value="";
      localStorage.removeItem(DRAFT_KEY);
      remoteCatalog=verifiedCatalog;remoteMap=JSON.parse(checks[1].text);
      publishStatus("SUCESSO: "+works.length+" obra(s), "+Object.keys(remoteMap).length+" link(s) no GitHub e mapa atualizado no cPanel.");
      status("Publicação concluída no GitHub e cPanel. Os quatro arquivos independentes da categoria "+activeCategory.label+" foram atualizados. O _redirects ativo do Netlify não foi alterado.");
    } catch(error) {
      const message=(error.message||String(error));
      publishStatus((githubConfirmed?"GITHUB CONFIRMADO; FALHA NO CPANEL: ":"FALHA NA PUBLICAÇÃO: ")+message);
      status((githubConfirmed?"O GitHub foi publicado, mas o cPanel não confirmou o mapa. ":"")+message,true);
    } finally {
      button.disabled=false;button.textContent="Publicar categoria no GitHub + cPanel";
      render();
    }
  }

  $("seriesId").addEventListener("change",async()=>{
    const marker=$("seriesId").value.trim().toUpperCase();
    const category=categoryFromMarker(marker);
    if(!category){activeCategory=null;catalogReady=false;$("categoryDetected").textContent="Marcador não reconhecido. Use SRS-, DSH-, ANM- ou NVL-.";return;}
    $("seriesId").value=marker;
    if(!activeCategory||activeCategory.code!==category.code)await loadCategory(category);
    else {$("categoryDetected").textContent="Categoria identificada: "+category.label+" ("+category.code+").";showImportSummary();}
    const existing=works.find(item=>item.id===marker);
    if(existing)editWork(marker);
    showImportSummary();
  });
  $("seriesId").addEventListener("input",()=>{
    const category=categoryFromMarker($("seriesId").value);
    $("categoryDetected").textContent=category?"Categoria identificada: "+category.label+" ("+category.code+"). Confirme o campo para carregar o catálogo.":"Digite um marcador SRS-, DSH-, ANM- ou NVL-.";
  });
  $("upImportFiles").addEventListener("change",event=>handleFiles(Array.from(event.target.files||[])));
  $("seriesForm").addEventListener("submit",saveWork);
  $("newSeries").addEventListener("click",resetForm);
  $("seriesSearch").addEventListener("input",render);
  $("seriesList").addEventListener("click",event=>{
    const button=event.target.closest("[data-edit-work]");
    if(button)editWork(button.dataset.editWork);
  });
  $("publishSeries").addEventListener("click",publish);
  loadCollectionOptions();
  if(loadDraft()&&activeCategory) {
    $("seriesId").value=works.length?works[works.length-1].id:"";
    loadCategory(activeCategory).then(()=>{
      const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");
      if(draft&&draft.category===activeCategory.code) {
        works=Array.isArray(draft.works)?draft.works:works;
        remoteMap=cleanObject(draft.remoteMap);
        imported=draft.imported||null;
        importedRecords=Array.isArray(draft.importedRecords)?draft.importedRecords:[];
        render();showImportSummary();
      }
    });
  }
})();