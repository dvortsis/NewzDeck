// Real production JS functions extracted without requiring a browser or network.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(path.resolve(__dirname,'../../src/app/static/app.js'),'utf8');
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert(a>=0&&b>a,`Production function missing: ${start}`);return source.slice(a,b)}
const funcs=[extract('function articlePageRequest(','function hasNextBrowsePage('),extract('function articleFilter(','function renderArticleSearchHistory('),extract('function rememberPreviewUnavailable(','function rememberUnsupportedMedia('),extract('function queueUnavailableMediaHide(','function scheduleDeferredFullPreviewRecovery(')].join('\n');
const liveVideo={media:{kind:'video',filename:'clip.mkv',extension:'mkv'},complete:true,article:99};
const liveImage={media:{kind:'image',filename:'pic.jpg',extension:'jpg'},complete:true,article:98};
const state={providerId:'test',selectedGroup:'fake',articleSearchTerm:'',articles:[liveVideo,liveImage],articleStatusFilter:'all',showBlockedPosters:true,unsupportedMediaKeys:new Set(['preview:99','preview:98']),unpreviewableMediaKeys:new Set(['preview:99','preview:98']),thumbDeferredRecoveryStarted:new Map(),groupRelatedMedia:false,thumbFailureCache:new Map(),selectedItems:new Set(['article:99']),selectedArticleKey:'article:99',viewerKey:'',unavailableHideQueue:new Map(),unavailableHideTimer:null,thumbQueued:new Set(),thumbQueue:[]};
const els={contentFilter:{value:'videos'},articleLimit:{value:'300'}};
const sandbox={browseEdits:new Map(),state,els,previewKey:a=>'preview:'+a.article,articleKey:a=>'article:'+a.article,
 browserPerfMode:()=>els.contentFilter.value,browsePayload:x=>x,parseQuickQuery:()=>({poster:[],ext:[],filename:[],subject:[],messageId:[],include:[],exclude:[]}),
 isPosterBlocked:()=>false,isArticleSeen:()=>false,isArticleNew:()=>true,isDefinitiveUnsupportedMedia:()=>true,resetPreview:()=>{throw Error('video selection removed')},closeMediaViewer:()=>{},flushUnavailableMediaHides:()=>{},setTimeout:()=>1};
vm.createContext(sandbox);vm.runInContext(funcs,sandbox);
const payload=vm.runInContext('articlePageRequest(1,{progressive:true})',sandbox);
assert.equal(payload.smart_binaries,true,'Browse uses the shared catalogue reconstruction path');
assert.equal(payload.content_filter,'all','Video Show uses the canonical unfiltered catalogue');
assert.equal(payload.media_only,false,'Canonical catalogue retains non-media posts');
assert.equal(payload.progressive,true,'first page should not wait for background scan');
assert.equal(vm.runInContext('filteredArticles().length',sandbox),1,'Video should remain even with failed previews');
vm.runInContext('rememberPreviewUnavailable(state.articles[0],{retryable:false,code:"decode_failed"})',sandbox);
assert(state.selectedItems.has('article:99'),'Thumbnail errors must not change video selection');
assert(!state.unpreviewableMediaKeys.has('preview:99')===false,'Preexisting flags do not bypass visibility safety');
assert(state.thumbFailureCache.has('preview:99'),'Thumbnail error must provide placeholder');
assert.equal(vm.runInContext('queueUnavailableMediaHide(state.articles[0],0)',sandbox),false);
assert.equal(state.unavailableHideQueue.size,0,'Video must never be scheduled for deletion from gallery');
assert.equal(vm.runInContext('filteredArticles().length',sandbox),1,'Video visible after failure');
els.contentFilter.value='images';assert.equal(vm.runInContext('filteredArticles().length',sandbox),0,'Image failure behavior preserved');
assert(source.includes('const isAppend=state.loadedPages.size>1'),'Progressive older-page completion must merge data');
assert(source.includes('if(state.smartBinaryPending)scheduleProgressiveBinaryCompletion(request,generation,0,reservation)'),'Both initial and appended pages must poll their original request');
assert(!extract('els.contentFilter.onchange=',"$('stopBrowseBtn')?.addEventListener").includes('loadArticles('),'Changing Show must not reload the catalogue');
console.log('PASS: shared Browse request in Video Show; video preview failure visibility/selection; image safety unchanged; append polling; filter switching');
