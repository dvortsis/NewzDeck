function readBrowserPreference(key,storage='localStorage'){
  try{return window[storage].getItem(key)}catch(_error){return null}
}
function writeBrowserPreference(key,value,storage='localStorage'){
  try{window[storage].setItem(key,value)}catch(_error){}
}
const PORTABLE_EDITION = document.documentElement?.dataset?.portable === 'true';
const state = {
  providers: [], providerId: '', groups: [], groupsTotal: 0, groupPageSize: 1000,
  selectedGroup: '', articles: [], selectedArticleKey: '', selectedItems: new Map(), selectionAnchorKey: '', articlePage: 1, articlePaging: null, articleSearchTerm: '',
  spamFilterLevel: 0, showFilteredSpam: false,
  loadedPages: new Set(), continuousMode: true, continuousLoading: false, thumbnailSize: 'medium', browseScrollTop: 0, browseSessionToken:'', browseAbortController:null, progressiveBinaryTimer:null, smartBinaryPending:false, browseScrollVelocity:0, browseScrollDirection:1, lastBrowseScrollTop:0, lastBrowseScrollTs:0, lastBrowseScrollPerfTs:0, thumbCacheTrimTimer:null, continuousJumpHoldUntil:0, continuousJumpTimer:null, thumbGeometry:new Map(), thumbGeometryTs:0, thumbHolderRegistry:new Map(), thumbHolderRegistryStats:{hits:0,fallbacks:0}, speculativeThumbStats:{started:0,completed:0,cancelled:0},
  viewMode: 'gallery', previewCache: new Map(), previewPromises: new Map(), imageThumbCache: new Map(), imageThumbPromises: new Map(), setCoverImagePromises: new Map(), videoThumbCache: new Map(), videoThumbPromises: new Map(), thumbQueued: new Set(), thumbQueue: [],
  thumbActive: 0, thumbVideoActive: 0, thumbSetActive: 0, thumbHttpActive: 0, thumbHttpQueue: [], thumbHttpSeq: 0, thumbConcurrency: 7, videoThumbConcurrency: 1, setCoverConcurrency: 3, galleryGeneration: 0, previewConcurrencyMode:'idle', previewRamp:null, thumbFailureCache: new Map(), thumbImageRecovery: new Map(), thumbQualityQueue:[], thumbQualityTimer:null, emptyImageSweepTimer:null, thumbActiveTasks: new Map(), thumbEscalations: new Map(), thumbEscalationActive: 0, thumbDeferredRecoveryTimers:new Map(), thumbDeferredRecoveryStarted:new Map(), unsupportedMediaKeys: new Set(), unpreviewableMediaKeys: new Set(), mediaSetBrokenKeys:new Set(), mediaSetProbePromises:new Map(), mediaSetStreamAnchors:new Map(), mediaSetIndexBuckets:new Map(), mediaSetIndexValid:false, relatedSetPaneKey:'', relatedCoverResumeTimer:null, relatedCoverStats:{started:0,completed:0,failed:0,totalQueueWaitMs:0,maxQueueWaitMs:0,totalRunMs:0,maxRunMs:0,domTargetMisses:0,orphanRepairs:0,activationPasses:0,cachePaints:0,activationQueues:0,queuePromotions:0,crossGenerationPaints:0,staleSessionDrops:0}, lastRelatedCoverSnapshot:'', unavailableHideQueue: new Map(), unavailableHideTimer: null,
  downloadSnapshot: {paused:false,jobs:[],collections:[],counts:{},folder:''}, downloadedIndex: new Set(), queuedIndex: new Set(), downloadIndexSignature:'', downloadFilter:'active', removingAllCompleted:false, downloadHistoryLimit:50, downloadHistoryOffset:0, downloadHistoryByFilter:{completed:[],failed:[]},
  get downloadHistoryLoaded(){return this.downloadHistoryByFilter[this.downloadFilter]||[]},
  set downloadHistoryLoaded(rows){this.downloadHistoryByFilter[this.downloadFilter]=rows},
  downloadHistorySearchTerm:'', downloadSearchTerm:'', selectedDownloads:new Set(), downloadSelectionAnchor:'', expandedDownloads:new Set(), expandedCollections:new Set(), postProgressMemory:new Map(), activeView:'browse', downloadOrganization:'flat',
  groupSearchJob:null, searchMode:false, browsePageBeforeSearch:1, groupSearchPollTimer:null, favorites:new Set(), bookmarkFolders:[], recentGroups:[], groupStates:{}, groupMode:'all', nameResolutionInFlight:false, nameResolutionAttempted:new Set(), nameResolutionFailures:new Map(), nameResolutionDeferred:new Map(), nameResolutionClassifications:new Map(), nameResolutionTimer:null, nameResolutionAutoRemaining:24, nameResolutionBackoffUntil:0, nameResolutionResultRenderTimer:null, nameResolutionResultRenderDirty:false, nameResolutionResultRenderBatches:0, nameResolutionResultRenderGroup:'', nameResolutionResultRenderProvider:'', nameResolutionResultRenderFirstAt:0, nameResolutionResultRenderManual:false,
  viewerOpen:false, viewerKey:'', viewerFit:true, viewerMode:'fit', viewerZoom:1, viewerRotation:0, viewerSetOnly:false, viewerReturnState:null, viewerPreloadTimer:null, viewerDrag:null, viewerInfoOpen:false, articleSearchReturn:null, articleSearchHistory:[], articleSearchTimer:null, perfMetrics:{}, perfTelemetryPending:[], perfTelemetryTimer:null, perfTelemetrySending:false, uiSaveTimer:null, groupStateSaveTimer:null, groupsPaneWidth:320, groupRelatedMedia:false, groupBinarySets:true, binaryPackageFilter:'downloadable', binaryPackageSort:'newest', binaryMinSizeValue:0, binaryMinSizeUnit:'MB', expandedBinarySets:new Set(), binarySetGroups:new Map(), settingsData:{}, activeMediaSetKey:'', savedSearches:[], activeSavedSearchId:'', blockedPosters:new Set(), showBlockedPosters:false, groupSeenHigh:{}, groupReadStates:{}, currentSeenArticles:new Set(), currentUnseenArticles:new Set(), currentReadStateKey:'', groupVisitBaseline:{}, browseSinceArticle:0, browseSinceCount:0, browseAnchorArticle:0, articleStatusFilter:'all', trackedGroupStatus:{}, groupStatusRefreshTimer:null, browserTabs:[], activeBrowserTabId:'', diagnosticsSnapshot:null, onlineUpdate:null, pendingNzbFiles:[], currentNzbPreview:null, archivePasswordJobId:'', dragDownloadId:'', onboardingActive:false, serviceStatus:null, serviceTransition:'', automation:null, automationTab:'tv', automationLoadError:'', automationCalendarView:readBrowserPreference('newzdeckAutomationCalendarView')==='month'?'month':'guide', automationCalendarKind:readBrowserPreference('newzdeckAutomationCalendarKind')||'all', automationCalendarStatus:readBrowserPreference('newzdeckAutomationCalendarStatus')||'all', automationCalendarRange:Number(readBrowserPreference('newzdeckAutomationCalendarRange')||30), automationCalendarMonth:'', automationCalendarSelectedDate:'', discover:null, discoverTab:'home', discoverItems:[], discoverCurrentDetail:null, discoverLoadToken:0, discoverDetailToken:0, discoverDetailCache:new Map(), discoverDetailInflight:{}, discoverDetailPrefetchTimers:{}, discoverDetailPrefetchActive:0, discoverDetailPrefetchLimit:2, discoverGenres:{tv:[],movie:[]}, discoverPersonReturn:null, discoverPage:1, discoverPayloadCache:{home:null,for_you:null}, discoverPayloadCacheTs:{home:0,for_you:0}
};
const UI_VERSION = '3.7.35';
const $ = (id) => document.getElementById(id);
const THEME_STORAGE_KEY = 'newzdeckTheme';
const GROUPS_PANE_WIDTH_KEY = 'newzdeckGroupsPaneWidth';
const GROUPS_PANE_DEFAULT_WIDTH = 320;
const GROUPS_PANE_MIN_WIDTH = 240;
const GROUPS_PANE_MAX_WIDTH = 640;
function groupsPaneWidthBounds(workspaceWidth,viewportWidth){
  const width=Math.max(0,Number(workspaceWidth||0)),viewport=Math.max(0,Number(viewportWidth||0)),compact=viewport<=1150,narrow=viewport<=850,articleReserve=narrow?360:compact?420:500,previewReserve=compact?0:290;
  const measured=width||Math.max(GROUPS_PANE_MIN_WIDTH+articleReserve+previewReserve,viewport-190),maxBySpace=Math.floor(measured-articleReserve-previewReserve);
  return{min:GROUPS_PANE_MIN_WIDTH,max:Math.max(GROUPS_PANE_MIN_WIDTH,Math.min(GROUPS_PANE_MAX_WIDTH,maxBySpace))}
}
function clampGroupsPaneWidth(value,workspaceWidth,viewportWidth){const bounds=groupsPaneWidthBounds(workspaceWidth,viewportWidth),n=Number(value);return Math.max(bounds.min,Math.min(bounds.max,Math.round(Number.isFinite(n)?n:GROUPS_PANE_DEFAULT_WIDTH)))}
const THEME_IDS=Object.freeze({
  dark:[
    ['night','Night'],['black','Black'],['midnight','Midnight'],['graphite','Graphite'],
    ['slate','Slate'],['cobalt','Cobalt'],['ocean','Ocean'],['emerald','Emerald'],
    ['forest','Forest'],['aurora','Aurora'],['amethyst','Amethyst'],['plum','Plum'],
    ['rosewood','Rosewood'],['sunset','Sunset'],['espresso','Espresso'],
  ],
  light:[
    ['light','Light'],['porcelain','Porcelain'],['mist','Mist'],['arctic','Arctic'],
    ['ice-blue','Ice Blue'],['sea-glass','Sea Glass'],['sage','Sage'],['olive','Olive'],
    ['honey','Honey'],['sandstone','Sandstone'],['linen','Linen'],['peach','Peach'],
    ['rose','Rose'],['lavender','Lavender'],['periwinkle','Periwinkle'],
  ],
});
const THEMES=new Map(Object.entries(THEME_IDS).flatMap(([mode,choices])=>
  choices.map(([id,name])=>[id,{mode,name}])));
const THEME_SWATCHES='<i></i>'.repeat(5);
function normalizeTheme(value){
  const id=String(value||'').trim().toLowerCase();
  return THEMES.has(id)?id:'night';
}
let committedTheme='night';
try{committedTheme=normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY))}catch(_e){}
function savedTheme(){return committedTheme}
function applyTheme(value,{persist=false}={}){
  const theme=normalizeTheme(value),root=document.documentElement;
  root.dataset.theme=theme;
  root.dataset.colorMode=THEMES.get(theme).mode;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=getComputedStyle(root).getPropertyValue('--bg').trim()||'#090d14';
  if(persist){
    committedTheme=theme;
    try{localStorage.setItem(THEME_STORAGE_KEY,theme)}catch(_e){}
  }
  return theme;
}
function setThemeDraft(value){
  const theme=normalizeTheme(value);
  $('settingsTheme').value=theme;
  $('themeCurrentName').textContent=THEMES.get(theme).name;
  $('themeCurrentPalette').dataset.theme=theme;
  const option=$(`theme-choice-${theme}`);
  if(option)option.checked=true;
}
function setupThemePicker(){
  const picker=$('themePicker'),choices=$('themeChoices');
  if(!picker||!choices)return;
  choices.innerHTML=Object.entries(THEME_IDS).map(([mode,entries])=>
    `<fieldset><legend>${mode==='dark'?'Dark':'Light'}</legend>${entries.map(([id,name])=>
      `<label class="theme-option"><input type="radio" name="theme-choice" id="theme-choice-${id}" value="${id}"/>
        <span>${name}</span><span class="theme-palette" data-theme="${id}" aria-hidden="true">${THEME_SWATCHES}</span></label>`
    ).join('')}</fieldset>`
  ).join('');
  $('themeCurrentPalette').innerHTML=THEME_SWATCHES;
  setThemeDraft(savedTheme());
  choices.addEventListener('change',event=>{
    if(event.target.name!=='theme-choice')return;
    setThemeDraft(applyTheme(event.target.value));
  });
  picker.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!picker.open)return;
    event.preventDefault();
    event.stopPropagation();
    picker.open=false;
    $('themePickerTrigger').focus();
  });
}
applyTheme(savedTheme());
setupThemePicker();
const els = {
  providerSelect:$('providerSelect'), providerDot:$('providerDot'), groupsList:$('groupsList'), groupsPaneResizer:$('groupsPaneResizer'), groupHint:$('groupHint'),
  groupSearch:$('groupSearch'), groupSort:$('groupSort'), browserTabs:$('browserTabs'), mutedPostersBtn:$('mutedPostersBtn'), groupsMoreWrap:$('groupsMoreWrap'), loadMoreGroupsBtn:$('loadMoreGroupsBtn'), groupAllBtn:$('groupAllBtn'), groupFavoritesBtn:$('groupFavoritesBtn'), groupRecentBtn:$('groupRecentBtn'), favoriteCount:$('favoriteCount'), recentCount:$('recentCount'), bookmarkTools:$('bookmarkTools'), newBookmarkFolderBtn:$('newBookmarkFolderBtn'), recentTools:$('recentTools'), clearRecentBtn:$('clearRecentBtn'),
  articlesList:$('articlesList'), articleTitle:$('articleTitle'), articleEyebrow:$('articleEyebrow'), articleSummary:$('articleSummary'),
  spamFilterLevel:$('spamFilterLevel'), showFilteredSpamBtn:$('showFilteredSpamBtn'),
  articleLimit:$('articleLimit'), articleSort:$('articleSort'), contentFilter:$('contentFilter'), articleStatusFilter:$('articleStatusFilter'), jumpFirstUnseenBtn:$('jumpFirstUnseenBtn'), markAllSeenBtn:$('markAllSeenBtn'), galleryViewBtn:$('galleryViewBtn'), listViewBtn:$('listViewBtn'), articleViewToggle:$('articleViewToggle'), binaryViewToggle:$('binaryViewToggle'), binaryPackagesBtn:$('binaryPackagesBtn'), rawPostsBtn:$('rawPostsBtn'), binaryMinSizeToolbar:$('binaryMinSizeToolbar'), binaryMinSizeInput:$('binaryMinSizeInput'), binaryMinSizeUnit:$('binaryMinSizeUnit'), thumbnailSize:$('thumbnailSize'), continuousBrowseBtn:$('continuousBrowseBtn'), groupRelatedBtn:$('groupRelatedBtn'),
  articleSearch:$('articleSearch'), articleSearchInfo:$('articleSearchInfo'), articleSearchHistory:$('articleSearchHistory'), clearArticleSearchBtn:$('clearArticleSearchBtn'), entireGroupSearchBtn:$('entireGroupSearchBtn'),
  articlePagingBar:$('articlePagingBar'), olderArticlesBtn:$('olderArticlesBtn'), newerArticlesBtn:$('newerArticlesBtn'), latestArticlesBtn:$('latestArticlesBtn'), exitGroupSearchBtn:$('exitGroupSearchBtn'), articlePageInput:$('articlePageInput'), articlePageTotal:$('articlePageTotal'), articleJumpDateWrap:$('articleJumpDateWrap'), articleJumpDateInput:$('articleJumpDateInput'), jumpDateBtn:$('jumpDateBtn'), articleRangeLabel:$('articleRangeLabel'),
  selectionBar:$('selectionBar'), selectionCount:$('selectionCount'), downloadSelectedBtn:$('downloadSelectedBtn'), clearSelectionBtn:$('clearSelectionBtn'), selectVisibleBtn:$('selectVisibleBtn'), selectLoadedBtn:$('selectLoadedBtn'), invertSelectionBtn:$('invertSelectionBtn'), markSelectedSeenBtn:$('markSelectedSeenBtn'), markSelectedUnseenBtn:$('markSelectedUnseenBtn'),
  previewContent:$('previewContent'), previewBadge:$('previewBadge'), sidePaneEyebrow:$('sidePaneEyebrow'), sidePaneTitle:$('sidePaneTitle'), providerModal:$('providerModal'), providerList:$('providerList'),
  mediaViewer:$('mediaViewer'), viewerStage:$('viewerStage'), viewerTitle:$('viewerTitle'), viewerMeta:$('viewerMeta'), viewerPosition:$('viewerPosition'), viewerPrevBtn:$('viewerPrevBtn'), viewerNextBtn:$('viewerNextBtn'), viewerFitBtn:$('viewerFitBtn'), viewerFillBtn:$('viewerFillBtn'), viewerActualBtn:$('viewerActualBtn'), viewerZoomOutBtn:$('viewerZoomOutBtn'), viewerZoomInBtn:$('viewerZoomInBtn'), viewerRotateBtn:$('viewerRotateBtn'), viewerZoomLabel:$('viewerZoomLabel'), viewerSetBtn:$('viewerSetBtn'), viewerInfoBtn:$('viewerInfoBtn'), viewerInfo:$('viewerInfo'), viewerSelectBtn:$('viewerSelectBtn'), viewerQueueBtn:$('viewerQueueBtn'), viewerCloseBtn:$('viewerCloseBtn'),
  providerForm:$('providerForm'), providerTestResult:$('providerTestResult'), settingsModal:$('settingsModal'), settingsCloseBtn:$('settingsCloseBtn'), settingsSaveBtn:$('settingsSaveBtn'), settingsCancelBtn:$('settingsCancelBtn'),
  browseView:$('browseView'), downloadsView:$('downloadsView'), diagnosticsView:$('diagnosticsView'), automationView:$('automationView'), discoverView:$('discoverView'), downloadsList:$('downloadsList'), downloadNavBadge:$('downloadNavBadge'),
  pauseDownloadsBtn:$('pauseDownloadsBtn'), hardStopDownloadsBtn:$('hardStopDownloadsBtn'), clearCompletedBtn:$('clearCompletedBtn'), importNzbBtn:$('importNzbBtn'), nzbFileInput:$('nzbFileInput'), chooseDownloadsFolderBtn:$('chooseDownloadsFolderBtn'), openDownloadsFolderBtn:$('openDownloadsFolderBtn'), downloadOrganization:$('downloadOrganization'),
  downloadSelectionBar:$('downloadSelectionBar'), downloadSelectionCount:$('downloadSelectionCount'), downloadPrioritySelect:$('downloadPrioritySelect'), downloadMoveTopBtn:$('downloadMoveTopBtn'), downloadMoveBottomBtn:$('downloadMoveBottomBtn'), downloadPauseSelectedBtn:$('downloadPauseSelectedBtn'), downloadResumeSelectedBtn:$('downloadResumeSelectedBtn'), downloadRetrySelectedBtn:$('downloadRetrySelectedBtn'), downloadCancelSelectedBtn:$('downloadCancelSelectedBtn'), downloadRemoveSelectedBtn:$('downloadRemoveSelectedBtn'), downloadClearSelectionBtn:$('downloadClearSelectionBtn'),
  nzbImportModal:$('nzbImportModal'), nzbImportCloseBtn:$('nzbImportCloseBtn'), nzbImportCancelBtn:$('nzbImportCancelBtn'), nzbCollectionName:$('nzbCollectionName'), nzbImportSummary:$('nzbImportSummary'), nzbImportFiles:$('nzbImportFiles'), nzbImportSelectionSummary:$('nzbImportSelectionSummary'), nzbImportQueueBtn:$('nzbImportQueueBtn'), nzbSelectAllBtn:$('nzbSelectAllBtn'), nzbSelectRecommendedBtn:$('nzbSelectRecommendedBtn'), nzbSelectNoneBtn:$('nzbSelectNoneBtn'),
  archivePasswordModal:$('archivePasswordModal'), archivePasswordInput:$('archivePasswordInput'), archivePasswordCloseBtn:$('archivePasswordCloseBtn'), archivePasswordCancelBtn:$('archivePasswordCancelBtn'), archivePasswordSubmitBtn:$('archivePasswordSubmitBtn'),
  aboutModal:$('aboutModal'), aboutVersion:$('aboutVersion'), aboutInstallStatus:$('aboutInstallStatus'), aboutRuntimeStatus:$('aboutRuntimeStatus'), aboutRuntimeVersion:$('aboutRuntimeVersion'), aboutInstallPath:$('aboutInstallPath'), aboutDataPath:$('aboutDataPath'), onlineUpdateStatus:$('onlineUpdateStatus'), onlineUpdateDetail:$('onlineUpdateDetail'), onlineReleaseNotes:$('onlineReleaseNotes'), onlineUpdateResult:$('onlineUpdateResult'), checkUpdatesBtn:$('checkUpdatesBtn'), installOnlineUpdateBtn:$('installOnlineUpdateBtn'), updatePackageInput:$('updatePackageInput'), updatePackageName:$('updatePackageName'), installUpdateBtn:$('installUpdateBtn'), updateResult:$('updateResult'), openDataFolderBtn:$('openDataFolderBtn'), aboutCloseBtn:$('aboutCloseBtn'),
  groupSearchModal:$('groupSearchModal'), entireGroupSearchInput:$('entireGroupSearchInput'), entireGroupSearchGroup:$('entireGroupSearchGroup'),
  entireGroupSearchProgress:$('entireGroupSearchProgress'), entireGroupSearchStatus:$('entireGroupSearchStatus'), entireGroupSearchPercent:$('entireGroupSearchPercent'), entireGroupSearchProgressFill:$('entireGroupSearchProgressFill'), entireGroupSearchStats:$('entireGroupSearchStats'), entireGroupSearchError:$('entireGroupSearchError'),
  resumeEntireGroupSearchBtn:$('resumeEntireGroupSearchBtn'), startEntireGroupSearchBtn:$('startEntireGroupSearchBtn'), cancelEntireGroupSearchBtn:$('cancelEntireGroupSearchBtn'), viewEntireGroupSearchResultsBtn:$('viewEntireGroupSearchResultsBtn'), closeGroupSearchModalBtn:$('closeGroupSearchModalBtn'), entireSearchKind:$('entireSearchKind'), entireSearchPoster:$('entireSearchPoster'), entireSearchMinMb:$('entireSearchMinMb'), entireSearchMaxMb:$('entireSearchMaxMb'), entireSearchAge:$('entireSearchAge'), entireSearchExtensions:$('entireSearchExtensions'), savedSearchSelect:$('savedSearchSelect'), saveCurrentSearchBtn:$('saveCurrentSearchBtn'), deleteSavedSearchBtn:$('deleteSavedSearchBtn'),
};
let thumbObserver = null;
let relatedSetObserver = null;
let downloadSnapshotRequestId = 0;
let downloadSnapshotAppliedSeq = 0;
let downloadDomSignature = '';
let downloadPollTimer = null;
let downloadPollInFlight = false;
let downloadLastFullAppliedAt = 0;
let downloadLastFullAttemptAt = 0;
let downloadPulseFailures = 0;
let downloadLastFreshPulseAt = 0;
let downloadBulkQueueActive = 0;
let downloadUiLagPeakMs = 0;
let downloadUiLagEpisodes = 0;
let downloadUiLagLastMs = 0;
let downloadUiLagLastCheckAt = 0;
let thumbDemandRaf = 0;
let thumbWatchdogTimer = null;
let videoThumbRequestSeq = 0;

function friendlyTransportErrorMessage(message,path='',source='network'){
  const text=String(message||'').trim(),low=text.toLocaleLowerCase(),route=String(path||'');
  const reset=/(?:winerror|errno)\s*10054|forcibly closed|connection reset|connection aborted|broken pipe|remote end closed/.test(low);
  const refused=/(?:winerror|errno)\s*10061|connection refused|actively refused/.test(low);
  const timeout=/timed out|timeout/.test(low),fetchFailed=/failed to fetch|networkerror|load failed/.test(low);
  const grab=route.includes('/api/automation/releases/grab'),articles=route==='/api/articles';
  if(source==='http'){
    if(grab&&reset)return 'The built-in download engine briefly reset its local connection while queueing this release. Check Downloads; if the release is not listed, try Grab again in a moment.';
    if(grab&&(refused||timeout))return 'The built-in download engine was temporarily unavailable while queueing this release. Check Downloads; if it is not listed, try Grab again in a moment.';
    if(articles&&timeout)return 'The news provider timed out while NewzDeck was loading article headers. Browsing can continue; try again if needed.';
    if(articles&&reset)return 'The news provider reset the connection while NewzDeck was loading article headers. Browsing can continue; try again if needed.';
    return text||'The request could not be completed.';
  }
  if(reset)return grab?'The built-in download engine briefly reset its local connection while queueing this release. Check Downloads; if the release is not listed, try Grab again in a moment.':'NewzDeck briefly lost its local backend connection. Try the operation again.';
  if(refused||fetchFailed)return grab?'The built-in download engine was temporarily unavailable while queueing this release. Check Downloads; if it is not listed, try Grab again in a moment.':"NewzDeck's local backend could not be reached. It may still be starting; try again in a moment.";
  if(timeout)return grab?'The built-in download engine was temporarily unavailable while queueing this release. Check Downloads; if it is not listed, try Grab again in a moment.':"NewzDeck's local backend did not respond in time. Try again in a moment.";
  return text||'The request could not be completed.';
}

function apiFailure(path,status,data){let msg=data.error || `Request failed (${status})`;if(data.detail&&String(data.detail)!==String(data.error||''))msg+=` — ${data.detail}`;msg=friendlyTransportErrorMessage(msg,path,'http');const err=new Error(msg);err.data=data;err.status=status;err.code=data.error_code==='browse_cancelled'?'browse-cancelled':data.code;return err}
async function api(path, body=null, options={}){
  const timeoutMs=Math.max(0,Number(options?.timeoutMs||0)),externalSignal=options?.signal||null;
  const controller=(timeoutMs||externalSignal)?new AbortController():null;
  let timer=null,abortListener=null;
  if(controller&&timeoutMs)timer=setTimeout(()=>controller.abort('timeout'),timeoutMs);
  if(controller&&externalSignal){abortListener=()=>controller.abort('superseded');if(externalSignal.aborted)abortListener();else externalSignal.addEventListener('abort',abortListener,{once:true})}
  const opts = body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {};
  if(options.backupAuthorization)opts.headers['X-NewzDeck-Secret-Token']=options.backupAuthorization;
  if(options.keepalive)opts.keepalive=true;
  if(controller)opts.signal=controller.signal;
  const browseSignal=externalSignal&&externalSignal===state.browseAbortController?.signal;
  if(browseSignal){state.browseRequestsInFlight=(state.browseRequestsInFlight||0)+1;updateBrowseStop()}
  try{
    const r = await fetch(path, opts);
    if(r.ok && options.readResponse)return await options.readResponse(r);
    let data={}; try{data=await r.json()}catch{}
    if(!r.ok)throw apiFailure(path,r.status,data);return data;
  }catch(e){
    if(e?.name==='AbortError'||controller?.signal.aborted){if(externalSignal?.aborted){const err=new Error('Browsing request superseded.');err.code='browse-cancelled';throw err}const err=new Error(options?.timeoutMessage||'Request timed out. NewzDeck stopped waiting so the interface can recover.');err.code='ui-timeout';throw err}
    if(e instanceof Error&&!e?.status)e.message=friendlyTransportErrorMessage(e.message,path,'network');
    throw e;
  }finally{
    if(timer)clearTimeout(timer);
    if(externalSignal&&abortListener)externalSignal.removeEventListener('abort',abortListener);
    if(browseSignal&&externalSignal===state.browseAbortController?.signal){state.browseRequestsInFlight--;updateBrowseStop()}
  }
}

function makeBrowseSessionToken(){try{return crypto.randomUUID()}catch{return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}}
const browseOwner=makeBrowseSessionToken();
let browseSequence=0, activeBrowseSession=null, progressivePageRequest=null;
function browseRequestOptions(extra={}){return {...extra,...(state.browseAbortController?{signal:state.browseAbortController.signal}:{})}}
function browsePayload(payload={}){return {...payload,...(state.browseSessionToken?{browse_session:state.browseSessionToken}:{})}}
function cancelBrowseSession({keepalive=false}={}){
  const previous=activeBrowseSession;
  activeBrowseSession=null;
  if(previous){
    previous.controller.abort();
    api('/api/browse/session',{provider_id:previous.provider,group:previous.group,browse_session:previous.token,stop:true},{timeoutMs:4000,keepalive}).catch(()=>{});
  }
  clearTimeout(state.progressiveBinaryTimer);
  clearTimeout(catalogueTimer);catalogueTimer=null;
  state.progressiveBinaryTimer=null;state.smartBinaryPending=false;
  state.browseAbortController=null;state.browseSessionToken='';state.browseRequestsInFlight=0;progressivePageRequest=null;
}
async function beginBrowseSession(group=state.selectedGroup){
  if(state.thumbVideoActive>0)perfRecord('video_thumbnail_client_cancel',0,true,{reason:`session-rotate-active-${Math.min(99,Number(state.thumbVideoActive||0))}`});
  cancelBrowseSession();
  const session={provider:state.providerId,group,controller:new AbortController(),token:`${browseOwner}.${++browseSequence}`};
  state.browseStopped=false;
  activeBrowseSession=session;state.browseAbortController=session.controller;state.browseSessionToken=session.token;
  if(typeof clearViewerDecodedCache==='function')clearViewerDecodedCache();
  state.thumbQueue=[];state.thumbQueued.clear();state.thumbGeometry.clear();state.thumbGeometryTs=0;state.thumbHolderRegistry.clear();state.previewPromises.clear();state.imageThumbPromises.clear();state.setCoverImagePromises.clear();state.videoThumbPromises.clear();if(state.unavailableHideTimer){clearTimeout(state.unavailableHideTimer);state.unavailableHideTimer=null}state.unavailableHideQueue.clear();if(state.thumbQualityTimer){clearTimeout(state.thumbQualityTimer);state.thumbQualityTimer=null}state.thumbQualityQueue.length=0;
  await api('/api/browse/session',{provider_id:session.provider,group,browse_session:session.token},{timeoutMs:4000,signal:session.controller.signal});
  return session;
}
function rotateBrowsePreviewSession(){
  if(!state.selectedGroup)return Promise.resolve();
  const pending=progressivePageRequest, generation=++state.galleryGeneration;
  if(state.continuousLoading){state.continuousLoading=false;setArticleLoading(false,true);pauseAutomaticBrowse()}
  const promise=beginBrowseSession(state.selectedGroup).then(session=>{
    if(generation!==state.galleryGeneration||session!==activeBrowseSession)return;
    if(pending){state.smartBinaryPending=true;scheduleProgressiveBinaryCompletion({...pending,browse_session:session.token},generation)}
    scheduleThumbnailDemandScan();scheduleCatalogue();
  });
  promise.catch(e=>{if(e.code!=='browse-cancelled')toast(e.message,'error')});
  return promise;
}
async function metadataApi(path,body=null){return api(path,body,{timeoutMs:40000,timeoutMessage:'Metadata request timed out. NewzDeck stopped waiting; try again in a moment or check Automation → Health.'})}

function browserPerfMode(){const mode=String(els.contentFilter?.value||'all').toLowerCase();return ['images','videos','media','archives','all'].includes(mode)?mode:'all'}
function schedulePerfTelemetryFlush(){if(state.perfTelemetryTimer||state.perfTelemetrySending)return;state.perfTelemetryTimer=setTimeout(flushPerfTelemetry,5000)}
async function flushPerfTelemetry(){
  if(state.perfTelemetryTimer){clearTimeout(state.perfTelemetryTimer);state.perfTelemetryTimer=null}if(state.perfTelemetrySending||!state.perfTelemetryPending.length)return;
  const samples=state.perfTelemetryPending.splice(0,120);state.perfTelemetrySending=true;
  try{await api('/api/browse/performance',{samples},{timeoutMs:2500})}
  catch{state.perfTelemetryPending=[...samples,...state.perfTelemetryPending].slice(-160)}
  finally{state.perfTelemetrySending=false;if(state.perfTelemetryPending.length)schedulePerfTelemetryFlush()}
}
function perfRecord(name,ms,ok=true,meta=null){
  const value=Number(ms);if(!Number.isFinite(value)||value<0)return;const key=String(name||'other');const list=state.perfMetrics[key]||(state.perfMetrics[key]=[]);list.push(value);if(list.length>40)list.splice(0,list.length-40);
  const sample={stage:key,ms:Math.round(value*1000)/1000,mode:browserPerfMode(),ok:ok!==false};if(meta?.reason)sample.reason=String(meta.reason).slice(0,64);state.perfTelemetryPending.push(sample);if(state.perfTelemetryPending.length>160)state.perfTelemetryPending.splice(0,state.perfTelemetryPending.length-160);schedulePerfTelemetryFlush();
}
function perfAverage(name){const list=state.perfMetrics[name]||[];return list.length?list.reduce((a,b)=>a+b,0)/list.length:0}
const THUMBNAIL_HTTP_ADMISSION_LIMIT=5;
const NAME_RESOLUTION_RENDER_AUTO_SOFT_MS=1400;
const NAME_RESOLUTION_RENDER_AUTO_MAX_MS=3000;
const NAME_RESOLUTION_RENDER_MANUAL_SOFT_MS=1800;
const NAME_RESOLUTION_RENDER_MANUAL_MAX_MS=4200;
function thumbnailDemandClass(task=null,fallbackRole='item'){const role=String(task?.role||fallbackRole||'item');if(role==='speculative-page')return 'prefetch-speculative-page';const visible=Number(task?.priority??1)===0;return `${visible?'visible':'prefetch'}-${role}`}
function browseCancelledClientError(){const err=new Error('Browsing request superseded.');err.code='browse-cancelled';err.data={error:'Browsing request superseded by a newer newsgroup session',error_code:'browse_cancelled',error_label:'Browsing request cancelled',retryable:false};return err}
function pumpThumbnailHttpAdmission(){
  while(state.thumbHttpActive<THUMBNAIL_HTTP_ADMISSION_LIMIT&&state.thumbHttpQueue.length){
    let pos=-1,bestRank=Number.POSITIVE_INFINITY,bestSeq=Number.POSITIVE_INFINITY;
    for(let i=0;i<state.thumbHttpQueue.length;i++){const q=state.thumbHttpQueue[i];if(q.signal?.aborted)continue;const rank=Number(q.task?.priority??1);if(rank<bestRank||(rank===bestRank&&q.seq<bestSeq)){bestRank=rank;bestSeq=q.seq;pos=i}}
    if(pos<0){const cancelled=state.thumbHttpQueue.splice(0);for(const q of cancelled){q.cleanup?.();perfRecord('thumbnail_admission',Math.max(0,performance.now()-q.queuedAt),false,{reason:`cancelled-${q.demand}`});q.reject(browseCancelledClientError())}return}
    const q=state.thumbHttpQueue.splice(pos,1)[0];q.cleanup?.();if(q.signal?.aborted){perfRecord('thumbnail_admission',Math.max(0,performance.now()-q.queuedAt),false,{reason:`cancelled-${q.demand}`});q.reject(browseCancelledClientError());continue}
    state.thumbHttpActive++;perfRecord('thumbnail_admission',Math.max(0,performance.now()-q.queuedAt),true,{reason:q.demand});q.resolve(q.demand);
  }
}
function acquireThumbnailHttpAdmission(task=null,signal=null,fallbackRole='item'){
  const demand=thumbnailDemandClass(task,fallbackRole);return new Promise((resolve,reject)=>{const q={task,signal,demand,queuedAt:performance.now(),seq:++state.thumbHttpSeq,resolve,reject,cleanup:null};let settled=false;const abort=()=>{if(settled)return;settled=true;const i=state.thumbHttpQueue.indexOf(q);if(i>=0)state.thumbHttpQueue.splice(i,1);q.cleanup?.();perfRecord('thumbnail_admission',Math.max(0,performance.now()-q.queuedAt),false,{reason:`cancelled-${demand}`});reject(browseCancelledClientError());pumpThumbnailHttpAdmission()};q.cleanup=()=>{if(signal)signal.removeEventListener('abort',abort)};const resolveOnce=value=>{if(settled)return;settled=true;resolve(value)};q.resolve=resolveOnce;if(signal?.aborted){abort();return}if(signal)signal.addEventListener('abort',abort,{once:true});state.thumbHttpQueue.push(q);pumpThumbnailHttpAdmission()})
}
function releaseThumbnailHttpAdmission(){state.thumbHttpActive=Math.max(0,state.thumbHttpActive-1);pumpThumbnailHttpAdmission()}
// One waiting request collects the thumbnails of this tab. Browsers allow only six
// requests at once, so one request per thumbnail kept most connections idle.
// Anything that goes wrong here falls back to the single requests.
const thumbChannel={id:makeBrowseSessionToken(),jobs:new Map(),pending:[],got:[],seq:0,timer:null,polling:false,offUntil:0};
function thumbChannelFallback(){const err=new Error('The thumbnail channel is not available.');err.code='thumbnail-channel-off';return err}
function thumbChannelSettle(id,finish){const job=thumbChannel.jobs.get(id);if(!job)return;thumbChannel.jobs.delete(id);job.cleanup();finish(job)}
function thumbChannelGiveUp(ids,offMs=0){if(offMs)thumbChannel.offUntil=Date.now()+offMs;for(const id of ids)thumbChannelSettle(id,job=>job.reject(thumbChannelFallback()))}
function thumbChannelRequest(payload,signal){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(browseCancelledClientError());return}
    const id=`t${++thumbChannel.seq}`,counted=!!signal&&signal===state.browseAbortController?.signal;
    const abort=()=>{const started=thumbChannel.jobs.get(id)?.sent;thumbChannelSettle(id,job=>job.reject(browseCancelledClientError()));if(started)thumbChannel.got.push(id)};
    const cleanup=()=>{signal?.removeEventListener('abort',abort);if(counted&&signal===state.browseAbortController?.signal){state.browseRequestsInFlight--;updateBrowseStop()}};
    signal?.addEventListener('abort',abort,{once:true});
    if(counted){state.browseRequestsInFlight=(state.browseRequestsInFlight||0)+1;updateBrowseStop()}
    thumbChannel.jobs.set(id,{payload,resolve,reject,cleanup,sent:false,started:false});
    thumbChannel.pending.push(id);
    if(!thumbChannel.timer)thumbChannel.timer=setTimeout(sendThumbChannelJobs,8);
  });
}
async function sendThumbChannelJobs(){
  thumbChannel.timer=null;
  const waiting=thumbChannel.pending.splice(0).filter(id=>thumbChannel.jobs.has(id));
  for(let at=0;at<waiting.length;at+=12){
    const ids=waiting.slice(at,at+12).filter(id=>thumbChannel.jobs.has(id));if(!ids.length)continue;
    for(const id of ids)thumbChannel.jobs.get(id).sent=true;
    try{
      const reply=await api('/api/thumbnail/channel',{channel:thumbChannel.id,got:thumbChannel.got.splice(0),start:ids.map(id=>({id,request:thumbChannel.jobs.get(id).payload}))},{timeoutMs:15000});
      if(reply?.ok!==true)throw thumbChannelFallback();
      thumbChannelGiveUp(reply.refused||[]);
      for(const id of ids){const job=thumbChannel.jobs.get(id);if(job){job.started=true;job.payload=null}}
      void pollThumbChannel();
    }catch(_error){thumbChannel.got.push(...ids);thumbChannelGiveUp([...ids,...waiting.slice(at+12)],60000);return}
  }
}
async function pollThumbChannel(){
  if(thumbChannel.polling)return;
  thumbChannel.polling=true;let failures=0;
  try{
    for(;;){
      const open=[...thumbChannel.jobs].filter(([,job])=>job.started).map(([id])=>id),got=thumbChannel.got.splice(0);
      if(!open.length){thumbChannel.got.unshift(...got);return}
      try{
        const reply=await api('/api/thumbnail/channel',{channel:thumbChannel.id,open,got},{timeoutMs:45000});
        if(reply?.ok!==true)throw thumbChannelFallback();
        failures=0;
        for(const item of reply.results||[]){
          thumbChannel.got.push(item.id);
          thumbChannelSettle(item.id,job=>item.status>=200&&item.status<300?job.resolve(item.data||{}):job.reject(apiFailure('/api/thumbnail/image',item.status,item.data||{})));
        }
        // NewzDeck restarted, or this tab slept for a long time.
        thumbChannelGiveUp(reply.lost||[]);
      }catch(_error){
        thumbChannel.got.unshift(...got);
        if(++failures>=3){thumbChannelGiveUp([...thumbChannel.jobs.keys()],60000);return}
        await new Promise(resolve=>setTimeout(resolve,400*failures));
      }
    }
  }finally{thumbChannel.polling=false;if([...thumbChannel.jobs.values()].some(job=>job.started))void pollThumbChannel()}
}
// Covers have their own time limit, and speculative previews watch their own connection.
function thumbChannelFits(reason,task,options){return reason==='primary'&&(task?.role||'item')==='item'&&!options?.timeoutMs&&Date.now()>=thumbChannel.offUntil}
function browseCacheLimits(){
  const ram=Number(navigator.deviceMemory||8);
  if(ram<=4)return{thumb:320,preview:64,failure:240,recovery:160};
  if(ram<=8)return{thumb:640,preview:128,failure:360,recovery:240};
  if(ram<=16)return{thumb:1100,preview:220,failure:520,recovery:360};
  return{thumb:1800,preview:360,failure:800,recovery:520};
}
function boundedCacheSet(map,key,value,limit){if(map.has(key))map.delete(key);map.set(key,value);while(map.size>limit){const oldest=map.keys().next().value;if(oldest==null)break;map.delete(oldest)}return value}
function trimBrowsingMemoryCaches(){
  const lim=browseCacheLimits(),keep=new Set();
  if(state.selectedGroup){const prefix=`${state.providerId}|${state.selectedGroup}|`;for(const a of state.articles){const key=previewKey(a);if(key.startsWith(prefix))keep.add(key)}}
  const trim=(map,limit)=>{if(map.size<=limit)return;for(const key of [...map.keys()]){if(map.size<=limit)break;if(!keep.has(key))map.delete(key)}while(map.size>limit){const key=map.keys().next().value;if(key==null)break;map.delete(key)}};
  trim(state.imageThumbCache,lim.thumb);trim(state.videoThumbCache,Math.max(96,Math.floor(lim.thumb*.28)));trim(state.previewCache,lim.preview);trim(state.thumbFailureCache,lim.failure);trim(state.thumbImageRecovery,lim.recovery);
}
function scheduleBrowsingMemoryTrim(){if(state.thumbCacheTrimTimer)return;state.thumbCacheTrimTimer=setTimeout(()=>{state.thumbCacheTrimTimer=null;trimBrowsingMemoryCaches()},1800)}
function perfSummaryText(){const labels=[['headers','Headers'],['render','Render'],['group_index','Set index'],['virtualize','DOM window'],['search','Local search'],['thumbnail','Thumbnail'],['preview','Full preview'],['viewer_preload','Viewer preload']];return labels.map(([k,l])=>{const v=perfAverage(k);return v?`${l} ${Math.round(v)} ms`:''}).filter(Boolean).join(' • ')||'No browser timing samples yet'}
function relatedVisibleCoverQueue(){return state.thumbQueue.filter(t=>t.role==='set-cover'&&Number(t.priority??1)===0)}
function relatedCoverReserveTarget(){const waiting=relatedVisibleCoverQueue().length;if(!waiting)return 0;const scrolling=Date.now()-Number(state.lastBrowseScrollTs||0)<450||Math.abs(Number(state.browseScrollVelocity||0))>.06,reserve=scrolling?2:3;return Math.min(reserve,Math.max(1,Number(state.setCoverConcurrency||1)),Math.max(1,Number(state.thumbConcurrency||1)),state.thumbSetActive+waiting)}
function relatedSetCardByKey(setKey){if(!setKey||!els.previewContent)return null;for(const card of els.previewContent.querySelectorAll('.media-set-card[data-set-key]'))if(card.dataset.setKey===setKey)return card;return null}
function relatedCoverTaskKey(setKey,session=state.browseSessionToken){const scope=String(session||`${state.providerId}|${state.selectedGroup}`);return `${scope}|set-cover|${encodeURIComponent(String(setKey||''))}`}
function relatedCoverTaskTracked(setKey){if(!setKey)return false;const qkey=relatedCoverTaskKey(setKey);return state.thumbQueue.some(t=>t.qkey===qkey)||state.thumbActiveTasks.has(qkey)}
function relatedCoverSchedulerSummaryText(){
  const stats=state.relatedCoverStats||{},queued=state.thumbQueue.filter(t=>t.role==='set-cover'),visible=relatedVisibleCoverQueue(),now=Date.now(),oldest=visible.length?Math.max(...visible.map(t=>Math.max(0,now-Number(t.queuedAt||now)))):0;
  let visibleLoading=0,orphaned=0;if(els.previewContent&&!isAllPostsMode()){const root=els.previewContent.getBoundingClientRect();for(const card of els.previewContent.querySelectorAll('.media-set-card[data-set-key]')){const loader=card.querySelector('.media-set-cover .thumb-loader');if(!loader)continue;const r=card.getBoundingClientRect();if(r.bottom<=root.top||r.top>=root.bottom)continue;visibleLoading++;if(!relatedCoverTaskTracked(card.dataset.setKey))orphaned++}}
  const avgWait=stats.started?stats.totalQueueWaitMs/stats.started:0,finished=Number(stats.completed||0)+Number(stats.failed||0),avgRun=finished?stats.totalRunMs/finished:0;
  return `${visibleLoading} visible loading • ${orphaned} orphaned • ${visible.length}/${queued.length} visible/total queued • ${Number(state.thumbSetActive||0)} active • reserve ${relatedCoverReserveTarget()} • oldest ${Math.round(oldest)} ms • avg start wait ${Math.round(avgWait)} ms • max ${Math.round(Number(stats.maxQueueWaitMs||0))} ms • avg run ${Math.round(avgRun)} ms • target misses ${Number(stats.domTargetMisses||0)} • repairs ${Number(stats.orphanRepairs||0)} • cache paints ${Number(stats.cachePaints||0)} • activations ${Number(stats.activationPasses||0)} • promotions ${Number(stats.queuePromotions||0)} • isolated in-flight ${Number(state.setCoverImagePromises?.size||0)} • cross-generation paints ${Number(stats.crossGenerationPaints||0)} • stale-session drops ${Number(stats.staleSessionDrops||0)}`;
}
function toast(msg,type=''){
  const text=String(msg||'');
  if(state.serviceTransition&&/failed to fetch|networkerror|load failed/i.test(text))return;
  const stack=$('toastStack'),error=type==='error';
  // A repeated error updates nothing: one copy stays until it is closed.
  if(error&&[...stack.children].some(x=>x.dataset.message===text))return;
  const n=document.createElement('div');n.className=`toast ${type}`;n.dataset.message=text;n.textContent=text;
  const live=$(error?'toastAlert':'toastPolite');if(live)live.textContent=text;
  if(error){
    const close=document.createElement('button');close.type='button';close.className='toast-close';close.setAttribute('aria-label','Close message');
    close.innerHTML='<i class="ui-icon close" aria-hidden="true"></i>';close.onclick=()=>n.remove();n.append(close);
  }
  stack.appendChild(n);
  if(error)return;
  const leave=()=>{if(n.matches(':hover'))setTimeout(leave,1500);else n.remove()};setTimeout(leave,6000);
}
// Ask in the app's own dialog. Resolves to true/false, or to text/null with `input`.
function askUser({title,message='',confirmLabel='Continue',cancelLabel='Cancel',danger=false,input=null}){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog'),form=document.createElement('form'),heading=document.createElement('h2');
    dialog.className='modal-card ask-dialog';form.method='dialog';heading.id='askDialogTitle';heading.textContent=title;
    dialog.setAttribute('aria-labelledby',heading.id);form.append(heading);
    for(const line of String(message).split('\n').filter(x=>x.trim())){const p=document.createElement('p');p.textContent=line;form.append(p)}
    let field=null;
    if(input){
      const label=document.createElement('label');label.textContent=input.label||'Name';
      field=document.createElement('input');field.value=input.value||'';field.maxLength=input.maxLength||120;field.required=true;label.append(field);form.append(label);
    }
    const row=document.createElement('div');row.className='form-actions';
    const no=document.createElement('button'),yes=document.createElement('button');
    no.type='button';no.className='secondary-btn';no.textContent=cancelLabel;
    yes.type='submit';yes.className=danger?'danger-btn solid':'primary-btn';yes.textContent=confirmLabel;
    row.append(no,yes);form.append(row);dialog.append(form);document.body.append(dialog);
    const origin=document.activeElement;let answer=input?null:false;
    no.onclick=()=>dialog.close();
    form.onsubmit=()=>{answer=input?field.value:true};
    // Keep Escape and Tab inside this dialog instead of the screen under it.
    dialog.addEventListener('keydown',event=>event.stopPropagation());
    dialog.addEventListener('close',()=>{dialog.remove();if(origin?.isConnected)origin.focus?.({preventScroll:true});resolve(answer)});
    dialog.showModal();(field||no).focus();field?.select();
  });
}
function confirmAction(options){return askUser(options)}
// One tooltip for icon buttons: on hover after a short wait, and at once on keyboard focus.
function setupTooltips(){
  const tip=document.createElement('div');tip.className='ui-tip';tip.setAttribute('role','presentation');
  let timer=0,owner=null;
  const name=el=>el.dataset.tip||el.getAttribute('aria-label')||el.textContent.trim();
  const hide=()=>{
    clearTimeout(timer);tip.remove();
    if(owner){if(owner.dataset.tip&&!owner.title)owner.title=owner.dataset.tip;delete owner.dataset.tip;owner=null}
  };
  const show=(el,wait)=>{
    if(owner===el)return;hide();owner=el;
    // Hold the native title back so two tooltips never show at once.
    if(el.title){el.dataset.tip=el.title;el.removeAttribute('title')}
    timer=setTimeout(()=>{
      if(!el.isConnected||!name(el))return;
      tip.textContent=name(el);(el.closest('dialog[open]')||document.body).append(tip);
      const r=el.getBoundingClientRect(),t=tip.getBoundingClientRect();
      const below=r.bottom+8+t.height<innerHeight-8;
      tip.style.left=`${Math.max(8,Math.min(r.left+r.width/2-t.width/2,innerWidth-t.width-8))}px`;
      tip.style.top=`${below?r.bottom+8:r.top-8-t.height}px`;
    },wait);
  };
  const target=event=>event.target.closest?.('.icon-only');
  document.addEventListener('pointerover',event=>{if(event.pointerType==='touch')return;const el=target(event);el?show(el,400):hide()});
  document.addEventListener('focusin',event=>{const el=target(event);el?.matches(':focus-visible')?show(el,0):hide()});
  for(const type of ['pointerdown','focusout','scroll'])document.addEventListener(type,hide,true);
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hide()},true);
}
function setupPopMenus(){
  const open=()=>document.querySelector('details.pop-menu[open]');
  document.addEventListener('pointerdown',event=>{const menu=open();if(menu&&!menu.contains(event.target))menu.open=false});
  document.addEventListener('keydown',event=>{
    const menu=event.key==='Escape'&&open();if(!menu)return;
    event.preventDefault();event.stopPropagation();menu.open=false;menu.querySelector('summary').focus();
  },true);
  document.querySelectorAll('details.pop-menu').forEach(menu=>{
    menu.addEventListener('focusout',event=>{if(event.relatedTarget&&!menu.contains(event.relatedTarget))menu.open=false});
    if(menu.classList.contains('download-more'))menu.addEventListener('click',event=>{if(event.target.closest('button'))menu.open=false});
  });
}
// One tab behavior for every strip: roles, arrow keys, and a dropdown when space is tight.
function setupTabStrip(strip){
  if(!strip||strip.dataset.tabsReady)return;strip.dataset.tabsReady='1';
  const buttons=()=>[...strip.querySelectorAll('button')];
  const select=document.createElement('select');select.className='compact-tab-select';
  select.setAttribute('aria-label',strip.getAttribute('aria-label')||'Section');
  const sync=()=>{
    const list=buttons(),active=list.findIndex(b=>b.classList.contains('active'));
    list.forEach((b,i)=>{b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===active));b.tabIndex=i===Math.max(0,active)?0:-1});
    const labels=list.map(b=>b.dataset.label||b.textContent.trim());
    if([...select.options].map(o=>o.text).join('|')!==labels.join('|'))select.replaceChildren(...labels.map((text,i)=>new Option(text,String(i))));
    select.value=String(Math.max(0,active));
    select.classList.toggle('hidden',strip.classList.contains('hidden'));
  };
  strip.setAttribute('role','tablist');strip.after(select);
  select.onchange=()=>buttons()[Number(select.value)]?.click();
  strip.addEventListener('keydown',event=>{
    const list=buttons(),at=list.indexOf(event.target.closest('button'));if(at<0)return;
    const next={ArrowRight:at+1,ArrowLeft:at-1,Home:0,End:list.length-1}[event.key];if(next===undefined)return;
    event.preventDefault();const target=list[(next+list.length)%list.length];target.click();(buttons()[(next+list.length)%list.length]||target).focus();
  });
  sync();new MutationObserver(sync).observe(strip,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
}
function beginButtonActivity(button,label='Working…'){
  if(!button)return ()=>{};
  const previous={disabled:!!button.disabled,text:button.textContent||'',aria:button.getAttribute('aria-busy')};
  button.disabled=true;button.classList.add('is-busy');button.setAttribute('aria-busy','true');if(label)button.textContent=label;
  return ()=>{if(!button?.isConnected)return;button.disabled=previous.disabled;button.classList.remove('is-busy');if(previous.aria==null)button.removeAttribute('aria-busy');else button.setAttribute('aria-busy',previous.aria);button.textContent=previous.text};
}
function setAutomationItemActivity(title='',detail=''){
  const box=$('autoItemActivity');if(!box)return;
  if(!title){box.classList.add('hidden');return}
  $('autoItemActivityTitle').textContent=title;$('autoItemActivityDetail').textContent=detail||'';box.classList.remove('hidden');
}
async function copyText(text){try{await navigator.clipboard.writeText(String(text||''));toast('Copied to clipboard.','success')}catch{const t=document.createElement('textarea');t.value=String(text||'');document.body.appendChild(t);t.select();document.execCommand('copy');t.remove();toast('Copied to clipboard.','success')}}
let dismissContextMenu=null;
function closeContextMenu(){dismissContextMenu?.()}
function showContextMenu(x,y,items,trigger=null){
  closeContextMenu();
  const returnFocus=trigger||document.activeElement;
  const menu=document.createElement('div');
  menu.className='desktop-context-menu';
  menu.setAttribute('role','menu');
  items=items.filter(item=>!(item.onlyWhenEnabled&&item.disabled));
  items=items.filter((item,i)=>!item.separator||(i>0&&i<items.length-1&&!items[i-1].separator));
  const iconColumn=items.some(item=>item.icon||item.checked!=null);
  if(!x&&!y&&trigger){const at=trigger.getBoundingClientRect();x=at.left;y=at.bottom+4}
  const buttons=[];
  const onOutside=event=>{if(!menu.contains(event.target))dismiss(false)};
  function dismiss(restore=false){
    document.removeEventListener('pointerdown',onOutside);
    menu.remove();dismissContextMenu=null;
    if(restore&&returnFocus?.isConnected)returnFocus.focus();
  }
  dismissContextMenu=dismiss;
  for(const item of items){
    if(item.separator){const divider=document.createElement('hr');divider.setAttribute('role','separator');menu.append(divider);continue}
    const button=document.createElement('button');
    button.type='button';button.setAttribute('role',item.checked==null?'menuitem':'menuitemradio');button.tabIndex=-1;
    button.textContent=item.label;button.disabled=!!item.disabled;
    if(iconColumn)button.dataset.icon=item.icon||'blank';
    if(item.danger)button.className='danger';
    if(item.checked!=null){button.setAttribute('aria-checked',String(!!item.checked));button.dataset.icon=item.checked?'check':'blank'}
    button.onclick=()=>{dismiss(true);void item.action?.()};
    menu.append(button);
    if(!button.disabled)buttons.push(button);
  }
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'||event.key==='Tab'){
      dismiss(true);
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation()}
      return;
    }
    if(event.key.length===1&&event.key!==' '&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      const from=buttons.indexOf(document.activeElement)+1,match=[...buttons.slice(from),...buttons.slice(0,from)].find(b=>b.textContent.trim().toLowerCase().startsWith(event.key.toLowerCase()));
      if(match){event.preventDefault();event.stopPropagation();match.focus()}
      return;
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key)||!buttons.length)return;
    event.preventDefault();event.stopPropagation();
    const index=buttons.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+buttons.length+(event.key==='ArrowDown'?1:-1))%buttons.length;
    buttons[next].focus();
  });
  document.body.append(menu);
  const rect=menu.getBoundingClientRect();
  menu.style.left=`${Math.max(8,Math.min(x,window.innerWidth-rect.width-8))}px`;
  menu.style.top=`${Math.max(8,Math.min(y,window.innerHeight-rect.height-8))}px`;
  document.addEventListener('pointerdown',onOutside);
  buttons[0]?.focus({preventScroll:true});
}
function formatCount(n){ n=Number(n||0); return n>=1e6?(n/1e6).toFixed(1)+'m':n>=1e3?(n/1e3).toFixed(n>=1e5?0:1)+'k':n.toLocaleString(); }
function articleNumberSpan(range){
  const high=Number(range?.high),low=Number(range?.low);
  return high>0&&low>=0&&high>=low?high-low+1:0;
}
function formatBytes(n){ n=Number(n||0); if(!n)return '—'; const units=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<units.length-1){n/=1024;i++}return `${n.toFixed(i>1?1:0)} ${units[i]}`; }
function escapeHtml(s=''){ return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
const currentYearDateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'});
const otherYearDateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
function shortDate(s){
  const date=new Date(s);
  if(Number.isNaN(date.getTime()))return String(s||'').slice(0,16);
  return (date.getFullYear()===new Date().getFullYear()?currentYearDateFormat:otherYearDateFormat).format(date);
}
function articleKey(a){ return a?.message_id || `${a?.article||''}|${a?.subject||''}`; }
function articleGroup(a){return a?.group||state.selectedGroup||''}
function previewSegmentsSignature(segments){
  if(!Array.isArray(segments)||segments.length<=2)return '';
  let hash=2166136261;
  for(let i=0;i<segments.length;i++){
    const part=String(segments[i]?.message_id||segments[i]?.article||i);
    for(let j=0;j<part.length;j++){hash^=part.charCodeAt(j);hash=Math.imul(hash,16777619)}
  }
  return `${segments.length}:${(hash>>>0).toString(36)}`;
}
function previewKey(a){
  const sig=previewSegmentsSignature(a?.segments);
  return `${state.providerId}|${articleGroup(a)}|${articleKey(a)}${sig?`|${sig}`:''}`;
}
function segmentPayload(a){ return (a.segments||[]).map(s=>({...s,bytes:Number(s.bytes||0)||Math.ceil((a.bytes||0)/Math.max(1,a.segment_count||1))})); }
function hydrateServerThumbnailHints(items){
  const lim=browseCacheLimits();let added=false;for(const a of items||[]){if(a?.small_image_suppressed&&a?.media?.kind==='image'){a.media_meta={...(a.media_meta||{}),width:Number(a.media_meta?.width||0),height:Number(a.media_meta?.height||0)};continue}const url=String(a?.cached_thumbnail_url||'');if(!url||!a?.media)continue;const key=previewKey(a),result={url,thumbnail_url:url,thumbnail_token:a.cached_thumbnail_token||'',cached:true,method:'header-cache-hint'};if(a.media.kind==='image')boundedCacheSet(state.imageThumbCache,key,result,lim.thumb);else if(a.media.kind==='video')boundedCacheSet(state.videoThumbCache,key,result,Math.max(96,Math.floor(lim.thumb*.28)));added=true;}if(added)scheduleRelatedSetCoverActivation();
}
function thumbnailLaneHint(a,task=null){
  if(task?.role==='set-cover'||task?.role==='set-probe')return 1;
  if(a?.media?.kind!=='image'||Number(a.segment_count||0)<4)return 1;const bytes=Number(a.bytes||0);const foreground=task?.priority===0||((task&&liveThumbnailTaskScore(task)<1e9));if(!foreground)return 1;if(bytes>=24*1024*1024)return 3;if(bytes>=8*1024*1024)return 2;return 1;
}

function downloadLookupKey(providerId,group,filename){return `${providerId||''}|${group||''}|${String(filename||'').toLocaleLowerCase()}`}
function itemDownloadKey(a){return downloadLookupKey(state.providerId,articleGroup(a),a?.media?.filename||'')}
function formatDuration(seconds){seconds=Number(seconds);if(!Number.isFinite(seconds)||seconds<=0)return '';const s=Math.floor(seconds%60),m=Math.floor((seconds/60)%60),h=Math.floor(seconds/3600);return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`}
function daysBackFromLoaded(){const {oldest}=summarizeLoadedArticles();if(!Number.isFinite(oldest))return 0;return Math.max(0,Math.floor((Date.now()-oldest)/86400000))}
function applyThumbnailSize(){
  if(!els.articlesList)return;for(const size of ['small','medium','large','xlarge'])els.articlesList.classList.toggle(`thumb-${size}`,state.thumbnailSize===size);
  if(els.thumbnailSize)els.thumbnailSize.value=state.thumbnailSize;
}
function updateContinuousButton(){
  if(!els.continuousBrowseBtn)return;els.continuousBrowseBtn.classList.toggle('active',state.continuousMode);els.continuousBrowseBtn.setAttribute('aria-pressed',state.continuousMode?'true':'false');els.continuousBrowseBtn.title=state.continuousMode?'Continuous browsing is on. Newsgroup headers are catalogued in the background':'Continuous browsing is off. Use the page controls to load more headers';
}
function isAllPostsMode(){return els.contentFilter?.value==='all'}
function isArchiveMode(){return els.contentFilter?.value==='archives'}
function effectiveViewMode(){return isAllPostsMode()||isArchiveMode()?'list':state.viewMode}
function syncBinaryMinSizeToolbar(){
  if(els.binaryMinSizeInput)els.binaryMinSizeInput.value=String(Math.max(0,Number(state.binaryMinSizeValue||0)));
  if(els.binaryMinSizeUnit)els.binaryMinSizeUnit.value=['MB','GB'].includes(state.binaryMinSizeUnit)?state.binaryMinSizeUnit:'MB';
}
function updateBrowseModeControls(){
  const all=isAllPostsMode(),archives=isArchiveMode(),mode=effectiveViewMode(),packages=all&&state.groupBinarySets;
  // The Related Media side pane exists only when Image Sets is enabled in a media view.
  // Reuse the existing full-width All Posts layout so the gallery gains its space back.
  const hideRelatedPane=all||archives||!state.groupRelatedMedia;
  const browseView=$('browseView'),previewPane=browseView?.querySelector('.preview-pane');
  browseView?.classList.toggle('all-posts-wide',hideRelatedPane);
  browseView?.toggleAttribute('data-group-selected',!!state.selectedGroup);
  if(previewPane){previewPane.setAttribute('aria-hidden',hideRelatedPane?'true':'false');if(hideRelatedPane)previewPane.classList.remove('open')}
  els.articleViewToggle?.classList.toggle('hidden',all||archives);els.binaryViewToggle?.classList.toggle('hidden',!all);
  $('archiveCompletenessLabel')?.classList.toggle('hidden',!archives);
  if(archives&&$('archiveCompleteness'))$('archiveCompleteness').value=currentArchivePanel().completeness;
  els.binaryPackagesBtn?.classList.toggle('active',packages);els.rawPostsBtn?.classList.toggle('active',all&&!state.groupBinarySets);
  syncBinaryMinSizeToolbar();
  document.querySelector('.thumbnail-size-label')?.classList.toggle('hidden',all||archives);
  els.galleryViewBtn?.classList.toggle('active',mode==='gallery');els.listViewBtn?.classList.toggle('active',mode==='list');
  if(els.galleryViewBtn)els.galleryViewBtn.disabled=all||archives;if(els.listViewBtn)els.listViewBtn.disabled=all||archives;
  updateGroupRelatedButton();
}
function updateGroupRelatedButton(){
  if(!els.groupRelatedBtn)return;const all=isAllPostsMode()||isArchiveMode(),active=state.groupRelatedMedia;
  els.groupRelatedBtn.classList.toggle('hidden',all);els.groupRelatedBtn.classList.toggle('active',!all&&active);els.groupRelatedBtn.setAttribute('aria-pressed',!all&&active?'true':'false');
  els.groupRelatedBtn.textContent=active?'Image Sets: ON':'Image Sets: OFF';
  els.groupRelatedBtn.title=active?'Image Sets are on. Click to display every image and video individually.':'Image Sets are off. Click to group related image and video posts.';
}

let groupsPanePreferredWidth=null;
function savedGroupsPaneWidth(){if(groupsPanePreferredWidth!==null)return groupsPanePreferredWidth;try{const raw=localStorage.getItem(GROUPS_PANE_WIDTH_KEY);if(raw==null||raw==='')return GROUPS_PANE_DEFAULT_WIDTH;const n=Number(raw);return Number.isFinite(n)?n:GROUPS_PANE_DEFAULT_WIDTH}catch(_e){return GROUPS_PANE_DEFAULT_WIDTH}}
function applyGroupsPaneWidth(value,{persist=false}={}){
  if(!els.browseView)return GROUPS_PANE_DEFAULT_WIDTH;
  const bounds=groupsPaneWidthBounds(els.browseView.clientWidth,window.innerWidth),width=clampGroupsPaneWidth(value,els.browseView.clientWidth,window.innerWidth);
  state.groupsPaneWidth=width;els.browseView.style.setProperty('--groups-pane-width',`${width}px`);
  if(els.groupsPaneResizer){els.groupsPaneResizer.setAttribute('aria-valuemin',String(bounds.min));els.groupsPaneResizer.setAttribute('aria-valuemax',String(bounds.max));els.groupsPaneResizer.setAttribute('aria-valuenow',String(width));els.groupsPaneResizer.title=`Drag to resize Newsgroups column • ${width}px • Double-click to reset`}
  if(persist){groupsPanePreferredWidth=width;saveUiSettings();try{localStorage.setItem(GROUPS_PANE_WIDTH_KEY,String(width))}catch(_e){}}
  return width
}
function initGroupsPaneResizer(){
  const handle=els.groupsPaneResizer;if(!handle||!els.browseView||handle.dataset.wired==='1')return;handle.dataset.wired='1';applyGroupsPaneWidth(savedGroupsPaneWidth());
  let drag=null,pendingWidth=null,raf=0;
  const flush=()=>{raf=0;if(pendingWidth==null)return;applyGroupsPaneWidth(pendingWidth);pendingWidth=null};
  const queue=width=>{pendingWidth=width;if(!raf)raf=requestAnimationFrame(flush)};
  const finish=e=>{if(!drag||e.pointerId!==drag.pointerId)return;if(raf){cancelAnimationFrame(raf);raf=0}flush();const pointerId=drag.pointerId;drag=null;document.body.classList.remove('groups-pane-resizing');try{handle.releasePointerCapture(pointerId)}catch(_e){}applyGroupsPaneWidth(state.groupsPaneWidth,{persist:true});requestAnimationFrame(()=>{scheduleThumbnailDemandScan();scheduleRelatedSetCoverActivation()})};
  handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();const rect=handle.parentElement?.getBoundingClientRect();drag={pointerId:e.pointerId,startX:e.clientX,startWidth:Number(rect?.width||state.groupsPaneWidth||GROUPS_PANE_DEFAULT_WIDTH)};try{handle.setPointerCapture(e.pointerId)}catch(_e){}document.body.classList.add('groups-pane-resizing')});
  handle.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointerId)return;queue(drag.startWidth+(e.clientX-drag.startX))});
  handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);
  handle.addEventListener('dblclick',e=>{e.preventDefault();applyGroupsPaneWidth(GROUPS_PANE_DEFAULT_WIDTH,{persist:true});requestAnimationFrame(()=>{scheduleThumbnailDemandScan();scheduleRelatedSetCoverActivation()})});
  handle.addEventListener('keydown',e=>{if(!(e.key==='ArrowLeft'||e.key==='ArrowRight'))return;e.preventDefault();const step=e.shiftKey?48:16,delta=e.key==='ArrowLeft'?-step:step;applyGroupsPaneWidth(Number(state.groupsPaneWidth||GROUPS_PANE_DEFAULT_WIDTH)+delta,{persist:true});requestAnimationFrame(()=>{scheduleThumbnailDemandScan();scheduleRelatedSetCoverActivation()})});
  window.addEventListener('resize',()=>applyGroupsPaneWidth(savedGroupsPaneWidth()),{passive:true});
}

function compactReadStates(){
  const now=Date.now(),maxAge=180*24*60*60*1000;const protectedKeys=new Set([seenKey(state.selectedGroup),...state.browserTabs.map(t=>seenKey(t.group,t.provider_id)),...state.recentGroups,...[...state.favorites].map(g=>seenKey(g))].filter(Boolean));
  const entries=Object.entries(state.groupReadStates||{}).filter(([key,raw])=>protectedKeys.has(key)||now-Number(raw?.updated_ts||0)<=maxAge).sort((a,b)=>Number(b[1]?.updated_ts||0)-Number(a[1]?.updated_ts||0)).slice(0,100);const out={};
  for(const [key,raw] of entries){const through=Math.max(0,Number(raw?.seen_through||0));const seen=[...new Set((Array.isArray(raw?.seen_articles)?raw.seen_articles:[]).map(Number).filter(n=>Number.isFinite(n)&&n>through))].sort((a,b)=>a-b).slice(-1500);const unseen=[...new Set((Array.isArray(raw?.unseen_articles)?raw.unseen_articles:[]).map(Number).filter(n=>Number.isFinite(n)&&n>0&&n<=through))].sort((a,b)=>a-b).slice(-750);out[key]={seen_through:through,seen_articles:seen,unseen_articles:unseen,acknowledged_high:Math.max(0,Number(raw?.acknowledged_high||0)),updated_ts:Number(raw?.updated_ts||now)}}
  state.groupReadStates=out;return out
}
let groupSettingsRevision='', groupSettingsWrites=Promise.resolve();
const ownGroupSettingRevisions=new Map();
const pendingGroupPreferences=new Map();
let lastUiSettings={}, pendingUiSettings={};
let browserTabsRevision='', browserTabsWrites=Promise.resolve(),browserTabsWriteError=null;
const BROWSER_TAB_LIMIT=20;

function uiSettingsSnapshot(){
  return {groups_pane_width:groupsPanePreferredWidth,last_browse_provider:state.providerId||state.settingsData?.last_browse_provider||'',download_organization:state.downloadOrganization||'flat',group_related_media:state.groupRelatedMedia,group_binary_sets:state.groupBinarySets,binary_min_size_value:Number(state.binaryMinSizeValue||0),binary_min_size_unit:state.binaryMinSizeUnit||'MB',favorites:[...state.favorites],bookmark_folders:state.bookmarkFolders.map(f=>({id:f.id,name:f.name,groups:[...(f.groups||[])],collapsed:!!f.collapsed})),recent_groups:[...state.recentGroups],blocked_posters:[...state.blockedPosters],group_seen_high:{...state.groupSeenHigh},group_read_states:compactReadStates(),browser_tabs:state.browserTabs.map(t=>({id:t.id,provider_id:t.provider_id,group:t.group,title:t.title||t.group,...(t.view?{view:t.view}:{})})),active_browser_tab:state.activeBrowserTabId};
}
function saveUiSettings(){
  if(!groupSettingsRevision)return;
  const snapshot=uiSettingsSnapshot();
  for(const [key,value] of Object.entries(snapshot)){
    if(JSON.stringify(value)!==JSON.stringify(lastUiSettings[key]))pendingUiSettings[key]=value;
  }
  lastUiSettings=snapshot;
  clearTimeout(state.uiSaveTimer);
  state.uiSaveTimer=setTimeout(flushUiSettings,250);
}
function showBrowserTabsConflictNotice(){
  const existing=document.querySelector('.toast[data-tab-conflict="1"]');
  if(existing)existing.remove();
  const notice=document.createElement('div');
  notice.className='toast error';
  notice.dataset.tabConflict='1';
  notice.setAttribute('role','status');
  notice.append('Tabs were changed in another window. ');
  const reloadBtn=document.createElement('button');
  reloadBtn.type='button';reloadBtn.textContent='Reload tabs';
  reloadBtn.onclick=async()=>{
    notice.remove();
    try{
      const saved=await api('/api/settings');
      browserTabsRevision=saved.browser_tabs_revision||'';
      browserTabsWriteError=null;
      state.browserTabs=Array.isArray(saved.browser_tabs)?saved.browser_tabs.filter(t=>t&&t.group).slice(0,BROWSER_TAB_LIMIT):[];
      state.activeBrowserTabId=String(saved.active_browser_tab||'');
      lastUiSettings=uiSettingsSnapshot();
      renderBrowserTabs();
      if(state.activeBrowserTabId&&state.browserTabs.some(t=>t.id===state.activeBrowserTabId)){
        await activateBrowserTab(state.activeBrowserTabId);
      }
    }catch(err){toast(err.message,'error')}
  };
  const keepBtn=document.createElement('button');
  keepBtn.type='button';keepBtn.textContent='Keep mine';
  keepBtn.onclick=async()=>{
    notice.remove();
    try{
      const fresh=await api('/api/settings');
      browserTabsRevision=fresh.browser_tabs_revision||'';
      if(browserTabsRevision){
        const payload={
          browser_tabs:state.browserTabs.map(t=>({id:t.id,provider_id:t.provider_id,group:t.group,title:t.title||t.group,...(t.view?{view:t.view}:{})})),
          active_browser_tab:state.activeBrowserTabId,
          browser_tabs_revision:browserTabsRevision,
        };
        const result=await api('/api/settings/save',payload);
        browserTabsRevision=result.browser_tabs_revision||'';
        browserTabsWriteError=null;
        lastUiSettings=uiSettingsSnapshot();
        toast('Kept this window’s tabs.','success');
      }
    }catch(err){toast(err.message,'error')}
  };
  notice.append(reloadBtn,' ',keepBtn);
  $('toastStack')?.append(notice);
}
function flushUiSettings(){
  clearTimeout(state.uiSaveTimer);state.uiSaveTimer=null;
  const changes=pendingUiSettings;pendingUiSettings={};
  if('browser_tabs' in changes||'active_browser_tab' in changes){
    const tabChanges={browser_tabs:lastUiSettings.browser_tabs,active_browser_tab:lastUiSettings.active_browser_tab};
    delete changes.browser_tabs;delete changes.active_browser_tab;
    browserTabsWrites=browserTabsWrites.then(async()=>{
      if(!browserTabsRevision)return;
      try{
        const result=await api('/api/settings/save',{...tabChanges,browser_tabs_revision:browserTabsRevision});
        browserTabsRevision=result.browser_tabs_revision||'';
        browserTabsWriteError=null;
      }catch(error){
        browserTabsWriteError=error;
        if(error.status===409){
          browserTabsRevision='';
          showBrowserTabsConflictNotice();
        }else{
          toast(error.message,'error');
        }
      }
    });
  }
  const presentation=Object.keys(changes).length
    ?api('/api/settings/save',{...changes,settings_revision:groupSettingsRevision}).then(()=>true,error=>{toast(error.message,'error');return false})
    :Promise.resolve(true);
  return Promise.all([browserTabsWrites,presentation]).then(([,saved])=>saved&&!browserTabsWriteError);
}
async function loadUiSettings(){
  try{
    const settings=await api('/api/settings');state.settingsData=settings;groupSettingsRevision=settings.settings_revision||'';
    browserTabsRevision=settings.browser_tabs_revision||'';
    browserTabsWriteError=null;
    groupsPanePreferredWidth=Number.isFinite(settings.groups_pane_width)?settings.groups_pane_width:null;
    if(settings.ui_theme)applyTheme(settings.ui_theme,{persist:true});
    if(els.articleLimit&&[...els.articleLimit.options].some(o=>o.value===String(settings.article_limit)))els.articleLimit.value=String(settings.article_limit);
    state.thumbnailSize=['small','medium','large','xlarge'].includes(settings.thumbnail_size)?settings.thumbnail_size:'medium';
    state.continuousMode=settings.continuous_browse!==false;
    state.viewMode=settings.view_mode==='list'?'list':'gallery';
    state.spamFilterLevel=[1,2,3].includes(settings.spam_filter_level)?settings.spam_filter_level:0;
    if(els.contentFilter&&['images','videos','media','archives','all'].includes(settings.content_filter))els.contentFilter.value=settings.content_filter;
    state.downloadOrganization=['flat','newsgroup','kind','newsgroup_kind'].includes(settings.download_organization)?settings.download_organization:'flat';if(els.downloadOrganization)els.downloadOrganization.value=state.downloadOrganization;state.groupRelatedMedia=!!settings.group_related_media;state.groupBinarySets=settings.group_binary_sets!==false;const savedBinaryMin=Number(settings.binary_min_size_value||0);state.binaryMinSizeValue=Number.isFinite(savedBinaryMin)?Math.max(0,Math.min(1000000,savedBinaryMin)):0;const savedBinaryUnit=String(settings.binary_min_size_unit||'MB').toUpperCase();state.binaryMinSizeUnit=['MB','GB'].includes(savedBinaryUnit)?savedBinaryUnit:'MB';state.favorites=new Set(Array.isArray(settings.favorites)?settings.favorites:[]);state.bookmarkFolders=normalizeBookmarkFolders(settings.bookmark_folders);for(const f of state.bookmarkFolders)for(const g of f.groups)state.favorites.add(g);state.recentGroups=Array.isArray(settings.recent_groups)?settings.recent_groups.slice(0,20):[];state.groupStates=settings.group_states&&typeof settings.group_states==='object'?settings.group_states:{};browseEdits.clear();for(const [key,value] of settings.browse_edits||[])browseEdits.set(key,value);state.blockedPosters=new Set((Array.isArray(settings.blocked_posters)?settings.blocked_posters:[]).map(normalizedPoster));state.groupSeenHigh=settings.group_seen_high&&typeof settings.group_seen_high==='object'?settings.group_seen_high:{};state.groupReadStates=settings.group_read_states&&typeof settings.group_read_states==='object'?settings.group_read_states:{};for(const [key,high] of Object.entries(state.groupSeenHigh)){if(!state.groupReadStates[key])state.groupReadStates[key]={seen_through:0,seen_articles:[],unseen_articles:[],acknowledged_high:Number(high||0),updated_ts:0}}state.browserTabs=Array.isArray(settings.browser_tabs)?settings.browser_tabs.filter(t=>t&&t.group).slice(0,BROWSER_TAB_LIMIT):[];state.activeBrowserTabId=String(settings.active_browser_tab||'');
  }catch(e){
    groupSettingsRevision='';
    groupsPanePreferredWidth=null;
    toast(e.message,'error');
    state.viewMode=readBrowserPreference('usenetViewMode')==='list'?'list':'gallery';
    state.thumbnailSize='medium';state.continuousMode=true;state.downloadOrganization='flat';state.groupRelatedMedia=false;state.groupBinarySets=true;state.binaryMinSizeValue=0;state.binaryMinSizeUnit='MB';state.favorites=new Set();state.bookmarkFolders=[];state.recentGroups=[];state.groupStates={};state.blockedPosters=new Set();state.groupSeenHigh={};state.groupReadStates={};state.currentSeenArticles=new Set();state.currentUnseenArticles=new Set();state.currentReadStateKey='';state.groupVisitBaseline={};state.trackedGroupStatus={};state.browserTabs=[];state.activeBrowserTabId='';
  }
  lastUiSettings=uiSettingsSnapshot();
  applyThumbnailSize();updateContinuousButton();updateBrowseModeControls();updateFavoriteUi();updateMutedPostersButton();updateSpamFilterControls();renderBrowserTabs();updateEasynewsSearchControl();
}
function switchSettingsTab(name){
  const select=$('settingsSectionSelect');
  const previous=select?.value;
  document.querySelectorAll('[data-settings-tab]').forEach(button=>{
    const current=button.dataset.settingsTab===name;
    button.classList.toggle('active',current);
    if(current)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-settings-section]').forEach(x=>x.classList.toggle('active',x.dataset.settingsSection===name));
  if(select)select.value=name;
  const active=document.querySelector('[data-settings-tab].active');
  if(active?.closest('#settingsMore'))$('settingsMore').open=true;
  if(previous!==name){
    const content=document.querySelector('.settings-content');
    if(content)content.scrollTop=0;
  }
}
function setupSettingsNavigation(){
  const select=$('settingsSectionSelect'),nav=$('settingsNav'),more=$('settingsMore');
  for(const [label,buttons] of [['Everyday settings',nav.querySelectorAll(':scope > button')],
    ['More settings',more.querySelectorAll('button')]]){
    const group=document.createElement('optgroup');
    group.label=label;
    for(const button of buttons)group.append(new Option(button.textContent,button.dataset.settingsTab));
    select.append(group);
  }
  select.addEventListener('change',()=>document.querySelector(`[data-settings-tab="${select.value}"]`)?.click());
  const filter=$('settingsFilter'),none=document.createElement('p'),buttons=[...nav.querySelectorAll('[data-settings-tab]')];
  none.className='settings-none';none.textContent='No settings match.';none.hidden=true;none.setAttribute('role','status');nav.append(none);
  const apply=()=>{
    const words=filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    for(const button of buttons){
      const text=`${button.textContent} ${document.querySelector(`[data-settings-section="${button.dataset.settingsTab}"]`)?.textContent||''}`.toLowerCase();
      button.hidden=!words.every(word=>text.includes(word));
    }
    const shown=buttons.filter(button=>!button.hidden);
    more.hidden=!shown.some(button=>more.contains(button));if(words.length)more.open=true;
    none.hidden=shown.length>0;
    if(words.length&&shown.length&&!shown.some(button=>button.classList.contains('active')))shown[0].click();
  };
  filter.addEventListener('input',apply);
  filter.addEventListener('keydown',event=>{if(event.key==='Escape'&&filter.value){event.stopPropagation();filter.value='';apply()}});
  $('settingsBtn').addEventListener('click',()=>{filter.value='';apply()});
}
function renderBrowserAvailability(){
  const picker=$('settingsBrowser'),status=$('settingsBrowserStatus'),recovery=$('settingsBrowserRecovery'),options=state.browserOptions||[];
  if(!picker||!status)return;
  const mode=$('settingsPrivateBrowsing').checked?'private':'regular';
  for(const item of picker.options){
    const info=options.find(entry=>entry.id===item.value);
    const label=item.dataset.browserLabel||item.textContent;
    item.dataset.browserLabel=label;
    item.textContent=info&&!info.installed?`${label} (not installed)`:label;
    item.disabled=Boolean(info&&!info.installed&&!item.selected);
  }
  const selected=options.find(entry=>entry.id===picker.value);
  let issue='';
  if(selected&&!selected.installed)issue='Install this browser or choose an installed one.';
  else if(selected&&selected[mode]===false)issue=`This browser’s Windows policy prevents ${mode} browsing.`;
  else if(picker.value==='auto'&&options.length&&!options.some(entry=>entry[mode]))issue=`No supported browser is available in ${mode} mode.`;
  status.textContent=issue;
  if(recovery){
    recovery.replaceChildren();
    if(issue&&options.length){
      const altBrowser=options.find(entry=>entry.id!==picker.value&&entry.installed&&entry[mode]);
      if(altBrowser){
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='secondary-btn compact';
        btn.textContent=`Use ${altBrowser.label||altBrowser.id} (${mode})`;
        btn.onclick=()=>{picker.value=altBrowser.id;renderBrowserAvailability();picker.focus()};
        recovery.append(btn);
      }
      const otherMode=mode==='private'?'regular':'private';
      const supportsOther=selected?Boolean(selected.installed&&selected[otherMode]):options.some(entry=>entry.installed&&entry[otherMode]);
      if(supportsOther){
        const modeBtn=document.createElement('button');
        modeBtn.type='button';
        modeBtn.className='secondary-btn compact';
        modeBtn.textContent=`Switch to ${otherMode} browsing`;
        modeBtn.onclick=()=>{$('settingsPrivateBrowsing').checked=(otherMode==='private');renderBrowserAvailability();$('settingsPrivateBrowsing').focus()};
        recovery.append(modeBtn);
      }
    }
    recovery.classList.toggle('hidden',!recovery.childElementCount);
  }
}
function populateSettingsForm(settings,health={}){
  state.settingsData=settings||{};
  const set=(id,value)=>{const el=$(id);if(el)el.value=String(value??'')};
  const check=(id,value)=>{const el=$(id);if(el)el.checked=!!value};
  setThemeDraft(settings.ui_theme||savedTheme());
  set('settingsBrowser',settings.desktop_browser||'auto');
  check('settingsPrivateBrowsing',settings.desktop_private_browsing!==false);
  check('settingsEasynewsWeb',settings.easynews_web_enabled===true);
  renderBrowserAvailability();
  $('settingsRelaunchBrowser')?.classList.toggle('hidden',!health.desktop_mode&&!health.service_mode);
  if($('settingsRelaunchStatus'))$('settingsRelaunchStatus').textContent='';
  set('settingsViewMode',settings.view_mode||state.viewMode||'gallery');set('settingsContentFilter',settings.content_filter||els.contentFilter?.value||'images');set('settingsThumbnailSize',settings.thumbnail_size||state.thumbnailSize||'medium');
  check('settingsContinuousBrowse',settings.continuous_browse!==false);set('settingsArticleLimit',settings.article_limit||300);set('settingsPreviewLimit',settings.preview_limit_mb||512);check('settingsGroupRelated',!!settings.group_related_media);
  $('settingsDownloadFolder').textContent=settings.download_folder||state.downloadSnapshot?.folder||'—';$('settingsDownloadFolder').title=$('settingsDownloadFolder').textContent;set('settingsDownloadOrganization',settings.download_organization||state.downloadOrganization||'flat');set('settingsDiskReserve',settings.disk_reserve_gb||1);
  check('settingsWatchEnabled',!!settings.watch_folder_enabled);$('settingsWatchFolder').textContent=settings.watch_folder||'—';$('settingsWatchFolder').title=settings.watch_folder||'';check('settingsWatchArchive',settings.watch_archive_processed!==false);check('settingsSmartCategories',!!settings.smart_categories_enabled);set('settingsMoviesKeywords',settings.category_movies_keywords||'');set('settingsMoviesFolder',settings.category_movies_folder||'Movies');set('settingsTvKeywords',settings.category_tv_keywords||'');set('settingsTvFolder',settings.category_tv_folder||'TV');set('settingsImagesKeywords',settings.category_images_keywords||'');set('settingsImagesFolder',settings.category_images_folder||'Images');set('settingsOtherFolder',settings.category_other_folder||'Other');check('settingsBandwidthSchedule',!!settings.bandwidth_schedule_enabled);set('settingsBandwidthStart',settings.bandwidth_schedule_start||'18:00');set('settingsBandwidthEnd',settings.bandwidth_schedule_end||'23:00');set('settingsBandwidthLimit',settings.bandwidth_schedule_limit_mb_s||25);check('settingsCompletionNotification',!!settings.completion_notification);check('settingsCompletionOpenFolder',!!settings.completion_open_folder);const watchSel=$('settingsWatchProvider');if(watchSel){watchSel.innerHTML='<option value="">Automatic (first download provider)</option>'+state.providers.filter(p=>p.use_downloads!==false).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name||p.host||'Provider')}</option>`).join('');watchSel.value=settings.watch_provider_id||'';}
  check('settingsPostProcessing',settings.post_processing!==false);check('settingsAutoRepair',settings.auto_repair!==false);check('settingsAutoFetchPar2',settings.auto_fetch_par2!==false);check('settingsAutoExtract',settings.auto_extract!==false);set('settingsDirectUnpackMode',settings.direct_unpack_mode||'auto');check('settingsExtractSubfolder',settings.extract_subfolder!==false);check('settingsCleanupArchives',!!settings.cleanup_archives);check('settingsAutomationMediaCleanup',settings.automation_media_cleanup!==false);set('settingsThumbCache',settings.thumbnail_cache_gb||2);
  const tools=[];if(health.par2)tools.push(health.par2_managed?'PAR2 repair ready (managed)':'PAR2 repair ready');else if(health.par2_auto_install)tools.push(health.par2_install_error?'PAR2 auto-install will retry when needed':'PAR2 tool will install automatically when needed');else tools.push('PAR2 tool not found');if(health.sevenzip)tools.push('7-Zip ready');else tools.push('7-Zip not found (ZIP extraction still works)');if(health.unrar)tools.push(health.unrar_managed?`Direct Unpack ready (managed UnRAR ${health.unrar_managed_version||'7.23'})`:'Direct Unpack ready (external UnRAR)');else if(health.unrar_auto_install)tools.push(health.unrar_install_error?'Managed UnRAR setup will retry automatically':`Managed UnRAR ${health.unrar_managed_version||'7.23'} installs automatically`);else tools.push('Direct Unpack unavailable');
  check('settingsHeaderIndexEnabled',!!settings.header_index_enabled);set('settingsHeaderIndexLimitMb',settings.header_index_limit_mb||256);
  void refreshHeaderIndexStatus({group:state.selectedGroup});
  const status=$('postToolStatus');status.textContent=tools.join(' • ');status.className=`post-tool-status ${(health.par2&&health.sevenzip)?'good':'warning'}`;
}
function renderServiceSettings(info={}){
  state.serviceStatus=info||{};
  const title=$('serviceStatusTitle'),detail=$('serviceStatusDetail'),badge=$('serviceStatusBadge'),install=$('installServiceBtn'),startBtn=$('startServiceBtn'),stopBtn=$('stopServiceBtn'),restart=$('restartServiceBtn'),repair=$('repairServiceBtn'),tray=$('settingsTrayAutostart');
  if(tray)tray.checked=!!info.tray_autostart;
  const status=String(info.status||'unknown');
  if(info.service_mode&&status==='running'){
    if(title)title.textContent='Background service is running';
    if(detail)detail.textContent='Downloads continue when the NewzDeck window is closed. The service owns the active queue.';
    if(badge){badge.textContent='RUNNING';badge.className='service-status-badge running'}
  }else if(status==='running'){
    if(title)title.textContent='Background service is running';
    if(detail)detail.textContent='NewzDeck is switching to the service-owned background engine.';
    if(badge){badge.textContent='RUNNING';badge.className='service-status-badge running'}
  }else if(info.installed){
    if(title)title.textContent=`Background service: ${status}`;
    if(detail)detail.textContent=info.worker_detail||'The service is installed but is not currently serving NewzDeck.';
    if(badge){badge.textContent=status.toUpperCase();badge.className='service-status-badge warning'}
  }else{
    if(title)title.textContent='Background service is not installed';
    if(detail)detail.textContent='Install it once so downloads and future TV/movie monitoring can run 24/7 without the main window.';
    if(badge){badge.textContent='OFF';badge.className='service-status-badge off'}
  }
  if(info.security_error){
    if(detail)detail.textContent=info.security_error;
    if(badge){badge.textContent='SETUP REQUIRED';badge.className='service-status-badge warning'}
  }else if(info.service_mode&&detail){
    detail.textContent+=' Use Windows Services to stop or restart the restricted service.';
  }
  if(install){install.textContent=info.installed?'Service Installed':'Install Background Service';install.disabled=!!info.installed}
  const running=status==='running'||status==='starting';
  if(startBtn)startBtn.disabled=info.service_mode||!info.installed||running||status==='stopping';
  if(stopBtn)stopBtn.disabled=info.service_mode||!info.installed||!running||status==='stopping';
  if(restart)restart.disabled=info.service_mode||!info.installed||status==='starting'||status==='stopping';
  if(repair)repair.disabled=info.service_mode||!info.installed||status==='starting'||status==='stopping';
}
async function refreshServiceSettings(){try{const info=await api('/api/service/status');renderServiceSettings(info);return info}catch(e){renderServiceSettings({status:'unavailable'});return null}}
async function installBackgroundService(){
  const btn=$('installServiceBtn');if(btn){btn.disabled=true;btn.textContent='Waiting for Windows…'}
  try{
    const r=await api('/api/service/install',{});renderServiceSettings(r);toast('Background service installed. NewzDeck is switching to service mode.','success');
    if(r.switch_required&&r.service_url){setTimeout(()=>{window.location.href=r.service_url},700)}
  }catch(e){toast(e.message,'error');await refreshServiceSettings()}finally{if(btn&&!state.serviceStatus?.installed){btn.disabled=false;btn.textContent='Install Background Service'}}
}
async function waitForServiceSwitch(){
  for(let i=0;i<60;i++){
    await new Promise(r=>setTimeout(r,750));
    try{const info=await api('/api/service/status');renderServiceSettings(info);if(info.service_ready&&!info.service_mode&&info.service_url){window.location.href=info.service_url;return true}}catch(e){}
  }
  return false;
}
function showServiceTransitionOverlay(mode='stop'){
  let box=$('serviceTransitionOverlay');if(!box){box=document.createElement('div');box.id='serviceTransitionOverlay';box.className='service-transition-overlay';document.body.appendChild(box)}
  const restarting=mode==='restart';
  box.innerHTML=`<div class="service-transition-card"><div class="service-transition-mark">N<span><i class="ui-icon download" aria-hidden="true"></i></span></div><h2>${restarting?'Restarting NewzDeck Service…':'NewzDeck Background Service stopped'}</h2><p>${restarting?'The background engine is restarting. This window will reconnect automatically.':'The background engine has been stopped intentionally. The tray icon remains available so you can start it again without reopening this window.'}</p><button id="serviceReconnectBtn" type="button">${restarting?'Reconnect now':'Check for service'}</button></div>`;
  const check=async()=>{try{const r=await fetch('/api/health',{cache:'no-store'});if(r.ok){location.reload();return true}}catch(_e){}return false};
  $('serviceReconnectBtn').onclick=check;
  if(restarting){const timer=setInterval(async()=>{if(await check())clearInterval(timer)},700)}
}
async function serviceSettingsControl(action){
  const disruptive=action==='stop'||action==='restart';if(disruptive)state.serviceTransition=action;
  try{
    const r=await api('/api/service/control',{action});renderServiceSettings(r);
    if(action==='launch_tray')toast('NewzDeck tray icon started.','success');
    else if(action==='start'){toast('Windows is starting the NewzDeck service.','success');if(!r.service_mode)waitForServiceSwitch()}
    else if(action==='stop'){toast('Windows is stopping the NewzDeck service.','success');closeSettingsModal();showServiceTransitionOverlay('stop')}
    else if(action==='restart'){toast('Windows is restarting the NewzDeck service.','success');closeSettingsModal();showServiceTransitionOverlay('restart')}
    else if(action==='repair')toast('Windows is repairing the NewzDeck service.','success');
  }catch(e){if(disruptive&&/Failed to fetch|NetworkError|fetch/i.test(String(e.message||''))){showServiceTransitionOverlay(action);return}state.serviceTransition='';toast(e.message,'error')}
}
async function openSettingsModal(tab='general'){
  settingsFormBaseline=null;
  openAppDialog(els.settingsModal);switchSettingsTab(tab);
  const browsers=api('/api/app/browser-options').catch(()=>({browsers:[]}));
  try{
    const [settings,health,service]=await Promise.all([api('/api/settings'),api('/api/health'),api('/api/service/status')]);
    populateSettingsForm(settings,health);renderServiceSettings(service);
    const result=await browsers;state.browserOptions=Array.isArray(result.browsers)?result.browsers:[];renderBrowserAvailability();
    settingsFormBaseline=settingsFormSnapshot();
  }catch(e){toast(e.message,'error')}
}
function settingsFormSnapshot(){
  const skip=new Set(['settingsTrayAutostart','settingsRestoreInput','settingsBackupPassword','settingsBackupPasswordConfirm','settingsRestorePassword','settingsSectionSelect','settingsFilter']);
  return JSON.stringify([...els.settingsModal.querySelectorAll('input[id],select[id],textarea[id]')].filter(x=>!skip.has(x.id)&&x.type!=='file'&&!x.closest('#themeChoices')).map(x=>[x.id,x.type==='checkbox'?x.checked:x.value]));
}
let settingsFormBaseline=null;
async function requestCloseSettings(){
  if(settingsFormBaseline&&settingsFormBaseline!==settingsFormSnapshot()&&!await confirmAction({title:'Discard your changes?',message:'You changed settings but have not saved them.',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true}))return false;
  closeSettingsModal();return true;
}
function closeSettingsModal(){settingsFormBaseline=null;applyTheme(savedTheme());$('themePicker').open=false;closeAppDialog(els.settingsModal)}
async function saveSettingsModal({keepOpen=false}={}){
  const done=beginButtonActivity(els.settingsSaveBtn,'Saving settings…');
  const payload={
    desktop_browser:$('settingsBrowser').value,desktop_private_browsing:$('settingsPrivateBrowsing').checked,
    easynews_web_enabled:$('settingsEasynewsWeb').checked,
    view_mode:$('settingsViewMode').value,content_filter:$('settingsContentFilter').value,thumbnail_size:$('settingsThumbnailSize').value,continuous_browse:$('settingsContinuousBrowse').checked,
    article_limit:Number($('settingsArticleLimit').value||300),preview_limit_mb:Number($('settingsPreviewLimit').value||512),group_related_media:$('settingsGroupRelated').checked,
    download_organization:$('settingsDownloadOrganization').value,concurrent_downloads:1,disk_reserve_gb:Number($('settingsDiskReserve').value||1),
    watch_folder_enabled:$('settingsWatchEnabled').checked,watch_folder:$('settingsWatchFolder').textContent==='—'?'':$('settingsWatchFolder').textContent,watch_provider_id:$('settingsWatchProvider').value,watch_archive_processed:$('settingsWatchArchive').checked,
    smart_categories_enabled:$('settingsSmartCategories').checked,category_movies_keywords:$('settingsMoviesKeywords').value,category_movies_folder:$('settingsMoviesFolder').value,category_tv_keywords:$('settingsTvKeywords').value,category_tv_folder:$('settingsTvFolder').value,category_images_keywords:$('settingsImagesKeywords').value,category_images_folder:$('settingsImagesFolder').value,category_other_folder:$('settingsOtherFolder').value,
    bandwidth_schedule_enabled:$('settingsBandwidthSchedule').checked,bandwidth_schedule_start:$('settingsBandwidthStart').value||'18:00',bandwidth_schedule_end:$('settingsBandwidthEnd').value||'23:00',bandwidth_schedule_limit_mb_s:Number($('settingsBandwidthLimit').value||25),completion_notification:$('settingsCompletionNotification').checked,completion_open_folder:$('settingsCompletionOpenFolder').checked,
    post_processing:$('settingsPostProcessing').checked,auto_repair:$('settingsAutoRepair').checked,auto_fetch_par2:$('settingsAutoFetchPar2').checked,auto_extract:$('settingsAutoExtract').checked,direct_unpack_mode:$('settingsDirectUnpackMode').value,extract_subfolder:$('settingsExtractSubfolder').checked,cleanup_archives:$('settingsCleanupArchives').checked,automation_media_cleanup:$('settingsAutomationMediaCleanup').checked,
    thumbnail_cache_gb:Number($('settingsThumbCache').value||2),
    header_index_enabled:Boolean($('settingsHeaderIndexEnabled')?.checked),
    header_index_limit_mb:Math.max(32,Math.min(4096,Number($('settingsHeaderIndexLimitMb')?.value||256)||256))
  };
  payload.settings_revision=state.settingsData?.settings_revision||groupSettingsRevision;
  payload.ui_theme=$('settingsTheme').value;
  try{
    const saved=await api('/api/settings/save',payload);
    setThemeDraft(applyTheme(saved.ui_theme||payload.ui_theme,{persist:true}));
    state.settingsData=saved;state.groupRelatedMedia=!!saved.group_related_media;state.downloadOrganization=saved.download_organization||'flat';
    updateEasynewsSearchControl();
    void refreshHeaderIndexStatus({group:state.selectedGroup});
    if(els.downloadOrganization)els.downloadOrganization.value=state.downloadOrganization;
    const previousLimit=els.articleLimit.value;applyStoredGroupControls(currentGroupPreferences());updateGroupRelatedButton();if(state.selectedGroup&&!state.searchMode&&previousLimit!==els.articleLimit.value)loadArticles({page:1});else renderArticles();
    settingsFormBaseline=settingsFormSnapshot();
    if(!keepOpen){closeSettingsModal();toast('Settings saved.','success')}
    return true;
  }catch(e){toast(e.message,'error');return false}finally{done()}
}
async function relaunchDesktopBrowser(){
  const button=$('settingsRelaunchBrowser'),status=$('settingsRelaunchStatus');
  const done=beginButtonActivity(button,'Opening new window…');
  try{
    if(!browserTabsRevision)throw new Error('Reload NewzDeck before changing the browser window.');
    captureBrowserTabView();saveUiSettings();
    const saved=await flushUiSettings();
    if(!saved)throw new Error('Could not save the current tabs. This window is still open.');
    await groupSettingsWrites;
    if(!await saveSettingsModal({keepOpen:true})){
      status.textContent='Settings could not be saved. This window is still open.';
      return;
    }
    status.textContent='Waiting for the replacement window…';
    const {token}=await api('/api/app/browser-window/start',{});
    const deadline=Date.now()+36000;
    while(Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,400));
      const result=await api('/api/app/browser-window/status',{token},{timeoutMs:3000});
      if(result.status==='ready'){
        status.textContent='The replacement is ready. Close this window if it stays open.';
        window.close();
        return;
      }
      if(result.status==='failed'||result.status==='expired')break;
    }
    throw new Error('The replacement could not connect. This window is still open.');
  }catch(error){status.textContent=error.message}
  finally{done()}
}

async function acknowledgeReplacementWindow(){
  const match=/^#newzdeck-window=([0-9a-f]{64})$/.exec(location.hash);
  if(!match)return;
  await api('/api/app/browser-window/ready',{token:match[1]});
  history.replaceState(history.state,'',location.pathname+location.search);
}
async function settingsChooseDownloadFolder(){
  try{const r=await api('/api/settings/choose-download-folder',{});if(!r.cancelled){state.settingsData=r;$('settingsDownloadFolder').textContent=r.download_folder||'—';$('settingsDownloadFolder').title=r.download_folder||'';toast('Download folder updated.','success');await loadDownloads()}}catch(e){toast(e.message,'error')}
}
async function settingsChooseWatchFolder(){
  try{const r=await api('/api/settings/choose-watch-folder',{});if(!r.cancelled){state.settingsData=r;$('settingsWatchFolder').textContent=r.watch_folder||'—';$('settingsWatchFolder').title=r.watch_folder||'';toast('NZB watch folder updated.','success')}}catch(e){toast(e.message,'error')}
}
const NEWZDECK_BACKUP_FILE_FORMAT='NewzDeckBackupFile',NEWZDECK_BACKUP_ENCRYPTION_SCHEMA=1,NEWZDECK_BACKUP_PBKDF2_ITERATIONS=600000;
function backupBytesToBase64(bytes){let binary='';const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);for(let i=0;i<data.length;i+=0x8000)binary+=String.fromCharCode(...data.subarray(i,i+0x8000));return btoa(binary)}
function backupBase64ToBytes(text){const binary=atob(String(text||'')),out=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)out[i]=binary.charCodeAt(i);return out}
function backupFilename(kind='configuration'){const d=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=`${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;return `NewzDeck_${kind==='complete'?'Complete':'Configuration'}_Backup_${stamp}.newzdeck-backup`}
function downloadBackupObject(value,filename){const blob=new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function backupWithPresentation(payload){return {...payload,presentation:{...(payload?.presentation||{}),theme:savedTheme()}}}
async function deriveBackupKey(password,salt,usage){const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:NEWZDECK_BACKUP_PBKDF2_ITERATIONS},material,{name:'AES-GCM',length:256},false,[usage])}
async function encryptCompleteBackup(payload,password){if(!crypto?.subtle)throw new Error('Encrypted backups require Web Crypto support.');if(String(password||'').length<8)throw new Error('Use a backup password with at least 8 characters.');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await deriveBackupKey(password,salt,'encrypt'),plain=new TextEncoder().encode(JSON.stringify(payload)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);return {format:NEWZDECK_BACKUP_FILE_FORMAT,schema:NEWZDECK_BACKUP_ENCRYPTION_SCHEMA,encrypted:true,created:payload.created,created_with:payload.created_with,kind:'complete',encryption:{algorithm:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:NEWZDECK_BACKUP_PBKDF2_ITERATIONS,salt:backupBytesToBase64(salt),iv:backupBytesToBase64(iv)},payload:backupBytesToBase64(new Uint8Array(cipher))}}
async function decryptCompleteBackup(wrapper,password){if(wrapper?.format!==NEWZDECK_BACKUP_FILE_FORMAT||wrapper?.encrypted!==true)throw new Error('This is not an encrypted NewzDeck backup.');const enc=wrapper.encryption||{};if(enc.algorithm!=='AES-256-GCM'||enc.kdf!=='PBKDF2-SHA-256'||Number(enc.iterations)!==NEWZDECK_BACKUP_PBKDF2_ITERATIONS)throw new Error('Unsupported NewzDeck backup encryption settings.');try{const salt=backupBase64ToBytes(enc.salt),iv=backupBase64ToBytes(enc.iv),cipher=backupBase64ToBytes(wrapper.payload),key=await deriveBackupKey(password,salt,'decrypt'),plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher);return JSON.parse(new TextDecoder().decode(plain))}catch(_e){throw new Error('The backup password is incorrect or the encrypted backup is damaged.')}}
function setBackupStatus(message='',tone=''){const el=$('settingsBackupStatus');if(!el)return;el.textContent=message;el.classList.toggle('hidden',!message);el.dataset.tone=tone||''}
function backupSummaryText(payload){const media=payload?.media_automation||{},tv=(media.library||[]).filter(x=>x?.kind==='tv').length,movies=(media.library||[]).filter(x=>x?.kind==='movie').length;return `${payload?.kind==='complete'?'Complete':'Configuration'} backup • ${Number((payload?.providers||[]).length)} provider${(payload?.providers||[]).length===1?'':'s'} • ${tv} TV • ${movies} movie${movies===1?'':'s'} • ${Number((media.profiles||[]).length)} quality profile${(media.profiles||[]).length===1?'':'s'}`}
async function createConfigurationBackup(){const button=$('settingsConfigBackupBtn'),done=beginButtonActivity(button,'Creating…');try{const payload=backupWithPresentation(await api('/api/config/backup'));downloadBackupObject(payload,backupFilename('configuration'));setBackupStatus('Configuration backup created. Secrets were excluded.','success');toast('Configuration backup created.','success')}catch(e){setBackupStatus(e.message,'error');toast(`Backup failed: ${e.message}`,'error')}finally{done()}}
let backupAuthorization = '';
if (/^#ndtoken=[0-9a-f]{64}$/.test(location.hash)) {
  backupAuthorization = location.hash.slice(9);
  history.replaceState(history.state, '', location.pathname + location.search);
}
async function authorizedCompleteBackup() {
  const request = () => api('/api/config/backup/complete', {}, {backupAuthorization});
  try { return await request(); }
  catch (error) {
    if (error.status !== 403 || !error.data?.authorization_file) throw error;
    const token = window.prompt('To authorize this export, open the following file and paste its contents:\n' + error.data.authorization_file);
    if (!token) throw new Error('Backup authorization cancelled.');
    backupAuthorization = token.trim();
    return request();
  }
}
async function createCompleteBackup(){const password=$('settingsBackupPassword')?.value||'',confirm=$('settingsBackupPasswordConfirm')?.value||'',button=$('settingsCompleteBackupBtn'),done=beginButtonActivity(button,'Encrypting…');try{if(password.length<8)throw new Error('Enter a backup password with at least 8 characters.');if(password!==confirm)throw new Error('Backup passwords do not match.');const payload=backupWithPresentation(await authorizedCompleteBackup()),wrapper=await encryptCompleteBackup(payload,password);downloadBackupObject(wrapper,backupFilename('complete'));$('settingsBackupPassword').value='';$('settingsBackupPasswordConfirm').value='';setBackupStatus('Encrypted Complete Backup created. Keep its password somewhere safe.','success');toast('Encrypted Complete Backup created.','success')}catch(e){setBackupStatus(e.message,'error');toast(`Backup failed: ${e.message}`,'error')}finally{done()}}
async function inspectRestoreBackupFile(file){if(!file)return;const status=$('settingsRestoreSummary');try{const parsed=JSON.parse(await file.text());state.pendingRestoreBackup={file,parsed,payload:null};const encrypted=parsed?.format===NEWZDECK_BACKUP_FILE_FORMAT&&parsed?.encrypted===true;$('settingsRestorePasswordWrap')?.classList.toggle('hidden',!encrypted);if($('settingsRestorePassword'))$('settingsRestorePassword').value='';if(encrypted){status.textContent=`Encrypted Complete Backup • created ${parsed.created||'unknown'} • enter its password to restore.`;$('settingsApplyRestoreBtn').textContent='Decrypt & Restore'}else{const payload=parsed;state.pendingRestoreBackup.payload=payload;status.textContent=backupSummaryText(payload);$('settingsApplyRestoreBtn').textContent='Restore Backup'}$('settingsRestoreReady')?.classList.remove('hidden');setBackupStatus('Backup file loaded and ready for validation.','')}catch(e){state.pendingRestoreBackup=null;$('settingsRestoreReady')?.classList.add('hidden');setBackupStatus(`Could not read backup: ${e.message}`,'error')}}
async function applyRestoreBackup(){const pending=state.pendingRestoreBackup;if(!pending)return;const button=$('settingsApplyRestoreBtn'),done=beginButtonActivity(button,'Restoring…');try{let payload=pending.payload;if(!payload){payload=await decryptCompleteBackup(pending.parsed,$('settingsRestorePassword')?.value||'')}if(payload?.format!=='NewzDeckBackup'&&payload?.format!=='NewzDeckConfigBackup')throw new Error('This is not a NewzDeck backup.');const summary=backupSummaryText(payload);setBackupStatus(`Restoring ${summary}…`,'');const result=await api('/api/config/restore',payload,{timeoutMs:120000,timeoutMessage:'Backup restore took too long to respond.'});if(payload?.presentation?.theme)applyTheme(payload.presentation.theme,{persist:true});await loadProviders();const saved=result.settings||await api('/api/settings');populateSettingsForm(saved,await api('/api/health'));state.pendingRestoreBackup=null;$('settingsRestoreInput').value='';$('settingsRestoreReady')?.classList.add('hidden');setBackupStatus(`Restore complete.${result.warnings?.length?' '+result.warnings.join(' '):''}`,'success');toast(`Backup restored.${result.warnings?.length?' '+result.warnings[0]:''}`,'success')}catch(e){setBackupStatus(`Restore failed: ${e.message}`,'error');toast(`Restore failed: ${e.message}`,'error')}finally{done()}}
function clearRestoreBackupSelection(){state.pendingRestoreBackup=null;if($('settingsRestoreInput'))$('settingsRestoreInput').value='';$('settingsRestoreReady')?.classList.add('hidden');if($('settingsRestorePassword'))$('settingsRestorePassword').value='';setBackupStatus('','')}
function formatNzbGroups(groups=[]){if(!groups.length)return 'No group listed';return groups.length===1?groups[0]:`${groups.length} newsgroups`}
function updateNzbSelectionSummary(){if(!state.currentNzbPreview)return;const checked=[...els.nzbImportFiles.querySelectorAll('input[type="checkbox"]:checked')];let bytes=0,segs=0;for(const c of checked){bytes+=Number(c.dataset.bytes||0);segs+=Number(c.dataset.segments||0)}els.nzbImportSelectionSummary.textContent=`${checked.length.toLocaleString()} selected • ${formatBytes(bytes)} • ${segs.toLocaleString()} segments`;els.nzbImportQueueBtn.disabled=!checked.length;}
function renderNzbPreview(d){
  state.currentNzbPreview=d;
  const notice=$('nzbArchiveReview'),alternative=$('nzbReviewReplacement');
  const recovery=d.archiveReview,originalReview=d.originalArchiveReview||null,matched=new Map((recovery?.matches||[]).map(match=>[match.index,match]));
  const candidateMap=new Map((recovery?.candidates||[]).map(c=>[c.index,c]));
  notice?.classList.toggle('hidden',!recovery&&!d.replacement);
  alternative?.classList.toggle('hidden',!recovery&&!originalReview);
  if(notice)notice.textContent=recovery
    ?matched.size
      ? `${matched.size} matching ${matched.size===1?'volume':'volumes'} for ${recovery.title}. Selected volumes will be queued as a separate recovery job using ${recovery.downloadProvider}. Availability has not been checked for the additional parts.`
      : `No volume in this NZB matched the known Message-IDs for ${recovery.title}.${candidateMap.size?` ${candidateMap.size} ${candidateMap.size===1?'file has':'files have'} matching filenames (possible repost).`:''} You can review it as a separate download.`
    :d.replacement?'Review this NZB as a separate download. Select only the files you want to queue.':'';
  if(alternative){
    alternative.textContent=recovery?'Review as a separate download':'Back to archive match';
    alternative.onclick=()=>recovery
      ?renderNzbPreview({...d,archiveReview:null,originalArchiveReview:recovery,replacement:true})
      :renderNzbPreview({...d,archiveReview:originalReview,replacement:false});
  }
  els.nzbImportQueueBtn.textContent=recovery?'Queue matching volumes':'Add selected to queue';
  els.nzbCollectionName.value=d.name||'Imported NZB';
  els.nzbImportSummary.textContent=`${Number(d.file_count||0).toLocaleString()} files • ${formatBytes(d.total_bytes||0)} • ${Number(d.total_segments||0).toLocaleString()} segments • ${formatNzbGroups(d.groups||[])}`;
  els.nzbImportFiles.innerHTML=(d.files||[]).map(file=>{
    const blocks=Number(file.recovery_blocks||0);
    const role=file.role==='recovery_par2'?` • Recovery PAR2 (deferred${blocks?` • ${blocks} blocks`:''})`:file.role==='par2'?' • PAR2 index':'';
    const match=matched.get(file.index),candidate=candidateMap.get(file.index);
    const checked=recovery?Boolean(match):!d.replacement&&file.default_selected;
    const evidence=match?` • ${match.additional} additional parts`:recovery?(candidate?' • Possible repost candidate (different Message-IDs)':' • No verified match'):'';
    const filename=escapeHtml(file.filename);
    return `<label class="nzb-file-row">
      <input type="checkbox" data-index="${Number(file.index)}" data-bytes="${Number(file.bytes||0)}" data-segments="${Number(file.segments||0)}" ${recovery&&!match?'disabled':''} ${checked?'checked':''}>
      <span class="nzb-file-main"><b title="${filename}">${filename}</b><small>${escapeHtml(file.group||'No group')} • ${Number(file.segments||0).toLocaleString()} segments${role}${evidence}</small></span>
      <span class="nzb-file-size">${formatBytes(file.bytes||0)}</span>
    </label>`;
  }).join('');
  els.nzbImportFiles.querySelectorAll('input[type="checkbox"]').forEach(box=>box.onchange=updateNzbSelectionSummary);
  updateNzbSelectionSummary();
  openAppDialog(els.nzbImportModal);
}
async function uploadNzbForInspection(file,provider,signal){
  const response=await fetch('/api/nzb/inspect',{method:'POST',headers:{'Content-Type':'application/x-nzb',
    'X-Filename':encodeURIComponent(file.name),'X-Provider-ID':encodeURIComponent(provider)},body:file,signal});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||`NZB inspection failed (${response.status})`);
  return result;
}
async function inspectNzbFile(file){if(!file)return;if(!state.providerId){toast('Choose a browsing/download provider first.','error');state.pendingNzbFiles=[];return}const button=els.importNzbBtn,old=button.textContent;button.disabled=true;button.textContent='Inspecting…';try{renderNzbPreview(await uploadNzbForInspection(file,state.providerId))}catch(e){toast(`${file.name}: ${e.message}`,'error');state.currentNzbPreview=null;state.pendingNzbFiles.shift();setTimeout(openNextNzbPreview,0)}finally{button.disabled=false;button.textContent=old}}

async function browsePhotoNzbs(files){
  const selected=Array.from(files||[]).filter(file=>file.name.toLowerCase().endsWith('.nzb'));
  const provider=state.providerId,group=state.selectedGroup;
  if(!selected.length||!provider||!group)return;
  const done=beginButtonActivity($('photoNzbBtn'),'Opening photos…');
  try{
    const tokens=[];
    for(const file of selected)tokens.push((await uploadNzbForInspection(file,provider)).token);
    const {search}=await api('/api/nzb/image-gallery',{provider_id:provider,group,tokens});
    if(state.providerId!==provider||state.selectedGroup!==group)return;
    state.groupSearchJob=search;
    els.contentFilter.value='images';
    state.viewMode='gallery';
    await viewEntireGroupSearchResults();
  }catch(e){toast(e.message,'error')}
  finally{done()}
}
function startNzbImport(files){state.pendingNzbFiles=[...(files||[])].filter(f=>f&&f.name?.toLowerCase().endsWith('.nzb'));els.nzbFileInput.value='';if(!state.pendingNzbFiles.length)return;openNextNzbPreview()}
function openNextNzbPreview(){if(state.currentNzbPreview||!state.pendingNzbFiles.length)return;inspectNzbFile(state.pendingNzbFiles[0])}
function closeNzbPreview(skipCurrent=true){
  const preview=state.currentNzbPreview;
  closeAppDialog(els.nzbImportModal);state.currentNzbPreview=null;
  if(preview?.archiveOrigin){
    if(preview.archiveOrigin.isConnected)preview.archiveOrigin.focus();
    return;
  }
  if(skipCurrent&&state.pendingNzbFiles.length)state.pendingNzbFiles.shift();
  setTimeout(openNextNzbPreview,0);
}
async function queueCurrentNzb(){
  const preview=state.currentNzbPreview;
  if(!preview||els.nzbImportQueueBtn.disabled)return;
  if(preview.archiveOrigin&&(preview.archiveSession!==activeBrowseSession||preview.archiveProvider!==state.providerId)){
    toast('Return to the archive and compare the NZB again.','error');
    return;
  }
  const selected=[...els.nzbImportFiles.querySelectorAll('input[type="checkbox"]:checked')].map(box=>Number(box.dataset.index));
  if(!selected.length)return;
  const done=beginButtonActivity(els.nzbImportQueueBtn,'Queueing…');
  try{
    const selection={selected,collection_name:els.nzbCollectionName.value.trim()||preview.name};
    const result=preview.archiveReview
      ?await api('/api/articles/archive-recovery/queue',{...selection,review:preview.archiveReview.token},{timeoutMs:120000})
      :await api('/api/nzb/import-selection',{...selection,provider_id:preview.archiveProvider||state.providerId,token:preview.token});
    const skipped=Number(result.skipped_count??result.skipped?.length??0);
    const duplicates=Number(result.duplicate_count??result.duplicates?.length??0);
    const added=Number(result.added?.length||0);
    if(preview.archiveReview&&(result.already_queued||(!added&&duplicates))){
      toast('This recovery is already in Downloads.','success');
    }else if(result.pending_engine_handoff){
      toast('Recovery added to Downloads. Waiting for SABnzbd.','success');
    }else{
      toast(`NZB queued: ${added} files${skipped?` • ${skipped} skipped`:''}${duplicates?` • ${duplicates} duplicates`:''}.`,'success');
    }
    if(result.warnings?.length)toast(result.warnings[0],'error');
    else if(result.warning_count)toast('Review the download for warnings.','error');
    if(state.currentNzbPreview===preview){
      if(!preview.archiveOrigin)setMainView('downloads');
      done();
      closeNzbPreview(true);
    }
    void loadDownloads();
  }catch(error){toast(error.message,'error')}
  finally{if(state.currentNzbPreview===preview){done();updateNzbSelectionSummary()}}
}


function rebuildDownloadIndexes(){
  const completed=new Set(),queued=new Set();
  for(const job of state.downloadSnapshot?.jobs||[]){
    const key=downloadLookupKey(job.origin_provider_id||job.provider_id,job.group,job.filename);if(!job.filename)continue;
    if(job.status==='completed')completed.add(key);else if(['queued','downloading','retry_wait','cancelling'].includes(job.status))queued.add(key);
  }
  const signature=[...completed].sort().join('\n')+'\n--\n'+[...queued].sort().join('\n');
  const changed=signature!==state.downloadIndexSignature;state.downloadIndexSignature=signature;state.downloadedIndex=completed;state.queuedIndex=queued;return changed;
}

function updateDownloadBadgesInPlace(){
  if(!state.selectedGroup)return;
  els.articlesList.querySelectorAll('[data-download-key]').forEach(node=>{
    const key=node.dataset.downloadKey;node.classList.toggle('downloaded',state.downloadedIndex.has(key));node.classList.toggle('queued',state.queuedIndex.has(key));
    const stage=node.querySelector('.thumb-stage');if(!stage)return;
    stage.querySelectorAll('.downloaded-badge,.queued-badge').forEach(x=>x.remove());
    if(state.downloadedIndex.has(key))stage.insertAdjacentHTML('beforeend','<span class="downloaded-badge">Downloaded</span>');
    else if(state.queuedIndex.has(key))stage.insertAdjacentHTML('beforeend','<span class="queued-badge">Queued</span>');
  });
}


function showWelcomeStep(step){
  const modal=$('welcomeModal'); if(!modal)return;
  openAppDialog(modal);
  $('welcomeStepIntro').classList.toggle('hidden',step!=='intro');
  $('welcomeStepFolder').classList.toggle('hidden',step!=='folder');
  $('welcomeStepReady').classList.toggle('hidden',step!=='ready');
  if($('welcomeFolderCurrent'))$('welcomeFolderCurrent').textContent=state.downloadSnapshot?.folder||'Downloads\\NewzDeck';
}
function closeWelcome(){const m=$('welcomeModal');if(m)closeAppDialog(m)}
async function loadProviders(){
  const previewsWerePaused=photoGalleryNeedsProviderPassword();
  const data=await api('/api/providers'); state.providers=data.providers; renderProviderSelect(); renderProviderList();
  const browseProviders=state.providers.filter(p=>p.enabled!==false&&p.use_browsing!==false);
  if(!browseProviders.some(p=>p.id===state.providerId)){
    const remembered=state.settingsData?.last_browse_provider||readBrowserPreference('providerId');
    els.providerSelect.value=browseProviders.some(p=>p.id===remembered)?remembered:(browseProviders[0]?.id||'');
    if(els.providerSelect.value!==state.providerId)els.providerSelect.onchange();
  }
  els.providerSelect.value=state.providerId; updateProviderState();
  if(previewsWerePaused&&!photoGalleryNeedsProviderPassword()&&state.searchMode){
    renderArticles({reason:'provider-password-restored'});
    renderSearchModeSummary();
  }
  if(!state.providers.length&&els.providerModal.classList.contains('hidden')){ showWelcomeStep('intro'); }
}
function renderProviderSelect(){ const items=state.providers.filter(p=>p.enabled!==false&&p.use_browsing!==false);els.providerSelect.innerHTML=items.length?items.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}${p.role&&p.role!=='primary'?` (${escapeHtml(p.role)})`:''}</option>`).join(''):'<option value="">No browsing provider</option>'; }
function activeDownloadTraffic(){
  return (state.downloadSnapshot?.jobs||[]).some(j=>['downloading','retry_wait','cancelling'].includes(String(j.status||'')));
}
function previewStartingConcurrency(connections){return connections<=2?1:connections<=5?2:connections<=10?5:connections<=20?9:Math.min(48,Math.round(connections*.6))}
function previewDownloadConcurrency(connections){const reserve=connections<=2?1:Math.max(1,Math.min(4,Math.ceil(connections*.04)));return Math.max(1,reserve-(reserve>1?1:0))}
function previewIdleCeiling(connections,floor){const reserve=connections<=4?1:Math.max(2,Math.ceil(connections*.12));return Math.max(floor,Math.min(80,Math.max(1,connections-reserve)))}
function applyPreviewConcurrency(connections,value,mode){
  state.thumbConcurrency=Math.max(1,Math.min(80,Math.round(value||1)));
  state.videoThumbConcurrency=Math.max(1,Math.min(6,connections>=48?6:connections>=24?3:connections>=12?2:1,state.thumbConcurrency));
  state.setCoverConcurrency=state.groupRelatedMedia&&!state.activeMediaSetKey?Math.max(1,Math.min(3,state.thumbConcurrency)):Math.min(6,state.thumbConcurrency);
  state.previewConcurrencyMode=mode;
}
function resetPreviewRamp(connections,downloadsBusy){
  const floor=Math.max(1,Math.min(80,previewStartingConcurrency(connections))),ceiling=previewIdleCeiling(connections,floor),step=Math.max(1,Math.min(8,Math.ceil(connections*.10))),mode=downloadsBusy?'download-reserve':'browse-adaptive';
  const current=downloadsBusy?previewDownloadConcurrency(connections):floor;
  state.previewRamp={providerId:state.providerId,connections,floor,ceiling,step,current,mode,windowStarted:performance.now(),completed:0,failed:0,lastRate:0,cooldownUntil:0};
  applyPreviewConcurrency(connections,current,mode);
}
function recordPreviewSample(elapsedMs,ok){
  const r=state.previewRamp;if(!r||r.mode!=='browse-adaptive'||activeDownloadTraffic())return;
  const now=performance.now(),priorSamples=r.completed+r.failed;if(!priorSamples)r.windowStarted=Math.max(r.windowStarted,now-Math.max(0,Number(elapsedMs)||0));
  if(ok)r.completed++;else r.failed++;
  const sampleCount=r.completed+r.failed,elapsed=Math.max(.25,(now-r.windowStarted)/1000);
  if(elapsed<1.6||sampleCount<6)return;
  const rate=r.completed/elapsed,failureRate=r.failed/Math.max(1,sampleCount),backlog=state.thumbQueue.length+state.thumbActive;let next=r.current;
  if(failureRate>=.18){next=Math.max(r.floor,r.current-r.step);r.cooldownUntil=now+5000}
  else if(now>=r.cooldownUntil&&backlog>Math.max(r.current+2,Math.ceil(r.current*1.15))&&r.current<r.ceiling){
    if(!r.lastRate||rate>=r.lastRate*.88)next=Math.min(r.ceiling,r.current+r.step);
    else if(rate<r.lastRate*.70&&r.current>r.floor){next=Math.max(r.floor,r.current-r.step);r.cooldownUntil=now+3500}
  }else if(r.lastRate&&rate<r.lastRate*.55&&r.current>r.floor&&backlog>r.floor){next=Math.max(r.floor,r.current-r.step);r.cooldownUntil=now+3500}
  r.lastRate=rate;r.windowStarted=now;r.completed=0;r.failed=0;
  if(next!==r.current){r.current=next;applyPreviewConcurrency(r.connections,next,'browse-adaptive');pumpThumbQueue()}
}
function recalculatePreviewConcurrency(){
  const p=state.providers.find(p=>p.id===state.providerId);if(!p)return;
  const connections=Math.max(1,Number(p.connections||20)),downloadsBusy=activeDownloadTraffic(),mode=downloadsBusy?'download-reserve':'browse-adaptive',r=state.previewRamp;
  if(!r||r.providerId!==state.providerId||r.connections!==connections||r.mode!==mode)resetPreviewRamp(connections,downloadsBusy);
  else if(downloadsBusy){r.current=previewDownloadConcurrency(connections);applyPreviewConcurrency(connections,r.current,mode)}
  else applyPreviewConcurrency(connections,r.current,mode);
  pumpThumbQueue();
}
function updateProviderState(){
  const p=state.providers.find(p=>p.id===state.providerId);
  els.groupHint.textContent=p?'Search or refresh to load newsgroups.':(state.providers.length?'Enable “Browsing & headers” on a provider to browse newsgroups.':'Add a provider to start browsing.');
  renderProviderConnectionStatus();
  if(p){try{localStorage.setItem('providerId',p.id)}catch(_error){}recalculatePreviewConcurrency()}
}
const providerConnectionStatus=new Map();
function effectivePreviewProvider(originId=state.providerId){
  const selected=state.providers.find(provider=>provider.id===originId);
  if(!selected)return null;
  if(selected.enabled!==false&&selected.use_previews!==false)return selected;
  const roleOrder={primary:0,backup:1,recovery:2};
  const candidates=state.providers
    .filter(p=>p.id!==originId&&p.enabled!==false&&p.use_previews!==false)
    .sort((a,b)=>(roleOrder[a.role||'primary']??99)-(roleOrder[b.role||'primary']??99)||(Number(a.priority||10)-Number(b.priority||10)));
  return candidates[0]||null;
}
function recordProviderHealth(providerId,ok,error=null){
  if(!providerId)return;
  if(ok){
    providerConnectionStatus.set(providerId,{kind:'connected',at:Date.now()});
    if(state.providerId===providerId)renderProviderConnectionStatus();
    return;
  }
  const code=String(error?.code||'');
  if(code==='browse-cancelled'||code==='browse_cancelled'||code==='article_missing'||code==='group_unavailable')return;
  const credentials=code==='authentication';
  providerConnectionStatus.set(providerId,{kind:'error',text:credentials?'Sign in again':(error?.message||'Connection issue')});
  if(state.providerId===providerId||effectivePreviewProvider()?.id===providerId)renderProviderConnectionStatus();
}
function renderProviderConnectionStatus(){
  const selected=state.providers.find(provider=>provider.id===state.providerId);
  const previewProvider=effectivePreviewProvider();
  const distinctPreview=previewProvider&&selected&&previewProvider.id!==selected.id?previewProvider:null;
  const record=selected&&providerConnectionStatus.get(selected.id);
  const connected=record?.kind==='connected'&&Date.now()-record.at<60000;
  const stale=record?.kind==='connected'&&!connected;
  els.providerDot.classList.toggle('online',connected);
  const button=$('reconnectProviderBtn'),previewBtn=$('reconnectPreviewProviderBtn'),status=$('providerConnectionStatus');
  if(button){button.disabled=!selected||record?.kind==='waiting';button.textContent=record?.kind==='waiting'?'Reconnecting…':'Reconnect';button.title=`${button.textContent} to ${selected?.name||'provider'}`;button.classList.toggle('hidden',!selected);button.classList.toggle('is-busy',record?.kind==='waiting')}
  if(previewBtn){
    const previewRecord=distinctPreview&&providerConnectionStatus.get(distinctPreview.id);
    previewBtn.classList.toggle('hidden',!distinctPreview);
    if(distinctPreview){
      const label=distinctPreview.name||distinctPreview.host||'Preview';
      previewBtn.disabled=previewRecord?.kind==='waiting';
      previewBtn.textContent=previewRecord?.kind==='waiting'?`Reconnecting ${label}…`:`Previews: ${label}`;
      previewBtn.title=`Reconnect effective preview provider (${label})`;
    }
  }
  if(status){
    const previewErr=distinctPreview&&providerConnectionStatus.get(distinctPreview.id)?.kind==='error'?providerConnectionStatus.get(distinctPreview.id).text:'';
    status.className=connected?'connected':(record?.kind==='error'||previewErr)?'error':stale?'stale':'';
    status.textContent=record?.kind==='error'?(record.text||'Connection error'):previewErr?`Previews: ${previewErr}`:connected?'Connected':stale?'Previously connected':(distinctPreview?`Previews: ${distinctPreview.name||distinctPreview.host}`:record?.text||'');
    status.title=status.textContent;
  }
}
async function reconnectProvider(targetId=state.providerId,{purpose='browsing'}={}){
  const provider=targetId,group=state.selectedGroup,tab=state.activeBrowserTabId;
  if(!provider||providerConnectionStatus.get(provider)?.kind==='waiting')return;
  providerConnectionStatus.set(provider,{kind:'waiting',text:''});renderProviderConnectionStatus();
  const isBrowsingTarget=provider===state.providerId&&purpose!=='previews';
  if(isBrowsingTarget&&group)stopBrowse({render:false});
  try{
    await api('/api/providers/reconnect',{provider_id:provider,group,purpose},{timeoutMs:12000});
    providerConnectionStatus.set(provider,{kind:'connected',at:Date.now()});
    const effectivePreview=effectivePreviewProvider();
    if(isBrowsingTarget&&effectivePreview&&effectivePreview.id===provider)providerConnectionStatus.set(effectivePreview.id,{kind:'connected',at:Date.now()});
    setTimeout(()=>{if(state.providerId===provider||effectivePreviewProvider()?.id===provider)renderProviderConnectionStatus()},60000);
    if(isBrowsingTarget&&state.providerId===provider&&state.selectedGroup===group&&state.activeBrowserTabId===tab&&group&&!state.searchMode){
      await loadArticles({refresh:true,retainResults:true});
    }else if((purpose==='previews'||effectivePreview?.id===provider)&&state.selectedGroup){
      scheduleThumbnailDemandScan();
    }
  }catch(error){
    const credentials=error.code==='authentication';
    providerConnectionStatus.set(provider,{kind:'error',text:credentials?'Sign in again':error.message});
    if(state.providerId===provider||effectivePreviewProvider()?.id===provider){
      toast(error.message,'error');
      if(credentials){state.verifyProviderCredentialsOnSave=provider;openProviderModal();editProvider(provider);$('providerPassword')?.focus()}
    }
  }finally{renderProviderConnectionStatus()}
}
function reconnectBrowsingProvider(){return reconnectProvider(state.providerId,{purpose:'browsing'})}
$('reconnectProviderBtn')?.addEventListener('click',reconnectBrowsingProvider);
$('reconnectPreviewProviderBtn')?.addEventListener('click',()=>{
  const previewProvider=effectivePreviewProvider();
  if(previewProvider)void reconnectProvider(previewProvider.id,{purpose:'previews'});
});
function renderProviderList(){
  els.providerList.innerHTML=state.providers.map(p=>`<button class="provider-list-item ${p.id===$('providerId').value?'active':''}" data-provider-id="${p.id}"><b>${escapeHtml(p.name)} <em class="provider-role ${escapeHtml(p.role||'primary')}">${escapeHtml((p.role||'primary').toUpperCase())}</em></b><span>P${Number(p.priority||10)} • ${escapeHtml(p.host)}:${p.port} • ${p.ssl?'SSL':'Plain'} • ${p.use_recovery!==false?'Recovery on':'Recovery off'}</span></button>`).join('');
  els.providerList.querySelectorAll('[data-provider-id]').forEach(b=>b.onclick=()=>editProvider(b.dataset.providerId));
}
function openProviderModal(){ openAppDialog(els.providerModal); loadProviders().catch(e=>toast(`Could not refresh providers: ${e.message}`,'error')); }
let providerTestGeneration=0;
function invalidateProviderTest(){
  providerTestGeneration++;
  els.providerTestResult.className='test-result';
  els.providerTestResult.textContent='';
  for(const input of els.providerForm.querySelectorAll('[aria-invalid]')){
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}
function closeProviderModal(){ invalidateProviderTest(); state.verifyProviderCredentialsOnSave=''; closeAppDialog(els.providerModal); }
function newProvider(){
  invalidateProviderTest();
  $('providerId').value='';$('providerName').value='';$('providerHost').value='';$('providerPort').value='563';$('providerSsl').checked=true;$('providerUsername').value='';$('providerPassword').value='';$('providerConnections').value='20';$('providerPipelineDepth').value='0';$('providerRole').value='primary';$('providerPriority').value='10';$('providerUseBrowsing').checked=true;$('providerUsePreviews').checked=true;$('providerUseDownloads').checked=true;$('providerUseRecovery').checked=true;$('deleteProviderBtn').classList.add('hidden');els.providerTestResult.textContent='';renderProviderList();
}
function newEasynewsRecoveryProvider(){
  const existing=state.providers.find(provider=>String(provider.host).toLowerCase()==='news.easynews.com');
  if(existing){editProvider(existing.id);$('providerUsername')?.focus();return}
  newProvider();
  $('providerName').value='Easynews';$('providerHost').value='news.easynews.com';
  $('providerRole').value='recovery';$('providerConnections').value='2';
  $('providerUseBrowsing').checked=false;$('providerUsePreviews').checked=false;
  $('providerUseDownloads').checked=false;$('providerUseRecovery').checked=true;
  $('providerUsername').focus();
}
$('easynewsProviderBtn')?.addEventListener('click',newEasynewsRecoveryProvider);
function editProvider(id){invalidateProviderTest(); const p=state.providers.find(x=>x.id===id);if(!p)return;$('providerId').value=p.id;$('providerName').value=p.name;$('providerHost').value=p.host;$('providerPort').value=p.port;$('providerSsl').checked=p.ssl;$('providerUsername').value=p.username;$('providerPassword').value='';$('providerConnections').value=p.connections;$('providerPipelineDepth').value=String(p.pipeline_depth||0);$('providerRole').value=p.role||'primary';$('providerPriority').value=String(p.priority||10);$('providerUseBrowsing').checked=p.use_browsing!==false;$('providerUsePreviews').checked=p.use_previews!==false;$('providerUseDownloads').checked=p.use_downloads!==false;$('providerUseRecovery').checked=p.use_recovery!==false;$('deleteProviderBtn').classList.remove('hidden');els.providerTestResult.textContent='';renderProviderList(); }
function providerFormData(){ return {id:$('providerId').value||undefined,name:$('providerName').value,host:$('providerHost').value,port:Number($('providerPort').value),ssl:$('providerSsl').checked,username:$('providerUsername').value,password:$('providerPassword').value||undefined,connections:Number($('providerConnections').value||20),pipeline_depth:Number($('providerPipelineDepth').value||0),role:$('providerRole').value,priority:Number($('providerPriority').value||10),use_browsing:$('providerUseBrowsing').checked,use_previews:$('providerUsePreviews').checked,use_downloads:$('providerUseDownloads').checked,use_recovery:$('providerUseRecovery').checked}; }

function browseEditKey(a){
  return JSON.stringify([state.providerId,articleGroup(a),articleKey(a)]);
}
let browseEditWrites=Promise.resolve();
function refreshBrowseEdits(changes){
  const revision=groupSettingsRevision;
  browseEditWrites=browseEditWrites.then(async()=>{
    let saved=0;
    try{
      for(let i=0;i<changes.length;i+=500){
        const batch=changes.slice(i,i+500);
        const result=await api('/api/settings/save',{...(revision?{settings_revision:revision}:{}),browse_edit_patch:batch});
        const stored=new Map(result.browse_edits||[]);
        if(!batch.every(([key,value])=>stored.get(key)===value))throw Error('The running backend did not confirm the changes. Reopen NewzDeck and retry.');
        for(const [key,value] of batch)browseEdits.set(key,value);
        saved+=batch.length;
      }
    }catch(error){
      toast(`Saved ${saved} of ${changes.length} Browse changes. ${error.message}`,'error');
    }
    if(!saved)return;
    for(const [id,a] of state.selectedItems){
      if(browseEdits.get(browseEditKey(a))==='')state.selectedItems.delete(id);
    }
    const focused=state.articles.find(a=>articleKey(a)===state.selectedArticleKey);
    if(focused&&browseEdits.get(browseEditKey(focused))===''){state.selectedArticleKey='';resetPreview()}
    state.articleProjection=null;
    loadedMediaSetEvidence=null;
    resetMediaSetIndex();
    state.activeMediaSetKey='';
    renderArticles();
    saveUiSettings();
  });
  return browseEditWrites;
}
function browseTargets(a){
  const key=articleKey(a);
  return state.selectedItems.has(key)?[a,...[...state.selectedItems.values()].filter(item=>articleKey(item)!==key)]:[a];
}
async function deleteBrowsePosts(posts){
  if(!posts.length||!await confirmAction({title:`Remove ${posts.length} post${posts.length===1?'':'s'} from Browse?`,message:'This only hides them on this device. Downloaded files are kept.',confirmLabel:'Remove',cancelLabel:'Keep',danger:true}))return;
  const changes=posts.map(a=>[browseEditKey(a),'']);
  refreshBrowseEdits(changes);
}
function postTooltip(a){
  const meta=a.media_meta||a.media||{},unknown='Unknown';
  return [['Filename',a.media?.filename||a.raw_yenc_name],['Subject',a.subject],['Posting date',a.date],
    ['Poster',a.from],['Group',articleGroup(a)],['Size',a.bytes!=null?formatBytes(a.bytes):null],
    ['Resolution',meta.width&&meta.height?`${meta.width} × ${meta.height}`:null]]
    .map(([label,value])=>`${label}: ${value||unknown}`).join('\n');
}
function photoPattern(a,field){
  const raw=field==='subject'?a.subject:(a.media?.filename||'').replace(/\.[^.]+$/,'');
  const detected=field==='subject'?mediaSetSubjectSequence(raw)?.base:mediaSetSequenceBase({media:a.media})?.base;
  return String(detected||String(raw||'').split(/\byEnc\b/i)[0].replace(/[\s._#-]*\d+\s*$/,'')).trim();
}
function openPhotoGrouping(anchor,selection){
  const openedIn=seenKey(state.selectedGroup);
  const dialog=$('photoGroupDialog'),scope=$('photoGroupScope'),field=$('photoGroupField'),prefix=$('photoGroupPrefix');
  const sender=$('photoGroupSender'),gap=$('photoGroupGap'),apply=$('photoGroupApply');
  const photos=state.articles.filter(a=>a.media?.kind==='image'&&articleGroup(a)===articleGroup(anchor)&&
    (!browseEdits.size||browseEdits.get(browseEditKey(a))!=='')&&!isPosterBlocked(a));
  const patterns=new Map(photos.map(a=>[a,{filename:photoPattern(a,'filename'),subject:photoPattern(a,'subject')}]));
  const selectedIds=new Set(selection.map(articleKey));
  const selected=photos.filter(a=>selectedIds.has(articleKey(a)));
  function suggestedFieldScore(key){
    const pattern=mediaSetNormalizeBase(photoPattern(anchor,key));
    return pattern?photos.filter(a=>mediaSetNormalizeBase(patterns.get(a)[key])===pattern).length:0;
  }
  const filenameScore=suggestedFieldScore('filename'),subjectScore=suggestedFieldScore('subject');
  field.value=subjectScore>=2&&(filenameScore<2||subjectScore<filenameScore)?'subject':'filename';
  prefix.value=photoPattern(anchor,field.value);
  scope.value=selected.length>1?'selected':'matches';
  sender.checked=!!anchor.from&&scope.value!=='selected';
  const pattern=mediaSetNormalizeBase(prefix.value);
  const times=photos.filter(a=>mediaSetNormalizeBase(patterns.get(a)[field.value])===pattern&&
    mediaSetPosterKey(a.from)===mediaSetPosterKey(anchor.from)).map(a=>Date.parse(a.date)).filter(Number.isFinite).sort((a,b)=>a-b);
  const gaps=times.slice(1).map((t,i)=>t-times[i]).filter(n=>n>0).sort((a,b)=>a-b);
  const typical=gaps[Math.floor((gaps.length-1)/2)];
  gap.value=scope.value==='matches'&&gaps.length>=2&&gaps.at(-1)>typical*4?String(Math.max(1,Math.ceil(typical*3/60000))):'';
  function preview(){
    const explicit=scope.value==='selected',all=scope.value==='all',needle=mediaSetNormalizeBase(prefix.value);
    prefix.disabled=all;
    const buckets=new Map();
    for(const a of explicit?selected:photos){
      const raw=field.value==='subject'?a.subject:a.media?.filename;
      if(!explicit&&!all&&(!needle||!mediaSetNormalizeBase(raw).startsWith(needle)&&mediaSetNormalizeBase(patterns.get(a)[field.value])!==needle))continue;
      const name=all?patterns.get(a)[field.value]:prefix.value.trim()||'Selected photos';
      if(!name)continue;
      const key=JSON.stringify([mediaSetNormalizeBase(name),sender.checked?mediaSetPosterKey(a.from):'']);
      if(!buckets.has(key))buckets.set(key,{name,items:[]});
      buckets.get(key).items.push(a);
    }
    const groups=[],limit=Number(gap.value)*60000;
    for(const {name,items} of buckets.values()){
      let batch=[],last;
      const finish=()=>{if(batch.length>1)groups.push({name,items:batch});batch=[]};
      if(limit)items.sort((a,b)=>(Date.parse(a.date)||0)-(Date.parse(b.date)||0));
      for(const item of items){
        const ts=Date.parse(item.date);
        if(limit&&(!Number.isFinite(ts)||ts-last>limit)){finish();if(!Number.isFinite(ts))continue}
        batch.push(item);last=ts;
      }
      finish();
    }
    $('photoGroupCount').textContent=`${groups.reduce((sum,g)=>sum+g.items.length,0)} photos in ${groups.length} groups`;
    apply.disabled=!groups.length||!gap.validity.valid;
    return groups;
  }
  field.onchange=()=>{prefix.value=photoPattern(anchor,field.value);preview()};
  const form=$('photoGroupForm');
  form.oninput=preview;
  form.onsubmit=e=>{
    e.preventDefault();
    if(seenKey(state.selectedGroup)!==openedIn){dialog.close();toast('The active newsgroup changed. Reopen Group photos.');return}
    const changes=[];
    for(const group of preview()){
      const id=JSON.stringify(['photos',crypto.randomUUID(),group.name]);
      for(const a of group.items)changes.push([browseEditKey(a),id]);
    }
    state.groupRelatedMedia=true;
    if(isAllPostsMode())els.contentFilter.value='images';
    dialog.close();refreshBrowseEdits(changes);
  };
  $('photoGroupCancel').onclick=()=>dialog.close();
  preview();dialog.showModal();
}
function browseMenuItems(posts){
  const first=posts.find(a=>a.media?.kind==='image');
  return [...(first?[{label:'Group photos…',icon:'images',action:()=>openPhotoGrouping(first,posts)}]:[]),
    {label:posts.length>1?`Delete ${posts.length} posts from Browse…`:'Delete from Browse…',icon:'trash',danger:true,action:()=>deleteBrowsePosts(posts)}];
}
// Right-click menu for one post: open, mark, find, copy, then remove.
function articleMenuItems(a,open){
  const seen=isArticleSeen(a),edits=browseMenuItems(browseTargets(a));
  return [open,{label:'Add to download queue',icon:'download',disabled:!isSelectableMedia(a),action:()=>downloadItems([a])},
    {label:'Select item',icon:'check-square',action:()=>{state.selectedArticleKey=articleKey(a);updateActiveArticleDomInPlace()}},
    {label:seen?'Mark post unseen':'Mark post seen',icon:seen?'eye-off':'eye',action:()=>setArticlesSeen([a],!seen,{toastResult:true})},
    {separator:true},
    {label:'Filter to this poster',icon:'filter',action:()=>{state.articleSearchTerm=`from:${a.from}`;els.articleSearch.value=state.articleSearchTerm;renderArticles()}},
    ...edits.filter(item=>!item.danger),
    {separator:true},
    {label:'Copy filename',icon:'copy',action:()=>copyText(a.media?.filename||a.subject)},
    {label:'Copy subject',icon:'copy',action:()=>copyText(a.subject||'')},
    {label:'Copy Message-ID',icon:'copy',action:()=>copyText(a.message_id||'')},
    {separator:true},
    {label:isPosterBlocked(a)?'Unblock sender':'Block sender',icon:'block',action:()=>mutePoster(a.from)},
    ...edits.filter(item=>item.danger)];
}
function normalizedPoster(v){return mediaSetPosterKey(v)}
function isPosterBlocked(a){return state.blockedPosters.size>0&&state.blockedPosters.has(normalizedPoster(a?.from))}
function updateMutedPostersButton(){if(!els.mutedPostersBtn)return;const n=state.blockedPosters.size;els.mutedPostersBtn.textContent=`Muted ${n}`;els.mutedPostersBtn.classList.toggle('active',state.showBlockedPosters);els.mutedPostersBtn.disabled=n===0;els.mutedPostersBtn.title=n?`${n} muted poster${n===1?'':'s'} • ${state.showBlockedPosters?'currently visible':'currently hidden'} • click to ${state.showBlockedPosters?'hide':'show'}`:'No muted posters';}
function mutePoster(poster,force=null){const raw=String(poster||'').trim();if(!raw)return;const key=normalizedPoster(raw),add=force==null?!state.blockedPosters.has(key):!!force;if(add){state.blockedPosters.add(key);state.showBlockedPosters=false;for(const [id,a] of state.selectedItems)if(isPosterBlocked(a))state.selectedItems.delete(id);if(isPosterBlocked(state.articles.find(a=>articleKey(a)===state.selectedArticleKey))){state.selectedArticleKey='';resetPreview()}}else state.blockedPosters.delete(key);state.articleProjection=null;resetMediaSetIndex();updateMutedPostersButton();saveUiSettings();renderArticles();toast(add?`Muted poster: ${raw}`:`Unmuted poster: ${raw}`,'success')}
function seenKey(group,provider=state.providerId){return `${provider||''}::${group||''}`}
function readStateFor(group=state.selectedGroup,provider=state.providerId){const key=seenKey(group,provider);let rec=state.groupReadStates[key];if(!rec||typeof rec!=='object')rec={seen_through:0,seen_articles:[],unseen_articles:[],acknowledged_high:Number(state.groupSeenHigh[key]||0),updated_ts:Date.now()};rec.seen_through=Math.max(0,Number(rec.seen_through||0));rec.acknowledged_high=Math.max(0,Number(rec.acknowledged_high||state.groupSeenHigh[key]||0));if(!Array.isArray(rec.seen_articles))rec.seen_articles=[];if(!Array.isArray(rec.unseen_articles))rec.unseen_articles=[];state.groupReadStates[key]=rec;return rec}
function beginGroupVisit(group){const key=seenKey(group);const rec=readStateFor(group);state.groupVisitBaseline[key]=Number(rec.acknowledged_high||0);state.currentReadStateKey=key;state.currentSeenArticles=new Set(rec.seen_articles.map(Number).filter(Number.isFinite));state.currentUnseenArticles=new Set(rec.unseen_articles.map(Number).filter(Number.isFinite));state.articleStatusFilter='all';if(els.articleStatusFilter)els.articleStatusFilter.value='all'}
function endGroupVisit(group,provider=state.providerId){const key=seenKey(group,provider);delete state.groupVisitBaseline[key];if(state.currentReadStateKey===key){state.currentReadStateKey='';state.currentSeenArticles=new Set();state.currentUnseenArticles=new Set()}}
function trackedStatusFor(group,provider=state.providerId){return state.trackedGroupStatus[seenKey(group,provider)]||null}
function groupNewCount(g){const name=g?.name;if(!name)return 0;const high=Number(g?.high||trackedStatusFor(name)?.high||0),key=seenKey(name),existing=state.groupReadStates[key];const acknowledged=Number(existing?.acknowledged_high??state.groupSeenHigh[key]??0);return high>acknowledged&&acknowledged>0?Math.max(0,high-acknowledged):0}
function groupUnseenCount(g){const name=g?.name;if(!name)return 0;const key=seenKey(name),rec=state.groupReadStates[key];if(!rec)return 0;const status=trackedStatusFor(name)||g||{};const low=Math.max(0,Number(status.low||0)),high=Math.max(0,Number(status.high||0)),total=Math.max(0,Number(status.articles||0));if(!low||!high||!total)return name===state.selectedGroup&&state.articles.length?state.articles.filter(a=>!isArticleSeen(a)).length:0;const through=Math.max(0,Number(rec.seen_through||0));let seen=Math.max(0,Math.min(total,Math.min(high,through)-low+1));const explicit=(Array.isArray(rec.seen_articles)?rec.seen_articles:[]).map(Number).filter(n=>n>Math.max(through,low-1)&&n<=high).length;const exceptions=(Array.isArray(rec.unseen_articles)?rec.unseen_articles:[]).map(Number).filter(n=>n>=low&&n<=Math.min(high,through)).length;seen=Math.max(0,Math.min(total,seen+explicit-exceptions));return Math.max(0,total-seen)}
function groupCurrentHigh(group=state.selectedGroup){const g=state.groups.find(x=>x.name===group)||trackedStatusFor(group);return Math.max(0,Number(g?.high||state.articlePaging?.high||0))}
function markGroupSeen(group){const high=groupCurrentHigh(group);if(high>0){const rec=readStateFor(group);rec.acknowledged_high=Math.max(high,Number(rec.acknowledged_high||0));rec.updated_ts=Date.now();state.groupSeenHigh[seenKey(group)]=rec.acknowledged_high;saveUiSettings();renderGroups()}}
function articleNumber(a){return Math.max(0,Number(a?.article||0))}
function isArticleSeen(a){const n=articleNumber(a),rec=readStateFor();if(!n)return false;if(state.currentUnseenArticles.has(n))return false;return n<=Number(rec.seen_through||0)||state.currentSeenArticles.has(n)}
function isArticleNew(a){const n=articleNumber(a),baseline=Number(state.groupVisitBaseline[seenKey(state.selectedGroup)]||0);return !!(n&&baseline>0&&n>baseline)}
function articleStatusClass(a){return `${isArticleSeen(a)?'seen':'unseen'}${isArticleNew(a)?' is-new':''}`}
function articleStatusBadge(a){return isArticleNew(a)?'<span class="article-status-badge new">NEW</span>':(!isArticleSeen(a)?'<span class="article-status-badge unseen" role="img" aria-label="Unseen" title="Unseen"></span>':'')}
function updateArticleStatusDomInPlace(a){const index=loadedArticlePosition(articleKey(a));if(index<0)return;els.articlesList.querySelectorAll(`[data-index="${index}"]`).forEach(node=>{node.classList.toggle('seen',isArticleSeen(a));node.classList.toggle('unseen',!isArticleSeen(a));node.classList.toggle('is-new',isArticleNew(a));node.querySelectorAll('.article-status-badge').forEach(x=>x.remove());const stage=node.querySelector('.thumb-stage');if(stage){stage.insertAdjacentHTML('beforeend',articleStatusBadge(a))}else{const top=node.querySelector('.article-top');if(top)top.insertAdjacentHTML('beforeend',articleStatusBadge(a))}})}
function syncCurrentReadState(){const rec=readStateFor();rec.seen_articles=[...state.currentSeenArticles].filter(n=>n>Number(rec.seen_through||0)).sort((a,b)=>a-b).slice(-1500);rec.unseen_articles=[...state.currentUnseenArticles].filter(n=>n<=Number(rec.seen_through||0)).sort((a,b)=>a-b).slice(-750);rec.updated_ts=Date.now()}
function setArticlesSeen(items,seen=true,{toastResult=false}={}){if(!state.selectedGroup)return;const rec=readStateFor(),changedItems=[];for(const a of items||[]){const n=articleNumber(a);if(!n)continue;const before=isArticleSeen(a);if(seen){state.currentUnseenArticles.delete(n);if(n>Number(rec.seen_through||0))state.currentSeenArticles.add(n)}else{state.currentSeenArticles.delete(n);if(n<=Number(rec.seen_through||0))state.currentUnseenArticles.add(n)}if(before!==seen)changedItems.push(a)}if(!changedItems.length)return;articleSummaryStats=null;syncCurrentReadState();saveUiSettings();const status=state.articleStatusFilter||'all';if(status==='seen'||status==='unseen')renderArticles({preserveScroll:true});else{for(const a of changedItems)updateArticleStatusDomInPlace(a);updateNewContentBoundaryDom();renderArticleSummary();updateSelectionBar()}renderGroups();if(toastResult)toast(`${changedItems.length} post${changedItems.length===1?'':'s'} marked ${seen?'seen':'unseen'}.`,'success')}
function markArticleSeen(a){setArticlesSeen([a],true)}
function markArticleUnseen(a){setArticlesSeen([a],false,{toastResult:true})}
function markSelectedSeen(seen=true){const items=[...state.selectedItems.values()];if(!items.length){toast('Select one or more posts first.','error');return}setArticlesSeen(items,seen,{toastResult:true})}
function markAllCurrentGroupSeen(){if(!state.selectedGroup)return;const high=groupCurrentHigh();if(!high){toast('Load the newsgroup first.','error');return}articleSummaryStats=null;const rec=readStateFor();rec.seen_through=Math.max(Number(rec.seen_through||0),high);rec.seen_articles=[];rec.unseen_articles=[];rec.acknowledged_high=Math.max(Number(rec.acknowledged_high||0),high);rec.updated_ts=Date.now();state.currentSeenArticles=new Set();state.currentUnseenArticles=new Set();state.groupSeenHigh[seenKey(state.selectedGroup)]=rec.acknowledged_high;saveUiSettings();renderArticles({preserveScroll:true});renderGroups();toast('All current posts marked as seen.','success')}
function jumpToFirstUnseen(){if(!state.selectedGroup||!state.articles.length){toast('Load a newsgroup first.','error');return}const matches=filteredArticles({ignoreStatus:true});const target=matches.find(({a})=>!isArticleSeen(a));if(!target){toast('No unseen posts are loaded for the current filters.','success');return}if(state.articleStatusFilter==='seen'){state.articleStatusFilter='all';if(els.articleStatusFilter)els.articleStatusFilter.value='all';renderArticles({preserveScroll:true})}requestAnimationFrame(()=>{const node=galleryWindow?.positions.has(articleKey(target.a))||listRowNode(target.index);if(!node){state.articleStatusFilter='unseen';if(els.articleStatusFilter)els.articleStatusFilter.value='unseen';renderArticles({preserveScroll:true});requestAnimationFrame(()=>scrollUnseenNode(target.index));return}scrollUnseenNode(target.index)});captureCurrentGroupState()}
function scrollBehavior(preferred='smooth'){return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'auto':preferred}
function scrollUnseenNode(index){const key=articleKey(state.articles[index]);const mounted=setMediaWindowPosition(galleryWindow,key,null,true);const node=listRowNode(index);if(!node)return;if(!mounted)node.scrollIntoView({block:'center',behavior:listBlocks?'auto':scrollBehavior()});node.classList.add('jump-highlight');setTimeout(()=>node.classList.remove('jump-highlight'),1400)}
function mergeTrackedGroupStatus(groups=[],provider=state.providerId,generation=trackedGroupGeneration){
  if(provider!==state.providerId||generation!==trackedGroupGeneration)return;
  for(const g of groups){if(!g?.name)continue;state.trackedGroupStatus[seenKey(g.name,provider)]=g;const existing=state.groups.find(x=>x.name===g.name);if(existing)Object.assign(existing,g)}renderGroups()}
// Background watch: the server reads the first page of a few favorites ahead, keyed as selectGroup will ask for it.
function favoriteWatchSince(name){const key=seenKey(name);return Math.max(0,Number(state.groupReadStates[key]?.acknowledged_high||state.groupSeenHigh[key]||0))}
function favoriteWatchLimit(name){const tab=state.browserTabs.find(item=>item.provider_id===state.providerId&&item.group===name),view={...currentGroupPreferences(groupStateKey(name)),...tab?.view};return Number(view.article_limit||view.articleLimit||state.settingsData?.article_limit||300)||300}
let favoritesWatchFollowUp=null,trackedGroupGeneration=0;
async function refreshTrackedGroupStatus({quiet=true,followUp=false}={}){
  const provider=state.providerId,generation=trackedGroupGeneration;
  const current=()=>provider===state.providerId&&generation===trackedGroupGeneration;
  if(!provider||activeDownloadTraffic())return;
  const names=[...new Set([...state.favorites,...currentProviderRecentNames(),state.selectedGroup])].filter(Boolean).slice(0,50);
  if(!names.length)return;
  const watch=state.favorites.size>0&&!(quiet&&document.hidden);
  try{
    const data=watch?await api('/api/groups/watch-favorites',{
      provider_id:provider,active_group:state.selectedGroup||'',
      favorites:names.filter(name=>state.favorites.has(name)).map(name=>({name,since_article:favoriteWatchSince(name),limit:favoriteWatchLimit(name),smart_binaries:true})),
      extra_groups:names.filter(name=>!state.favorites.has(name))
    }):await api('/api/groups/status',{provider_id:provider,groups:names});
    if(!current())return;
    mergeTrackedGroupStatus(data.groups||[],provider,generation);
    if(data.watching&&!followUp){
      clearTimeout(favoritesWatchFollowUp);
      favoritesWatchFollowUp=setTimeout(()=>current()&&refreshTrackedGroupStatus({quiet:true,followUp:true}),20000);
    }
  }catch(e){if(current()&&!quiet)toast(e.message,'error')}
}
// A favorite the watch already read opens from the server's page cache instead of reloading it.
function warmedFavoriteStart(group,start){const warm=trackedStatusFor(group);return !!(warm?.warmed&&start.refresh&&!start.anchor&&start.page===1&&state.browseDirection==='newest'&&Number(warm.warmed_limit)===Number(els.articleLimit?.value||300)&&Number(warm.warmed_since||0)===start.since)}
function startTrackedGroupRefresh(){
  const generation=++trackedGroupGeneration,provider=state.providerId;
  clearTimeout(favoritesWatchFollowUp);favoritesWatchFollowUp=null;
  clearInterval(state.groupStatusRefreshTimer);
  const refresh=()=>{
    if(generation===trackedGroupGeneration&&provider===state.providerId)refreshTrackedGroupStatus({quiet:true});
  };
  state.groupStatusRefreshTimer=setInterval(refresh,180000);
  setTimeout(refresh,3500);
}
function newBrowserTab(group,provider=state.providerId){return{id:`tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,provider_id:provider,group,title:group}}
function ensureBrowserTab(group,{newTab=false,tabId=''}={}){
  if(!group)return null;
  let tab=tabId?state.browserTabs.find(item=>item.id===tabId):null;
  if(!tab&&!newTab)tab=state.browserTabs.find(item=>item.provider_id===state.providerId&&item.group===group);
  if(!tab){
    if(state.browserTabs.length>=BROWSER_TAB_LIMIT){toast('Close a tab before opening another.');return null}
    tab=newBrowserTab(group);state.browserTabs.push(tab);
  }
  state.activeBrowserTabId=tab.id;renderBrowserTabs();saveUiSettings();return tab;
}
let recentlyClosedTabs=[];
function showBrowserTabMenu(x,y,trigger,id=''){
  const index=state.browserTabs.findIndex(tab=>tab.id===id);
  const tabs=state.browserTabs;
  const items=index<0?[]:[
    {label:'Close tab',icon:'close',action:()=>closeBrowserTab(id)},
    {label:'Close other tabs',disabled:tabs.length<2,action:()=>closeBrowserTabs(tabs.filter(tab=>tab.id!==id).map(tab=>tab.id))},
    {label:'Close tabs to the right',disabled:index===tabs.length-1,action:()=>closeBrowserTabs(tabs.slice(index+1).map(tab=>tab.id))},
    {label:'Close all tabs',action:()=>closeBrowserTabs(tabs.map(tab=>tab.id))},
    {separator:true},
  ];
  items.push({label:'Reopen closed tab',icon:'undo',disabled:!recentlyClosedTabs.length,action:()=>restoreClosedBrowserTabs(recentlyClosedTabs.at(-1),{single:true})});
  showContextMenu(x,y,items,trigger);
}
const tabArticleCache=new Map();
const TAB_ARTICLE_CACHE_LIMIT=6, TAB_ARTICLE_CACHE_MAX_ITEMS=4000, TAB_ARTICLE_CACHE_MAX_AGE_MS=5*60*1000;
function pruneTabArticleCache(){
  const liveIds=new Set(state.browserTabs.map(t=>t.id));
  for(const batch of recentlyClosedTabs){for(const entry of batch.entries||[])if(entry?.tab?.id)liveIds.add(entry.tab.id)}
  for(const id of tabArticleCache.keys())if(!liveIds.has(id))tabArticleCache.delete(id);
  while(tabArticleCache.size>TAB_ARTICLE_CACHE_LIMIT){
    const oldest=tabArticleCache.keys().next().value;
    if(!oldest)break;
    tabArticleCache.delete(oldest);
  }
}
function cacheActiveTabArticles(tab){
  if(!tab||state.searchMode||!state.articles.length||state.articles.length>TAB_ARTICLE_CACHE_MAX_ITEMS)return;
  tabArticleCache.delete(tab.id);
  tabArticleCache.set(tab.id,{
    provider_id:tab.provider_id,group:tab.group,
    direction:state.browseDirection,limit:Number(els.articleLimit?.value||300),
    articles:[...state.articles],articlePaging:state.articlePaging?{...state.articlePaging}:null,
    articlePage:state.articlePage,loadedPages:[...state.loadedPages],cachedAt:Date.now(),
    browseAnchorArticle:state.browseAnchorArticle,browseSinceArticle:state.browseSinceArticle,browseSinceCount:state.browseSinceCount,
  });
  pruneTabArticleCache();
}
function updateTabOverflow(){
  const strip=els.browserTabs;
  $('tabOverflow').classList.toggle('hidden',strip.scrollWidth<=strip.parentElement.clientWidth);
}
for(const [id,direction] of [['tabsPrevious',-1],['tabsNext',1]]){
  $(id).onclick=()=>els.browserTabs.scrollBy({left:direction*els.browserTabs.clientWidth*.85,behavior:scrollBehavior()});
}
new ResizeObserver(updateTabOverflow).observe(els.browserTabs.parentElement);
function renderBrowserTabs(){
  if(!els.browserTabs)return;
  const tabs=state.browserTabs.filter(tab=>tab?.group);
  const add='<button id="newTabHint" class="browser-tab-new" type="button" aria-label="New tab" title="Duplicate current group in a new tab"><i class="ui-icon plus" aria-hidden="true"></i></button>';
  const reopen=!tabs.length&&recentlyClosedTabs.length?'<button id="reopenBrowserTab" class="browser-tab-new icon-only" data-icon="undo" title="Reopen closed tab" type="button">Reopen closed tab</button>':'';
  els.browserTabs.innerHTML=tabs.map((tab,idx)=>{
    const active=tab.id===state.activeBrowserTabId||(!tabs.some(t=>t.id===state.activeBrowserTabId)&&idx===0);
    const title=escapeHtml(tab.title||tab.group);
    return `<div class="browser-tab ${tab.id===state.activeBrowserTabId?'active':''}" data-tab-id="${escapeHtml(tab.id)}"><button class="browser-tab-main" type="button" role="tab" tabindex="${active?'0':'-1'}" aria-selected="${tab.id===state.activeBrowserTabId}" aria-haspopup="menu" title="${escapeHtml(tab.group)}"><span class="browser-tab-dot"></span><span>${title}</span></button><button class="browser-tab-close" type="button" aria-label="Close ${title}" title="Close tab"><i class="ui-icon close" aria-hidden="true"></i></button></div>`;
  }).join('')+add+reopen;
  updateTabOverflow();
  const tabTriggers=[...els.browserTabs.querySelectorAll('.browser-tab-main')];
  for(const node of els.browserTabs.querySelectorAll('.browser-tab')){
    const id=node.dataset.tabId, trigger=node.querySelector('.browser-tab-main');
    trigger.onclick=()=>activateBrowserTab(id);
    node.querySelector('.browser-tab-close').onclick=()=>closeBrowserTab(id);
    node.oncontextmenu=event=>{event.preventDefault();showBrowserTabMenu(event.clientX,event.clientY,trigger,id)};
    trigger.onkeydown=event=>{
      if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){
        event.preventDefault();
        const rect=trigger.getBoundingClientRect();showBrowserTabMenu(rect.left,rect.bottom,trigger,id);
        return;
      }
      const pos=tabTriggers.indexOf(trigger);
      if(pos<0||!tabTriggers.length)return;
      let nextPos=-1;
      if(event.key==='ArrowRight')nextPos=(pos+1)%tabTriggers.length;
      else if(event.key==='ArrowLeft')nextPos=(pos-1+tabTriggers.length)%tabTriggers.length;
      else if(event.key==='Home')nextPos=0;
      else if(event.key==='End')nextPos=tabTriggers.length-1;
      if(nextPos>=0){
        event.preventDefault();
        tabTriggers.forEach((b,i)=>{b.tabIndex=i===nextPos?0:-1});
        tabTriggers[nextPos].focus();
        tabTriggers[nextPos].scrollIntoView({block:'nearest',inline:'nearest',behavior:scrollBehavior('instant')});
      }
    };
  }
  const activeMain=els.browserTabs.querySelector('.browser-tab.active .browser-tab-main');
  activeMain?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:scrollBehavior('instant')});
  $('newTabHint')?.addEventListener('click',()=>{if(state.selectedGroup)openGroupInNewTab(state.selectedGroup)});
  const reopenButton=$('reopenBrowserTab');
  if(reopenButton)reopenButton.onclick=()=>restoreClosedBrowserTabs(recentlyClosedTabs.at(-1),{single:true});
}
async function activateBrowserTab(id){
  const tab=state.browserTabs.find(t=>t.id===id);
  if(!tab)return;
  captureBrowserTabView();
  if(tab.provider_id!==state.providerId){
    if(!state.providers.some(p=>p.id===tab.provider_id)){
      const notice=document.createElement('div');notice.className='toast error';notice.setAttribute('role','status');
      notice.append('This tab’s provider is unavailable. ');
      const btn=document.createElement('button');btn.type='button';btn.textContent='Manage providers';
      btn.onclick=()=>{notice.remove();openProviderModal()};
      notice.append(btn);$('toastStack')?.append(notice);
      setTimeout(()=>{if(!notice.contains(document.activeElement))notice.remove()},8000);
      return;
    }
    if(state.selectedGroup)endGroupVisit(state.selectedGroup,state.providerId);
    if(state.groupSearchJob&&['queued','scanning','cancelling'].includes(state.groupSearchJob.status))api('/api/group-search/cancel',{id:state.groupSearchJob.id}).catch(()=>{});
    state.selectedGroup='';
    state.providerId=tab.provider_id;
    els.providerSelect.value=tab.provider_id;
    updateProviderState();
    state.groups=[];state.groupsTotal=0;state.trackedGroupStatus={};
    startTrackedGroupRefresh();
    loadGroups();
  }
  await selectGroup(tab.group,{tabId:id,fromTab:true});
}
async function openGroupInNewTab(group){captureBrowserTabView();const tab=ensureBrowserTab(group,{newTab:true});if(tab)await selectGroup(group,{tabId:tab.id,fromTab:true})}
function focusBrowserTab(){
  const active=[...els.browserTabs.querySelectorAll('.browser-tab')].find(node=>node.dataset.tabId===state.activeBrowserTabId);
  (active?.querySelector('.browser-tab-main')||$('reopenBrowserTab')||$('newTabHint'))?.focus();
}
function closeBrowserTab(id){return closeBrowserTabs([id])}
async function closeBrowserTabs(ids){
  const closing=new Set(ids),active=state.activeBrowserTabId;
  const entries=state.browserTabs.flatMap((tab,index)=>closing.has(tab.id)?[{tab,index}]:[]);
  if(!entries.length)return;
  const activeIndex=state.browserTabs.findIndex(tab=>tab.id===active);
  captureBrowserTabView(active);
  const batch={entries,active,order:new Map(state.browserTabs.map((tab,index)=>[tab.id,index]))};
  recentlyClosedTabs=[...recentlyClosedTabs.slice(-11),batch];
  pruneTabArticleCache();
  const survivors=state.browserTabs.filter(tab=>!closing.has(tab.id));
  const left=state.browserTabs.slice(0,activeIndex).filter(tab=>!closing.has(tab.id)).length;
  const next=closing.has(active)?survivors[Math.min(left,survivors.length-1)]:survivors.find(tab=>tab.id===active);
  state.browserTabs=survivors;
  state.activeBrowserTabId=next?.id||'';
  if(closing.has(active)){
    endGroupVisit(state.selectedGroup,state.providerId);
    stopBrowse({render:false});
    if(state.groupSearchJob)api('/api/group-search/cancel',{id:state.groupSearchJob.id}).catch(()=>{});
    clearInterval(state.groupSearchPollTimer);state.groupSearchPollTimer=null;
    closeMediaViewer();
    state.selectedGroup='';state.articles=[];state.articlePaging=null;state.selectedArticleKey='';
    state.searchMode=false;state.groupSearchJob=null;state.selectedItems.clear();state.activeMediaSetKey='';
    state.articleSearchTerm='';els.articleSearch.value='';
    els.articleTitle.textContent='Articles';els.articleEyebrow.classList?.remove('is-search');els.articleEyebrow.textContent='NO GROUP SELECTED';
    els.entireGroupSearchBtn.disabled=true;renderArticles();resetPreview();
  }
  renderBrowserTabs();saveUiSettings();focusBrowserTab();
  if(entries.length>1)showBrowserTabsUndo(batch);
  if(next&&closing.has(active)){
    await activateBrowserTab(next.id);
    if(state.activeBrowserTabId===next.id)focusBrowserTab();
  }
}
function showBrowserTabsUndo(batch){
  const notice=document.createElement('div');notice.className='toast';notice.setAttribute('role','status');
  notice.append(`Closed ${batch.entries.length} tabs. `);
  const undo=document.createElement('button');undo.type='button';undo.textContent='Undo';
  undo.onclick=()=>{notice.remove();void restoreClosedBrowserTabs(batch)};
  notice.append(undo);$('toastStack').append(notice);
  setTimeout(()=>{if(!notice.contains(document.activeElement))notice.remove()},8000);
}
async function restoreClosedBrowserTabs(batch,{single=false}={}){
  if(!batch||!recentlyClosedTabs.includes(batch))return;
  const capacity=BROWSER_TAB_LIMIT-state.browserTabs.length;
  if(capacity<=0){toast('Close a tab before reopening another.','error');return}
  const entries=single?batch.entries.splice(-1):batch.entries.splice(0,capacity);
  for(const {tab,index} of entries){
    const before=state.browserTabs.findIndex(open=>(batch.order.get(open.id)??-1)>index);
    state.browserTabs.splice(before<0?Math.min(index,state.browserTabs.length):before,0,tab);
  }
  if(!batch.entries.length)recentlyClosedTabs=recentlyClosedTabs.filter(item=>item!==batch);
  const next=single||!state.browserTabs.some(tab=>tab.id===state.activeBrowserTabId)
    ?entries.find(({tab})=>tab.id===batch.active)?.tab||entries[0]?.tab:null;
  renderBrowserTabs();saveUiSettings();
  if(next)await activateBrowserTab(next.id);
  focusBrowserTab();
  if(!single&&batch.entries.length)toast('Some tabs remain closed. Close a tab to reopen more.');
}
function captureBrowserTabView(id=state.activeBrowserTabId,{cache=true}={}){
  const tab=state.browserTabs.find(item=>item.id===id&&item.group===state.selectedGroup&&item.provider_id===state.providerId);
  if(!tab||state.searchMode)return null;
  const anchor=captureBrowseAnchor();
  tab.view={
    ...tab.view,
    content_filter:els.contentFilter.value,
    article_sort:els.articleSort.value,
    article_limit:Number(els.articleLimit?.value||300),
    thumbnail_size:state.thumbnailSize,
    view_mode:state.viewMode,
    continuous_browse:state.continuousMode,
    status_filter:state.articleStatusFilter,
    spam_filter_level:state.spamFilterLevel,
    page: browseWindowStart,
    direction:state.browseDirection,
    anchor,
    scroll_top:els.articlesList.scrollTop,
    // Until a page has loaded there is no position to read, so the saved one stays.
    browse_anchor:state.articlePaging&&!browseForegroundLoading?browseResumeArticle(anchor):Number(tab.view?.browse_anchor||0),
    updated_ts:Date.now(),
  };
  if(cache)cacheActiveTabArticles(tab);
  return tab;
}
// The article number a restart reopens at: the top post on screen, or 0 at the top of the latest page.
function browseResumeArticle(anchor=captureBrowseAnchor()){
  const p=state.articlePaging,oldest=state.browseDirection==='oldest';
  if(!p||!(state.browseAnchorArticle>0||state.articlePage>1||browseWindowStart>1||els.articlesList.scrollTop>120))return 0;
  const art=anchor?.key&&els.articleSort.value===(oldest?'oldest':'newest')?state.articles[loadedArticlePosition(anchor.key)]:null;
  // The server keeps a post by its last part, so a newest-first anchor uses the highest part number.
  const parts=(art?.segments||[]).map(s=>Number(s.article||0)).filter(n=>n>0);
  const top=art?(parts.length?(oldest?Math.min(...parts):Math.max(...parts)):Number(art.article||0)):0;
  return Math.max(0,top||Number((oldest?p.start:p.end)||0));
}
const RESUME_TABS_KEY='newzdeck_resume_tabs';
function readResumeSnapshots(){try{const all=JSON.parse(localStorage.getItem(RESUME_TABS_KEY)||'{}');return all&&typeof all==='object'?all:{}}catch{return {}}}
// A copy that survives an abrupt close, before the settings save lands.
function writeResumeSnapshot(tab){
  if(!tab?.view)return;
  const all=readResumeSnapshots(),live=new Set(state.browserTabs.map(t=>t.id));
  const {page,direction,anchor,scroll_top,browse_anchor,updated_ts}=tab.view;
  all[tab.id]={key:groupStateKey(tab.group,tab.provider_id),view:{page,direction,anchor,scroll_top,browse_anchor,updated_ts}};
  for(const id of Object.keys(all))if(!live.has(id))delete all[id];
  try{localStorage.setItem(RESUME_TABS_KEY,JSON.stringify(all))}catch{}
}
function mergeResumeSnapshot(tab){
  const saved=readResumeSnapshots()[tab?.id];
  if(!saved?.view||saved.key!==groupStateKey(tab.group,tab.provider_id)||Number(saved.view.updated_ts||0)<=Number(tab.view?.updated_ts||0))return;
  tab.view={...tab.view,...saved.view};
}
let browsePositionTimer=null,browsePositionSaved='';
function persistBrowsePosition({save=true}={}){
  clearTimeout(browsePositionTimer);browsePositionTimer=null;
  if(browseForegroundLoading||!state.articlePaging)return null;
  const tab=captureBrowserTabView(state.activeBrowserTabId,{cache:false});
  if(!tab)return null;
  writeResumeSnapshot(tab);
  // Settings are written only when the position really moved, not on every small scroll.
  const v=tab.view,mark=[tab.id,v.browse_anchor,v.page,Math.round(Number(v.scroll_top||0)/600)].join('|');
  if(save&&mark!==browsePositionSaved){browsePositionSaved=mark;saveUiSettings()}
  return tab;
}
function scheduleBrowsePositionSave(){clearTimeout(browsePositionTimer);browsePositionTimer=setTimeout(persistBrowsePosition,1200)}
// How a group opens: at a position saved before a restart, with only the posts new since the last visit, or as before.
function browseStartMode(view,baseline,{fromTab=false,direction='newest'}={}){
  const resume=fromTab&&(view?.direction||'newest')===direction?Math.max(0,Number(view?.browse_anchor||0)||0):0;
  if(resume)return {anchor:resume,since:0,page:1,refresh:false};
  const page=fromTab?Math.max(1,Number(view?.page||1)||1):1;
  const since=page===1&&direction==='newest'&&Number(baseline||0)>0?Number(baseline):0;
  return {anchor:0,since,page,refresh:true};
}
function clearBrowsePositionModes(){state.browseAnchorArticle=0;state.browseSinceArticle=0;state.browseSinceCount=0}
// Latest, Refresh, "Show all posts" and "Jump to latest" all leave the scoped view for the live first page.
function leaveBrowsePositionMode({refresh=false}={}){
  if(state.searchMode||!(state.browseAnchorArticle||state.browseSinceArticle))return false;
  clearBrowsePositionModes();state.articlePaging=null;
  loadArticles({page:1,append:false,refresh,pageJump:true});
  return true;
}
function groupStateKey(group=state.selectedGroup,provider=state.providerId){return `${provider||''}::${group||''}`}
function currentProviderRecentNames(){const prefix=`${state.providerId}::`;return state.recentGroups.filter(x=>String(x).startsWith(prefix)).map(x=>String(x).slice(prefix.length)).filter(Boolean)}
function normalizeBookmarkFolders(raw){const out=[],seen=new Set();for(const item of Array.isArray(raw)?raw:[]){if(!item||typeof item!=='object')continue;const name=String(item.name||'').trim().slice(0,80);if(!name)continue;let id=String(item.id||'').replace(/[^A-Za-z0-9_-]+/g,'-').slice(0,80);if(!id||seen.has(id))id=`folder-${Date.now().toString(36)}-${out.length+1}`;seen.add(id);const groups=[...new Set((Array.isArray(item.groups)?item.groups:[]).map(x=>String(x||'').trim()).filter(Boolean))].slice(0,500);out.push({id,name,groups,collapsed:!!item.collapsed});if(out.length>=50)break}return out}
function bookmarkFolderFor(group){return state.bookmarkFolders.find(f=>(f.groups||[]).includes(group))||null}
function bookmarkUnfiledNames(){const filed=new Set(state.bookmarkFolders.flatMap(f=>f.groups||[]));return [...state.favorites].filter(g=>!filed.has(g)).sort((a,b)=>a.localeCompare(b))}
function updateFavoriteUi(){if(els.favoriteCount)els.favoriteCount.textContent=String(state.favorites.size);const recentCount=currentProviderRecentNames().length;if(els.recentCount)els.recentCount.textContent=String(recentCount);if(els.groupAllBtn)els.groupAllBtn.classList.toggle('active',state.groupMode==='all');if(els.groupFavoritesBtn)els.groupFavoritesBtn.classList.toggle('active',state.groupMode==='favorites');if(els.groupRecentBtn)els.groupRecentBtn.classList.toggle('active',state.groupMode==='recent');if(els.bookmarkTools)els.bookmarkTools.classList.toggle('hidden',state.groupMode!=='favorites');if(els.recentTools)els.recentTools.classList.toggle('hidden',state.groupMode!=='recent');if(els.clearRecentBtn)els.clearRecentBtn.disabled=recentCount===0;}
function toggleFavorite(group,force=null){if(!group)return;const add=force==null?!state.favorites.has(group):!!force;if(add)state.favorites.add(group);else{state.favorites.delete(group);for(const f of state.bookmarkFolders)f.groups=(f.groups||[]).filter(g=>g!==group)}saveUiSettings();updateFavoriteUi();renderGroups();toast(add?`Bookmarked ${group}.`:`Removed bookmark for ${group}.`,'success');}
function favoriteGroupObjects(){const map=new Map(state.groups.map(g=>[g.name,g]));return [...state.favorites].sort((a,b)=>a.localeCompare(b)).map(name=>map.get(name)||{name,articles:0,favorite_only:true});}
function removeRecentGroup(group){if(!group||!state.providerId)return;const token=groupStateKey(group);const before=state.recentGroups.length;state.recentGroups=state.recentGroups.filter(x=>x!==token);if(state.recentGroups.length===before)return;saveUiSettings();renderGroups();toast(`Removed ${group} from Recent.`,'success')}
async function clearCurrentProviderRecentGroups(){if(!state.providerId)return;const names=currentProviderRecentNames();if(!names.length)return;if(!await confirmAction({title:`Clear ${names.length} recent newsgroup${names.length===1?'':'s'}?`,message:'Bookmarks, open tabs, and saved browsing positions stay as they are.',confirmLabel:'Clear Recent',cancelLabel:'Keep Recent',danger:true}))return;const prefix=`${state.providerId}::`;state.recentGroups=state.recentGroups.filter(x=>!String(x).startsWith(prefix));saveUiSettings();renderGroups();toast('Recent newsgroups cleared.','success')}
async function createBookmarkFolder(){const raw=await askUser({title:'New bookmark folder',confirmLabel:'Create folder',input:{label:'Folder name',maxLength:80}});if(raw==null)return;const name=String(raw).trim().slice(0,80);if(!name)return;if(state.bookmarkFolders.some(f=>f.name.toLocaleLowerCase()===name.toLocaleLowerCase())){toast('A bookmark folder with that name already exists.','error');return}state.bookmarkFolders.push({id:`folder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`,name,groups:[],collapsed:false});saveUiSettings();renderGroups();toast(`Created bookmark folder “${name}”.`,'success')}
async function renameBookmarkFolder(id){const f=state.bookmarkFolders.find(x=>x.id===id);if(!f)return;const raw=await askUser({title:'Rename folder',confirmLabel:'Rename folder',input:{label:'Folder name',value:f.name,maxLength:80}});if(raw==null)return;const name=String(raw).trim().slice(0,80);if(!name)return;if(state.bookmarkFolders.some(x=>x.id!==id&&x.name.toLocaleLowerCase()===name.toLocaleLowerCase())){toast('A bookmark folder with that name already exists.','error');return}f.name=name;saveUiSettings();renderGroups()}
async function deleteBookmarkFolder(id){const f=state.bookmarkFolders.find(x=>x.id===id);if(!f)return;const kept=Number((f.groups||[]).length);if(!await confirmAction({title:`Delete the folder “${f.name}”?`,message:kept?`Its ${kept} bookmark${kept===1?' moves':'s move'} to Unfiled.`:'The folder is empty.',confirmLabel:'Delete folder',cancelLabel:'Keep folder',danger:true}))return;state.bookmarkFolders=state.bookmarkFolders.filter(x=>x.id!==id);saveUiSettings();renderGroups();toast(`Deleted “${f.name}”. Bookmarks were moved to Unfiled.`,'success')}
function moveBookmarkToFolder(group,folderId=''){if(!group)return;state.favorites.add(group);for(const f of state.bookmarkFolders)f.groups=(f.groups||[]).filter(g=>g!==group);const target=state.bookmarkFolders.find(f=>f.id===folderId);if(target){target.groups=[...(target.groups||[]),group].filter((x,i,a)=>a.indexOf(x)===i);toast(`Moved ${group} to ${target.name}.`,'success')}else toast(`Moved ${group} to Unfiled.`,'success');saveUiSettings();renderGroups()}
function showBookmarkFolderChooser(x,y,group){const current=bookmarkFolderFor(group);const items=[{label:'Unfiled',checked:!current,action:()=>moveBookmarkToFolder(group,'')}];for(const f of state.bookmarkFolders)items.push({label:f.name,checked:current?.id===f.id,action:()=>moveBookmarkToFolder(group,f.id)});if(!state.bookmarkFolders.length)items.push({separator:true},{label:'Create folder…',icon:'folder-plus',action:async()=>{await createBookmarkFolder();if(state.bookmarkFolders.length)moveBookmarkToFolder(group,state.bookmarkFolders[state.bookmarkFolders.length-1].id)}});showContextMenu(x,y,items)}
function bookmarkGroupObject(name){const g=state.groups.find(x=>x.name===name)||trackedStatusFor(name);return g||{name,articles:0,favorite_only:true}}
function groupRowMarkup(g,{bookmarkTree=false,recentHistory=false}={}){
  const fresh=groupNewCount(g),showUnseen=bookmarkTree||recentHistory,unseen=showUnseen?groupUnseenCount(g):0;
  const span=articleNumberSpan(g),count=g.favorite_only||g.recent_only?'':`<span class="group-count" title="${span.toLocaleString()} positions in the provider’s article-number range. This range can include gaps and separate parts of the same file.">${formatCount(span)}</span>`;
  return `<div class="group-row-wrap ${g.name===state.selectedGroup?'active':''}" data-group="${escapeHtml(g.name)}" ${bookmarkTree?'draggable="true"':''}><button class="group-row ${g.name===state.selectedGroup?'active':''}" data-group="${escapeHtml(g.name)}"><span class="group-name" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</span><span class="group-status-counts">${fresh?`<span class="group-new-count">+${formatCount(fresh)} new</span>`:''}${unseen?`<span class="group-unseen-count">${formatCount(unseen)} unseen</span>`:''}</span>${count}</button><button class="favorite-star ${state.favorites.has(g.name)?'active':''}" type="button" aria-label="${state.favorites.has(g.name)?'Remove bookmark':'Bookmark newsgroup'}" aria-pressed="${state.favorites.has(g.name)}" title="${state.favorites.has(g.name)?'Remove bookmark':'Bookmark newsgroup'}"><i class="ui-icon ${state.favorites.has(g.name)?'star-fill':'star'}" aria-hidden="true"></i></button>${recentHistory?'<button class="recent-remove" type="button" title="Remove from Recent" aria-label="Remove from Recent"><i class="ui-icon close" aria-hidden="true"></i></button>':''}</div>`;
}
function bindGroupRows(){els.groupsList.querySelectorAll('.group-row').forEach(row=>row.onclick=()=>selectGroup(row.dataset.group));els.groupsList.querySelectorAll('.favorite-star').forEach(btn=>btn.onclick=e=>{e.stopPropagation();toggleFavorite(btn.closest('.group-row-wrap').dataset.group)});els.groupsList.querySelectorAll('.recent-remove').forEach(btn=>btn.onclick=e=>{e.stopPropagation();removeRecentGroup(btn.closest('.group-row-wrap').dataset.group)});els.groupsList.querySelectorAll('.group-row-wrap').forEach(row=>{row.addEventListener('contextmenu',e=>{e.preventDefault();const group=row.dataset.group,bookmarked=state.favorites.has(group);const items=[{label:group===state.selectedGroup?'Refresh group':'Open newsgroup',icon:group===state.selectedGroup?'refresh':'news',action:()=>selectGroup(group)},{label:'Open in new tab',icon:'plus',action:()=>openGroupInNewTab(group)},{label:'Reset saved browse preferences',icon:'undo',action:()=>resetGroupPreferences(group)},{separator:true},{label:bookmarked?'Remove bookmark':'Bookmark newsgroup',icon:'star',action:()=>toggleFavorite(group)}];if(bookmarked)items.push({label:'Move bookmark to folder…',icon:'folder',action:()=>showBookmarkFolderChooser(e.clientX,e.clientY,group)});if(state.groupMode==='recent')items.push({separator:true},{label:'Remove from Recent',action:()=>removeRecentGroup(group)});items.push({separator:true},{label:'Mark all current posts seen',action:async()=>{const key=groupStateKey(group);if(state.selectedGroup!==group)await selectGroup(group);if(key===groupStateKey())markAllCurrentGroupSeen()}},{separator:true},{label:'Search entire newsgroup',action:async()=>{const key=groupStateKey(group);if(state.selectedGroup!==group)await selectGroup(group);if(key===groupStateKey())openEntireGroupSearch()}},{label:'Copy group name',action:()=>copyText(group)});showContextMenu(e.clientX,e.clientY,items)});if(row.draggable){row.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/newzdeck-bookmark',row.dataset.group);e.dataTransfer.effectAllowed='move';row.classList.add('dragging')});row.addEventListener('dragend',()=>row.classList.remove('dragging'))}})}
function renderBookmarkTree(){const folders=state.bookmarkFolders,unfiled=bookmarkUnfiledNames();if(!folders.length&&!state.favorites.size){els.groupsList.innerHTML='<div class="empty-state"><h3>No bookmarks yet</h3><p>Click the star beside a newsgroup to bookmark it, then create folders to organize your bookmarks.</p></div>';return}const sections=[];for(const f of folders){const names=(f.groups||[]).filter(g=>state.favorites.has(g)).sort((a,b)=>a.localeCompare(b));sections.push(`<section class="bookmark-folder-section ${f.collapsed?'collapsed':''}" data-folder-id="${escapeHtml(f.id)}"><div class="bookmark-folder-head" data-folder-id="${escapeHtml(f.id)}"><button class="bookmark-folder-toggle" type="button" title="${f.collapsed?'Expand folder':'Collapse folder'}"><i class="ui-icon ${f.collapsed?'right':'down'}" aria-hidden="true"></i></button><span class="bookmark-folder-icon"><i class="ui-icon folder" aria-hidden="true"></i></span><b>${escapeHtml(f.name)}</b><span class="bookmark-folder-count">${names.length}</span><button class="bookmark-folder-menu" type="button" title="Folder options" aria-label="Folder options"><i class="ui-icon more" aria-hidden="true"></i></button></div><div class="bookmark-folder-items">${names.length?names.map(n=>groupRowMarkup(bookmarkGroupObject(n),{bookmarkTree:true})).join(''):'<div class="bookmark-folder-empty">Drag bookmarks here</div>'}</div></section>`)}if(unfiled.length||!folders.length)sections.push(`<section class="bookmark-folder-section unfiled" data-folder-id=""><div class="bookmark-folder-head" data-folder-id=""><span class="bookmark-folder-toggle placeholder">•</span><span class="bookmark-folder-icon"><i class="ui-icon star" aria-hidden="true"></i></span><b>Unfiled</b><span class="bookmark-folder-count">${unfiled.length}</span></div><div class="bookmark-folder-items">${unfiled.length?unfiled.map(n=>groupRowMarkup(bookmarkGroupObject(n),{bookmarkTree:true})).join(''):'<div class="bookmark-folder-empty">Bookmarks not assigned to a folder appear here</div>'}</div></section>`);els.groupsList.innerHTML=sections.join('');bindGroupRows();els.groupsList.querySelectorAll('.bookmark-folder-head').forEach(head=>{head.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/newzdeck-bookmark')){e.preventDefault();e.dataTransfer.dropEffect='move';head.classList.add('drop-target')}});head.addEventListener('dragleave',()=>head.classList.remove('drop-target'));head.addEventListener('drop',e=>{e.preventDefault();head.classList.remove('drop-target');const group=e.dataTransfer.getData('text/newzdeck-bookmark');if(group)moveBookmarkToFolder(group,head.dataset.folderId||'')})});els.groupsList.querySelectorAll('.bookmark-folder-toggle:not(.placeholder)').forEach(btn=>btn.onclick=()=>{const sec=btn.closest('.bookmark-folder-section'),f=state.bookmarkFolders.find(x=>x.id===sec.dataset.folderId);if(!f)return;f.collapsed=!f.collapsed;saveUiSettings();renderGroups()});els.groupsList.querySelectorAll('.bookmark-folder-menu').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const id=btn.closest('.bookmark-folder-section').dataset.folderId;showContextMenu(e.clientX,e.clientY,[{label:'Rename folder',icon:'pencil',action:()=>renameBookmarkFolder(id)},{label:'Delete folder',icon:'trash',danger:true,action:()=>deleteBookmarkFolder(id)}],e.currentTarget)})}
function recentGroupObjects(){const map=new Map(state.groups.map(g=>[g.name,g]));return currentProviderRecentNames().map(name=>map.get(name)||trackedStatusFor(name)||{name,articles:0,recent_only:true});}
function markRecentGroup(group){if(!group||!state.providerId)return;const token=groupStateKey(group);state.recentGroups=[token,...state.recentGroups.filter(x=>x!==token)].slice(0,20);saveUiSettings();}
function currentGroupPreferences(key=groupStateKey()){
  let stored=state.groupStates[key]||{};
  for(const edit of pendingGroupPreferences.get(key)||[]){
    stored=edit.reset?{}:{...stored,...edit.fields};
  }
  return stored;
}
function saveGroupPreferences(fields, {reset=false, key=groupStateKey()}={}){
  const revisionAtEdit=groupSettingsRevision;
  if(!state.providerId||key.endsWith('::')||!revisionAtEdit)return Promise.resolve(false);
  const epoch=revisionAtEdit.split(':')[0];
  const edits=pendingGroupPreferences.get(key)||[], edit={fields,reset};
  edits.push(edit);
  pendingGroupPreferences.set(key,edits);
  const names=Object.keys(fields);
  const fieldKey=names.length===1&&!reset?JSON.stringify([key,names[0]]):'';
  groupSettingsWrites=groupSettingsWrites.then(async()=>{
    try{
      if(groupSettingsRevision.split(':')[0]!==epoch)return false;
      const ownRevision=ownGroupSettingRevisions.get(fieldKey);
      const revision=ownRevision?.startsWith(epoch+':')&&Number(ownRevision.split(':')[1])>Number(revisionAtEdit.split(':')[1])
        ?ownRevision:revisionAtEdit;
      const saved=await api('/api/settings/save',{
        settings_revision:revision,group_state_patch:{key,fields,reset},
      });
      state.groupStates=saved.group_states||{};
      groupSettingsRevision=saved.settings_revision||'';
      if(ownGroupSettingRevisions.size>1000||reset)ownGroupSettingRevisions.clear();
      if(fieldKey)ownGroupSettingRevisions.set(fieldKey,groupSettingsRevision);
      return true;
    }catch(e){
      toast(e.message,'error');
      if(e.status===409){
        if(fieldKey)ownGroupSettingRevisions.delete(fieldKey);
        try{
          const saved=await api('/api/settings');
          groupSettingsRevision=saved.settings_revision||'';
          state.groupStates=saved.group_states||{};
        }catch{groupSettingsRevision=''}
      }
      return false;
    }finally{
      edits.shift();
      if(!edits.length)pendingGroupPreferences.delete(key);
    }
  });
  return groupSettingsWrites;
}
async function resetGroupPreferences(group){
  const key=groupStateKey(group),reset=await saveGroupPreferences({}, {key,reset:true});
  if(reset&&key===groupStateKey())await selectGroup(group,{tabId:state.activeBrowserTabId,fromTab:true});
}
function applyStoredGroupControls(stored={}){
  const defaults=state.settingsData||{};
  const choice=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;
  const recentSearches=stored.recent_searches||stored.recentSearches;
  state.articleSearchHistory=Array.isArray(recentSearches)?recentSearches.map(x=>String(x||'').trim()).filter(Boolean).slice(0,8):[];
  renderArticleSearchHistory();
  const filters=['images','videos','media','archives','all'];
  if(els.contentFilter)els.contentFilter.value=choice(stored.content_filter||stored.contentFilter,filters,choice(defaults.content_filter,filters,'images'));
  state.articleStatusFilter=choice(stored.status_filter||stored.statusFilter,['all','new','unseen','seen'],'all');
  if(els.articleStatusFilter)els.articleStatusFilter.value=state.articleStatusFilter;
  const sorts=['newest','oldest','size_desc','size_asc','subject_asc','subject_desc','poster_asc'];
  if(els.articleSort)els.articleSort.value=choice(stored.article_sort||stored.articleSort,sorts,'newest');
  state.binaryPackageFilter=choice(stored.binary_package_filter||stored.binaryPackageFilter,['downloadable','all','incomplete'],'downloadable');
  state.binaryPackageSort=choice(stored.binary_package_sort||stored.binaryPackageSort,['newest','oldest','largest','smallest','name','files','health'],'newest');
  if(els.articleLimit){
    const limits=[...els.articleLimit.options].map(o=>o.value);
    els.articleLimit.value=choice(String(stored.article_limit||stored.articleLimit),limits,choice(String(defaults.article_limit),limits,'300'));
  }
  const sizes=['small','medium','large','xlarge'];
  state.thumbnailSize=choice(stored.thumbnail_size||stored.thumbnailSize,sizes,choice(defaults.thumbnail_size,sizes,'medium'));
  state.viewMode=choice(stored.view_mode||stored.viewMode,['list','gallery'],defaults.view_mode==='list'?'list':'gallery');
  state.continuousMode=(stored.continuous_browse??stored.continuousMode??defaults.continuous_browse)!==false;
  applyThumbnailSize();
  updateContinuousButton();
}

let groupListRequest=0;
async function loadGroups({refresh=false,append=false}={}){
  if(!state.providerId){openProviderModal();return}
  const provider=state.providerId, request=++groupListRequest;
  const offset=append?state.groups.length:0; setGroupLoading(true,append);
  try{
    const data=await api('/api/groups',{provider_id:provider,query:els.groupSearch.value.trim(),sort:els.groupSort.value,offset,page_size:state.groupPageSize,refresh});
    if(provider!==state.providerId||request!==groupListRequest)return;
    recordProviderHealth(provider,true);
    state.groups=append?[...state.groups,...data.groups]:data.groups;state.groupsTotal=data.total;renderGroups();
    const source=data.cache_source==='disk'?'disk cache':data.cache_source==='memory'?'memory cache':'provider';
    els.groupHint.textContent=`Showing ${state.groups.length.toLocaleString()} of ${data.total.toLocaleString()} groups • ${data.elapsed_ms} ms • ${source}`;
    els.groupsMoreWrap.classList.toggle('hidden',!data.has_more);
    if(data.has_more) els.loadMoreGroupsBtn.textContent=`Load more groups (${(data.total-state.groups.length).toLocaleString()} remaining)`;
  }catch(e){
    if(provider===state.providerId&&request===groupListRequest){recordProviderHealth(provider,false,e);toast(e.message,'error');els.groupHint.textContent='Could not load groups.';if(!append){state.groups=[];state.groupsTotal=0;renderGroups()}}
  }finally{if(request===groupListRequest)setGroupLoading(false,append)}
}
function setGroupLoading(on,append=false){
  $('refreshGroupsBtn').disabled=on;$('groupSearchBtn').disabled=on;els.groupSort.disabled=on;els.loadMoreGroupsBtn.disabled=on;
  if(on&&!append){els.groupsList.innerHTML='<div class="loading-line"></div>'.repeat(7);els.groupsMoreWrap.classList.add('hidden')}
  if(!on) els.loadMoreGroupsBtn.disabled=false;
}
function renderGroups(){
  updateFavoriteUi();els.groupsMoreWrap.classList.toggle('hidden',state.groupMode!=='all'||state.groups.length>=state.groupsTotal);
  if(state.groupMode==='favorites'){renderBookmarkTree();return}
  const list=state.groupMode==='recent'?recentGroupObjects():state.groups;if(!list.length){els.groupsList.innerHTML=state.groupMode==='recent'?'<div class="empty-state"><h3>No recently viewed groups</h3><p>Groups you open will appear here automatically.</p></div>':'<div class="empty-state"><h3>No groups found</h3><p>Try another search term or refresh the provider.</p></div>';return}
  els.groupsList.innerHTML=list.map(g=>groupRowMarkup(g,{recentHistory:state.groupMode==='recent'})).join('');bindGroupRows();
}
async function selectGroup(group,opts={}){if(!group)return;if(!opts.fromTab)captureBrowserTabView();const previousGroup=state.selectedGroup,previousProvider=state.providerId;const tab=ensureBrowserTab(group,{newTab:false,tabId:opts.tabId||''});if(!tab)return;state.activeBrowserTabId=tab.id;if(opts.fromTab)mergeResumeSnapshot(tab);if(group===state.selectedGroup&&state.articles.length&&!opts.fromTab&&!state.searchMode){clearBrowsePositionModes();state.loadedPages.clear();state.articlePage=1;state.articlePaging=null;state.galleryGeneration++;state.thumbQueue=[];state.thumbQueued.clear();state.mediaSetBrokenKeys.clear();state.mediaSetProbePromises.clear();state.mediaSetStreamAnchors.clear();els.articlesList.scrollTop=0;await loadArticles({page:1,append:false,refresh:true});return}if(previousGroup&&previousGroup!==group)endGroupVisit(previousGroup,previousProvider);if(state.groupSearchJob&&['queued','scanning','cancelling'].includes(state.groupSearchJob.status)&&state.groupSearchJob.group!==group){api('/api/group-search/cancel',{id:state.groupSearchJob.id}).catch(()=>{});}if(state.groupSearchPollTimer){clearInterval(state.groupSearchPollTimer);state.groupSearchPollTimer=null}closeMediaViewer();state.selectedGroup=group;state.nameResolutionAttempted.clear();state.nameResolutionFailures.clear();state.nameResolutionDeferred.clear();state.nameResolutionClassifications.clear();state.nameResolutionBackoffUntil=0;state.nameResolutionAutoRemaining=24;clearTimeout(state.nameResolutionTimer);state.nameResolutionTimer=null;clearNameResolutionResultRenderQueue();beginGroupVisit(group);state.browseOfflineIndex=false;state.browseIndexCoverage=null;void refreshHeaderIndexStatus({group});catalogueBeforeSearch=null;markRecentGroup(group);renderBrowserTabs();state.selectedItems.clear();state.selectionAnchorKey='';state.articleSearchTerm='';state.activeMediaSetKey='';state.mediaSetBrokenKeys.clear();state.mediaSetProbePromises.clear();state.mediaSetStreamAnchors.clear();state.searchMode=false;state.groupSearchJob=null;state.continuousLoading=false;els.articleSearch.value='';state.galleryGeneration++;state.thumbQueue=[];state.thumbQueued.clear();renderGroups();updateSelectionBar();updateArticleSearchUi();els.entireGroupSearchBtn.disabled=false;els.articleTitle.textContent=group;els.articleEyebrow.classList?.remove('is-search');els.articleEyebrow.textContent='VISUAL NEWSGROUP BROWSER';resetPreview();const key=groupStateKey(group),persisted=currentGroupPreferences(key);applyStoredGroupControls({...persisted,...tab?.view});state.browseDirection=tab?.view?.direction==='oldest'||els.articleSort.value==='oldest'?'oldest':'newest';clearBrowsePositionModes();state.articles=[];state.selectedArticleKey='';state.articlePage=Math.max(1,Number(tab?.view?.page||1));state.articlePaging=null;state.loadedPages.clear();state.browseScrollTop=0;state.browsePageBeforeSearch=1;state.browsePagingBeforeSearch=null;els.articlesList.scrollTop=0;const generation=state.galleryGeneration,cachedTab=opts.fromTab?tabArticleCache.get(tab.id):null;const cacheMatches=cachedTab&&cachedTab.provider_id===state.providerId&&cachedTab.group===group&&cachedTab.direction===state.browseDirection&&cachedTab.limit===Number(els.articleLimit?.value||300)&&(Date.now()-cachedTab.cachedAt)<TAB_ARTICLE_CACHE_MAX_AGE_MS;if(cacheMatches){browseWindowStart=Math.max(1,Number(tab.view?.page||1));resetAutomaticBrowse();try{await beginBrowseSession(group);}catch(_e){}if(generation!==state.galleryGeneration||key!==groupStateKey())return;state.articles=[...cachedTab.articles];state.articlePaging=cachedTab.articlePaging?{...cachedTab.articlePaging}:null;state.browseAnchorArticle=cachedTab.browseAnchorArticle||0;state.browseSinceArticle=cachedTab.browseSinceArticle||0;state.browseSinceCount=cachedTab.browseSinceCount||0;state.articlePage=cachedTab.articlePage||1;state.loadedPages=new Set(cachedTab.loadedPages||[state.articlePage]);sortArticles(false);renderArticles({preserveScroll:false,scrollTop:tab?.view?.scroll_top||0,anchor:tab?.view?.anchor||null,reason:'tab-cache-restore'});updateArticlePaging();renderArticleSummary(0);requestAnimationFrame(()=>{if(generation===state.galleryGeneration&&key===groupStateKey()){restoreBrowsePosition(tab?.view?.anchor,tab?.view?.scroll_top||0);markGroupSeen(group)}});return;}const start=browseStartMode(tab?.view,state.groupVisitBaseline[seenKey(group)],{fromTab:!!opts.fromTab,direction:state.browseDirection});state.browseAnchorArticle=start.anchor;state.browseSinceArticle=start.since;if(warmedFavoriteStart(group,start))start.refresh=false;const load=loadArticles({page:start.page,append:false,refresh:start.refresh});await load;requestAnimationFrame(()=>{if(generation===state.galleryGeneration&&key===groupStateKey()){if(!state.browseSinceArticle)restoreBrowsePosition(tab?.view?.anchor,start.anchor?0:tab?.view?.scroll_top||0);markGroupSeen(group)}});}

function mergeArticlePages(existing,incoming){
  const map=new Map(existing.map(a=>[articleKey(a),a]));
  for(const a of incoming||[]){
    const key=articleKey(a);
    map.set(key,mergeArticleDetails(map.get(key),a));
  }
  return [...map.values()];
}
function mergeArticleDetails(previous,incoming){
  if(!previous)return incoming;
  const retained=['archive_inspection','archiveUnavailable','cached_thumbnail_url','cached_thumbnail_token','small_image_suppressed','media_meta'];
  for(const field of retained)if(previous[field]!=null&&incoming[field]==null)incoming[field]=previous[field];
  if(previous.name_resolution)incoming.name_resolution={...previous.name_resolution,...incoming.name_resolution};
  return incoming;
}
let articleIndexSource=null, articleIndex=new Map(), articleSummaryStats=null;
const articleOrders=new WeakMap();
const articleSortValues=new WeakMap();
function articleSortValue(a){
  let value=articleSortValues.get(a);
  if(!value){
    const article=Number(a.article)||0, date=Date.parse(a.date||'');
    const invalidDate=Number(!Number.isFinite(date));
    value={article,date,invalidDate,time:invalidDate?article:date};
    articleSortValues.set(a,value);
  }
  return value;
}
function articleComparator(sort){
  return (a,b)=>{
    const x=articleSortValue(a),y=articleSortValue(b),newest=y.article-x.article;
    switch(sort){
      case 'oldest': return x.invalidDate-y.invalidDate||x.time-y.time||-newest;
      case 'size_desc': return (Number(b.bytes)||0)-(Number(a.bytes)||0)||newest;
      case 'size_asc': return (Number(a.bytes)||0)-(Number(b.bytes)||0)||newest;
      case 'subject_asc': return (x.subject??=String(a.subject||'').toLocaleLowerCase()).localeCompare(y.subject??=String(b.subject||'').toLocaleLowerCase())||newest;
      case 'subject_desc': return (y.subject??=String(b.subject||'').toLocaleLowerCase()).localeCompare(x.subject??=String(a.subject||'').toLocaleLowerCase())||newest;
      case 'poster_asc': return (x.poster??=String(a.from||'').toLocaleLowerCase()).localeCompare(y.poster??=String(b.from||'').toLocaleLowerCase())||newest;
      default: return x.invalidDate-y.invalidDate||y.time-x.time||newest;
    }
  };
}
function loadedArticleIndex(){
  if(articleIndexSource!==state.articles){
    articleIndexSource=state.articles;
    articleIndex=new Map();
    for(let index=0;index<state.articles.length;index++)articleIndex.set(articleKey(state.articles[index]),index);
  }
  return articleIndex;
}
function loadedArticlePosition(key){return loadedArticleIndex().get(key)??-1}
function appendSortedArticles(incoming){
  const index=loadedArticleIndex(),compare=articleComparator(els.articleSort.value);
  const additions=new Map(), replacements=[];
  for(const a of incoming) additions.set(articleKey(a),a);
  let reordered=false;
  for(const [key,incoming] of additions){
    const position=index.get(key);
    if(position===undefined)continue;
    additions.delete(key);
    const previous=state.articles[position];
    const a=mergeArticleDetails(previous,incoming);
    if(previous===a||JSON.stringify(previous)===JSON.stringify(a))continue;
    replacements.push({a,index:position});
    if(compare(previous,a)!==0)reordered=true;
    state.articles[position]=a;
    if(state.selectedItems?.has(key))state.selectedItems.set(key,a);
  }
  const sorted=[...additions.values()].sort(compare),tail=state.articles.at(-1);
  if(reordered||(tail&&sorted.length&&compare(tail,sorted[0])>0)){
    state.articles=state.articles.concat(sorted);
    sortArticles(false);
    return null;
  }
  const appended=[];
  for(const a of sorted){
    const position=state.articles.length;
    index.set(articleKey(a),position);
    state.articles.push(a);
    appended.push({a,index:position});
  }
  if(replacements.length){articleSummaryStats=null;loadedMediaSetEvidence=null;archiveProjection=null}
  return {appended,replacements};
}
function summarizeLoadedArticles(){
  if(articleSummaryStats?.source!==state.articles){
    articleSummaryStats={source:state.articles,count:0,images:0,videos:0,previewable:0,unseen:0,fresh:0,oldest:Infinity,spamScores:[0,0,0,0]};
  }
  const summary=articleSummaryStats;
  for(;summary.count<state.articles.length;summary.count++){
    const a=state.articles[summary.count],kind=a.media?.kind,date=articleSortValue(a).date;
    const image=kind==='image',video=kind==='video';
    summary.images+=Number(image);
    summary.videos+=Number(video);
    summary.previewable+=Number((image||video)&&Boolean(a.complete));
    summary.unseen+=Number(!isArticleSeen(a));
    summary.fresh+=Number(isArticleNew(a));
    if(a.spam_score)summary.spamScores[a.spam_score]++;
    if(Number.isFinite(date))summary.oldest=Math.min(summary.oldest,date);
  }
  return summary;
}
function isSpamFiltered(article,level=state.showFilteredSpam?0:state.spamFilterLevel){
  return level>0&&article.spam_score>=level;
}
function loadedSpamCount(){
  const level=state.spamFilterLevel;
  if(!level)return 0;
  const {spamScores}=summarizeLoadedArticles();
  let count=0;
  for(let score=level;score<=3;score++)count+=spamScores[score];
  return count;
}
function spamFilterEmptiedView(){
  return !state.showFilteredSpam&&state.articleProjection?.items.length===0&&loadedSpamCount()>0;
}
function updateSpamFilterControls(){
  const {spamFilterLevel,showFilteredSpamBtn}=els;
  if(!spamFilterLevel||!showFilteredSpamBtn)return;
  const count=loadedSpamCount();
  spamFilterLevel.value=String(state.spamFilterLevel);
  showFilteredSpamBtn.classList.toggle('hidden',!state.spamFilterLevel);
  showFilteredSpamBtn.classList.toggle('active',state.showFilteredSpam);
  showFilteredSpamBtn.setAttribute('aria-pressed',String(state.showFilteredSpam));
  showFilteredSpamBtn.disabled=!count&&!state.showFilteredSpam;
  const label=`${state.showFilteredSpam?'Hide':'Show'} Filtered Results (${count.toLocaleString()})`;
  if(showFilteredSpamBtn.textContent!==label)showFilteredSpamBtn.textContent=label;
}
let spamFilterSave=Promise.resolve();
function setSpamFilterLevel(level){
  state.spamFilterLevel=level;
  state.showFilteredSpam=false;
  renderArticles();
  spamFilterSave=spamFilterSave.then(()=>api('/api/settings/save',{spam_filter_level:level})).catch(()=>{
    if(level===state.spamFilterLevel)toast('Could not save the spam filter setting.','error');
  });
}
function renderArticleSummary(elapsedMs=0){
  if(state.searchMode){renderSearchModeSummary();return}
  const {images,videos,previewable,unseen,fresh}=summarizeLoadedArticles();
  const paging=state.articlePaging,videoScan=!!paging?.video_discovery_scan;
  const pages=[...state.loadedPages].sort((a,b)=>a-b),pageCount=Number(paging?.page_count||0);
  const pageLabel=pages.length>1?`Header pages ${pages[0].toLocaleString()}–${pages.at(-1).toLocaleString()}`:pages.length?`Header page ${pages[0].toLocaleString()}`:'';
  const pageText=pageLabel&&pageCount?`<span><b>${pageLabel}</b> of ${pageCount.toLocaleString()}</span>`:'';
  const depth=daysBackFromLoaded(),itemWord=isAllPostsMode()?'binary items':'posts';const depthText=state.articles.length?`<span class="browse-depth"><b>${state.articles.length.toLocaleString()}</b> ${itemWord} loaded • ${depth?`${depth.toLocaleString()} day${depth===1?'':'s'} back`:'latest'}</span>`:'';
  const retained=pageCount?articleNumberSpan({low:paging.group_low??paging.low,high:paging.group_high??paging.high}):0;
  const videoScanText=videoScan?(state.smartBinaryPending?'<span>Searching older headers for complete videos…</span>':`<span>${Math.max(0,Number(paging.video_header_positions||0)).toLocaleString()} header positions checked for videos</span>`):'';
  const scanText=paging?.smart_binary_scan&&paging.header_positions>0&&Number.isFinite(paging.raw_header_count)?`<span>Latest scan returned <b>${paging.raw_header_count.toLocaleString()}</b> headers from ${paging.header_positions.toLocaleString()} positions</span>`:'';
  const offlineCov=state.browseIndexCoverage;
  const offlineRange=offlineCov?.ranges?.length?` • coverage ${offlineCov.ranges.map(([a,b])=>`${a.toLocaleString()}–${b.toLocaleString()}`).slice(0,3).join(', ')}${offlineCov.gap_count?` (${offlineCov.gap_count} gap${offlineCov.gap_count===1?'':'s'})`:''}`:'';
  const offlineBadge=state.browseOfflineIndex?`<span class="offline-index-chip" title="${escapeHtml(state.browseOfflineReason||'Provider unreachable')}">Offline — local header index${offlineRange}</span>`:'';
  const modeChip=state.browseAnchorArticle?'<span class="browse-mode-chip">Resumed position • <button type="button" data-browse-mode="latest">Jump to latest</button></span>'
    :state.browseSinceArticle?`<span class="browse-mode-chip">New since last visit (${Number(state.browseSinceCount||0).toLocaleString()} headers) • <button type="button" data-browse-mode="all">Show all posts</button></span>`:'';
  els.articleSummary.classList.remove('hidden');els.articlesList.classList.add('has-summary');
  const liveChip=browseLiveStatusHtml(browseLiveStatusModel(browseLiveStatusInputs()));
  els.articleSummary.innerHTML=`${liveChip}${offlineBadge}${modeChip}${pageText}${depthText}<span><b>${images.toLocaleString()}</b> image${images===1?'':'s'} loaded</span><span><b>${videos.toLocaleString()}</b> video${videos===1?'':'s'} loaded</span><span><b>${unseen.toLocaleString()}</b> unseen</span>${fresh?`<span class="new-summary"><b>${fresh.toLocaleString()}</b> new this visit</span>`:''}<span title="Complete image and video posts in the loaded headers"><b>${previewable.toLocaleString()}</b> previewable</span>${videoScanText}${scanText}${retained?`<span title="The provider’s article-number range can include gaps and separate parts of the same file."><b>${formatCount(retained)}</b> retained article positions</span>`:''}${elapsedMs?`<span>${elapsedMs} ms</span>`:''}`;
  ensureBrowseLiveTick();
}
function clearPreviewUnavailableForGroup(group){
  const prefix=`${state.providerId}|${group}|`;
  for(const key of [...hiddenPreviewRetries.keys()])if(key.startsWith(prefix))hiddenPreviewRetries.delete(key);
  for(const key of [...state.unpreviewableMediaKeys]){if(key.startsWith(prefix)&&!state.unsupportedMediaKeys.has(key))state.unpreviewableMediaKeys.delete(key)}
  for(const [key,failure] of [...state.thumbFailureCache]){if(key.startsWith(prefix)&&!state.unsupportedMediaKeys.has(key))state.thumbFailureCache.delete(key)}
}

function appendGalleryPage(changes, anchors, scrollTop){
  if(!changes||!galleryWindow?.host.isConnected||effectiveViewMode()!=='gallery'||
     !state.articleProjection||state.articleProjection.source!==state.articles||changes.replacements.length||
     (state.groupRelatedMedia&&!state.mediaSetIndexValid))return false;

  const {items,match}=state.articleProjection;
  state.articleProjection.length=state.articles.length;
  const added=changes.appended.filter(({a})=>match(a));
  for(const item of added)items.push(item);
  if(state.groupRelatedMedia){
    const built=appendMediaSetIndex(added), window=galleryWindow;
    if(built.promoted){
      setMediaWindowItems(window,items.filter(item=>!built.groupMap.has(mediaSetKey(item.a))));
      updateGalleryBoundary();
    }else{
      appendMediaWindowItems(window,added.filter(item=>!built.groupMap.has(mediaSetKey(item.a))));
      updateGalleryBoundary();
    }
    renderRelatedMediaPane(built,{incremental:true,changedKeys:built.changedKeys});
  }else{
    appendMediaWindowItems(galleryWindow,added);
    updateGalleryBoundary();
  }
  const empty=galleryWindow.root.querySelector('.grouped-main-empty');
  if(empty)empty.hidden=galleryWindow.items.length>0;
  paintMediaWindow(galleryWindow);
  restoreBrowsePosition(anchors,scrollTop);
  updateArticleSearchUi(items.length);
  updateSpamFilterControls();
  updateSelectionBar();
  scheduleBrowsingMemoryTrim();
  return true;
}
function articlePageRequest(page,{refresh=false,progressive=false,budget=0,pages=1}={}){
  const direction=state.browseDirection||'newest';
  // A position saved before a restart opens right there; its later pages count from it too.
  const resume=Math.max(0,Number(state.browseAnchorArticle||0));
  const anchor=resume||(!refresh&&page>1?Number(state.articlePaging?.[direction==='oldest'?'low':'high']||0):0);
  const since=!resume&&direction==='newest'?Math.max(0,Number(state.browseSinceArticle||0)):0;
  return browsePayload({provider_id:state.providerId,group:state.selectedGroup,limit:Number(els.articleLimit.value),page,direction,anchor,header_budget:budget,media_only:false,content_filter:'all',smart_binaries:true,progressive,refresh,...(since?{since_article:since}:{}),...(pages>1?{auto_pages:pages}:{})});
}
function hasNextBrowsePage(p=state.articlePaging){return !!(p?.has_next??p?.has_older)}
function nextBrowsePage(p=state.articlePaging){return Number(p?.next_page??p?.next_older_page??(state.articlePage+1))}
function browseResponsePaging(data){
  return data.paging?{...data.paging,header_positions:data.header_positions,raw_header_count:data.raw_header_count}:null;
}
function changeArticleSort(){
  const sort=els.articleSort.value;
  saveGroupPreferences({article_sort:sort});
  if(!state.selectedGroup||state.searchMode||!['oldest','newest'].includes(sort)||sort===(state.browseDirection||'newest')){sortArticles();return}
  state.browseDirection=sort;
  clearBrowsePositionModes();
  state.articlePaging=null;
  state.loadedPages.clear();
  loadArticles({page:1});
}
const backgroundArchiveRows=new WeakMap();
const backgroundArchiveControllers=new Set();
let backgroundTimer=null, backgroundRequest=null, backgroundScan=null, archiveForegroundCount=0;
function cancelBackgroundDetails(kind){
  clearTimeout(backgroundTimer);backgroundTimer=null;
  if(!kind||kind==='archive')for(const controller of backgroundArchiveControllers)controller.abort();
  if(backgroundRequest&&(!kind||backgroundRequest.kind===kind))backgroundRequest.controller.abort();
  updateBrowseStop();
}
function scheduleBackgroundDetails(delay=450){
  if(backgroundTimer||backgroundRequest||backgroundArchiveControllers.size>=3||!activeBrowseSession||!state.articles.length||
    document.hidden||state.browseStopped||state.viewerOpen||state.activeView!=='browse'||state.searchMode)return;
  backgroundTimer=setTimeout(warmBackgroundDetails,delay);
}
function backgroundCandidate(a,group=null){
  if(!a||isSpamFiltered(a)||isPosterBlocked(a)||
     (browseEdits.size&&browseEdits.get(browseEditKey(a))===''))return null;
  if(a.media?.kind==='image'&&a.complete&&a.bytes>0&&a.bytes<=4*1024*1024&&!a.cached_thumbnail_url&&!a.small_image_suppressed){
    const key=previewKey(a);
    if(!backgroundScan.attempted.has(a)&&!state.imageThumbCache.has(key)&&!state.imageThumbPromises.has(key))return {a,kind:'thumbnail',key};
  }
  if(!group){
    const descriptor=binarySetDescriptor(a);
    if(!descriptor||!['RAR','ZIP','7Z'].includes(descriptor.family))return null;
    archiveGroups(state.articles);
    group=archiveProjection.sampleGroups.get(a);
  }
  if(!group)return null;
  const sidecarId=archiveSidecarCandidate(group.related)?.message_id||'';
  if(backgroundScan.attempted.get(a)===sidecarId||
     (a.archive_inspection&&(!sidecarId||a.archive_inspection_sidecar===sidecarId)))return null;
  return {a,kind:'archive',group,sidecarId};
}
function visibleArchiveCandidate(){
  if(!isArchiveMode())return null;
  const viewport=els.articlesList.getBoundingClientRect();
  const rows=[...els.articlesList.querySelectorAll('.archive-set')].filter(row=>{
    const rect=row.getBoundingClientRect();
    return rect.bottom>viewport.top&&rect.top<viewport.bottom;
  });
  rows.sort((a,b)=>Number(b.open)-Number(a.open));
  for(const row of rows){
    const info=backgroundArchiveRows.get(row);
    const member=archiveSampleMember(info?.members||[],{sidecar:!!archiveSidecarCandidate(info?.group.related)});
    const candidate=member&&backgroundCandidate(member.a,info.group);
    if(candidate)return candidate;
  }
  return null;
}
async function warmBackgroundDetails(){
  backgroundTimer=null;
  const session=activeBrowseSession,provider=state.providers.find(item=>item.id===state.providerId);
  if(backgroundRequest||backgroundArchiveControllers.size>=3||!session||!provider||Number(provider.connections||0)<3||document.hidden||state.browseStopped||state.viewerOpen||
    state.activeView!=='browse'||state.searchMode||state.browseOfflineIndex||activeDownloadTraffic()||
    state.thumbActive||state.thumbQueue.length||archiveForegroundCount||
    Date.now()-Number(state.lastBrowseScrollTs||0)<500||photoGalleryNeedsProviderPassword())return;

  const items=state.articles;
  if(backgroundScan?.session!==session)backgroundScan={session,items,position:0,attempted:new WeakMap()};
  if(backgroundScan.items!==items){backgroundScan.items=items;backgroundScan.position=0;}
  const scan=backgroundScan;
  const pending=[];
  const limit=isArchiveMode()?3:1;
  while(!backgroundRequest&&backgroundArchiveControllers.size<limit){
    let candidate=visibleArchiveCandidate();
    const start=scan.position,end=Math.min(items.length,start+128);
    while(!candidate&&scan.position<end)candidate=backgroundCandidate(items[scan.position++]);
    if(!candidate){if(scan.position<items.length)scheduleBackgroundDetails();break;}
    if(candidate.kind==='thumbnail'&&backgroundArchiveControllers.size){
      scan.position=start;
      break;
    }
    pending.push(warmBackgroundCandidate(candidate,scan,provider,session,start));
  }
  await Promise.all(pending);
}
async function warmBackgroundCandidate(candidate,scan,provider,session,start){
  const {a,kind,key,group}=candidate,controller=new AbortController(),parent=session.controller.signal;
  const abort=()=>controller.abort();
  parent.addEventListener('abort',abort,{once:true});
  if(kind==='archive')backgroundArchiveControllers.add(controller);
  else backgroundRequest={controller,kind};
  const options={signal:controller.signal,timeoutMs:kind==='archive'?45000:8000};
  let retry=false;
  scan.attempted.set(a,candidate.sidecarId||'');
  updateBrowseStop();
  try{
    if(kind==='archive'){
      const result=await fetchArchiveContents(a,group,options,{background:true});
      if(!controller.signal.aborted&&session===activeBrowseSession&&result){
        // Sidecars that arrive later can still improve an inconclusive sampling result.
        applyArchiveInspection(a,result,group);
      }
    }else{
      state.speculativeThumbStats.started++;
      const result=await thumbnailImageApiTimed(browsePayload({provider_id:provider.id,group:articleGroup(a),
        segments:segmentPayload(a),media:a.media,thumbnail_only:true,thumbnail_lanes:1,content_filter:'all'}),
      options,'speculative',{priority:2,role:'speculative-page'});
      retry=result.reason==='preview-busy';
      if(!controller.signal.aborted&&session===activeBrowseSession){
        if(!retry)state.speculativeThumbStats.completed++;
        if(result.suppressed_small){a.small_image_suppressed=true;a.media_meta={...(a.media_meta||{}),width:Number(result.width||0),height:Number(result.height||0)}}
        if(result.thumbnail_url&&!result.thumbnail_fallback&&!result.full_preview_fallback){
          boundedCacheSet(state.imageThumbCache,key,{...result,url:result.thumbnail_url},browseCacheLimits().thumb);
          a.cached_thumbnail_url=result.thumbnail_url;
          a.cached_thumbnail_token=result.thumbnail_token||'';
          scheduleThumbnailDemandScan();
        }
      }
    }
  }catch(error){
    retry=error.status===429||controller.signal.aborted;
    if(kind==='archive'&&!retry&&session===activeBrowseSession)applyArchiveInspection(a,{error:error.message},group);
  }finally{
    parent.removeEventListener('abort',abort);
    if(kind==='thumbnail'&&(retry||controller.signal.aborted))state.speculativeThumbStats.cancelled++;
    if(retry&&session===activeBrowseSession){
      scan.attempted.delete(a);
      if(scan.items===state.articles)scan.position=Math.min(scan.position,start);
    }
    if(kind==='archive')backgroundArchiveControllers.delete(controller);
    else backgroundRequest=null;
    updateBrowseStop();
  }
  scheduleBackgroundDetails(retry?1600:450);
}
let catalogueTimer=null, autoBrowseDemand=null, browseWindowStart=1, browseForegroundLoading=false, browseResumePage=0, browseRequestedPage=1;
function resetAutomaticBrowse(){
  autoBrowseDemand={paused:false,failures:0,retryAt:0};
}
function pauseAutomaticBrowse(){
  if(autoBrowseDemand)autoBrowseDemand.paused=true;
  scheduleBrowseLiveStatus();
}
// A browser tab slows down with too many posts, so loading pauses here until Continue.
const BROWSE_BATCH_POSTS=50000;
function browseBatchFull(){return !state.searchMode&&state.articles.length>=BROWSE_BATCH_POSTS}
// Automatic loading asks for several pages at once, after a short pause. Downloads keep the slow pace.
const AUTO_BROWSE_MAX_HEADERS=2000,AUTO_BROWSE_PAUSE_MS=50,AUTO_BROWSE_DOWNLOAD_PAUSE_MS=1800;
function automaticBrowsePages(){
  if(activeDownloadTraffic())return 1;
  const limit=Math.max(1,Number(els.articleLimit.value)||300);
  // A post is never fewer than one header, so this never passes the 50,000 pause.
  return Math.max(1,Math.min(Math.floor(AUTO_BROWSE_MAX_HEADERS/limit),Math.floor((BROWSE_BATCH_POSTS-state.articles.length)/limit)));
}
function automaticBrowsePause(){return activeDownloadTraffic()?AUTO_BROWSE_DOWNLOAD_PAUSE_MS:AUTO_BROWSE_PAUSE_MS}
function continueBrowseBatch(){
  if(!hasNextBrowsePage()||state.continuousLoading||state.smartBinaryPending||browseForegroundLoading)return;
  state.browseStopped=false;
  return loadArticles({page:nextBrowsePage(),append:false,pageJump:true});
}
function automaticBrowseAllowed(){
  return !!(activeBrowseSession&&state.activeView==='browse'&&!document.hidden&&!browseForegroundLoading
    &&!continuousJumpHeld()&&state.selectedGroup&&!state.searchMode&&state.continuousMode&&!state.browseStopped&&!state.browseOfflineIndex
    &&!state.continuousLoading&&!state.smartBinaryPending&&!archiveForegroundCount&&hasNextBrowsePage()
    &&!browseBatchFull()&&!autoBrowseDemand?.paused);
}
function reserveAutomaticBrowse(page){
  if(!automaticBrowseAllowed())return null;
  if(!autoBrowseDemand)resetAutomaticBrowse();
  if(page<=state.articlePage||state.loadedPages.has(page)){
    pauseAutomaticBrowse();
    return null;
  }
  return {demand:autoBrowseDemand,previous:state.articlePaging};
}
function settleAutomaticBrowse(reservation,data){
  if(!reservation||reservation.demand!==autoBrowseDemand)return;
  if(!automaticBrowseAdvances(reservation.previous,data?.paging)||data?.smart_binary_background_error){
    pauseAutomaticBrowse();
    return;
  }
  autoBrowseDemand.failures=0;autoBrowseDemand.retryAt=0;
}
function automaticBrowseAdvances(previous,paging){
  return paging&&Number(paging.page)>Number(previous?.page||0)
    &&(paging.direction==='oldest'?Number(paging.end)>Number(previous?.end||0):Number(paging.start)<Number(previous?.start||Infinity))
    &&(!hasNextBrowsePage(paging)||nextBrowsePage(paging)>Number(paging.page));
}
function scheduleCatalogue(){
  if(catalogueTimer||!automaticBrowseAllowed())return;
  const session=activeBrowseSession;
  catalogueTimer=setTimeout(()=>{
    catalogueTimer=null;
    if(session!==activeBrowseSession||!automaticBrowseAllowed())return;
    if(activeDownloadTraffic()&&Number(effectivePreviewProvider()?.connections||0)<3){
      scheduleCatalogue();return;
    }
    void loadOlderArticles({automatic:true});
  },Math.max(automaticBrowsePause(),(autoBrowseDemand?.retryAt||0)-Date.now()));
  updateBrowseStop();
}
async function resumeCatalogue(){
  resetAutomaticBrowse();
  if(!activeBrowseSession)await rotateBrowsePreviewSession();
  updateContinuousSentinelInPlace();
  scheduleCatalogue();
  scheduleBrowseLiveStatus();
}
function scheduleProgressiveBinaryCompletion(request,generation,attempt=0,reservation=null){
  const page=request.page;
  progressivePageRequest=request;
  updateBrowseStop();
  if(state.progressiveBinaryTimer)clearTimeout(state.progressiveBinaryTimer);const group=state.selectedGroup,provider=state.providerId,session=state.browseSessionToken;
  // Deep multipart reconstruction can legitimately take longer than the first dozen
  // cache polls on groups with large opaque yEnc streams.  Older builds stopped after
  // 12 checks, leaving the already-rendered spinner on screen forever even when the
  // backend completed moments later. Keep polling while this exact page/session is
  // active, but back off so a long reconstruction remains cheap.
  const delay=attempt<12?Math.min(900,220+attempt*70):attempt<45?1200:attempt<120?1800:2500;
  state.progressiveBinaryTimer=setTimeout(async()=>{
    state.progressiveBinaryTimer=null;if(generation!==state.galleryGeneration||group!==state.selectedGroup||provider!==state.providerId||session!==state.browseSessionToken)return;
    try{const data=await api('/api/articles',{...request,refresh:false,progressive:true,pending_status:true},browseRequestOptions());
      if(generation!==state.galleryGeneration||group!==state.selectedGroup||provider!==state.providerId||session!==state.browseSessionToken)return;
      if(data.smart_binary_pending){state.smartBinaryPending=true;scheduleProgressiveBinaryCompletion(request,generation,attempt+1,reservation);return}
      state.smartBinaryPending=false;progressivePageRequest=null;updateBrowseStop();
      if(data.smart_binary_background_error)toast('Video/header discovery stopped early: '+String(data.smart_binary_background_error).slice(0,160),'error');
      if(state.articlePage!==page){updateContinuousSentinelInPlace();return}
      const anchors=captureBrowseAnchors(),scroll=els.articlesList.scrollTop;
      const isAppend=state.loadedPages.size>1&&Math.min(...state.loadedPages)<page;
      state.articles=mergeArticlePages(isAppend?state.articles:[],data.articles?.map(a=>
        mergeArticleDetails(state.articles[loadedArticlePosition(articleKey(a))],a)));
      invalidateGalleryThumbnailIndices();
      state.articlePaging=browseResponsePaging(data)||state.articlePaging;
      const end=Math.max(page,Number(data.paging?.scanned_page_end||page));for(let p=page;p<=end;p++)state.loadedPages.add(p);
      sortArticles(false);renderArticles({preserveScroll:true,scrollTop:scroll,anchor:anchors,reason:'progressive-completion'});updateArticlePaging();renderArticleSummary(data.elapsed_ms||0);settleAutomaticBrowse(reservation,data);updateContinuousSentinelInPlace();
    }catch(e){
      if(e?.code==='browse-cancelled')return;
      if(generation!==state.galleryGeneration||group!==state.selectedGroup||provider!==state.providerId||session!==state.browseSessionToken)return;
      if(attempt<5){scheduleProgressiveBinaryCompletion(request,generation,attempt+1,reservation);return}
      state.smartBinaryPending=false;progressivePageRequest=null;pauseAutomaticBrowse();updateBrowseStop();
      toast(e.message,'error');updateArticlePaging();updateContinuousSentinelInPlace();
    }
  },delay);
}
async function loadArticles({page=null,append=false,refresh=false,pageJump=false,reservation=null,retainResults=false}={}){
  if(!state.selectedGroup)return;
  if(refresh)clearPreviewUnavailableForGroup(state.selectedGroup);
  const targetPage=Math.max(1,Number(page??state.articlePage??1)||1);
  if(append&&(state.continuousLoading||browseForegroundLoading))return;
  let generation=state.galleryGeneration;
  if(!append){
    generation=++state.galleryGeneration;state.thumbQueue=[];state.thumbQueued.clear();
    if(!retainResults){resetGalleryVirtualization();resetMediaSetIndex();}
    if(pageJump){armContinuousAfterJump(30000);if(els.articlesList)els.articlesList.scrollTop=0;state.browseScrollTop=0;state.lastBrowseScrollTop=0;state.browseScrollVelocity=0;state.browseScrollDirection=1;}
    state.continuousLoading=false;
    resetAutomaticBrowse();
  }
  if(append)state.continuousLoading=true;else{browseForegroundLoading=true;browseRequestedPage=targetPage}
  setArticleLoading(true,append,{retainResults});updateBrowseStop();
  if(pageJump&&els.articlesList)els.articlesList.scrollTop=0;
  try{
    const session=append&&activeBrowseSession?activeBrowseSession:await beginBrowseSession(state.selectedGroup);
    if(generation!==state.galleryGeneration||session!==activeBrowseSession)return;
    const request=articlePageRequest(targetPage,{refresh,progressive:!append,pages:reservation?automaticBrowsePages():1});
    const data=await api('/api/articles',request,browseRequestOptions());
    if(generation!==state.galleryGeneration||session!==activeBrowseSession)return;
    recordProviderHealth(state.providerId,true);
    state.browseOfflineIndex=Boolean(data.offline_index);
    state.browseOfflineReason=String(data.offline_reason||'');
    state.browseIndexCoverage=data.index_coverage||null;
    if(reservation&&!automaticBrowseAdvances(reservation.previous,data.paging)){
      pauseAutomaticBrowse();return;
    }
    const incoming=data.articles||[];hydrateServerThumbnailHints(incoming);state.smartBinaryPending=!!data.smart_binary_pending;
    const liveAnchors=append||retainResults?captureBrowseAnchors():null;
    const liveScroll=append||retainResults?els.articlesList.scrollTop:0;
    const changes=append?appendSortedArticles(incoming):null;
    if(!append){state.articles=mergeArticlePages(retainResults?state.articles:[],incoming);sortArticles(false);}
    const loadedStart=Number(data.paging?.page||targetPage),loadedEnd=Math.max(loadedStart,Number(data.paging?.scanned_page_end||loadedStart));if(!append&&!retainResults)state.loadedPages=new Set();for(let pg=loadedStart;pg<=loadedEnd;pg++)state.loadedPages.add(pg);

    state.articlePaging=browseResponsePaging(data);
    // The server answers with every post when nothing is new or the watermark left retention.
    if(state.browseSinceArticle){if(data.paging?.new_since_active)state.browseSinceCount=Number(data.paging.new_since_count||0);else{state.browseSinceArticle=0;state.browseSinceCount=0}}
    if(state.browseAnchorArticle&&Number(data.paging?.[state.browseDirection==='oldest'?'low':'high']||0)!==state.browseAnchorArticle)state.browseAnchorArticle=0;
    // After several pages at once, the last one counts as the current page, as when they came one by one.
    state.articlePage=data.paging?.auto_pages>1?loadedEnd:Number(data.paging?.page||1);
    if(!append&&!retainResults)browseWindowStart=state.articlePage;
    if(data.group?.name)mergeTrackedGroupStatus([data.group]);
    if(!append&&!retainResults)state.selectedArticleKey='';
    if(!append||!appendGalleryPage(changes,liveAnchors,liveScroll)){
      if(append){generation=++state.galleryGeneration;state.thumbQueue=[];state.thumbQueued.clear();}
      renderArticles({preserveScroll:(append||retainResults)&&!pageJump,scrollTop:pageJump?0:liveScroll,anchor:pageJump?null:liveAnchors,reason:append?'continuous-page':'page-load'});
    }
    // Cached pages answer in about 0 ms with an old header count, so only provider reads set the speed.
    if(!data.cache_source||data.cache_source==='provider')recordBrowseHeaderSpeed(data.raw_header_count,data.elapsed_ms);
    perfRecord('headers',Number(data.elapsed_ms||0));updateArticlePaging();renderArticleSummary(data.elapsed_ms||0);if(data.cache_source&&data.cache_source!=='provider')els.articleSummary.insertAdjacentHTML('beforeend',`<span class="header-cache-chip">⚡ ${escapeHtml(data.cache_source)}${Number(data.cache_age_seconds||0)?` • ${Number(data.cache_age_seconds)}s`:''}</span>`);if(pageJump){armContinuousAfterJump(1350);requestAnimationFrame(()=>{if(generation===state.galleryGeneration){els.articlesList.scrollTop=0;scheduleThumbnailDemandScan()}})}if(state.smartBinaryPending)scheduleProgressiveBinaryCompletion(request,generation,0,reservation);else settleAutomaticBrowse(reservation,data);
    scheduleBrowsePositionSave();
  }catch(e){
    if(generation===state.galleryGeneration&&e?.code!=='browse-cancelled'){
      recordProviderHealth(state.providerId,false,e);
      const automatic=reservation?.demand;
      if(automatic&&automatic===autoBrowseDemand&&automatic.failures<2&&(!e.status||e.status===429||e.status>=500)){
        automatic.retryAt=Date.now()+1500*2**automatic.failures;
        automatic.failures++;
      }else{
        pauseAutomaticBrowse();
        if(pageJump)armContinuousAfterJump(350);
        toast(e.message,'error');
        if(!append&&!retainResults){state.articles=[];state.loadedPages.clear();renderArticles({preserveScroll:false,reason:'load-error'});}
        else if(retainResults){renderArticles({preserveScroll:true,reason:'reconnect-load-error'});}
      }
    }
  }finally{
    if(generation===state.galleryGeneration){
      state.continuousLoading=false;browseForegroundLoading=false;
      setArticleLoading(false,append);updateBrowseStop();updateContinuousSentinelInPlace();
      if(!pageJump)scheduleCatalogue();
      scheduleBackgroundDetails();
    }
  }
}
async function loadOlderArticles({automatic=false}={}){
  if(state.searchMode){goToArticlePage(state.articlePage+1);return}
  if(!hasNextBrowsePage()||state.continuousLoading||state.smartBinaryPending||browseForegroundLoading)return;
  if(browseBatchFull()){if(!automatic)await continueBrowseBatch();return}
  const page=nextBrowsePage();
  let reservation=null;
  if(automatic){
    if(!automaticBrowseAllowed())return;
    reservation=reserveAutomaticBrowse(page);if(!reservation){updateContinuousSentinelInPlace();return}
  }else{
    resetAutomaticBrowse();
  }
  if(page<=state.articlePage)return;
  await loadArticles({page,append:true,reservation});
}
function updateBrowseStop(){
  const stop=$('stopBrowseBtn');
  if(stop)stop.classList.toggle('hidden',!browseForegroundLoading&&!state.continuousLoading&&!state.smartBinaryPending&&!catalogueTimer&&!state.browseRequestsInFlight&&!backgroundRequest&&!backgroundArchiveControllers.size&&!state.thumbActive&&!state.thumbQueue.length);
  scheduleBrowseLiveStatus();
}
function stopBrowse({render=true}={}){
  cancelBackgroundDetails();
  state.galleryGeneration++;
  browseForegroundLoading=false;state.continuousLoading=false;
  state.browseStopped=true;state.thumbQueue=[];state.thumbQueued.clear();
  cancelBrowseSession();pauseAutomaticBrowse();
  setArticleLoading(false);updateBrowseStop();
  if(render)renderArticles({preserveScroll:true,reason:'browse-stopped'});
}
// Live status on the page: working, paused (and why) or idle, with header speed and browser memory.
const BROWSE_SPEED_SAMPLES=6,BROWSE_SPEED_WINDOW_MS=30000;
const browseHeaderSpeed={key:'',samples:[]};
let browseLiveTimer=null,browseLiveTick=null,browseLiveAt=0;
function recordBrowseHeaderSpeed(headers,ms,key=groupStateKey(),now=Date.now()){
  if(browseHeaderSpeed.key!==key){browseHeaderSpeed.key=key;browseHeaderSpeed.samples=[]}
  headers=Number(headers);ms=Number(ms);
  if(!(Number.isFinite(headers)&&headers>0&&Number.isFinite(ms)&&ms>0))return;
  browseHeaderSpeed.samples.push({headers,ms,at:now});
  if(browseHeaderSpeed.samples.length>BROWSE_SPEED_SAMPLES)browseHeaderSpeed.samples.shift();
}
// Headers per second over the recent responses; while loading, the last one counts even when older.
function browseHeaderRate(key=groupStateKey(),now=Date.now(),active=false){
  const all=browseHeaderSpeed.key===key?browseHeaderSpeed.samples:[];
  const fresh=all.filter(s=>now-s.at<=BROWSE_SPEED_WINDOW_MS),used=fresh.length?fresh:active?all.slice(-1):[];
  const ms=used.reduce((sum,s)=>sum+s.ms,0);
  return ms>0?used.reduce((sum,s)=>sum+s.headers,0)*1000/ms:0;
}
function browseLiveStatusModel(s){
  const thumbs=Math.max(0,Number(s.thumbActive)||0),queued=Math.max(0,Number(s.thumbQueued)||0);
  const rate=Math.round(Number(s.headersPerSec)||0),bytes=Number(s.memoryBytes),retryMs=(Number(s.retryAt)||0)-s.now;
  const waiting=s.continuousMode&&s.hasNext;
  const [state,label,detail,why]=s.loading||s.continuous?['working','Loading headers','','Header pages are loading.']
    :s.jumping?['working','Finding date','','Looking for the page nearest the chosen date.']
    :s.progressive?['working','Scanning','','Searching older headers to complete multipart posts.']
    :thumbs||queued?['working',thumbs?`Loading thumbs (${thumbs.toLocaleString()} active)`:'Loading thumbs',queued?`${queued.toLocaleString()} queued`:'','Thumbnails are loading.']
    :s.scanning?['working','Scanning','','Looking up file names and archive contents in the background.']
    :s.requests?['working','Working','','Requests to the provider are still running.']
    :s.batchFull?['paused','Paused (50k window)','','50,000 posts are loaded, so loading paused to keep the page fast. Continue loads the next batch.']
    :s.stopped?['paused','Paused (stopped)','','Loading was stopped. Load older resumes it.']
    :retryMs>0?['paused','Paused (retrying)',`in ${Math.ceil(retryMs/1000)}s`,'The last automatic page failed and is retried shortly.']
    :waiting&&s.downloads?['paused','Paused (downloads)','','Downloads are using the provider connections, so automatic loading waits.']
    :waiting&&s.paused?['paused','Paused','','Automatic loading paused after a page failed or made no progress. Load older resumes it.']
    :s.scheduled?['working','Loading headers','','The next header pages load automatically.']
    :s.hasNext?['idle','Idle','','Nothing is loading. Load older reads the next headers.']
    :['idle','Caught up','','Every retained header is loaded.'];
  const speedText=[rate>0?`${rate.toLocaleString()} hdr/s`:'',thumbs?`${thumbs.toLocaleString()} thumb${thumbs===1?'':'s'}`:''].filter(Boolean).join(' • ');
  const memoryText=Number.isFinite(bytes)&&bytes>0?`${Math.round(bytes/1048576).toLocaleString()} MB`:'';
  const tooltip=[`${label}${detail?` • ${detail}`:''} — ${why}`,`Header speed: ${rate>0?`${rate.toLocaleString()} headers/s`:'no recent pages'}`,
    `Thumbnails: ${thumbs.toLocaleString()} active, ${queued.toLocaleString()} queued`,`Loaded: ${Math.max(0,Number(s.posts)||0).toLocaleString()} posts`,
    memoryText?`Browser memory: ${memoryText}`:''].filter(Boolean).join('\n');
  return {state,label,detail,tooltip,speedText,memoryText};
}
function browseLiveStatusInputs(now=Date.now()){
  const active=browseForegroundLoading||state.continuousLoading;
  return {now,loading:browseForegroundLoading,continuous:state.continuousLoading,jumping:!!jumpDateRequest,progressive:state.smartBinaryPending,
    thumbActive:state.thumbActive,thumbQueued:state.thumbQueue.length,scanning:!!backgroundRequest||backgroundArchiveControllers.size>0,
    requests:Number(state.browseRequestsInFlight||0)>0,batchFull:browseBatchFull(),stopped:state.browseStopped,retryAt:autoBrowseDemand?.retryAt||0,
    continuousMode:state.continuousMode,hasNext:hasNextBrowsePage(),paused:!!autoBrowseDemand?.paused,scheduled:!!catalogueTimer,
    downloads:activeDownloadTraffic()&&Number(effectivePreviewProvider()?.connections||0)<3,
    headersPerSec:browseHeaderRate(groupStateKey(),now,active),posts:state.articles.length,
    memoryBytes:typeof performance!=='undefined'?performance.memory?.usedJSHeapSize:0};
}
function browseLiveMetrics(s){return [s.detail,s.speedText,s.memoryText].filter(Boolean).join(' • ')}
function browseLiveStatusHtml(s){
  return `<span class="browse-live-status is-${s.state}" id="browseLiveStatus" title="${escapeHtml(s.tooltip)}"><b>${escapeHtml(s.label)}</b><span>${escapeHtml(browseLiveMetrics(s))}</span></span>`;
}
// Changes only what differs, so the rest of the summary and its chips stay untouched.
function updateBrowseLiveStatus(){
  clearTimeout(browseLiveTimer);browseLiveTimer=null;browseLiveAt=Date.now();
  const chip=$('browseLiveStatus');
  if(!chip||state.activeView!=='browse'||state.searchMode)return;
  const s=browseLiveStatusModel(browseLiveStatusInputs()),[label,metrics]=chip.children,className=`browse-live-status is-${s.state}`,text=browseLiveMetrics(s);
  if(chip.className!==className)chip.className=className;
  if(chip.title!==s.tooltip)chip.title=s.tooltip;
  if(label.textContent!==s.label)label.textContent=s.label;
  if(metrics.textContent!==text)metrics.textContent=text;
  ensureBrowseLiveTick();
}
// Thumbnail bursts call this many times a second; the chip changes at most every 250 ms.
function scheduleBrowseLiveStatus(){
  if(state.activeView!=='browse'||browseLiveTimer)return;
  const wait=browseLiveAt+250-Date.now();
  if(wait<=0)updateBrowseLiveStatus();else browseLiveTimer=setTimeout(updateBrowseLiveStatus,wait);
}
// Memory and retry countdowns refresh every 1.5 s, only while a group's page is showing.
function browseLiveTickAllowed(){return state.activeView==='browse'&&!document.hidden&&!!state.selectedGroup&&!state.searchMode}
function ensureBrowseLiveTick(){
  if(browseLiveTick||!browseLiveTickAllowed())return;
  browseLiveTick=setTimeout(()=>{browseLiveTick=null;if(browseLiveTickAllowed())updateBrowseLiveStatus()},1500);
}
function savedBrowsePosition(){
  return state.browserTabs.find(tab=>tab.id===state.activeBrowserTabId)?.view?.browse_anchor||state.browseAnchorArticle||0;
}
function updateArticlePaging(){
  const p=state.articlePaging;
  const visible=!!(state.selectedGroup&&p);
  updateJumpDateControl();
  els.articlePagingBar.classList.toggle('hidden',!visible);
  if(!visible)return;
  const pages=Math.max(0,Number(p.page_count||0));
  const current=Math.max(1,Number((p.auto_pages>1?p.scanned_page_end:p.page)||1));
  const searchPaging=p.mode==='search'||state.searchMode;
  const mode=$('browseModeSelect');
  mode.classList.toggle('hidden',searchPaging);
  mode.value=state.browseAnchorArticle?'resume':state.browseSinceArticle?'new':'all';
  mode.options[1].disabled=!savedBrowsePosition();
  mode.options[2].disabled=!state.groupVisitBaseline[seenKey(state.selectedGroup)];
  const previous=!!(p.has_previous??p.has_prev??p.has_newer),oldest=!searchPaging&&p.direction==='oldest';
  els.olderArticlesBtn.disabled=!hasNextBrowsePage(p)||state.continuousLoading||state.smartBinaryPending;
  els.newerArticlesBtn.disabled=!previous;
  els.latestArticlesBtn.disabled=!previous&&(searchPaging||!(state.browseAnchorArticle||state.browseSinceArticle));
  els.articlePageInput.disabled=pages===0;
  els.articlePageInput.min='1';els.articlePageInput.max=String(Math.max(1,pages));els.articlePageInput.value=String(current);
  els.articlePageTotal.textContent=pages?`of ${pages.toLocaleString()}`:'of 0';
  els.exitGroupSearchBtn.classList.toggle('hidden',!searchPaging);
  const forward=oldest?'newer':'older',back=oldest?'Older':'Newer';
  els.latestArticlesBtn.textContent=searchPaging?'First':oldest?'Oldest':'Latest';
  els.latestArticlesBtn.title=searchPaging?'Return to the first page of search matches':`Return to the ${oldest?'oldest':'newest'} retained headers`;
  els.olderArticlesBtn.textContent=!searchPaging&&state.continuousMode?`Load ${forward}`:`${forward[0].toUpperCase()+forward.slice(1)}`;
  els.olderArticlesBtn.title=`Load the next ${forward} range of headers`;
  els.newerArticlesBtn.textContent=back;
  els.newerArticlesBtn.title=`Return to the previous ${back.toLowerCase()} range of headers`;
  if(searchPaging){
    const count=Number(p.result_count||0),from=Number(p.start||0),to=Number(p.end||0);const q=state.groupSearchJob?.query||'';
    els.articleRangeLabel.textContent=count?`Matches ${from.toLocaleString()}–${to.toLocaleString()} of ${count.toLocaleString()} • “${q}”`:`No matches yet • “${q}”`;
  }else{
    const loaded=[...state.loadedPages].sort((a,b)=>a-b),scanWord=p.video_discovery_scan?'searched':p.smart_binary_scan?'scanned':'loaded';const loadedText=loaded.length>1?`Header pages ${loaded[0].toLocaleString()}–${loaded[loaded.length-1].toLocaleString()} ${scanWord} • `:'';
    els.articleRangeLabel.textContent=pages?`${loadedText}${oldest?'Oldest first':'Newest first'} • ${Number(p.start).toLocaleString()}–${Number(p.end).toLocaleString()} • retained ${Number(p.group_low??p.low).toLocaleString()}–${Number(p.group_high??p.high).toLocaleString()}`:'No retained headers';
  }
}
let jumpDateRequest=null;
function updateJumpDateControl(){
  const input=els.articleJumpDateInput, key=groupStateKey();
  if(input.dataset.groupKey!==key){
    input.dataset.groupKey=key;
    input.value='';
  }
  const searching=state.searchMode||state.articlePaging?.mode==='search';
  els.articleJumpDateWrap.classList.toggle('hidden',!!searching);
  const locating=jumpDateRequest?.key===key&&jumpDateRequest.generation===state.galleryGeneration;
  input.disabled=!!(searching||!state.articlePaging?.page_count||browseForegroundLoading||state.continuousLoading||locating);
  els.jumpDateBtn.disabled=input.disabled||!input.value;
}
async function jumpToBrowseDate(){
  const date=els.articleJumpDateInput.value;
  if(!date||els.articleJumpDateInput.disabled||!els.articleJumpDateInput.reportValidity())return;
  const request={key:groupStateKey(),generation:state.galleryGeneration};
  const current=()=>request===jumpDateRequest&&request.key===groupStateKey()&&request.generation===state.galleryGeneration&&!state.searchMode;
  jumpDateRequest=request;
  updateJumpDateControl();scheduleBrowseLiveStatus();
  try{
    const direction=state.browseDirection||'newest';
    const data=await api('/api/group/jump-date',browsePayload({provider_id:state.providerId,group:state.selectedGroup,
      date,limit:Number(els.articleLimit.value),direction,anchor:state.articlePaging[direction==='oldest'?'low':'high'],
      tz_offset_minutes:new Date(date+'T23:59:59').getTimezoneOffset()}),browseRequestOptions());
    if(!current())return;
    // The date's page counts through the whole group, past a scoped view's last page.
    if(state.browseAnchorArticle||state.browseSinceArticle){clearBrowsePositionModes();loadArticles({page:data.page,append:false,pageJump:true})}
    else goToArticlePage(data.page);
    toast(data.clamped==='newest'?'Target date is newer than the latest retained post':
      data.clamped==='oldest'?'Target date is older than the oldest retained post':`Jumped to headers near ${date}.`,'info');
  }catch(e){if(current())toast(e.message,'error')}
  finally{if(jumpDateRequest===request){jumpDateRequest=null;updateJumpDateControl();scheduleBrowseLiveStatus()}}
}
function goToArticlePage(page){
  const max=Math.max(1,Number(state.articlePaging?.page_count||1));
  const target=Math.max(1,Math.min(max,Number(page)||1));
  if(target===state.articlePage&&state.articles.length&&state.loadedPages.size===1)return;
  if(state.groupSearchJob?.source==='local_index'&&state.searchMode)searchLocalHeaderIndex(target);
  else if(state.searchMode)loadEntireGroupSearchResults(target);
  else loadArticles({page:target,append:false,pageJump:true});
}
function setArticleLoading(on,append=false,{retainResults=false}={}){
  updateJumpDateControl();
  if(append){els.olderArticlesBtn.disabled=on||!hasNextBrowsePage();updateContinuousSentinelInPlace();return}
  const keepExisting=Boolean(on&&retainResults&&state.articles.length>0);
  $('refreshArticlesBtn').disabled=on;els.articleLimit.disabled=on;els.articleSort.disabled=false;els.contentFilter.disabled=false;els.galleryViewBtn.disabled=on;els.listViewBtn.disabled=on;els.articleSearch.disabled=on;els.clearArticleSearchBtn.disabled=on;els.olderArticlesBtn.disabled=on;els.newerArticlesBtn.disabled=on;els.latestArticlesBtn.disabled=on;els.articlePageInput.disabled=on;els.entireGroupSearchBtn.disabled=on||!state.selectedGroup;if(els.thumbnailSize)els.thumbnailSize.disabled=on;if(els.continuousBrowseBtn)els.continuousBrowseBtn.disabled=on;
  if(els.articlesList)els.articlesList.setAttribute('aria-busy',on?'true':'false');
  if(on){
    if(keepExisting){
      if(els.articleSummary&&!els.articleSummary.classList.contains('hidden')&&!els.articleSummary.querySelector('.reconnect-refresh-chip')){
        els.articleSummary.insertAdjacentHTML('beforeend','<span class="header-cache-chip reconnect-refresh-chip">Refreshing…</span>');
      }
      return;
    }
    const mode=effectiveViewMode();els.articlesList.classList.remove('empty-state');els.articlesList.className=`articles-list ${mode==='gallery'?'media-gallery':'article-list-mode'}${isAllPostsMode()?' binary-list-mode-active':''}`;applyThumbnailSize();
    els.articlesList.innerHTML=mode==='gallery'?'<div class="gallery-loading">'+('<div class="gallery-skeleton"></div>'.repeat(8))+'</div>':('<div class="loading-line"></div>'.repeat(10));
  }else{
    els.articleSummary?.querySelectorAll('.reconnect-refresh-chip').forEach(x=>x.remove());
    els.articleLimit.disabled=false;els.articleSort.disabled=false;els.contentFilter.disabled=false;els.articleSearch.disabled=false;els.clearArticleSearchBtn.disabled=false;els.entireGroupSearchBtn.disabled=!state.selectedGroup;if(els.thumbnailSize)els.thumbnailSize.disabled=false;if(els.continuousBrowseBtn)els.continuousBrowseBtn.disabled=false;updateArticlePaging();updateArticleSearchUi();applyThumbnailSize();updateContinuousButton();updateBrowseModeControls();
  }
}

function invalidateGalleryThumbnailIndices(){
  state.thumbnailOrderRevision=(state.thumbnailOrderRevision||0)+1;
  state.thumbQueue=state.thumbQueue.filter(task=>task.role==='set-cover');
  state.thumbQueued=new Set(state.thumbQueue.map(task=>task.qkey));
}
function reverseArticleDateOrder(articles){
  articles.reverse();
  // Native sort is stable. Preserve the order of exact date/number ties.
  for(let start=0;start<articles.length-1;start++){
    const a=articles[start];
    if(Number(a.article)!==Number(articles[start+1].article))continue;
    const {time}=articleSortValue(a);
    let end=start+1;
    while(end<articles.length&&Number(a.article)===Number(articles[end].article)&&
          time===articleSortValue(articles[end]).time)end++;
    for(let left=start,right=end-1;left<right;left++,right--){
      [articles[left],articles[right]]=[articles[right],articles[left]];
    }
    start=end-1;
  }
}
function sortArticles(render=true){
  const anchors=render?captureBrowseAnchors():null;
  const sort=els.articleSort.value,previous=articleOrders.get(state.articles);
  const reverseDateOrder=(previous==='newest'&&sort==='oldest')||(previous==='oldest'&&sort==='newest');
  const tail=state.articles.at(-1);
  if(reverseDateOrder&&(!tail||!articleSortValue(tail).invalidDate))reverseArticleDateOrder(state.articles);
  else state.articles.sort(articleComparator(sort));
  articleOrders.set(state.articles,sort);
  articleIndexSource=null;
  state.articleProjection=null;
  archiveProjection=null;
  if(render){
    invalidateGalleryThumbnailIndices();
    renderArticles({anchor:anchors});
  }
}
function parseQuickQuery(raw){
  const tokens=(String(raw||'').match(/"[^"]+"|\S+/g)||[]).map(x=>x.replace(/^"|"$/g,''));
  const q={include:[],exclude:[],poster:[],ext:[],filename:[],subject:[],messageId:[]};
  for(const token0 of tokens){
    let token=token0,neg=false;if(token.startsWith('-')&&token.length>1){neg=true;token=token.slice(1)}const low=token.toLocaleLowerCase();
    const add=(bucket,value)=>{if(value)(neg?q.exclude:q[bucket]).push(value)};
    if(low.startsWith('from:')||low.startsWith('poster:')){add('poster',token.slice(token.indexOf(':')+1).toLocaleLowerCase());continue}
    if(low.startsWith('ext:')){const v=low.slice(4).replace(/^\./,'');if(v)q.ext.push(v);continue}
    if(low.startsWith('file:')||low.startsWith('name:')||low.startsWith('filename:')){add('filename',token.slice(token.indexOf(':')+1).toLocaleLowerCase());continue}
    if(low.startsWith('subject:')||low.startsWith('subj:')){add('subject',token.slice(token.indexOf(':')+1).toLocaleLowerCase());continue}
    if(low.startsWith('id:')||low.startsWith('message:')){add('messageId',token.slice(token.indexOf(':')+1).toLocaleLowerCase());continue}
    (neg?q.exclude:q.include).push(low);
  }
  return q;
}
function articleFilter(filter,query,status,showBlocked,spamLevel){
  const parsed=query?parseQuickQuery(query):null;
  return a=>{
    const contentMatch=(filter==='all'||filter==='archives')||(filter==='media'&&['image','video'].includes(a.media?.kind))||(filter==='images'&&a.media?.kind==='image')||(filter==='videos'&&a.media?.kind==='video');
    if(!contentMatch||(browseEdits.size&&browseEdits.get(browseEditKey(a))===''))return false;
    if(spamLevel>0&&a.spam_score>=spamLevel)return false;
    if(filter!=='all'&&filter!=='archives'&&(!a.complete||(a.media?.kind!=='video'&&(a.small_image_suppressed||state.unsupportedMediaKeys.has(previewKey(a))||state.unpreviewableMediaKeys.has(previewKey(a))))))return false;
    if(!showBlocked&&isPosterBlocked(a))return false;
    if(status==='new'&&!isArticleNew(a))return false;
    if(status==='unseen'&&isArticleSeen(a))return false;
    if(status==='seen'&&!isArticleSeen(a))return false;
    if(!parsed)return true;
    const poster=String(a.from||'').toLocaleLowerCase(),ext=String(a.media?.extension||'').toLocaleLowerCase(),filename=String(a.media?.filename||'').toLocaleLowerCase(),subject=String(a.subject||'').toLocaleLowerCase(),messageId=String(a.message_id||'').toLocaleLowerCase();
    const haystack=[subject,poster,filename,messageId].join('\n');
    if(parsed.poster.length&&!parsed.poster.every(x=>poster.includes(x)))return false;
    if(parsed.ext.length&&!parsed.ext.includes(ext))return false;
    if(parsed.filename.length&&!parsed.filename.every(x=>filename.includes(x)))return false;
    if(parsed.subject.length&&!parsed.subject.every(x=>subject.includes(x)))return false;
    if(parsed.messageId.length&&!parsed.messageId.every(x=>messageId.includes(x)))return false;
    if(parsed.include.length&&!parsed.include.every(x=>haystack.includes(x)))return false;
    if(parsed.exclude.length&&parsed.exclude.some(x=>haystack.includes(x)))return false;

    return true;
  };
}
function filteredArticles({ignoreStatus=false}={}){
  const filter=els.contentFilter.value,query=state.articleSearchTerm.trim();
  const status=ignoreStatus?'all':state.articleStatusFilter||'all';
  const showBlocked=!!state.showBlockedPosters;
  const spamLevel=state.showFilteredSpam?0:state.spamFilterLevel;
  const signature=JSON.stringify([filter,query,status,showBlocked,spamLevel,state.providerId,state.selectedGroup,
    state.unsupportedMediaKeys.size,state.unpreviewableMediaKeys.size]);
  if(!ignoreStatus&&state.articleProjection?.source===state.articles&&state.articleProjection.signature===signature&&state.articleProjection.length===state.articles.length)return state.articleProjection.items;
  const match=articleFilter(filter,query,status,showBlocked,spamLevel),items=[];
  for(let index=0;index<state.articles.length;index++){
    const a=state.articles[index];
    if(match(a))items.push({a,index});
  }
  if(!ignoreStatus)state.articleProjection={source:state.articles,length:state.articles.length,signature,match,items};
  return items;
}
function renderArticleSearchHistory(){
  if(!els.articleSearchHistory)return;const items=(state.articleSearchHistory||[]).slice(0,8);
  if(!items.length){els.articleSearchHistory.classList.add('hidden');els.articleSearchHistory.innerHTML='';return}
  els.articleSearchHistory.innerHTML=`<div class="local-search-history-head"><span>Recent in this group</span><button type="button" data-search-clear-history>Clear</button></div>${items.map((q,i)=>`<button type="button" class="local-search-history-item" data-search-history-index="${i}"><span><i class="ui-icon search" aria-hidden="true"></i></span><b>${escapeHtml(q)}</b></button>`).join('')}`;
  els.articleSearchHistory.querySelectorAll('[data-search-history-index]').forEach(btn=>btn.onclick=e=>{e.preventDefault();applyLocalSearch((state.articleSearchHistory||[])[Number(btn.dataset.searchHistoryIndex)]||'',{commit:true});els.articleSearch.focus()});
  els.articleSearchHistory.querySelector('[data-search-clear-history]')?.addEventListener('click',e=>{e.preventDefault();state.articleSearchHistory=[];renderArticleSearchHistory();saveGroupPreferences({recent_searches:[]})});
}
function positionArticleSearchHistory(){if(!els.articleSearchHistory||!els.articleSearch)return;const box=els.articleSearch.closest('.article-search-box')||els.articleSearch;const r=box.getBoundingClientRect();const maxW=Math.max(240,Math.min(430,window.innerWidth-32));const width=Math.max(240,Math.min(maxW,r.width));const left=Math.max(16,Math.min(r.left,window.innerWidth-width-16));els.articleSearchHistory.style.left=`${Math.round(left)}px`;els.articleSearchHistory.style.top=`${Math.round(Math.min(window.innerHeight-16,r.bottom+7))}px`;els.articleSearchHistory.style.width=`${Math.round(width)}px`}
function showArticleSearchHistory(){if(!els.articleSearchHistory||!(state.articleSearchHistory||[]).length)return;renderArticleSearchHistory();positionArticleSearchHistory();els.articleSearchHistory.classList.remove('hidden')}
function hideArticleSearchHistory(){setTimeout(()=>els.articleSearchHistory?.classList.add('hidden'),120)}
function rememberLocalSearch(term){const q=String(term||'').trim();if(!q)return;state.articleSearchHistory=[q,...(state.articleSearchHistory||[]).filter(x=>x!==q)].slice(0,8);renderArticleSearchHistory();saveGroupPreferences({recent_searches:state.articleSearchHistory})}
function beginLocalSearchReturn(){if(state.articleSearchReturn||state.articleSearchTerm.trim())return;state.articleSearchReturn={scrollTop:Number(els.articlesList?.scrollTop||0),anchors:captureBrowseAnchors(),selectedKey:state.selectedArticleKey||''}}
function updateArticleSearchUi(matchCount=null){
  const active=!!state.articleSearchTerm.trim();
  els.clearArticleSearchBtn.classList.toggle('hidden',!active);
  if(!active){els.articleSearchInfo.classList.add('hidden');els.articleSearchInfo.textContent='';return}
  const count=matchCount==null?filteredArticles().length:matchCount;
  els.articleSearchInfo.textContent=`${count.toLocaleString()} match${count===1?'':'es'} • ${state.articles.length.toLocaleString()} loaded`;
  els.articleSearchInfo.classList.remove('hidden');
}
function applyLocalSearch(value,{commit=false}={}){
  const next=String(value??'');const was=!!state.articleSearchTerm.trim(),will=!!next.trim();if(!was&&will)beginLocalSearchReturn();
  state.articleSearchTerm=next;if(els.articleSearch.value!==next)els.articleSearch.value=next;
  const t0=performance.now();renderArticles();perfRecord('search',performance.now()-t0);
  if(commit&&will)rememberLocalSearch(next);
  if(was&&!will&&state.articleSearchReturn){const ret=state.articleSearchReturn;state.articleSearchReturn=null;requestAnimationFrame(()=>{restoreBrowsePosition(ret.anchors,ret.scrollTop);if(ret.selectedKey){state.selectedArticleKey=ret.selectedKey;updateActiveArticleDomInPlace()}})}
}
function scheduleLocalSearch(value){clearTimeout(state.articleSearchTimer);state.articleSearchTimer=setTimeout(()=>applyLocalSearch(value),55)}
function clearArticleSearch(){
  const ret=state.articleSearchReturn;state.articleSearchTerm='';els.articleSearch.value='';renderArticles();if(ret){state.articleSearchReturn=null;requestAnimationFrame(()=>{restoreBrowsePosition(ret.anchors,ret.scrollTop);if(ret.selectedKey){state.selectedArticleKey=ret.selectedKey;updateActiveArticleDomInPlace()}})}els.articleSearch.focus();
}

function currentEntireSearchCriteria(){const min=Math.max(0,Number(els.entireSearchMinMb?.value||0)||0),max=Math.max(0,Number(els.entireSearchMaxMb?.value||0)||0);return{query:els.entireGroupSearchInput?.value.trim()||'',filters:{kind:els.entireSearchKind?.value||'all',poster:els.entireSearchPoster?.value.trim()||'',min_bytes:Math.round(min*1048576),max_bytes:Math.round(max*1048576),age_days:Number(els.entireSearchAge?.value||0)||0,extensions:(els.entireSearchExtensions?.value||'').split(/[\s,]+/).map(x=>x.trim().replace(/^\./,'').toLowerCase()).filter(Boolean)}}}
function applyEntireSearchCriteria(saved){const f=saved?.filters||{};els.entireGroupSearchInput.value=saved?.query||'';els.entireSearchKind.value=f.kind||'all';els.entireSearchPoster.value=f.poster||'';els.entireSearchMinMb.value=f.min_bytes?String(Math.round(Number(f.min_bytes)/1048576)):'';els.entireSearchMaxMb.value=f.max_bytes?String(Math.round(Number(f.max_bytes)/1048576)):'';els.entireSearchAge.value=String(Number(f.age_days||0));els.entireSearchExtensions.value=(f.extensions||[]).join(', ')}
function renderSavedSearches(){if(!els.savedSearchSelect)return;els.savedSearchSelect.innerHTML='<option value="">— Choose saved search —</option>'+state.savedSearches.map(x=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</option>`).join('');els.savedSearchSelect.value=state.savedSearches.some(x=>x.id===state.activeSavedSearchId)?state.activeSavedSearchId:'';els.deleteSavedSearchBtn.disabled=!els.savedSearchSelect.value}
async function loadSavedSearches(){try{const data=await api('/api/saved-searches');if(!Array.isArray(data.items))throw Error('Missing saved searches');
  state.savedSearches=data.items;renderSavedSearches();$('savedSearchError').classList.add('hidden')
}catch(_e){$('savedSearchError').classList.remove('hidden')}}
async function saveCurrentSearch(){const criteria=currentEntireSearchCriteria(),existing=state.savedSearches.find(x=>x.id===els.savedSearchSelect.value),name=await askUser({title:'Save this search',confirmLabel:'Save search',input:{label:'Search name',value:existing?.name||''}});if(!name?.trim())return;try{const data=await api('/api/saved-searches/save',{id:existing?.id||'',name:name.trim(),...criteria});state.savedSearches=data.items||[];state.activeSavedSearchId=data.search?.id||'';renderSavedSearches();toast('Saved search stored.','success')}catch(e){toast(e.message,'error')}}
async function deleteSavedSearch(){const id=els.savedSearchSelect.value;if(!id)return;const item=state.savedSearches.find(x=>x.id===id);if(!await confirmAction({title:`Delete saved search “${item?.name||'this search'}”?`,confirmLabel:'Delete search',cancelLabel:'Keep search',danger:true}))return;try{const data=await api('/api/saved-searches/delete',{id});state.savedSearches=data.items||[];state.activeSavedSearchId='';renderSavedSearches();toast('Saved search deleted.')}catch(e){toast(e.message,'error')}}
function searchFilterSummary(f={}){const bits=[];const kind={images:'Images',videos:'Video',media:'Images + video',archives:'Archives'}[f.kind];if(kind)bits.push(kind);if(f.poster)bits.push(`poster: ${f.poster}`);if(f.min_bytes)bits.push(`≥ ${formatBytes(f.min_bytes)}`);if(f.max_bytes)bits.push(`≤ ${formatBytes(f.max_bytes)}`);if(f.age_days)bits.push(`last ${f.age_days} days`);if(f.extensions?.length)bits.push(f.extensions.map(x=>'.'+x).join(', '));return bits.join(' • ')}
function openEntireGroupSearch(){
  if(!state.selectedGroup){toast('Choose a newsgroup first.','error');return}
  openAppDialog(els.groupSearchModal);
  els.entireGroupSearchGroup.textContent=state.selectedGroup;
  if(!els.entireGroupSearchInput.value)els.entireGroupSearchInput.value=state.articleSearchTerm.trim();
  const hasLocalIndex=Boolean(state.headerIndexStatus?.total_articles>0&&state.headerIndexStatus?.enabled);
  $('searchLocalIndexBtn')?.classList.toggle('hidden',!hasLocalIndex);
  renderEntireGroupSearchStatus(state.groupSearchJob);loadSavedSearches();
  if(['queued','scanning','cancelling'].includes(state.groupSearchJob?.status))startEntireGroupSearchPolling();
  loadResumableSearch();
  setTimeout(()=>{if(activeAppDialog()===els.groupSearchModal)els.entireGroupSearchInput.focus()},50);
}
async function loadResumableSearch(){
  const key=groupStateKey(),tab=state.activeBrowserTabId;
  const current=()=>!state.groupSearchJob&&key===groupStateKey()&&tab===state.activeBrowserTabId;
  $('resumeLookupError').classList.add('hidden');
  if(!current())return;
  try{
    const {search}=await api('/api/group-search/resumable',{provider_id:state.providerId,group:state.selectedGroup});
    if(current()&&search?.can_resume)renderEntireGroupSearchStatus(search);
  }catch(error){if(current())$('resumeLookupError').classList.remove('hidden')}
}
$('savedSearchRetry').onclick=loadSavedSearches;
$('resumeLookupRetry').onclick=loadResumableSearch;
async function refreshHeaderIndexStatus({group=''}={}){
  try{
    const qs=new URLSearchParams();
    if(state.providerId)qs.set('provider_id',state.providerId);
    if(group)qs.set('group',group);
    const data=await api('/api/header-index/status?'+qs.toString());
    state.headerIndexStatus=data;
    const statusBox=$('settingsHeaderIndexStatus');
    if(statusBox){
      const enabledGroups=(data.groups||[]).filter(g=>g.enabled).length;
      const totalHeaders=Number(data.total_articles||0).toLocaleString();
      const sizeText=formatBytes(Number(data.disk_bytes||0));
      const ftsText=data.fts5_available?'SQLite FTS5 active':'SQLite fallback';
      statusBox.textContent=data.enabled
        ?`${ftsText} • ${enabledGroups} group${enabledGroups===1?'':'s'} opted in • ${totalHeaders} headers indexed • ${sizeText} on disk`
        :`Local header index is off (${totalHeaders} retained headers • ${sizeText}).`;
    }
    const toggleBtn=$('toggleGroupIndexBtn');
    if(toggleBtn){
      const show=Boolean(data.enabled&&state.selectedGroup);
      const grpEnabled=Boolean(data.group?.enabled);
      toggleBtn.classList.toggle('hidden',!show);
      toggleBtn.classList.toggle('active',grpEnabled);
      toggleBtn.setAttribute('aria-pressed',String(grpEnabled));
      toggleBtn.textContent=grpEnabled?'Indexed':'Index group';
    }
    $('searchLocalIndexBtn')?.classList.toggle('hidden',!(data.enabled&&Number(data.total_articles||0)>0));
    return data;
  }catch(_e){
    $('toggleGroupIndexBtn')?.classList.add('hidden');
    return null;
  }
}
async function toggleCurrentGroupHeaderIndex(){
  if(!state.selectedGroup||!state.providerId)return;
  const btn=$('toggleGroupIndexBtn'),currently=btn?.getAttribute('aria-pressed')==='true';
  const done=beginButtonActivity(btn,currently?'Updating…':'Indexing…');
  let restored=false;
  try{
    const res=await api('/api/header-index/group',{provider_id:state.providerId,group:state.selectedGroup,enabled:!currently});
    done();restored=true;
    await refreshHeaderIndexStatus({group:state.selectedGroup});
    toast(res.group?.enabled?`Local indexing enabled for ${state.selectedGroup}.`:`Paused local indexing for ${state.selectedGroup}.`,'success');
  }catch(e){toast(e.message,'error')}
  finally{if(!restored)done()}
}
async function searchLocalHeaderIndex(page){
  if(!state.providerId){toast('Select a provider first.','error');return}
  const criteria=state.searchMode&&state.groupSearchJob?.source==='local_index'&&page!==undefined
    ?{query:state.groupSearchJob.query,filters:state.groupSearchJob.filters}:currentEntireSearchCriteria();
  const generation=state.galleryGeneration,provider=state.providerId,group=state.selectedGroup;
  const limit=Number(els.articleLimit.value)||300;
  const done=beginButtonActivity($('searchLocalIndexBtn'),'Searching index…');
  const resuming=state.searchMode&&state.groupSearchJob?.source==='local_index';
  if(resuming)setArticleLoading(true,false,{retainResults:true});
  try{
    const res=await api('/api/header-index/search',{
      provider_id:provider,query:criteria.query,kind:criteria.filters?.kind||'all',
      poster:criteria.filters?.poster||'',min_bytes:criteria.filters?.min_bytes||0,max_bytes:criteria.filters?.max_bytes||0,
      age_days:criteria.filters?.age_days||0,limit,page:page??1,
    });
    if(provider!==state.providerId||group!==state.selectedGroup||(resuming&&generation!==state.galleryGeneration))return;
    if(!state.searchMode)rememberCatalogueBeforeSearch();
    if(!resuming)stopBrowse({render:false});
    state.searchMode=true;
    state.groupSearchJob={id:'local-index',source:'local_index',status:'completed',query:criteria.query,
      filters:criteria.filters,scanned_headers:Number(res.total||0),match_posts:Number(res.total||0)};
    const current=Number(res.page||1),count=Number(res.total||0),offset=(current-1)*Math.min(limit,1000);
    state.articles=mergeArticlePages([],res.articles||[]);
    state.articlePaging={mode:'search',page:current,page_count:Number(res.page_count||0),result_count:count,
      start:count?offset+1:0,end:offset+state.articles.length,has_next:current<res.page_count,has_previous:current>1};
    state.articlePage=current;state.selectedArticleKey='';
    sortArticles(false);renderArticles({preserveScroll:false});updateArticlePaging();
    els.articleEyebrow.classList?.add('is-search');els.articleEyebrow.textContent=`LOCAL HEADER INDEX • ${(res.groups_searched||[]).length} GROUP${(res.groups_searched||[]).length===1?'':'S'}`;
    renderSearchModeSummary();
    closeEntireGroupSearch();
  }catch(e){toast(e.message,'error')}
  finally{
    if(resuming&&generation===state.galleryGeneration)setArticleLoading(false);
    done();
  }
}
function closeEntireGroupSearch(){closeAppDialog(els.groupSearchModal)}
function renderEntireGroupSearchStatus(job){
  els.resumeEntireGroupSearchBtn.classList.toggle('hidden',!job?.can_resume);
  if(!job){
    els.entireGroupSearchProgress.classList.add('hidden');els.cancelEntireGroupSearchBtn.classList.add('hidden');els.viewEntireGroupSearchResultsBtn.classList.add('hidden');els.startEntireGroupSearchBtn.classList.remove('hidden');els.startEntireGroupSearchBtn.disabled=false;return;
  }
  state.groupSearchJob=job;const status=String(job.status||'queued');const running=['queued','scanning','cancelling'].includes(status);const pct=Math.max(0,Math.min(100,Number(job.percent||0)));
  els.entireGroupSearchProgress.classList.remove('hidden');els.entireGroupSearchPercent.textContent=`${pct.toFixed(pct<10||(pct>99&&pct<100)?1:0)}%`;els.entireGroupSearchProgressFill.style.width=`${pct}%`;
  const labels={queued:'Preparing search…',scanning:'Scanning retained headers…',cancelling:'Cancelling scan…',completed:'Search complete',cancelled:'Search cancelled',failed:'Search failed'};
  els.entireGroupSearchStatus.textContent=status==='completed'&&job.reached_match_limit?'Stopped at the match limit. Narrow the search to see more.':status==='completed'&&job.reached_date_limit?'Paused after consecutive older ranges. Resume to search the remaining headers.':labels[status]||status;
  const scanned=Number(job.scanned_headers||0),total=Number(job.total_headers||0),matches=Number(job.match_posts||0),headerMatches=Number(job.match_headers||0);
  const lanes=Number(job.workers||1),active=Number(job.active_workers||0),requests=Number(job.overview_requests||0);
  els.entireGroupSearchStats.textContent=`${scanned.toLocaleString()}${total?' / '+total.toLocaleString():''} headers scanned • ${matches.toLocaleString()} matching post${matches===1?'':'s'} (${headerMatches.toLocaleString()} matching headers) • ${running?`${active}/${lanes} live lanes • `:''}${requests.toLocaleString()} requests`;
  if(job.can_resume)els.entireGroupSearchStats.textContent+=` • Resume ${job.query||searchFilterSummary(job.filters||{})} (${Number(job.remaining_headers).toLocaleString()} headers left)`;
  if(job.position_only)els.entireGroupSearchStats.textContent+=' • Earlier matches were cleared when this search left memory.';
  els.entireGroupSearchError.classList.toggle('hidden',!job.error);els.entireGroupSearchError.textContent=job.error||'';
  els.cancelEntireGroupSearchBtn.classList.toggle('hidden',!running);els.cancelEntireGroupSearchBtn.disabled=status==='cancelling';
  els.viewEntireGroupSearchResultsBtn.classList.toggle('hidden',matches===0);els.viewEntireGroupSearchResultsBtn.disabled=matches===0;
  els.startEntireGroupSearchBtn.classList.toggle('hidden',running);els.startEntireGroupSearchBtn.textContent=running?'Searching…':'Search again';els.startEntireGroupSearchBtn.disabled=running;
}
async function resumeEntireGroupSearch(){
  const job=state.groupSearchJob;
  if(!job?.can_resume)return;
  try{
    const {search}=await api('/api/group-search/resume',{id:job.id});
    if(state.groupSearchJob?.id!==job.id)return;
    renderEntireGroupSearchStatus(search);
    if(state.searchMode)renderSearchModeSummary();
    startEntireGroupSearchPolling();
  }catch(e){if(state.groupSearchJob?.can_resume&&state.groupSearchJob.id===job.id)toast(e.message,'error')}
}
async function startEntireGroupSearch(){
  if(['queued','scanning','cancelling'].includes(state.groupSearchJob?.status)){startEntireGroupSearchPolling();return}
  const criteria=currentEntireSearchCriteria(),f=criteria.filters,hasFilter=(f.kind&&f.kind!=='all')||f.poster||f.min_bytes||f.max_bytes||f.age_days||(f.extensions&&f.extensions.length);if(!criteria.query&&!hasFilter){toast('Enter search text or choose at least one filter.','error');return}if(f.min_bytes&&f.max_bytes&&f.min_bytes>f.max_bytes){toast('Minimum size cannot exceed maximum size.','error');return}
  els.startEntireGroupSearchBtn.disabled=true;els.startEntireGroupSearchBtn.textContent='Starting…';
  state.groupSearchLiveRefreshAt=0;state.groupSearchLiveRefreshCount=0;state.groupSearchLiveRefreshPending=false;
  const key=groupStateKey(),tab=state.activeBrowserTabId;
  try{
    const data=await api('/api/group-search/start',{provider_id:state.providerId,group:state.selectedGroup,...criteria});
    if(key!==groupStateKey()||tab!==state.activeBrowserTabId){api('/api/group-search/cancel',{id:data.search.id}).catch(()=>{});return}
    state.groupSearchJob=data.search;renderEntireGroupSearchStatus(data.search);startEntireGroupSearchPolling();
  }
  catch(e){if(key===groupStateKey()&&tab===state.activeBrowserTabId){toast(e.message,'error');els.startEntireGroupSearchBtn.disabled=false;els.startEntireGroupSearchBtn.textContent='Search entire group'}}
}
function startEntireGroupSearchPolling(){
  if(state.groupSearchPollTimer){clearInterval(state.groupSearchPollTimer);state.groupSearchPollTimer=null}
  const id=state.groupSearchJob?.id;
  if(!id)return;
  let polling=false,retryAt=0,delay=750;
  const current=()=>state.groupSearchJob?.id===id&&state.groupSearchPollTimer===timer;
  const poll=async()=>{
    if(!current()){
      clearInterval(timer);
      if(state.groupSearchPollTimer===timer)state.groupSearchPollTimer=null;
      return;
    }
    if(polling||Date.now()<retryAt)return;
    polling=true;
    try{
      const data=await api('/api/group-search/status',{id});if(!current())return;delay=750;retryAt=0;state.groupSearchJob=data.search;renderEntireGroupSearchStatus(data.search);
      if(state.searchMode)renderSearchModeSummary();
      // Repaint only a stable, unselected first result page. Never reset an
      // actively inspected item or the user's scroll position during scanning.
      const liveCount=Number(data.search.match_headers||0),now=Date.now();
      if(data.search.status==='scanning'&&state.searchMode&&state.articlePage===1&&!state.selectedArticleKey&&
         els.articlesList.scrollTop<60&&!state.groupSearchLiveRefreshPending&&
         liveCount>Number(state.groupSearchLiveRefreshCount||0)&&now-Number(state.groupSearchLiveRefreshAt||0)>2800){
        state.groupSearchLiveRefreshAt=now;state.groupSearchLiveRefreshCount=liveCount;state.groupSearchLiveRefreshPending=true;
        loadEntireGroupSearchResults(1,{silent:true}).catch(()=>{}).finally(()=>{state.groupSearchLiveRefreshPending=false});
      }
      if(!['queued','scanning','cancelling'].includes(data.search.status)){
        if(state.groupSearchPollTimer){clearInterval(state.groupSearchPollTimer);state.groupSearchPollTimer=null}
        if(data.search.status==='completed'){toast(`Full-group search complete: ${Number(data.search.match_posts||0).toLocaleString()} matching posts.`,'success');if(state.searchMode)loadEntireGroupSearchResults(state.articlePage);}
        else if(data.search.status==='failed')toast(data.search.error||'Full-group search failed.','error');
      }
    }catch(e){
      if(!current())return;
      delay=Math.min(15000,delay*2);retryAt=Date.now()+delay;
      els.entireGroupSearchStatus.textContent='Reconnecting…';
      els.startEntireGroupSearchBtn.textContent='Refresh status';
      els.startEntireGroupSearchBtn.disabled=false;
      els.startEntireGroupSearchBtn.classList.remove('hidden');
    }
    finally{polling=false}
  };
  const timer=setInterval(poll,750);state.groupSearchPollTimer=timer;poll();
}
async function cancelEntireGroupSearch(){
  const id=state.groupSearchJob?.id;if(!id)return;
  try{const data=await api('/api/group-search/cancel',{id});if(state.groupSearchJob?.id===id)renderEntireGroupSearchStatus(data.search)}catch(e){if(state.groupSearchJob?.id===id)toast(e.message,'error')}
}
function photoGalleryNeedsProviderPassword(){
  if(!PORTABLE_EDITION||!state.searchMode||state.groupSearchJob?.source!=='nzb')return false;
  const selected=state.providers.find(provider=>provider.id===state.providerId);
  return !!selected?.username&&!selected.has_password&&!state.providers.some(provider=>
    provider.enabled!==false&&provider.use_previews!==false&&(!provider.username||provider.has_password));
}
function renderSearchModeSummary(){
  const job=state.groupSearchJob;if(!state.searchMode||!job)return;
  const status=job.status==='completed'?'Complete':job.status==='failed'?'Failed':job.status==='cancelled'?'Cancelled':'Scanning';
  const progress=job.total_headers?`${Number(job.percent||0).toFixed(1)}%`:'…';
  els.articleSummary.classList.remove('hidden');els.articlesList.classList.add('has-summary');
  if(job.source==='nzb'){
    const count=Number(state.articlePaging?.result_count||0);
    els.articleSummary.innerHTML=`<span><b>${count.toLocaleString()}</b> indexed photo${count===1?'':'s'}</span><span>NZB gallery</span>`;
    if(photoGalleryNeedsProviderPassword())els.articleSummary.insertAdjacentHTML('beforeend',
      '<span>Re-enter your provider password in Providers to load previews.</span>');
    return;
  }
  const criteria=[job.query?`text: ${job.query}`:'',searchFilterSummary(job.filters||{})].filter(Boolean).join(' • ')||'Filtered search';els.articleSummary.innerHTML=`<span><b>${Number(state.articlePaging?.result_count||job.match_posts||0).toLocaleString()}</b> matching posts</span><span><b>${Number(job.scanned_headers||0).toLocaleString()}</b> headers scanned</span><span class="search-live-chip"><b>${status}</b> ${progress}</span><span>${escapeHtml(criteria)}</span>`;
  if(job.can_resume){
    els.articleSummary.insertAdjacentHTML('beforeend','<button type="button" class="secondary-btn">Resume</button>');
    els.articleSummary.lastElementChild.onclick=resumeEntireGroupSearch;
  }
}
async function openLinkedGroupSearch(){
  const hash=location.hash,id=new URLSearchParams(hash.slice(1)).get('group-search');
  if(!/^[a-f0-9]{20}$/.test(id||'')||(state.searchMode&&state.groupSearchJob?.id===id))return;
  const {search}=await api('/api/group-search/status',{id});
  if(location.hash!==hash)return;
  if(search.provider_id!==state.providerId){
    const tab=state.browserTabs.find(t=>t.provider_id===search.provider_id&&t.group===search.group);
    if(!tab)throw new Error('Select the provider for this search, then open the results link again.');
    await activateBrowserTab(tab.id);
  }else if(search.group!==state.selectedGroup){
    await selectGroup(search.group);
  }
  if(location.hash!==hash||search.provider_id!==state.providerId||search.group!==state.selectedGroup)return;
  if(search.filters?.kind==='images'){
    els.contentFilter.value='images';
    state.viewMode='gallery';
  }
  state.groupSearchJob=search;
  await viewEntireGroupSearchResults();
  if(['queued','scanning','cancelling'].includes(search.status))startEntireGroupSearchPolling();
}
let catalogueBeforeSearch=null;
function rememberCatalogueBeforeSearch(){
  catalogueBeforeSearch={provider:state.providerId,group:state.selectedGroup,tab:state.activeBrowserTabId,
    direction:state.browseDirection,articles:state.articles,paging:state.articlePaging,page:state.articlePage,
    loadedPages:state.loadedPages,scroll:els.articlesList.scrollTop,offline:state.browseOfflineIndex,
    offlineReason:state.browseOfflineReason,coverage:state.browseIndexCoverage};
}
async function viewEntireGroupSearchResults(){
  if(!state.groupSearchJob?.id)return;
  if(!state.searchMode){
    rememberCatalogueBeforeSearch();
    stopBrowse({render:false});rotateBrowsePreviewSession();
  }
  state.searchMode=true;const tab=state.browserTabs.find(t=>t.id===state.activeBrowserTabId);if(tab){tab.title=`Search: ${state.groupSearchJob.query||state.selectedGroup}`;renderBrowserTabs()}state.articleSearchTerm='';els.articleSearch.value='';closeEntireGroupSearch();await loadEntireGroupSearchResults(1);
}
async function loadEntireGroupSearchResults(page=1,{silent=false}={}){
  if(!state.groupSearchJob?.id||!state.selectedGroup)return;
  if(!silent)setArticleLoading(true);const generation=++state.galleryGeneration;state.thumbQueue=[];state.thumbQueued.clear();
  try{
    const data=await api('/api/group-search/results',{id:state.groupSearchJob.id,page:Number(page||1),page_size:Number(els.articleLimit.value)});if(generation!==state.galleryGeneration)return;
    state.groupSearchJob=data.search;state.articles=mergeArticlePages([],data.articles);state.articlePaging=data.paging||null;state.articlePage=Number(data.paging?.page||1);state.selectedArticleKey='';sortArticles(false);renderArticles();updateArticlePaging();
    els.articleEyebrow.classList?.add('is-search');els.articleEyebrow.textContent=data.search?.source==='nzb'?'PHOTO NZB GALLERY':'ENTIRE NEWSGROUP SEARCH';renderSearchModeSummary();
  }catch(e){if(generation===state.galleryGeneration){toast(e.message,'error');state.articles=[];renderArticles()}}
  finally{if(!silent&&generation===state.galleryGeneration)setArticleLoading(false)}
}
async function exitEntireGroupSearch(){
  const previous=catalogueBeforeSearch;
  catalogueBeforeSearch=null;
  const sort=els.articleSort.value,previousDirection=state.browseDirection||'newest';
  const direction=['oldest','newest'].includes(sort)?sort:previousDirection;
  state.browseDirection=direction;
  state.searchMode=false;state.articleSearchTerm='';els.articleSearch.value='';els.articleEyebrow.classList?.remove('is-search');els.articleEyebrow.textContent='VISUAL NEWSGROUP BROWSER';
  const tab=state.browserTabs.find(t=>t.id===state.activeBrowserTabId);
  if(tab){tab.title=tab.group;renderBrowserTabs();saveUiSettings()}
  if(!previous?.paging||previous.direction!==direction||previous.provider!==state.providerId||
    previous.group!==state.selectedGroup||previous.tab!==state.activeBrowserTabId){
    state.articlePaging=null;clearBrowsePositionModes();
    await loadArticles({page:1});
    return;
  }
  state.articles=previous.articles;state.articlePaging=previous.paging;state.articlePage=previous.page;
  state.loadedPages=previous.loadedPages;state.browseOfflineIndex=previous.offline;
  state.browseOfflineReason=previous.offlineReason;state.browseIndexCoverage=previous.coverage;
  state.selectedArticleKey='';
  sortArticles(false);resetAutomaticBrowse();
  renderArticles({preserveScroll:false,scrollTop:previous.scroll,reason:'return-to-catalogue'});
  updateArticlePaging();renderArticleSummary();
  if(activeBrowseSession)scheduleCatalogue();else await rotateBrowsePreviewSession();
}
function continuousSentinelMarkup(){
  if(!state.selectedGroup||state.searchMode||!state.continuousMode)return '';
  const oldest=state.articlePaging?.direction==='oldest',forward=oldest?'newer':'older';
  if(state.continuousLoading)return `<div id="continuousSentinel" class="continuous-sentinel"><span class="mini-spinner"></span><span>Loading ${forward} headers…</span></div>`;
  if(state.smartBinaryPending)return '<div id="continuousSentinel" class="continuous-sentinel"><span class="mini-spinner"></span><span>Finishing package reconstruction in the background…</span></div>';
  if(!state.articlePaging)return '';
  if(state.browseOfflineIndex)return '<div id="continuousSentinel" class="continuous-sentinel"><span>Showing saved headers. Reconnect to continue cataloguing.</span></div>';
  if(!hasNextBrowsePage())return `<div id="continuousSentinel" class="continuous-sentinel done"><span>Reached the ${oldest?'newest':'oldest'} headers retained by this provider</span></div>`;
  if(browseBatchFull()){
    const last=Math.max(browseWindowStart,...state.loadedPages);
    return `<div id="continuousSentinel" class="continuous-sentinel"><span>Showing ${state.articles.length.toLocaleString()} posts from pages ${browseWindowStart.toLocaleString()} to ${last.toLocaleString()}. Continue loads ${forward} posts and clears these from the list. Selected items stay selected.</span><button id="continueBatchBtn" type="button">Continue</button></div>`;
  }
  const paused=state.browseStopped||autoBrowseDemand?.paused;
  return `<div id="continuousSentinel" class="continuous-sentinel"><span>${paused?'Catalogue paused':`Cataloguing ${forward} headers in the background`}</span><button id="loadOlderInlineBtn" type="button">${paused?'Resume catalogue':`Load ${forward} now`}</button></div>`;
}
function updateContinuousSentinelInPlace(){
  const old=$('continuousSentinel');if(!old)return;const wrap=document.createElement('div');wrap.innerHTML=continuousSentinelMarkup();const replacement=wrap.firstElementChild;if(replacement)old.replaceWith(replacement);else old.remove();wireCatalogueControls();
}
function continuousJumpHeld(){return Number(state.continuousJumpHoldUntil||0)>performance.now()}
function armContinuousAfterJump(delayMs=1350){
  state.continuousJumpHoldUntil=performance.now()+Math.max(350,Number(delayMs||0));
  if(state.continuousJumpTimer)clearTimeout(state.continuousJumpTimer);
  state.continuousJumpTimer=setTimeout(()=>{state.continuousJumpTimer=null;if(!continuousJumpHeld()){wireCatalogueControls();scheduleCatalogue();}},Math.max(380,Number(delayMs||0)+40));
}
function wireCatalogueControls(){
  const next=$('continueBatchBtn');
  if(next)next.onclick=continueBrowseBatch;
  const load=$('loadOlderInlineBtn');
  if(load)load.onclick=()=>state.browseStopped||autoBrowseDemand?.paused?resumeCatalogue():loadOlderArticles();
  scheduleCatalogue();
}
function captureBrowseAnchors(limit=12){
  if(!els.articlesList)return[];const listRect=els.articlesList.getBoundingClientRect();const nodes=els.articlesList.querySelectorAll('.media-card[data-index],.article-row[data-index],.media-set-card[data-set-key],.binary-set-row[data-binary-set-key]');const out=[];
  for(const node of nodes){const r=node.getBoundingClientRect();if(r.bottom<listRect.top-2)continue;if(r.top>listRect.bottom&&out.length)break;if(node.dataset.setKey)out.push({setKey:node.dataset.setKey,offset:r.top-listRect.top});else if(node.dataset.binarySetKey)out.push({binarySetKey:node.dataset.binarySetKey,offset:r.top-listRect.top});else{const art=state.articles[Number(node.dataset.index)];const key=node.dataset.articleKey||(art?articleKey(art):'');if(key)out.push({key,article:Number(art?.article||0)||0,offset:r.top-listRect.top})}if(out.length>=limit)break}
  return out;
}
function captureBrowseAnchor(){return captureBrowseAnchors(1)[0]||null}
function restoreBrowsePosition(anchor,fallback){
  const anchors=Array.isArray(anchor)?anchor:(anchor?[anchor]:[]);
  for(const candidate of anchors){if(candidate.key&&setMediaWindowPosition(galleryWindow,candidate.key,candidate.offset))return true;let node=null;if(candidate.setKey)node=[...els.articlesList.querySelectorAll('.media-set-card[data-set-key]')].find(x=>x.dataset.setKey===candidate.setKey)||null;else if(candidate.binarySetKey)node=listRowNode(candidate.binarySetKey);else{const index=loadedArticlePosition(candidate.key);node=index>=0?listRowNode(index):null}if(node){const listRect=els.articlesList.getBoundingClientRect(),r=node.getBoundingClientRect();els.articlesList.scrollTop+=r.top-listRect.top-candidate.offset;return true}}
  for(const candidate of anchors){
    const targetNum=Number(candidate.article||0);
    if(!targetNum||!state.articles.length)continue;
    let best=null,bestDist=Infinity;
    for(const item of state.articles){
      const num=Number(item?.article||0);
      if(!num)continue;
      const dist=Math.abs(num-targetNum);
      if(dist<bestDist){bestDist=dist;best=item;}
    }
    if(best&&setMediaWindowPosition(galleryWindow,articleKey(best),candidate.offset))return true;
  }
  els.articlesList.scrollTop=fallback||0;paintMediaWindow(galleryWindow);return false;
}
function renderArticles({preserveScroll=true,scrollTop=null,anchor=null,reason="unspecified"}={}){
  const renderStarted=performance.now();
  const keep=scrollTop==null?(preserveScroll?els.articlesList.scrollTop:0):scrollTop;const anchors=preserveScroll?(anchor||captureBrowseAnchors()):null;
  state.articleProjection=null;
  if(articleIndexSource!==state.articles){articleIndexSource=null;articleIndex.clear();}
  if(articleSummaryStats?.source!==state.articles)articleSummaryStats=null;
  resetGalleryVirtualization();resetListBlocks();
  if(isAllPostsMode()||isArchiveMode())resetRelatedMediaWindow();
  if(thumbObserver){thumbObserver.disconnect();thumbObserver=null}
  if(!state.selectedGroup){
    updateBrowseModeControls();updateSpamFilterControls();updateArticlePaging();
    els.articleSummary?.classList.add('hidden');
    els.articlesList.classList.remove('article-list-mode','binary-list-mode-active');
    els.articlesList.classList.add('media-gallery','empty-state');
    const reopenHint=recentlyClosedTabs.length?'<div style="margin-top:12px"><button class="secondary-btn" id="emptyReopenTabBtn" type="button">Reopen closed tab</button></div>':'';
    els.articlesList.innerHTML=`<div class="empty-icon"><i class="ui-icon grid" aria-hidden="true"></i></div><h3>Choose a newsgroup</h3><p>Open a group to see its posts.</p>${reopenHint}`;
    $('emptyReopenTabBtn')?.addEventListener('click',()=>restoreClosedBrowserTabs(recentlyClosedTabs.at(-1),{single:true}));
    if(!isAllPostsMode()&&!isArchiveMode())renderRelatedMediaPane(null,{incremental:false});
    updateSelectionBar();
    perfRecord('render',performance.now()-renderStarted,true,{reason:'no-group'});
    return;
  }
  if(isArchiveMode()){
    updateBrowseModeControls();updateSpamFilterControls();
    els.articlesList.classList.remove('empty-state','media-gallery');
    els.articlesList.classList.add('article-list-mode','binary-list-mode-active');
    renderArchiveList();updateSelectionBar();restoreBrowsePosition(anchors,keep);
    perfRecord('render',performance.now()-renderStarted,true,{reason});
    requestAnimationFrame(wireCatalogueControls);
    return;
  }
  const items=filteredArticles(),mode=effectiveViewMode();updateArticleSearchUi(items.length);updateSpamFilterControls();updateBrowseModeControls();if(isAllPostsMode()&&els.sidePaneTitle?.textContent!=='Preview')resetPreview();els.articlesList.classList.remove('empty-state','media-gallery','article-list-mode','binary-list-mode-active');
  els.articlesList.classList.add(mode==='gallery'?'media-gallery':'article-list-mode');if(isAllPostsMode())els.articlesList.classList.add('binary-list-mode-active');applyThumbnailSize();
  if(!items.length){
    state.binarySetGroups.clear();state.thumbHolderRegistry.clear();els.articlesList.classList.add('empty-state');
    const noun=els.contentFilter.value==='images'?'images':els.contentFilter.value==='videos'?'videos':els.contentFilter.value==='media'?'media':'posts';const hasSearch=!!state.articleSearchTerm.trim();
    els.articlesList.innerHTML=spamFilterEmptiedView()
      ?`<div class="empty-icon"><i class="ui-icon empty" aria-hidden="true"></i></div><h3>No ${noun} match the active filters</h3><p>Use Show Filtered Results to include flagged posts.</p>${continuousSentinelMarkup()}`
      :hasSearch
      ?`<div class="empty-icon"><i class="ui-icon search" aria-hidden="true"></i></div><h3>No matches in loaded headers</h3><p>Nothing currently loaded matches “${escapeHtml(state.articleSearchTerm.trim())}”. ${state.continuousMode&&hasNextBrowsePage()?'Background cataloguing keeps expanding this search. ':''}Clear the search or change the Show filter.</p>${continuousSentinelMarkup()}`
      :`<div class="empty-icon"><i class="ui-icon empty" aria-hidden="true"></i></div><h3>No ${noun} found yet</h3><p>${state.continuousMode&&hasNextBrowsePage()?'The catalogue keeps loading headers in the background.':'Try another page, increase Headers/page, or change the Show filter.'}</p>${continuousSentinelMarkup()}`;
    if(!isAllPostsMode())renderRelatedMediaPane(state.groupRelatedMedia?buildMediaSets(items):null,{incremental:false});scheduleObfuscatedNameResolution();updateSelectionBar();restoreBrowsePosition(anchors,keep);perfRecord('render',performance.now()-renderStarted,true,{reason});requestAnimationFrame(()=>{updateSelectionBar();wireCatalogueControls()});return;
  }
  if(mode==='gallery'){renderGallery(items)}else{state.thumbHolderRegistry.clear();const grouped=(!isAllPostsMode()&&state.groupRelatedMedia)?buildMediaSets(items):null;renderList(grouped?grouped.ungrouped:items);if(!isAllPostsMode())renderRelatedMediaPane(grouped,{incremental:false})}
  scheduleObfuscatedNameResolution();updateSelectionBar();restoreBrowsePosition(anchors,keep);perfRecord('render',performance.now()-renderStarted,true,{reason});requestAnimationFrame(()=>{updateSelectionBar();wireCatalogueControls()});
}
function mediaSetNormalizeBase(value){return String(value||'').normalize('NFKC').replace(/[._\-–—]+/g,' ').replace(/\s+/g,' ').trim().toLocaleLowerCase()}
// A missing override uses automatic grouping. An empty value removes the post from Browse.
const browseEdits = new Map();
// Filters rerun over every post, and posters repeat, so recent answers are kept (at most 10,000).
const POSTER_KEYS=new Map();
function mediaSetPosterKey(value){
  const text=String(value||''),known=POSTER_KEYS.get(text);if(known!==undefined)return known;
  const raw=text.normalize('NFKC').trim().toLocaleLowerCase(),angle=raw.match(/<\s*([^<>\s]+@[^<>\s]+)\s*>/),email=angle||raw.match(/(?:^|[\s("'])((?:[^<>()\s,;]+)@(?:[^<>()\s,;]+))(?:$|[\s)"',;])/);
  const key=String(angle?.[1]||email?.[1]||raw).replace(/\s+/g,' ').trim();
  if(POSTER_KEYS.size>=10000)POSTER_KEYS.clear();
  POSTER_KEYS.set(text,key);return key;
}
function mediaSetSubjectSequence(value){
  // Header subjects give useful album context when the attachment name is generic.
  // Require an explicit index/total: unrelated subject words alone are never evidence.
  const subject=String(value||'').normalize('NFKC').trim();if(!subject)return null;
  // A trailing counter after yEnc describes segments of one file, not an album.
  const header=subject.split(/\byEnc\b/i,1)[0].trim();
  const trimBase=s=>String(s||'').replace(/[\s._\-–—:]+$/g,'').replace(/^[\s._\-–—:]+/g,'').trim();
  const patterns=[
    /^(.{3,120}?)\s*[\[(\{]\s*(?:part|page|image|img|pic|photo)?\s*#?\s*(\d{1,6})\s*(?:\/|of)\s*(\d{1,6})\s*[\])\}]/i,
    /^(.{3,120}?)\s*(?:[\-–—:]\s*)?(?:part|page|image|img|pic|photo)?\s*#?\s*(\d{1,6})\s*(?:\/|of)\s*(\d{1,6})(?=\s|$|[\]})"'])/i,
    /^[\[(\{]\s*(\d{1,6})\s*(?:\/|of)\s*(\d{1,6})\s*[\])\}]\s*(.{3,120}?)(?:\s+"|\s+yEnc\b|$)/i
  ];
  for(let i=0;i<patterns.length;i++){
    const m=header.match(patterns[i]);if(!m)continue;
    const index=Number(m[i===2?1:2]),total=Number(m[i===2?2:3]),base=trimBase(m[i===2?3:1]);
    if(!(index>0&&total>=index&&total<=1000000&&base.length>=3))continue;
    const normalized=mediaSetNormalizeBase(base);if(total<3||normalized.length<3||/["']\s*$|\.[a-z0-9]{2,5}$/i.test(base)||/^(?:image|img|pic|photo|picture|file|post|part|page|yenc)$/.test(normalized))continue;
    return{base,normalized,index,total,fromSubject:true}
  }
  return null
}
function mediaSetSequenceBase(a){
  if(!a?.media?.filename||!['image','video'].includes(a.media?.kind))return null;
  // A '/' may be part of [01/25], not a filesystem separator.
  const name=String(a.media.filename),dot=name.lastIndexOf('.'),stem=(dot>0?name.slice(0,dot):name).trim();if(!stem)return null;
  const trimBase=s=>String(s||'').replace(/[\s._\-–—:]+$/g,'').replace(/^[\s._\-–—:]+/g,'').trim();
  let base=stem,index=0,total=0,matched=false;
  const accept=(m,{yearGuard=false,numberGroup=1,totalGroup=0}={})=>{
    if(!m)return false;const n=Number(m[numberGroup]);if(!(n>0&&n<=999999))return false;
    if(yearGuard&&n>=1900&&n<=2099)return false;
    const declaredTotal=totalGroup?Number(m[totalGroup]):0;
    if(totalGroup&&!(declaredTotal>=n&&declaredTotal<=1000000))return false;
    const candidate=trimBase(base.slice(0,m.index));if(candidate.length<3)return false;
    base=candidate;index=n;total=declaredTotal;matched=true;return true
  };
  // v3.7.20: YYYY-MM-DD is an album/date label, not a trailing image number.
  // Inspect an explicit leading counter FIRST, before the legacy trailing-number
  // recognizers can mistake the final day (05) for a sequence number.
  const leadingDate=stem.match(/^\s*[\[(\{#]?\s*(\d{1,6})\s*[\])\}]?[\s._\-–—]+((?:19|20)\d{2})[._-](\d{2})[._-](\d{2})\s*$/i);
  if(leadingDate){
    const n=Number(leadingDate[1]),year=Number(leadingDate[2]),month=Number(leadingDate[3]),day=Number(leadingDate[4]);
    const leap=year%4===0&&(year%100!==0||year%400===0);
    const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
    if(n>0&&n<=999999&&!(n>=1900&&n<=2099)&&month>=1&&month<=12&&day>=1&&day<=days[month-1]){
      base=`${leadingDate[2]}-${leadingDate[3]}-${leadingDate[4]}`;
      index=n;
      matched=true;
    }
  }
  // Date-only names (and invalid dates) aren't image sequences by themselves.
  // Preserve the existing explicit subject-index fallback below.
  const hasDateTail=/(?:^|[\s._\-–—])(?:19|20)\d{2}[._-]\d{2}[._-]\d{2}\s*$/.test(stem);
  if(!matched&&!hasDateTail){
  accept(base.match(/[\s._\-–—]*[\[(\{]\s*(\d{1,6})\s*(?:\/|of)\s*(\d{1,6})\s*[\])\}]\s*$/i),{totalGroup:2})||
  accept(base.match(/[\s._\-–—]*(?:img|image|pic|photo|frame|shot|vid|video|page|part|scan)?[\s._\-–—#]*(\d{1,6})[\s._\-–—]*(?:of|\/)[\s._\-–—]*(\d{1,6})\s*$/i),{totalGroup:2})||
  accept(base.match(/[\s._\-–—]*[\[(\{]\s*(\d{1,6})\s*[\])\}]\s*$/i),{yearGuard:true})||
  accept(base.match(/[\s._\-–—]*(?:img|image|pic|photo|frame|shot|vid|video|page|part|scan)[\s._\-–—#]*(\d{1,6})\s*$/i))||
  accept(base.match(/(\d{1,6})\s*$/i),{yearGuard:true});
  }
  if(!matched&&!hasDateTail){
    // Explicit leading counters: 01 - Vacation.jpg, [02] Vacation.jpg, #03_Vacation.jpg.
    const m=stem.match(/^\s*[\[(\{#]?\s*(\d{1,6})\s*[\])\}]?[\s._\-–—]+(.{3,})$/i);
    if(m){const n=Number(m[1]),candidate=trimBase(m[2]);if(n>0&&!(n>=1900&&n<=2099)&&candidate.length>=3){base=candidate;index=n;matched=true}}
  }
  const subject=mediaSetSubjectSequence(a.subject),generic=/^(?:image|img|pic|photo|picture|frame|shot|scan|dsc|dscn|dcim|pict|vid|video|file|post|page|part)(?:\s*[a-z])?$/i.test(base);
  // Numeric camera filenames are common across unrelated albums. Prefer a real
  // indexed subject when its album identity is stronger than the filename stem.
  const useSubject=subject&&(!matched||generic||a.media.kind==='image');
  if(useSubject){base=subject.base;index=subject.index;total=subject.total;matched=true}
  if(!matched||(a.media.kind==='image'&&generic&&!useSubject))return null;
  const normalized=mediaSetNormalizeBase(base);return normalized.length>=3?{base,normalized,stem,index,total}:null
}

const mediaSetClassifications=new WeakMap();
function classifyMediaSet(a){
  const filename=a?.media?.filename,kind=a?.media?.kind;
  if(!filename||(kind!=='image'&&kind!=='video'))return null;
  const group=articleGroup(a),subject=a.subject,poster=a.from;
  let cached=mediaSetClassifications.get(a);
  if(!cached||cached.filename!==filename||cached.kind!==kind||cached.group!==group||
     cached.subject!==subject||cached.poster!==poster){
    const sequence=mediaSetSequenceBase(a);
    cached={filename,kind,group,subject,poster,sequence,key:sequence?`${group}|${kind}|${sequence.normalized}|${mediaSetPosterKey(poster)}`:''};
    mediaSetClassifications.set(a,cached);
  }
  return cached;
}
function mediaSetKey(a){return (browseEdits.size&&browseEdits.get(browseEditKey(a)))||classifyMediaSet(a)?.key||''}
let loadedMediaSetEvidence=null;
function mediaSetEvidence(){
  const source=state.articles;
  if(loadedMediaSetEvidence?.source!==source||loadedMediaSetEvidence.length>source.length){
    loadedMediaSetEvidence={source,length:0,slots:new Map(),qualified:new Set()};
  }
  const evidence=loadedMediaSetEvidence;
  for(let index=evidence.length;index<source.length;index++){
    const article=source[index];
    const custom=browseEdits.size&&browseEdits.get(browseEditKey(article));
    if(custom){
      if(evidence.slots.has(custom))evidence.qualified.add(custom);
      else evidence.slots.set(custom,{count:1});
      continue;
    }
    if(custom==='')continue;
    const classification=classifyMediaSet(article),key=classification?.key;
    if(!key||!article.complete)continue;
    let bucket=evidence.slots.get(key);
    if(!bucket){bucket={count:0};evidence.slots.set(key,bucket)}
    bucket.count++;
    const qualified=(classification.kind==='image'||classification.kind==='video')?recordMediaSetSequence(bucket,classification.sequence):bucket.count>=3;
    if(qualified)evidence.qualified.add(key);else evidence.qualified.delete(key);
  }
  evidence.length=source.length;
  return evidence;
}
function resetMediaSetIndex(){
  state.mediaSetIndexBuckets.clear();
  state.mediaSetMembership=new Map();
  state.mediaSetIndexStats=new WeakMap();
  state.visibleMediaSetKeys=new Set();
  state.mediaSetIndexValid=false;
}
function recordMediaSetSequence(aggregate,sequence){
  const {index,total}=sequence, slots=aggregate.slots??=new Set();
  if(slots.has(index)||(total&&aggregate.total&&total!==aggregate.total))aggregate.conflict=true;
  slots.add(index);
  if(total)aggregate.total=total;
  return !aggregate.conflict&&slots.size>=3;
}
function addMediaSetIndexItem(item,changedKeys=null){
  if(!item?.a)return;
  const key=mediaSetKey(item.a),itemKey=articleKey(item.a);
  const membership=state.mediaSetMembership??=new Map();
  if(membership.has(itemKey))return;
  membership.set(itemKey,{item,key});
  if(!key)return;
  let members=state.mediaSetIndexBuckets.get(key);
  if(!members){
    members=[];
    state.mediaSetIndexBuckets.set(key,members);
  }
  members.push(item);
  const stats=state.mediaSetIndexStats??=new WeakMap();
  let aggregate=stats.get(members);
  if(!aggregate){aggregate={newest:0,bytes:0,complete:0};stats.set(members,aggregate);}
  aggregate.newest=Math.max(aggregate.newest,Number(item.a.article)||0);
  aggregate.bytes+=Number(item.a.bytes)||0;
  aggregate.complete+=Number(!!item.a.complete);
  changedKeys?.add(key);
}
function mediaSetIndexSnapshot({changedKeys=null}={}){
  const groups=[],groupMap=new Map();
  let ungroupedCount=state.mediaSetMembership?.size||0,suppressedGroups=0;
  for(const key of mediaSetEvidence().qualified){
    const members=state.mediaSetIndexBuckets.get(key);
    if(!members?.length)continue;
    ungroupedCount-=members.length;
    const aggregate=state.mediaSetIndexStats.get(members),group={key,members,aggregate};
    groupMap.set(key,group);
    if(aggregate.complete)groups.push(group);
    else suppressedGroups++;
  }
  return {groups,ungroupedCount,suppressedGroups,groupMap,changedKeys};
}
function appendMediaSetIndex(items){
  const started=performance.now(),changedKeys=new Set();
  let promoted=false;
  for(const item of items)addMediaSetIndexItem(item,changedKeys);
  const result=mediaSetIndexSnapshot({changedKeys});
  const previous=state.visibleMediaSetKeys||new Set();
  for(const key of result.groupMap.keys())if(!previous.has(key)){changedKeys.add(key);promoted=true}
  for(const key of previous)if(!result.groupMap.has(key)){changedKeys.add(key);promoted=true}
  state.visibleMediaSetKeys=new Set(result.groupMap.keys());
  perfRecord('group_index',performance.now()-started);
  return {...result,promoted};
}
function buildMediaSets(items){
  const started=performance.now(),membership=state.mediaSetMembership??=new Map();
  const current=new Map(),removals=new Set();
  for(const item of items)current.set(articleKey(item.a),item);
  for(const [key,member] of membership){
    if(current.get(key)?.a===member.item.a&&mediaSetKey(member.item.a)===member.key){
      current.delete(key);
      continue;
    }
    membership.delete(key);
    if(member.key)removals.add(member.key);
  }
  for(const key of removals){
    const previous=state.mediaSetIndexBuckets.get(key);
    state.mediaSetIndexBuckets.delete(key);
    for(const item of previous){
      const id=articleKey(item.a);
      if(membership.get(id)?.key!==key)continue;
      membership.delete(id);
      addMediaSetIndexItem(item);
    }
  }
  for(const item of current.values())addMediaSetIndexItem(item);
  state.mediaSetIndexValid=true;
  const built=mediaSetIndexSnapshot();
  state.visibleMediaSetKeys=new Set(built.groupMap.keys());
  built.ungrouped=items.filter(item=>!built.groupMap.has(membership.get(articleKey(item.a))?.key));
  perfRecord('group_index',performance.now()-started);
  return built;
}
function mediaSetTitle(group){
  if(group.key?.startsWith('["photos",'))return JSON.parse(group.key)[2];
  let first=group.members[0]?.a;
  if(group.members.length>1){
    let bestSeq=Infinity,bestKey='';
    for(const item of group.members){
      const a=item?.a;
      if(!a)continue;
      const seq=classifyMediaSet(a)?.sequence?.index??Infinity;
      const key=articleKey(a);
      if(seq<bestSeq||(seq===bestSeq&&(!bestKey||key.localeCompare(bestKey)<0))){
        bestSeq=seq;bestKey=key;first=a;
      }
    }
  }
  return classifyMediaSet(first)?.sequence?.base||first?.media?.filename||'Media set';
}
function liveMediaSetItem(item){
  if(!item?.a)return item;
  const current=state.articles[Number(item.index)];
  if(current===item.a)return item;
  const key=articleKey(item.a);
  const index=typeof loadedArticlePosition==='function'?loadedArticlePosition(key):state.articles.findIndex(a=>articleKey(a)===key);
  return index>=0?{a:state.articles[index],index}:item;
}
function mediaSetRepresentative(group){
  let best=null,bestStatus=Infinity,bestCache=Infinity,bestSegments=Infinity,bestBytes=Infinity,bestArticle=0;
  for(const raw of group.members){
    const item=liveMediaSetItem(raw),a=item.a,key=previewKey(a);
    const unusable=state.unpreviewableMediaKeys.has(key)||state.unsupportedMediaKeys.has(key);
    const status=a.complete?(unusable?1:0):2;
    const cache=state.imageThumbCache.has(key)||state.videoThumbCache.has(key)?0:1;
    const segments=Number(a.segment_count||1),bytes=Number(a.bytes)||Number.MAX_SAFE_INTEGER;
    const article=Number(a.article)||0;
    const score=status-bestStatus||cache-bestCache||segments-bestSegments||bytes-bestBytes||bestArticle-article;
    if(score>=0)continue;
    best=item;
    bestStatus=status;
    bestCache=cache;
    bestSegments=segments;
    bestBytes=bytes;
    bestArticle=article;
  }
  return best;
}
function mediaSetUnavailableError(setKey){const e=new Error('Related media set is unavailable on this provider.');e.data={error:'Sampled members of this related-media set are missing, incomplete, or corrupt.',error_code:'media_set_unavailable',error_label:'Related media set unavailable',retryable:false};e.mediaSetKey=setKey;return e}
function mediaSetProbeMembers(setKey,preferredIndex){
  const indexed=state.mediaSetIndexValid?state.mediaSetIndexBuckets.get(setKey):null;const members=(indexed||filteredArticles().filter(x=>mediaSetKey(x.a)===setKey)).filter(x=>x.a.complete).map(liveMediaSetItem);if(!members.length)return[];
  const preferred=members.find(x=>x.index===preferredIndex)||members[0],positions=[0,Math.floor((members.length-1)/2),members.length-1],picked=[preferred],seen=new Set([articleKey(preferred.a)]);
  for(const pos of positions){const item=members[pos];if(item&&!seen.has(articleKey(item.a))){seen.add(articleKey(item.a));picked.push(item)}}
  for(const item of members){if(picked.length>=3)break;if(!seen.has(articleKey(item.a))){seen.add(articleKey(item.a));picked.push(item)}}
  return picked.slice(0,Math.min(3,members.length));
}
async function fetchMediaSetCover(task,a){
  const setKey=String(task?.setKey||mediaSetKey(a)||'');if(!setKey)return{index:task.index,articleKey:articleKey(a),data:await fetchImageThumbnail(a,{...task,requestTimeoutMs:7000})};if(state.mediaSetBrokenKeys.has(setKey))throw mediaSetUnavailableError(setKey);
  const probeKey=`${state.providerId}|${state.selectedGroup}|${setKey}`;if(state.mediaSetProbePromises.has(probeKey))return state.mediaSetProbePromises.get(probeKey);
  const request=(async()=>{
    const samples=mediaSetProbeMembers(setKey,task.index);if(!samples.length)throw mediaSetUnavailableError(setKey);
    let definitiveFailures=0,lastError=null;
    // r8: one real cover request at a time. The old Promise.all() fan-out made one
    // scheduler task secretly consume up to three NNTP thumbnail requests and could
    // wedge many side-pane covers behind requests the scheduler could not account for.
    for(const item of samples){
      try{
        const data=await fetchImageThumbnail(item.a,{...task,index:item.index,role:'set-probe',priority:0,distance:0,requestTimeoutMs:7000});
        if(data?.suppressed_small){ // Cover probes cannot decide visibility of the original downloadable article.
          definitiveFailures++;continue}
        if(data?.url)return{index:item.index,articleKey:articleKey(item.a),data};
        lastError=new Error('The Related Media cover did not return a thumbnail.');lastError.data={error:'The Related Media cover did not return a thumbnail.',error_code:'set_cover_empty',error_label:'Cover unavailable',retryable:true};break;
      }catch(error){
        const info=friendlyPreviewError(error),definitive=thumbnailFailureSkipsFullFallback(error);lastError=error;
        if(definitive){ // Only an individual preview may suppress its article; cover failures are set-local.
          definitiveFailures++;continue}
        // Timeout/transient errors are terminal for this attempt so a card can never
        // sit in Loading forever. The user can retry without spawning hidden fan-out.
        break;
      }
    }
    if(definitiveFailures===samples.length){state.mediaSetBrokenKeys.add(setKey);throw mediaSetUnavailableError(setKey)}
    throw lastError||new Error('Could not determine a related-media set cover.');
  })().finally(()=>state.mediaSetProbePromises.delete(probeKey));
  state.mediaSetProbePromises.set(probeKey,request);return request;
}
function mediaSetNewestArticle(group){return group.aggregate?.newest??group.members.reduce((n,x)=>Math.max(n,Number(x.a.article)||0),0)}
function mediaSetCard(group){
  const rep=mediaSetRepresentative(group),a=rep.a,index=rep.index,kind=a.media?.kind||'media',title=mediaSetTitle(group),bytes=group.aggregate?.bytes??group.members.reduce((n,x)=>n+Number(x.a.bytes||0),0),cache=kind==='image'?state.imageThumbCache.get(previewKey(a)):state.videoThumbCache.get(previewKey(a));
  const coverFailed=state.mediaSetBrokenKeys.has(group.key);
  const visual=coverFailed?`<div class="thumb-error"><span>!</span><small>Cover unavailable</small><em>Set items remain available; turn Image Sets OFF to browse individually.</em></div>`:cache?.url?`<img class="thumb-img" src="${cache.url}" alt="${escapeHtml(title)}" decoding="async" data-thumb-image-index="${index}" data-thumb-role="set-cover" data-thumb-set-key="${escapeHtml(group.key)}">`:`<div class="thumb-loader ${kind==='video'?'video-thumb-loader':''}" data-thumb-index="${index}" data-thumb-role="set-cover" data-thumb-set-key="${escapeHtml(group.key)}"><span></span><small>Loading cover…</small></div>`;
  return`<article class="media-set-card related-set-card" data-set-key="${escapeHtml(group.key)}" data-set-newest="${mediaSetNewestArticle(group)}" data-set-cover-index="${index}" data-set-cover-state="${coverFailed?'failed':cache?.url?'loaded':'pending'}"><div class="media-set-cover">${visual}<span class="set-badge">${group.members.length.toLocaleString()} ${kind==='image'?'IMAGE':'VIDEO'}${group.members.length===1?'':'S'}</span><span class="kind-pill ${kind}">${kind.toUpperCase()} SET</span></div><div class="media-set-info"><strong title="${escapeHtml(title)}">${escapeHtml(title)}</strong><span class="media-set-meta">${formatBytes(bytes)} • ${shortDate(a.date)}</span><div class="media-set-actions"><button class="set-open-btn" type="button">Open set</button><button class="set-queue-btn icon-only" data-icon="download" title="Queue all" type="button">Queue all</button></div></div></article>`
}
function mediaSetGroupByKey(setKey){
  if(!setKey||!mediaSetEvidence().qualified.has(setKey))return null;
  const members=state.mediaSetIndexValid
    ?state.mediaSetIndexBuckets.get(setKey)||[]
    :filteredArticles().filter(item=>mediaSetKey(item.a)===setKey);
  return members.length?{key:setKey,members,aggregate:state.mediaSetIndexStats?.get(members)}:null;
}
function wireMediaSetCards(root=els.previewContent){
  const cards=root?.matches?.('.media-set-card')?[root]:[...(root?.querySelectorAll?.('.media-set-card')||[])];
  cards.forEach(card=>{if(card.dataset.setWired==='1')return;card.dataset.setWired='1';card.oncontextmenu=e=>{
    e.preventDefault();const g=mediaSetGroupByKey(card.dataset.setKey);if(!g)return;
    const members=g.members.map(x=>x.a);
    const posts=members.every(a=>state.selectedItems.has(articleKey(a)))?[...state.selectedItems.values()]:members;
    showContextMenu(e.clientX,e.clientY,[{label:'Select group',icon:'check-square',action:()=>{for(const a of posts)state.selectedItems.set(articleKey(a),a);updateSelectionBar();updateSelectionDomInPlace()}},...browseMenuItems(posts)],card);
  };const open=()=>{const group=mediaSetGroupByKey(card.dataset.setKey);if(!group)return;const rep=mediaSetRepresentative(group);if(!rep?.a)return;state.activeMediaSetKey=group.key;openMediaViewer(rep.a)};card.addEventListener('click',e=>{if(!e.target.closest('button'))open()});card.querySelector('.set-open-btn')?.addEventListener('click',e=>{e.stopPropagation();open()});card.querySelector('.set-queue-btn')?.addEventListener('click',e=>{e.stopPropagation();const group=mediaSetGroupByKey(card.dataset.setKey);downloadItems(group?group.members.map(x=>x.a):[],e.currentTarget)})})
}
function updateMediaSetCardInPlace(card,group){
  if(!card||!group)return false;const rep=mediaSetRepresentative(group),a=rep.a,kind=a.media?.kind||'media',bytes=group.aggregate?.bytes??group.members.reduce((n,x)=>n+Number(x.a.bytes||0),0),title=mediaSetTitle(group);
  const badge=card.querySelector('.set-badge');if(badge)badge.textContent=`${group.members.length.toLocaleString()} ${kind==='image'?'IMAGE':'VIDEO'}${group.members.length===1?'':'S'}`;
  const titleNode=card.querySelector('.media-set-info > strong');if(titleNode){titleNode.textContent=title;titleNode.title=title}
  const meta=card.querySelector('.media-set-meta')||card.querySelector('.media-set-info > span');if(meta){meta.classList.add('media-set-meta');meta.textContent=`${formatBytes(bytes)} • ${shortDate(a.date)}`}
  const previousCoverIndex=Number(card.dataset.setCoverIndex??-1),hasLoadedCover=!!card.querySelector('.media-set-cover .thumb-img');
  if(!state.mediaSetBrokenKeys.has(group.key)&&!hasLoadedCover&&Number.isFinite(rep.index)&&rep.index!==previousCoverIndex){
    const cover=card.querySelector('.media-set-cover'),oldHolder=cover?.querySelector('[data-thumb-index][data-thumb-role="set-cover"]');if(oldHolder)unregisterThumbnailHolder(Number(oldHolder.dataset.thumbIndex),'set-cover');
    cover?.querySelectorAll('.thumb-loader,.thumb-error,.video-play-overlay').forEach(n=>n.remove());
    if(cover){cover.insertAdjacentHTML('afterbegin',`<div class="thumb-loader ${kind==='video'?'video-thumb-loader':''}" data-thumb-index="${rep.index}" data-thumb-role="set-cover" data-thumb-set-key="${escapeHtml(group.key)}"><span></span><small>Loading cover…</small></div>`);registerThumbnailHolderNode(cover.querySelector('[data-thumb-index][data-thumb-role="set-cover"]'),rep.index,'set-cover')}
    card.dataset.setCoverIndex=String(rep.index);card.dataset.setCoverState='pending';
  }
  scheduleRelatedSetCoverActivation();return true;
}
function relatedSetPaneEmpty(icon,title,message){return`<div class="related-sets-empty"><div class="related-sets-empty-icon">${icon}</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p></div>`}
function setBrowseSidePaneHeader(eyebrow,title,badge,badgeActive=false){if(els.sidePaneEyebrow)els.sidePaneEyebrow.textContent=eyebrow;if(els.sidePaneTitle)els.sidePaneTitle.textContent=title;els.previewBadge.className=`preview-badge${badgeActive?' active':''}`;els.previewBadge.textContent=badge}
function shouldThrottleRelatedSetCovers(){const since=Date.now()-Number(state.lastBrowseScrollTs||0),velocity=Math.abs(Number(state.browseScrollVelocity||0)),foreground=state.thumbQueue.some(t=>t.role!=='set-cover'&&Number(t.priority??1)===0);return since<450||velocity>.06||foreground}
function scheduleRelatedSetCoverResume(delay=520){clearTimeout(state.relatedCoverResumeTimer);state.relatedCoverResumeTimer=setTimeout(()=>{state.relatedCoverResumeTimer=null;pumpThumbQueue();if(shouldThrottleRelatedSetCovers()){scheduleRelatedSetCoverResume(320);return}observeRelatedSetCovers(els.previewContent);pumpThumbQueue()},delay)}
let relatedCoverActivationRaf=0,relatedCoverActivationTimer=null;

function cachedMediaSetCover(group){
  if(!group?.members?.length)return null;
  const rep=mediaSetRepresentative(group);
  if(!rep)return null;
  const data=rep.a.media?.kind==='video'?state.videoThumbCache.get(previewKey(rep.a)):state.imageThumbCache.get(previewKey(rep.a));
  if(data?.url)return {item:rep,data};
  if(group.aggregate?.complete===group.members.length&&!state.unpreviewableMediaKeys.size&&!state.unsupportedMediaKeys.size)return null;
  for(const raw of group.members){
    const item=liveMediaSetItem(raw),a=item?.a;
    if(!a?.complete)continue;
    const cache=a.media?.kind==='video'?state.videoThumbCache.get(previewKey(a)):state.imageThumbCache.get(previewKey(a));
    if(cache?.url)return {item,data:cache};
  }
  return null;
}
function ensureRelatedCoverLoader(card,setKey,rep){
  if(!card||!rep?.a)return null;let holder=card.querySelector('.media-set-cover .thumb-loader');if(!holder){const cover=card.querySelector('.media-set-cover');if(!cover)return null;cover.querySelectorAll('.thumb-error,.video-play-overlay').forEach(n=>n.remove());cover.insertAdjacentHTML('afterbegin',`<div class="thumb-loader ${rep.a.media?.kind==='video'?'video-thumb-loader':''}" data-thumb-index="${rep.index}" data-thumb-role="set-cover" data-thumb-set-key="${escapeHtml(setKey)}"><span></span><small>Loading cover…</small></div>`);holder=cover.querySelector('.thumb-loader');state.relatedCoverStats.orphanRepairs++}
  const oldIndex=Number(holder.dataset.thumbIndex);if(!Number.isFinite(oldIndex)||oldIndex!==rep.index||holder.dataset.thumbRole!=='set-cover'||holder.dataset.thumbSetKey!==setKey){if(Number.isFinite(oldIndex))unregisterThumbnailHolder(oldIndex,'set-cover');holder.dataset.thumbIndex=String(rep.index);holder.dataset.thumbRole='set-cover';holder.dataset.thumbSetKey=setKey;state.relatedCoverStats.orphanRepairs++}
  registerThumbnailHolderNode(holder,rep.index,'set-cover');card.dataset.setCoverIndex=String(rep.index);card.dataset.setCoverState='pending';return holder;
}
function activateRelatedSetCovers({margin=500}={}){
  if(state.activeView!=='browse'||isAllPostsMode()||!state.groupRelatedMedia||!els.previewContent||!state.selectedGroup)return;state.relatedCoverStats.activationPasses++;
  const root=els.previewContent.getBoundingClientRect(),top=root.top-Math.max(0,Number(margin||0)),bottom=root.bottom+Math.max(0,Number(margin||0));
  for(const card of els.previewContent.querySelectorAll('.media-set-card[data-set-key]')){
    const r=card.getBoundingClientRect();if(r.bottom<=top||r.top>=bottom)continue;if(card.querySelector('.media-set-cover .thumb-img')||card.querySelector('.media-set-cover .thumb-error'))continue;
    const setKey=card.dataset.setKey,group=mediaSetGroupByKey(setKey);if(!group)continue;
    const cached=cachedMediaSetCover(group);if(cached){if(updateMediaSetCoverDom({setKey,index:cached.item.index,sourceArticleKey:articleKey(cached.item.a)},cached.item.index,cached.data,articleKey(cached.item.a)))state.relatedCoverStats.cachePaints++;continue}
    const rep=mediaSetRepresentative(group);if(!rep?.a?.complete)continue;ensureRelatedCoverLoader(card,setKey,rep);
    const visible=r.bottom>root.top&&r.top<root.bottom,distance=visible?0:Math.min(Math.abs(r.top-root.bottom),Math.abs(root.top-r.bottom)),qkey=relatedCoverTaskKey(setKey),tracked=state.thumbQueue.some(t=>t.qkey===qkey)||state.thumbActiveTasks.has(qkey);
    if(state.thumbQueued.has(qkey)&&!tracked)state.thumbQueued.delete(qkey);
    // Visible Related Media: call through even when this set is already queued. queueThumbnail() can
    // promote the existing set-key task from near/offscreen priority to visible
    // priority in place, rather than leaving it permanently classified offscreen.
    if(queueThumbnail(rep.index,visible?0:1,distance,'set-cover',{setKey}))state.relatedCoverStats.activationQueues++;
  }
  pumpThumbQueue();
}
function scheduleRelatedSetCoverActivation(delay=0){
  if(delay>0){clearTimeout(relatedCoverActivationTimer);relatedCoverActivationTimer=setTimeout(()=>{relatedCoverActivationTimer=null;scheduleRelatedSetCoverActivation(0)},delay);return}
  if(relatedCoverActivationRaf)return;relatedCoverActivationRaf=requestAnimationFrame(()=>{relatedCoverActivationRaf=0;activateRelatedSetCovers()});
}
function observeRelatedSetCovers(root=els.previewContent){
  if(isAllPostsMode()||!root)return;if(relatedSetObserver)relatedSetObserver.disconnect();
  relatedSetObserver=new IntersectionObserver(entries=>{const rootRect=els.previewContent.getBoundingClientRect();for(const entry of entries){if(!entry.isIntersecting)continue;const card=entry.target;if(!card.isConnected)continue;const setKey=card.dataset.setKey,group=mediaSetGroupByKey(setKey),rep=group?mediaSetRepresentative(group):null;if(!rep?.a)continue;const r=entry.boundingClientRect,visible=r.bottom>rootRect.top&&r.top<rootRect.bottom,distance=visible?0:Math.min(Math.abs(r.top-rootRect.bottom),Math.abs(rootRect.top-r.bottom));const loader=card.querySelector('.media-set-cover .thumb-loader');if(loader){loader.dataset.thumbIndex=String(rep.index);loader.dataset.thumbRole='set-cover';loader.dataset.thumbSetKey=setKey;registerThumbnailHolderNode(loader,rep.index,'set-cover');card.dataset.setCoverIndex=String(rep.index);card.dataset.setCoverState='pending';queueThumbnail(rep.index,visible?0:1,distance,'set-cover',{setKey})}if(shouldThrottleRelatedSetCovers())scheduleRelatedSetCoverResume()}},{root:els.previewContent,rootMargin:'350px 0px 700px 0px',threshold:.01});
  root.querySelectorAll('.media-set-card[data-set-key]').forEach(card=>relatedSetObserver.observe(card));
  // r10: physical visibility is checked immediately and card identity is authoritative;
  // transient representative-index/holder changes can no longer orphan a spinner.
  scheduleRelatedSetCoverActivation();
}
function relatedSetPaneSummaryMarkup(built){const individual=Number(built.ungroupedCount??built.ungrouped?.length??0);return`<div class="related-sets-summary"><strong>${built.groups.length.toLocaleString()} set${built.groups.length===1?'':'s'}</strong><span>${individual.toLocaleString()} individual${built.suppressedGroups?` • ${built.suppressedGroups.toLocaleString()} unavailable hidden`:''}</span></div>`}

function renderRelatedMediaPane(built=null,{incremental=false,changedKeys=null}={}){
  if(isAllPostsMode())return false;
  setBrowseSidePaneHeader('GROUPED SETS','Related Media',state.groupRelatedMedia?'LIVE':'OFF',state.groupRelatedMedia);
  const root=els.previewContent;
  root.className='preview-content related-sets-content';
  let empty='';
  if(!state.selectedGroup)empty=relatedSetPaneEmpty('grid','Choose a newsgroup','Related image and video sets discovered while browsing will appear here.');
  else if(!state.groupRelatedMedia)empty=relatedSetPaneEmpty('grid','Image Sets are off','Every image and video appears individually in the main browser. Turn on Image Sets to group numbered sequences here.');
  else{
    built??=state.mediaSetIndexValid?mediaSetIndexSnapshot():buildMediaSets(filteredArticles());
    const count=built.groups.length;
    setBrowseSidePaneHeader('GROUPED SETS','Related Media',`${count.toLocaleString()} SET${count===1?'':'S'}`,count>0);
    if(!count)empty=relatedSetPaneEmpty('◫','No Image Sets yet','Right-click a photo to group it, or browse for a numbered sequence.');
  }
  if(empty){
    resetRelatedMediaWindow();
    root.innerHTML=empty;
    return true;
  }
  const window=relatedMediaWindow;
  if(incremental&&window?.host.isConnected&&changedKeys?.size===0){
    root.querySelector('.related-sets-summary').outerHTML=relatedSetPaneSummaryMarkup(built);
    return true;
  }
  const groups=built.groups.sort((a,b)=>mediaSetNewestArticle(b)-mediaSetNewestArticle(a));
  const oldTop=root.scrollTop,anchor=oldTop>0?captureMediaWindowAnchor(window):null;
  if(!window?.host.isConnected||!incremental){
    if(window)for(const {node} of window.nodes.values())removeMediaWindowNode(window,node);
    root.innerHTML=relatedSetPaneSummaryMarkup(built)+'<div class="related-sets-list media-viewport"></div>';
    relatedMediaWindow=createMediaWindow(root,root.querySelector('.related-sets-list'),groups,{
      geometry:relatedMediaGeometry,key:group=>group.key,markup:mediaSetCard,
    });
  }else{
    root.querySelector('.related-sets-summary').outerHTML=relatedSetPaneSummaryMarkup(built);
    setMediaWindowItems(window,groups);
    for(const [key,{node}] of window.nodes){
      const group=built.groupMap.get(key);
      if(!group||(changedKeys&&!changedKeys.has(key)))continue;
      updateMediaSetCardInPlace(node,group);
      node.dataset.setNewest=String(mediaSetNewestArticle(group));
    }
  }
  paintMediaWindow(relatedMediaWindow);
  if(!anchor||!setMediaWindowPosition(relatedMediaWindow,anchor.key,anchor.offset)){
    root.scrollTop=oldTop;
    paintMediaWindow(relatedMediaWindow);
  }
  return true;
}
let galleryWindow=null,relatedMediaWindow=null;
// Keep the scrollbar representable in Chromium even when logical rows exceed
// its layout height. Visible card dimensions stay in unscaled pixels.
const MEDIA_WINDOW_SCROLL_LIMIT=16000000;

function setMediaWindowItems(window,items){
  window.items=[];
  window.positions.clear();
  window.boundary=null;
  window.checkedBoundary=0;
  window.sawNew=false;
  appendMediaWindowItems(window,items);
}
function appendMediaWindowItems(window,items){
  for(const item of items){
    window.positions.set(window.key(item),window.items.length);
    window.items.push(item);
  }
}
function createMediaWindow(root,host,items,options){
  const window={root,host,nodes:new Map(),positions:new Map(),...options};
  if(!root.hasAttribute('tabindex'))root.tabIndex=-1;
  setMediaWindowItems(window,items);
  return window;
}
function removeMediaWindowNode(window,node){
  if(node.contains(document.activeElement)&&window.root.hasAttribute('tabindex'))window.root.focus({preventScroll:true});
  for(const holder of node.querySelectorAll('[data-thumb-index],img[data-thumb-image-index]')){
    if(window.gallery)thumbObserver?.unobserve(holder);
    const key=thumbnailHolderRegistryKey(Number(holder.dataset.thumbIndex??holder.dataset.thumbImageIndex),holder.dataset.thumbRole||'item');
    if(state.thumbHolderRegistry.get(key)===holder)state.thumbHolderRegistry.delete(key);
  }
  if(!window.gallery)relatedSetObserver?.unobserve(node);
  node.remove();
}
function resetGalleryVirtualization(){
  if(galleryWindow){
    for(const {node} of galleryWindow.nodes.values())removeMediaWindowNode(galleryWindow,node);
  }
  galleryWindow=null;
}
function resetRelatedMediaWindow(){
  if(relatedSetObserver){relatedSetObserver.disconnect();relatedSetObserver=null;}
  if(relatedMediaWindow){
    for(const {node} of relatedMediaWindow.nodes.values())removeMediaWindowNode(relatedMediaWindow,node);
  }
  relatedMediaWindow=null;
}
function galleryGridGeometry(host){
  const style=getComputedStyle(host),gap=parseFloat(style.columnGap)||0;
  const min=parseFloat(style.getPropertyValue('--thumb-min'))||175;
  const width=host.clientWidth;
  const columns=Math.max(1,Math.floor((width+gap)/(min+gap)));
  const cardWidth=(width-gap*(columns-1))/columns;
  return {columns,gap,cardWidth,stride:cardWidth+52+gap};
}
function relatedMediaGeometry(host){
  const style=getComputedStyle(host),gap=parseFloat(style.rowGap)||8;
  const cardHeight=parseFloat(style.getPropertyValue('--related-card-height'))||96;
  return {columns:1,gap,cardWidth:host.clientWidth,stride:cardHeight+gap};
}
function mediaWindowLayout(window){
  const {host,root,items,boundary}=window;
  const {columns,gap,cardWidth,stride}=window.geometry(host);
  const markerHeight=boundary===null?0:44+gap;
  const before=boundary===null?items.length:boundary;
  const beforeRows=Math.ceil(before/columns),afterRows=Math.ceil((items.length-before)/columns);
  const split=beforeRows*stride,afterStart=split+markerHeight;
  const extent=Math.max(0,(beforeRows+afterRows)*stride+markerHeight-gap);
  const viewport=root.clientHeight,physical=Math.min(extent,MEDIA_WINDOW_SCROLL_LIMIT);
  const ratio=Math.max(1,(extent-viewport)/Math.max(1,physical-viewport));
  const position=index=>{
    const after=index>=before&&boundary!==null;
    const relative=after?index-before:index;
    return {top:(after?afterStart:0)+Math.floor(relative/columns)*stride,
      left:(relative%columns)*(cardWidth+gap)};
  };
  return {columns,cardWidth,stride,viewport,physical,ratio,position,split,before,beforeRows,afterRows,afterStart};
}
function mediaWindowScrollOffset(window){
  return window.root.getBoundingClientRect().top+window.root.clientTop-window.host.getBoundingClientRect().top;
}
function mediaWindowLogicalOffset(offset,layout){
  if(offset<0)return offset;
  const limit=Math.max(0,layout.physical-layout.viewport);
  return Math.min(offset,limit)*layout.ratio+Math.max(0,offset-limit);
}
function paintMediaWindow(window){
  if(!window?.host.isConnected||!window.host.clientWidth)return;
  const started=performance.now(),layout=mediaWindowLayout(window),{host,items,root}=window;
  const previous=window.layout;
  const resized=previous&&(previous.cardWidth!==layout.cardWidth||previous.viewport!==layout.viewport);
  const anchor=resized&&root.scrollTop>0?captureMediaWindowAnchor(window):null;
  window.layout=layout;
  const {columns,cardWidth,stride,viewport,physical,position,split,before,beforeRows,afterRows,afterStart}=layout;
  const height=physical+'px';
  if(host.style.height!==height)host.style.height=height;
  if(anchor&&setMediaWindowPosition(window,anchor.key,anchor.offset))return;
  const offset=mediaWindowScrollOffset(window),logical=mediaWindowLogicalOffset(offset,layout);
  const shift=offset-logical;
  const rowBudget=Math.floor(620/columns);
  const availableOverscan=Math.max(0,((rowBudget-3)*stride-viewport)/2);
  const overscan=window.gallery?Math.min(1800,Math.max(450,viewport*1.5),availableOverscan):480;
  const low=logical-overscan,high=logical+viewport+overscan;
  const ranges=[[0,before,beforeRows,0],[before,items.length,afterRows,afterStart]];
  const positions=[];
  for(const [start,end,rows,top] of ranges){
    const first=Math.max(0,Math.floor((low-top)/stride));
    const last=Math.min(rows,Math.ceil((high-top)/stride));
    for(let index=start+first*columns;index<Math.min(end,start+last*columns);index++)positions.push(index);
  }

  const keep=new Set(positions.map(index=>window.key(items[index])));
  for(const [key,{node}] of window.nodes){
    if(keep.has(key)&&node.parentElement===host)continue;
    removeMediaWindowNode(window,node);
    window.nodes.delete(key);
  }
  pruneWindowThumbnailQueue(window);
  if(window.marker){
    const visible=window.boundary!==null&&split>=low-stride&&split<=high;
    window.marker.hidden=!visible;
    if(visible)window.marker.style.top=(split+shift)+'px';
  }
  const added=[];
  let cursor=window.marker?window.marker.nextElementSibling:host.firstElementChild;
  for(const index of positions){
    const item=items[index],key=window.key(item);
    let entry=window.nodes.get(key);
    if(entry&&window.gallery&&(entry.item.a!==item.a||entry.item.index!==item.index)){
      if(cursor===entry.node)cursor=cursor.nextElementSibling;
      removeMediaWindowNode(window,entry.node);
      entry=null;
    }
    if(!entry){
      const template=document.createElement('template');
      template.innerHTML=window.markup(item);
      entry={item,node:template.content.firstElementChild};
      window.nodes.set(key,entry);
      added.push(entry.node);
    }
    const {node}=entry,point=position(index);
    if(node!==cursor)host.insertBefore(node,cursor);
    cursor=node.nextElementSibling;
    node.style.top=(point.top+shift)+'px';
    node.style.left=point.left+'px';
    node.style.width=cardWidth+'px';
  }
  if(added.length){
    if(window.gallery){
      for(const card of added){
        wireGalleryCards(card);
        wireThumbnailImages(card);
        observeThumbnails({reuse:true,root:card});
      }
      scheduleEmptyGalleryImageSweep();
    }else{
      for(const card of added){
        rebuildThumbnailHolderRegistry(card,{clear:false});
        wireMediaSetCards(card);
        wireThumbnailImages(card);
      }
      observeRelatedSetCovers(root);
    }
  }
  if(window.gallery)perfRecord('virtualize',performance.now()-started);
}
function pruneWindowThumbnailQueue(window){
  const role=window.gallery?'item':'set-cover';
  state.thumbQueue=state.thumbQueue.filter(task=>{
    if(task.role!==role||window.nodes.has(window.gallery?task.sourceArticleKey:task.setKey))return true;
    state.thumbQueued.delete(task.qkey);
    return false;
  });
}
function setMediaWindowPosition(window,key,offset=null,center=false){
  const index=window?.positions.get(key);
  if(index===undefined||!window.host.isConnected)return false;
  const layout=window.layout||mediaWindowLayout(window);
  const top=layout.position(index).top,physical=mediaWindowScrollOffset(window),logical=mediaWindowLogicalOffset(physical,layout);
  if(offset===null){
    if(center)offset=(layout.viewport-layout.stride)/2;
    else if(top<logical)offset=0;
    else if(top+layout.stride>logical+layout.viewport)offset=Math.max(0,layout.viewport-layout.stride);
    else{paintMediaWindow(window);return true;}
  }
  const desired=top-offset,limit=Math.max(0,layout.physical-layout.viewport);
  const physicalTarget=desired<0?desired:Math.min(desired,limit*layout.ratio)/layout.ratio+Math.max(0,desired-limit*layout.ratio);
  window.root.scrollTop+=physicalTarget-physical;
  paintMediaWindow(window);
  return true;
}
function updateGalleryBoundary(){
  const window=galleryWindow;
  if(!window||state.searchMode||(els.articleSort?.value||'newest')!=='newest')return;
  if(window.boundary!==null&&window.boundary<window.checkedBoundary)return;
  window.boundary=null;
  for(;window.checkedBoundary<window.items.length;window.checkedBoundary++){
    if(isArticleNew(window.items[window.checkedBoundary].a))window.sawNew=true;
    else if(window.sawNew){window.boundary=window.checkedBoundary++;return;}
  }
  if(window.sawNew)window.boundary=window.items.length;
}
function renderGallery(items){
  const built=state.groupRelatedMedia?buildMediaSets(items):null;
  const visible=built?.ungrouped||items;
  const empty=built?`<div class="grouped-main-empty"${visible.length?' hidden':''}><span><i class="ui-icon grid" aria-hidden="true"></i></span><strong>Grouped media moved to Related Media</strong><small>Continue scrolling to discover individual posts and more sets.</small></div>`:'';
  els.articlesList.innerHTML=`<div class="media-grid media-viewport"><div class="new-content-boundary" hidden><span>NEW SINCE LAST VISIT</span><small>Previously available posts continue below</small></div></div>${empty}${continuousSentinelMarkup()}`;
  const host=els.articlesList.querySelector('.media-viewport');
  galleryWindow=createMediaWindow(els.articlesList,host,visible,{
    gallery:true,geometry:galleryGridGeometry,key:item=>articleKey(item.a),
    markup:({a,index})=>galleryCard(a,index),marker:host.firstElementChild,
  });
  updateGalleryBoundary();
  renderRelatedMediaPane(built,{incremental:false});
  paintMediaWindow(galleryWindow);
}
// v3.7.12: never use a stale numeric card index to open a different article.
function stableGalleryCardIndex(card){
  if(!card)return -1;
  const stable=String(card.dataset.articleKey||'');
  let index=Number(card.dataset.index);
  if(!Number.isInteger(index)||index<0)index=-1;
  const current=index>=0?state.articles[index]:null;
  if(stable&&articleKey(current)!==stable){
    index=typeof loadedArticlePosition==='function'?loadedArticlePosition(stable):state.articles.findIndex(a=>a&&articleKey(a)===stable);
    if(index>=0){card.dataset.index=String(index);const button=card.querySelector('.card-download-btn');if(button)button.dataset.index=String(index);card.querySelectorAll('[data-thumb-image-index]').forEach(n=>n.dataset.thumbImageIndex=String(index));card.querySelectorAll('[data-thumb-index]').forEach(n=>n.dataset.thumbIndex=String(index));}
  }
  return index>=0&&state.articles[index]&&(!stable||articleKey(state.articles[index])===stable)?index:-1;
}
function stableGalleryCardArticle(card){const index=stableGalleryCardIndex(card);return index>=0?state.articles[index]:null}
// Only a confirmed browser decoder stall is escalated; normal delayed images
// remain eligible for the pre-existing thumbnail/fallback recovery path.
function armGalleryImageLoadWatchdog(img){
  if(!img||img.dataset.thumbWatchdogArmed==='1')return;
  img.dataset.thumbWatchdogArmed='1';
  const stableCard=img.closest('.media-card'),stable=String(stableCard?.dataset.articleKey||''),role=img.dataset.thumbRole||'item',group=state.selectedGroup,provider=state.providerId;
  if(role!=='item'||!stableCard||!stable)return;
  setTimeout(()=>{
    if(!img.isConnected||group!==state.selectedGroup||provider!==state.providerId)return;
    const card=img.closest('.media-card');if(card!==stableCard||card.dataset.articleKey!==stable)return;
    const index=stableGalleryCardIndex(card),a=index>=0?state.articles[index]:null;
    if(!a||a.media?.kind!=='image'||articleKey(a)!==stable)return;
    if(img.complete&&img.naturalWidth>0&&img.naturalHeight>0){handleThumbnailImageLoaded(img);return}
    // A card with an image element that has made no decoding progress for
    // 15 seconds must not remain an uninspectable dark rectangle indefinitely.
    if(!img.complete||!img.naturalWidth||!img.naturalHeight)recoverBrokenThumbnail(img);
  },15000);
}
// Rendering or virtualization may leave an empty thumbnail stage with no
// spinner and no image. Inspect only visible finished-image cards and never
// classify a normal loading/error holder or an offscreen card as corrupt.
function sweepEmptyGalleryImageStages(){
  let needsRescan=false;
  if(state.activeView!=='browse'||!els.articlesList||isAllPostsMode())return;
  const root=els.articlesList.getBoundingClientRect();
  for(const card of els.articlesList.querySelectorAll('.media-grid > .media-card[data-article-key]')){
    const rect=card.getBoundingClientRect();if(rect.bottom<root.top||rect.top>root.bottom)continue;
    const index=stableGalleryCardIndex(card),a=index>=0?state.articles[index]:null;
    if(!a||a.media?.kind!=='image'||!a.complete||state.unpreviewableMediaKeys.has(previewKey(a)))continue;
    const stage=card.querySelector('.thumb-stage');if(!stage)continue;
    const img=stage.querySelector('img.thumb-img');if(img){
      if(img.complete&&img.naturalWidth>0&&img.naturalHeight>0&&img.dataset.thumbLoadHandled!=='1')handleThumbnailImageLoaded(img);
      else if(!img.complete||!img.naturalWidth||!img.naturalHeight)armGalleryImageLoadWatchdog(img);
      continue;
    }
    if(stage.querySelector('.thumb-loader,.thumb-error,.post-placeholder,.video-placeholder'))continue;
    const since=Number(card.dataset.emptyImageStageSince||0);
    if(!since){card.dataset.emptyImageStageSince=String(Date.now());needsRescan=true;continue}
    if(Date.now()-since<5000){needsRescan=true;continue}
    const info={code:'missing_image_visual',label:'Unavailable image',message:'No thumbnail or image was rendered for this post.',retryable:false};
    rememberPreviewUnavailable(a,info);queueUnavailableMediaHide(a,index,'item');
  }
  if(needsRescan)scheduleEmptyGalleryImageSweep();
}
function scheduleEmptyGalleryImageSweep(){
  if(state.emptyImageSweepTimer)return;
  state.emptyImageSweepTimer=setTimeout(()=>{state.emptyImageSweepTimer=null;sweepEmptyGalleryImageStages();},6500);
}
function wireGalleryCards(root=els.articlesList){const cards=root?.matches?.('.media-card')?[root]:[...(root?.querySelectorAll?.('.media-card')||[])];cards.forEach(card=>{if(card.dataset.galleryWired==='1')return;card.dataset.galleryWired='1';card.addEventListener('click',e=>{if(e.target.closest('.card-download-btn,.thumb-retry'))return;{const index=stableGalleryCardIndex(card);if(index>=0)handleMediaSelectionClick(index,e)}});card.addEventListener('dblclick',e=>{if(e.target.closest('.card-download-btn,.thumb-retry'))return;const a=stableGalleryCardArticle(card);if(['image','video'].includes(a?.media?.kind)&&a.complete){e.preventDefault();state.activeMediaSetKey='';openMediaViewer(a)}});card.addEventListener('contextmenu',e=>{e.preventDefault();const a=stableGalleryCardArticle(card);if(!a)return;showContextMenu(e.clientX,e.clientY,articleMenuItems(a,{label:'Open viewer',icon:'expand',action:()=>{state.activeMediaSetKey='';openMediaViewer(a)}}))})});root.querySelectorAll('.card-download-btn').forEach(btn=>btn.onclick=e=>{e.stopPropagation();{const card=btn.closest('.media-card'),a=stableGalleryCardArticle(card);if(a)downloadItems([a],btn)}});root.querySelectorAll('[data-retry-thumb]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const card=btn.closest('.media-card'),index=stableGalleryCardIndex(card),a=index>=0?state.articles[index]:null;if(a)state.thumbFailureCache.delete(previewKey(a));renderArticles()})}
function activeThumbFailure(a){const key=previewKey(a),f=state.thumbFailureCache.get(key);if(!f)return null;if(Date.now()>Number(f.expires||0)){state.thumbFailureCache.delete(key);return null}return f}
function thumbFailureMarkup(f,kind,index){const retry=f.info?.retryable===false?'':`<button type="button" class="thumb-retry" data-retry-thumb="${index}">Retry</button>`;return `<div class="thumb-error cached-thumb-error"><span>!</span><small>${kind==='video'?'Video thumbnail unavailable':'Preview unavailable'}</small><em class="error-label">${escapeHtml(f.info?.label||'Preview unavailable')}</em>${retry}</div>`}
function updateNewContentBoundaryDom(){
  if(galleryWindow?.host.isConnected){updateGalleryBoundary();paintMediaWindow(galleryWindow);return;}
  if(listBlocks?.host.isConnected){updateListBoundary();return;}
  if(!els.articlesList||state.searchMode||(els.articleSort?.value||'newest')!=='newest'){els.articlesList?.querySelectorAll('.new-content-boundary').forEach(x=>x.remove());return}
  const nodes=[...els.articlesList.querySelectorAll('.media-card[data-index],.media-set-card[data-set-key],.article-row[data-index]:not(.binary-set-member),.binary-set-row[data-binary-set-key]')];els.articlesList.querySelectorAll('.new-content-boundary').forEach(x=>x.remove());if(!nodes.length)return;let sawNew=false,boundaryBefore=null;
  for(const node of nodes){let fresh=false;if(node.dataset.binarySetKey){const group=state.binarySetGroups.get(node.dataset.binarySetKey);fresh=!!group?.members?.some(x=>isArticleNew(x.a));}else if(node.dataset.setKey){const group=mediaSetGroupByKey(node.dataset.setKey);fresh=!!group?.members?.some(x=>isArticleNew(x.a));}else{const a=state.articles[Number(node.dataset.index)];fresh=isArticleNew(a)}if(fresh){sawNew=true;continue}if(sawNew){boundaryBefore=node;break}}
  if(!sawNew)return;const d=newContentBoundaryNode();if(boundaryBefore)boundaryBefore.parentElement.insertBefore(d,boundaryBefore);else{const sentinel=$('continuousSentinel');if(sentinel?.parentElement)sentinel.parentElement.insertBefore(d,sentinel);else nodes[nodes.length-1].parentElement.appendChild(d)}
}
function galleryCard(a,index){
  const key=articleKey(a),selected=state.selectedItems.has(key),prepared=state.previewCache.get(previewKey(a));const kind=a.media?.kind||'post';const complete=!!a.complete;const filename=a.media?.filename||a.subject;const dkey=itemDownloadKey(a);const downloaded=!!a.media&&state.downloadedIndex.has(dkey),queued=!!a.media&&state.queuedIndex.has(dkey);
  let visual='';
  if(kind==='image'&&complete){
    const thumb=state.imageThumbCache.get(previewKey(a)),failure=activeThumbFailure(a);
    if(prepared?.url)visual=`<img class="thumb-img" src="${prepared.url}" alt="${escapeHtml(filename)}" decoding="async" data-thumb-image-index="${index}" data-thumb-role="item" data-thumb-fallback="full">`;
    else if(thumb?.url)visual=`<img class="thumb-img" src="${thumb.url}" alt="${escapeHtml(filename)}" decoding="async" data-thumb-image-index="${index}" data-thumb-role="item">`;
    else if(photoGalleryNeedsProviderPassword())visual='<div class="post-placeholder"><small>Preview paused</small></div>';
    else visual=failure?thumbFailureMarkup(failure,kind,index):`<div class="thumb-loader" data-thumb-index="${index}" data-thumb-role="item"><span></span><small>Loading preview…</small></div>`;
  }else if(kind==='video'){
    const vthumb=state.videoThumbCache.get(previewKey(a)),failure=activeThumbFailure(a);
    if(vthumb?.url)visual=`<img class="thumb-img" src="${vthumb.url}" alt="Video thumbnail for ${escapeHtml(filename)}" decoding="async" data-thumb-image-index="${index}" data-thumb-role="item"><div class="video-play-overlay"><span><i class="ui-icon play" aria-hidden="true"></i></span></div>`;
    else if(complete)visual=failure?thumbFailureMarkup(failure,kind,index):`<div class="thumb-loader video-thumb-loader" data-thumb-index="${index}" data-thumb-role="item"><span></span><small>Loading video thumbnail…</small></div>`;
    else visual=`<div class="video-placeholder"><span><i class="ui-icon play" aria-hidden="true"></i></span><small>Incomplete multipart video</small></div>`;
  }else visual=`<div class="post-placeholder"><span><i class="ui-icon empty" aria-hidden="true"></i></span><small>No visual preview</small></div>`;
  const partTotal=Number(a.segment_total||a.segment_count||0),partCount=Number(a.segment_count||0);const partBadge=a.media&&partTotal>1&&!complete?`<span class="card-status warning" title="${partTotal-partCount} of ${partTotal} parts missing">Missing ${Math.max(1,partTotal-partCount)}</span>`:'';const status=downloaded?'<span class="downloaded-badge">Downloaded</span>':queued?'<span class="queued-badge">Queued</span>':'';
  return `<article class="media-card ${articleStatusClass(a)} ${a.media&&complete?'selectable':''} ${selected?'selected':''} ${state.selectedArticleKey===key?'active keyboard-active':''}" data-index="${index}" data-article-key="${escapeHtml(key)}" data-download-key="${escapeHtml(dkey)}" aria-selected="${selected?'true':'false'}" title="${escapeHtml(postTooltip(a))}">
    <div class="thumb-stage">${visual}<span class="kind-pill ${kind}">${kind.toUpperCase()}</span>${partBadge}${status}${articleStatusBadge(a)}
      ${a.media&&complete&&selected?'<span class="selection-check" aria-hidden="true"><i class="ui-icon check" aria-hidden="true"></i></span>':''}
      ${a.media&&complete?`<button class="card-download-btn" data-index="${index}" aria-label="Add to download queue" title="Add to download queue"><i class="ui-icon download" aria-hidden="true"></i></button>`:''}
    </div>
    <div class="media-card-info"><strong title="${escapeHtml(postTooltip(a))}">${escapeHtml(filename)}</strong><div><span>${formatBytes(a.bytes)}</span><span>${shortDate(a.date)}</span>${a.media_meta?.width&&a.media_meta?.height?`<span class="media-dims">${Number(a.media_meta.width).toLocaleString()}×${Number(a.media_meta.height).toLocaleString()}${a.media_meta.duration?' • '+formatDuration(a.media_meta.duration):''}</span>`:''}${a.media?.extension?`<span>${escapeHtml(String(a.media.extension).toUpperCase())}</span>`:''}</div></div>
  </article>`;
}
function normalizeBinarySetBase(raw){
  let base=String(raw||'').replace(/[._\- ]+$/,'').trim();
  base=base.replace(/\.(?:rar|zip|7z)$/i,'');
  return base.replace(/[._\- ]+$/,'').trim();
}
function cleanBinaryPackageTitle(raw){
  let title=String(raw||'').replace(/^\s*[\[({<]+|[\])}>]+\s*$/g,'').trim();
  title=title.replace(/^(?:\d{1,5}\s*(?:\/|of)\s*\d{1,5})\s*[-_. ]*/i,'');
  title=title.replace(/[._]+/g,' ').replace(/\s+-\s+/g,' - ').replace(/\s{2,}/g,' ').trim();
  title=title.replace(/^[-–— ]+|[-–— ]+$/g,'').trim();
  return title||String(raw||'Package').trim()||'Package';
}
function nameResolutionKey(a){return `${state.providerId}|${state.selectedGroup}|${articleKey(a)}`}
function filenameLooksObfuscated(filename,subject=''){
  const name=String(filename||'').replace(/^.*[\\/]/,'').trim(),rawStem=name.replace(/\.[^.]{1,8}$/,'').trim(),stem=rawStem.replace(/[._ -]+/g,'').trim();
  if(!name)return /\byenc\b/i.test(String(subject||''));
  if(/^[a-f0-9]{14,}$/i.test(stem)||/^[a-f0-9]{8}-[a-f0-9-]{18,}$/i.test(rawStem))return true;
  const compact=stem.replace(/[^a-z0-9]/gi,''),separators=(rawStem.match(/[._ -]/g)||[]).length;if(separators===0&&/^[a-z0-9]{28,}$/i.test(compact)&&(compact.match(/\d/g)||[]).length>=5)return true;
  if(compact.length>=20){const digits=(compact.match(/\d/g)||[]).length,vowels=(compact.match(/[aeiou]/gi)||[]).length;if(separators<=1&&digits>=4&&vowels/compact.length<.16)return true}
  return /(?:obfus|scrambl|random)/i.test(String(subject||''))&&/\byenc\b/i.test(String(subject||''));
}
function articleNeedsNameResolution(a,{manual=false}={}){
  if(!a)return false;const filename=String(a.media?.filename||''),deepUpgrade=!!(a.name_resolution?.confidence==='high'&&filenameLooksObfuscated(filename,a.subject)&&!a.name_resolution?.title_hint&&!a.name_resolution?.archive_checked);if(a.name_resolution?.confidence==='high'&&!deepUpgrade)return false;
  const hasRef=!!((a.segments||[]).length||a.article||a.message_id);if(!hasRef)return false;
  if(manual)return deepUpgrade||!!(filename||/\byenc\b/i.test(String(a.subject||''))||a.multipart);
  return deepUpgrade||(!filename?(/\byenc\b/i.test(String(a.subject||''))||!!a.multipart):filenameLooksObfuscated(filename,a.subject));
}
// v3.7.23: identity probes happen ONLY when a user presses Identify.
// No automatic 71,000-article BODY scan, bulk downloads, or guess-from-size.
function unknownArticleRequest(a){
  return{provider_id:state.providerId,group:articleGroup(a),item:nameResolutionPayload(a)};
}
async function inspectUnknownArticle(a,button=null){
  if(!a||!state.providerId||!articleGroup(a))return;
  const provider=state.providerId,group=articleGroup(a),old=button?.textContent;
  if(button){button.disabled=true;button.textContent='Inspecting…'}
  try{
    const result=await api('/api/articles/inspect-unknown',unknownArticleRequest(a),
      browseRequestOptions({timeoutMs:20000,timeoutMessage:'Article inspection timed out.'}));
    if(state.providerId!==provider||state.selectedGroup!==group)return;
    a.unknown_inspection=result;
    if(result.can_queue&&result.media){
      a.media={...result.media};loadedMediaSetEvidence=null;
      if(!a.name_resolution)a.name_resolution={source:result.media.type_inferred_from_signature?'Content signature (generated filename)':'yEnc header',confidence:result.media.generated_name?'medium':'high'};
    }
    state.selectedArticleKey=articleKey(a);
    renderArticles({preserveScroll:true,reason:'manual-binary-identification'});
    renderPreviewDetails(a,false);
    document.querySelector('.preview-pane')?.classList.add('open');
    const hint=result.signature?.label||result.yenc_filename||'format unknown';
    toast(`${result.status==='fragment'?'Fragment':result.status==='possible_complete'?'Possible complete binary':'Unidentified article'} • ${hint}`,
      result.status==='unknown_encoding'?'error':'success');
  }catch(e){toast(`Inspection failed: ${e.message}`,'error')}
  finally{if(button&&button.isConnected){button.disabled=false;button.textContent=old}}
}
async function saveUnknownFragment(a,button=null){
  if(!a||!state.providerId||!articleGroup(a))return;
  const old=button?.textContent;
  if(button){button.disabled=true;button.textContent='Saving…'}
  try{
    const r=await api('/api/articles/save-fragment',unknownArticleRequest(a),
      browseRequestOptions({timeoutMs:45000,timeoutMessage:'Article fragment fetch timed out.'}));
    toast(`Saved ${r.filename} (${formatBytes(r.size)}) in Unidentified Fragments. This may be only a fragment.`,'success');
  }catch(e){toast(`Fragment not saved: ${e.message}`,'error')}
  finally{if(button&&button.isConnected){button.disabled=false;button.textContent=old}}
}
function isUnresolvedDownloadCandidate(a){
  if(!a?.complete||a?.media||isUnresolvedMultipartFragment(a))return false;
  // v3.7.23: explicit NNTP BODY inspection can establish a possible complete
  // extensionless yEnc article. Never enable queueing for verified fragments.
  if(a.unknown_inspection)return !!a.unknown_inspection.can_queue;
  return !!(a.opaque_multipart||articleNeedsNameResolution(a,{manual:true}));
}
function applyNameResolutionResultToArticle(a,r){
  if(!a||!r?.resolved||!r.media?.filename)return false;const before=String(a.media?.filename||'');
  state.articleProjection=null;archiveProjection=null;loadedMediaSetEvidence=null;
  a.media={...r.media};a.name_resolution={source:r.source||'yEnc header',confidence:r.confidence||'high',original_filename:before,title_hint:r.title_hint||'',metadata_source:r.metadata_source||'',metadata_names:Array.isArray(r.metadata_names)?r.metadata_names:[],archive_source:r.archive_source||'',archive_names:Array.isArray(r.archive_names)?r.archive_names:[],title_source:r.title_source||r.metadata_source||r.archive_source||r.source||'yEnc header',archive_checked:!!r.archive_checked};delete a.raw_yenc_name;delete a.name_resolution_state;
  state.nameResolutionFailures.delete(nameResolutionKey(a));state.nameResolutionClassifications.delete(nameResolutionKey(a));return before!==String(r.media.filename||'');
}
function nameResolutionClassification(a){return a?state.nameResolutionClassifications.get(nameResolutionKey(a))||null:null}
function recordNameResolutionFailures(results){
  let retryable=0,permanent=0,opaque=0,noFilename=0,articleUnavailable=0,maxBackoff=0;const now=Date.now(),articlesByKey=new Map(state.articles.map(a=>[articleKey(a),a]));
  for(const r of results||[]){const clientKey=String(r?.client_key||'');if(!clientKey)continue;const key=`${state.providerId}|${state.selectedGroup}|${clientKey}`,code=String(r?.code||'');
    if(r?.resolved){state.nameResolutionFailures.delete(key);state.nameResolutionDeferred.delete(key);state.nameResolutionClassifications.delete(key);continue}
    if(r?.retryable||r?.deferred){const seconds=Math.max(2,Number(r?.backoff_seconds||5));state.nameResolutionAttempted.delete(key);state.nameResolutionFailures.delete(key);state.nameResolutionClassifications.delete(key);state.nameResolutionDeferred.set(key,{message:String(r?.error||'Provider temporarily unavailable'),until:now+seconds*1000,code:code||'transient'});retryable++;maxBackoff=Math.max(maxBackoff,seconds);continue}
    state.nameResolutionDeferred.delete(key);state.nameResolutionFailures.delete(key);
    if(['opaque_yenc_name','filename_not_supplied','probe_articles_missing','no_article_reference'].includes(code)){const kind=code==='opaque_yenc_name'?'opaque':code==='filename_not_supplied'?'not_supplied':'article_unavailable',info={kind,code,message:String(r?.error||'Filename classification unavailable'),rawName:String(r?.raw_yenc_name||'')};state.nameResolutionClassifications.set(key,info);const a=articlesByKey.get(clientKey);if(a){a.name_resolution_state=kind;if(info.rawName)a.raw_yenc_name=info.rawName}if(kind==='opaque')opaque++;else if(kind==='not_supplied')noFilename++;else articleUnavailable++;continue}
    state.nameResolutionClassifications.delete(key);state.nameResolutionFailures.set(key,String(r?.error||'Filename unavailable from article metadata'));permanent++;
  }
  if(retryable){state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,now+Math.max(2,maxBackoff)*1000)}
  return{retryable,permanent,opaque,noFilename,articleUnavailable,maxBackoff};
}
function nameResolutionCandidates({manual=false,limit=8,unresolvedOnly=false}={}){
  const out=[],now=Date.now();for(const a of state.articles){if(isSpamFiltered(a))continue;const key=nameResolutionKey(a),deferred=state.nameResolutionDeferred.get(key);if(deferred&&Number(deferred.until||0)>now)continue;if(deferred)state.nameResolutionDeferred.delete(key);if(state.nameResolutionAttempted.has(key)||!articleNeedsNameResolution(a,{manual}))continue;if(unresolvedOnly&&!isUnresolvedDownloadCandidate(a))continue;out.push(a);if(out.length>=limit)break}return out;
}
function automaticNameResolutionCandidates(limit=8){
  // In image/video views, respect a bounded name-probe budget; All Posts keeps
  // its established unbounded unresolved-binary recovery behavior.
  if(!isAllPostsMode()){
    if(state.nameResolutionAutoRemaining<=0)return{items:[],budgeted:false};
    const items=nameResolutionCandidates({limit:Math.min(limit,state.nameResolutionAutoRemaining)});
    return{items,budgeted:items.length>0};
  }
  const unresolved=nameResolutionCandidates({limit,unresolvedOnly:true});if(unresolved.length)return{items:unresolved,budgeted:false};
  if(state.nameResolutionAutoRemaining<=0)return{items:[],budgeted:false};
  const items=nameResolutionCandidates({limit:Math.min(limit,state.nameResolutionAutoRemaining)});return{items,budgeted:items.length>0};
}
function coalesceResolvedMultipartArticles(articles){
  const buckets=new Map(),passthrough=[];for(const a of articles){const mp=a?.multipart,filename=String(a?.media?.filename||'').trim(),segments=a?.segments||[];if(!a?.name_resolution||!mp||!filename||segments.length!==1){passthrough.push(a);continue}const key=`${articleGroup(a)}|${String(a.from||'').toLocaleLowerCase()}|${filename.toLocaleLowerCase()}|${Number(mp.total||0)}`;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(a)}
  const merged=[...passthrough];for(const members of buckets.values()){members.sort((a,b)=>Number(b.article||0)-Number(a.article||0));let current=[],seen=new Set(),lastTs=0;const flush=()=>{if(!current.length)return;if(current.length===1){merged.push(current[0]);current=[];seen=new Set();lastTs=0;return}const ordered=[...current].sort((a,b)=>Number(a.multipart?.part||1)-Number(b.multipart?.part||1)),first=ordered[0],total=Math.max(...ordered.map(a=>Number(a.multipart?.total||1))),parts=[...new Set(ordered.map(a=>Number(a.multipart?.part||1)))].sort((a,b)=>a-b),segments=ordered.flatMap(a=>(a.segments||[]).map(seg=>({...seg,part:Number(a.multipart?.part||seg.part||1)})));merged.push({...first,article:Math.max(...ordered.map(a=>Number(a.article||0))),segments,segment_count:parts.length,segment_total:total,complete:parts.length===total&&parts.every((n,i)=>n===i+1),bytes:ordered.reduce((n,a)=>n+Number(a.bytes||0),0),name_resolution:ordered.find(a=>a.name_resolution?.title_hint)?.name_resolution||first.name_resolution});current=[];seen=new Set();lastTs=0};for(const a of members){const part=Number(a.multipart?.part||1),ts=Date.parse(a.date||'');const repeat=seen.has(part),gap=lastTs&&Number.isFinite(ts)&&Math.abs(lastTs-ts)>36*60*60*1000;if(repeat||gap)flush();current.push(a);seen.add(part);if(Number.isFinite(ts))lastTs=ts}flush()}return merged;
}
function applyNameResolutionResults(results){
  recordNameResolutionFailures(results);const byKey=new Map((results||[]).filter(r=>r?.resolved&&r.media?.filename).map(r=>[String(r.client_key||''),r]));let changed=0;if(byKey.size){for(const a of state.articles){const r=byKey.get(articleKey(a));if(r&&applyNameResolutionResultToArticle(a,r))changed++}state.articles=coalesceResolvedMultipartArticles(state.articles);articleSummaryStats=null;sortArticles(false);invalidateGalleryThumbnailIndices()}return changed;
}
function scheduleObfuscatedNameResolution(){
  clearTimeout(state.nameResolutionTimer);state.nameResolutionTimer=null;if(state.browseStopped||!state.selectedGroup||state.searchMode||state.nameResolutionInFlight||state.smartBinaryPending)return;const now=Date.now(),delay=Math.max(420,state.nameResolutionBackoffUntil>now?state.nameResolutionBackoffUntil-now:0);
  // Looking through every loaded post takes a while, so it waits until the list is on screen.
  state.nameResolutionTimer=setTimeout(()=>{
    state.nameResolutionTimer=null;const next=automaticNameResolutionCandidates(8);
    if(!next.items.length){if(state.nameResolutionDeferred.size&&state.nameResolutionBackoffUntil>Date.now())state.nameResolutionTimer=setTimeout(()=>scheduleObfuscatedNameResolution(),delay+50);return}
    resolveObfuscatedNames({manual:false});
  },delay);
}
function nameResolutionPayload(a){return{client_key:articleKey(a),article:a.article,message_id:a.message_id,subject:a.subject,from:a.from,date:a.date,bytes:a.bytes,multipart:a.multipart,raw_yenc_name:a.raw_yenc_name||'',segments:segmentPayload(a)}}
function updateNameResolutionActivityDomInPlace(){
  const btn=els.articlesList?.querySelector('.binary-resolve-btn');if(btn){btn.disabled=!!(state.nameResolutionInFlight||state.smartBinaryPending);if(state.smartBinaryPending)btn.textContent='Reconstructing packages…';else if(state.nameResolutionInFlight)btn.textContent='Resolving names…';else btn.textContent='Resolve more names'}
  els.articlesList?.querySelectorAll('.article-row[data-index]').forEach(row=>{const a=state.articles[Number(row.dataset.index)];if(!a)return;const top=row.querySelector('.article-top'),existing=[...row.querySelectorAll('.name-resolved-chip.resolving')].find(x=>String(x.textContent||'').trim()==='RESOLVING…'),unresolved=!a.media&&isUnresolvedDownloadCandidate(a),attempted=unresolved&&state.nameResolutionAttempted.has(nameResolutionKey(a)),failure=unresolved?state.nameResolutionFailures.get(nameResolutionKey(a)):'',classification=unresolved?nameResolutionClassification(a):null,deferred=unresolved?state.nameResolutionDeferred.get(nameResolutionKey(a)):null,shouldResolve=!!(attempted&&state.nameResolutionInFlight&&!failure&&!classification&&!deferred);if(shouldResolve&&!existing&&top){const chip=document.createElement('span');chip.className='name-resolved-chip resolving';chip.textContent='RESOLVING…';top.appendChild(chip)}else if(!shouldResolve&&existing)existing.remove()});
}
function clearNameResolutionResultRenderQueue(){if(state.nameResolutionResultRenderTimer){clearTimeout(state.nameResolutionResultRenderTimer);state.nameResolutionResultRenderTimer=null}state.nameResolutionResultRenderDirty=false;state.nameResolutionResultRenderBatches=0;state.nameResolutionResultRenderGroup='';state.nameResolutionResultRenderProvider='';state.nameResolutionResultRenderFirstAt=0;state.nameResolutionResultRenderManual=false}
function nameResolutionResultRenderPolicy(){const manual=!!state.nameResolutionResultRenderManual;return{target:manual?3:2,softMs:manual?NAME_RESOLUTION_RENDER_MANUAL_SOFT_MS:NAME_RESOLUTION_RENDER_AUTO_SOFT_MS,maxMs:manual?NAME_RESOLUTION_RENDER_MANUAL_MAX_MS:NAME_RESOLUTION_RENDER_AUTO_MAX_MS}}
function flushNameResolutionResultRender(){if(state.nameResolutionResultRenderTimer){clearTimeout(state.nameResolutionResultRenderTimer);state.nameResolutionResultRenderTimer=null}if(!state.nameResolutionResultRenderDirty)return false;const group=state.nameResolutionResultRenderGroup,provider=state.nameResolutionResultRenderProvider,batches=Math.max(1,Number(state.nameResolutionResultRenderBatches||1)),firstAt=Number(state.nameResolutionResultRenderFirstAt||Date.now()),waitMs=Math.max(0,Date.now()-firstAt);state.nameResolutionResultRenderDirty=false;state.nameResolutionResultRenderBatches=0;state.nameResolutionResultRenderGroup='';state.nameResolutionResultRenderProvider='';state.nameResolutionResultRenderFirstAt=0;state.nameResolutionResultRenderManual=false;if(group!==state.selectedGroup||provider!==state.providerId||state.searchMode)return false;renderArticles({preserveScroll:true,reason:'name-resolution-batched-result'});perfRecord('name_resolution_batch',batches,true,{reason:batches>1?'coalesced':'single'});perfRecord('name_resolution_render_wait',waitMs,true,{reason:batches>1?'coalesced':'single'});return true}
function scheduleNameResolutionResultRenderFlush(){if(!state.nameResolutionResultRenderDirty)return false;const policy=nameResolutionResultRenderPolicy(),target=policy.target,age=Math.max(0,Date.now()-Number(state.nameResolutionResultRenderFirstAt||Date.now()));if(state.nameResolutionResultRenderBatches>=target||age>=policy.maxMs)return flushNameResolutionResultRender();if(state.nameResolutionResultRenderTimer)clearTimeout(state.nameResolutionResultRenderTimer);const delay=age<policy.softMs?policy.softMs-age:Math.min(250,policy.maxMs-age);state.nameResolutionResultRenderTimer=setTimeout(()=>{state.nameResolutionResultRenderTimer=null;scheduleNameResolutionResultRenderFlush()},Math.max(50,Math.ceil(delay)));return false}
function queueNameResolutionResultRender({manual=false}={}){const group=state.selectedGroup,provider=state.providerId;if(!group)return false;if((state.nameResolutionResultRenderGroup&&state.nameResolutionResultRenderGroup!==group)||(state.nameResolutionResultRenderProvider&&state.nameResolutionResultRenderProvider!==provider))clearNameResolutionResultRenderQueue();if(!state.nameResolutionResultRenderDirty){state.nameResolutionResultRenderFirstAt=Date.now();state.nameResolutionResultRenderManual=!!manual}else if(manual)state.nameResolutionResultRenderManual=true;state.nameResolutionResultRenderGroup=group;state.nameResolutionResultRenderProvider=provider;state.nameResolutionResultRenderDirty=true;state.nameResolutionResultRenderBatches=Math.max(0,Number(state.nameResolutionResultRenderBatches||0))+1;return scheduleNameResolutionResultRenderFlush()}
async function resolveNamesStream(payload, options, onItem){
  const path='/api/articles/resolve-names';
  return api(path,{...payload,stream:true},{...options,async readResponse(res){
    if(!res.headers?.get?.('Content-Type')?.includes('ndjson') || !res.body?.getReader)return res.json();
    const reader=res.body.getReader(), decoder=new TextDecoder(), results=[];
    let buffer='', summary;
    function consume(line){
      if(!line.trim())return;
      const msg=JSON.parse(line);
      if(msg.type==='item'){
        results.push(msg.result);
        onItem(msg.result);
      }else if(msg.type==='done'){
        const {type,...counts}=msg;
        summary=counts;
      }else if(msg.type==='error'){
        throw apiFailure(path,msg.error_code==='browse_cancelled'?422:500,msg);
      }
    }
    try{
      for(;;){
        const {value,done}=await reader.read();
        buffer+=decoder.decode(value,{stream:!done});
        const lines=buffer.split('\n');
        buffer=lines.pop();
        for(const line of lines)consume(line);
        if(done)break;
      }
      consume(buffer);
      if(!summary)throw new Error('Name resolution stream ended before the batch finished.');
      return {...summary,results,streamed:true};
    }catch(error){
      await reader.cancel().catch(()=>{});
      throw error;
    }finally{
      reader.releaseLock();
    }
  }});
}
async function resolveObfuscatedNames({manual=false}={}){
  if(state.nameResolutionInFlight||!state.selectedGroup)return;if(state.smartBinaryPending){if(manual)toast('NewzDeck is finishing package reconstruction first. Filename resolution will start automatically when that pass completes.');return}const session=activeBrowseSession,group=state.selectedGroup,providerId=state.providerId;
  const current=()=>session===activeBrowseSession&&group===state.selectedGroup&&providerId===state.providerId;
  const received=new Set();
  async function requestBatch(candidates,timeoutMessage){
    received.clear();
    const data=await resolveNamesStream(browsePayload({provider_id:providerId,group,items:candidates.map(nameResolutionPayload)}),
      browseRequestOptions({timeoutMs:75000,timeoutMessage}),result=>{
        if(!current())return;
        applyNameResolutionResults([result]);
        received.add(result.client_key);
        queueNameResolutionResultRender({manual});
      });
    if(current()){
      if(!data.results?.length)updateNameResolutionActivityDomInPlace();
      else if(!data.streamed){
        applyNameResolutionResults(data.results);
        queueNameResolutionResultRender({manual});
      }
    }
    return data;
  }
  if(manual){
    const initial=nameResolutionCandidates({manual:true,limit:Number.MAX_SAFE_INTEGER});if(!initial.length){toast('No unresolved loaded posts need a name probe.','success');return}
    let requested=0,resolved=0,failedBatches=0,transientRounds=0;state.nameResolutionInFlight=true;updateNameResolutionActivityDomInPlace();
    try{
      while(session===activeBrowseSession&&group===state.selectedGroup&&providerId===state.providerId){
        const now=Date.now();if(state.nameResolutionBackoffUntil>now)await new Promise(r=>setTimeout(r,Math.min(9000,state.nameResolutionBackoffUntil-now+75)));
        if(session!==activeBrowseSession)return;
        const candidates=nameResolutionCandidates({manual:true,limit:12});if(!candidates.length){if(state.nameResolutionDeferred.size&&transientRounds<4){transientRounds++;await new Promise(r=>setTimeout(r,600));continue}break}for(const a of candidates)state.nameResolutionAttempted.add(nameResolutionKey(a));requested+=candidates.length;updateNameResolutionActivityDomInPlace();
        try{
          const data=await requestBatch(candidates,'Name resolution took too long. NewzDeck will retry this batch instead of marking the remaining files unavailable.');if(!current())return;resolved+=Number(data.resolved||0);const transient=Number(data.retryable||0);if(transient){transientRounds++;const seconds=Math.max(2,Number(data.backoff_seconds||5));state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,Date.now()+seconds*1000);updateNameResolutionActivityDomInPlace();if(transientRounds>=4){toast('The provider is temporarily refusing or timing out on filename probes. NewzDeck paused instead of marking later files unavailable; it will retry automatically.');break}await new Promise(r=>setTimeout(r,seconds*1000+75));continue}transientRounds=0;
        }catch(e){if(!current()||e.code==='browse-cancelled')return;failedBatches++;for(const a of candidates){if(received.has(articleKey(a)))continue;const key=nameResolutionKey(a);state.nameResolutionAttempted.delete(key);state.nameResolutionDeferred.set(key,{message:String(e?.message||'Filename probe failed'),until:Date.now()+5000,code:'request_error'})}state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,Date.now()+5000);transientRounds++;queueNameResolutionResultRender({manual:true});if(transientRounds>=4)break}
        await new Promise(r=>setTimeout(r,60));
      }
      if(group===state.selectedGroup&&providerId===state.providerId){const prefix=`${providerId}|${group}|`,unavailable=[...state.nameResolutionFailures.keys()].filter(k=>k.startsWith(prefix)).length,deferred=[...state.nameResolutionDeferred.keys()].filter(k=>k.startsWith(prefix)).length,classifications=[...state.nameResolutionClassifications.entries()].filter(([k])=>k.startsWith(prefix)).map(([,v])=>v),opaque=classifications.filter(v=>v.kind==='opaque').length,noFilename=classifications.filter(v=>v.kind==='not_supplied').length,articleUnavailable=classifications.filter(v=>v.kind==='article_unavailable').length;const message=`Name resolution pass • ${resolved.toLocaleString()} resolved${opaque?` • ${opaque.toLocaleString()} obfuscated yEnc name${opaque===1?'':'s'}`:''}${noFilename?` • ${noFilename.toLocaleString()} with no yEnc filename`:''}${articleUnavailable?` • ${articleUnavailable.toLocaleString()} article-unavailable`:''}${unavailable?` • ${unavailable.toLocaleString()} other unavailable`:''}${deferred?` • ${deferred.toLocaleString()} deferred for retry`:''}${failedBatches?` • ${failedBatches.toLocaleString()} request error${failedBatches===1?'':'s'}`:''}.`;toast(message,resolved||opaque?'success':failedBatches?'error':'');}
    }finally{if(group===state.selectedGroup&&providerId===state.providerId)flushNameResolutionResultRender();state.nameResolutionInFlight=false;if(group===state.selectedGroup){updateNameResolutionActivityDomInPlace();scheduleObfuscatedNameResolution()}}
    return;
  }
  const now=Date.now();if(state.nameResolutionBackoffUntil>now){scheduleObfuscatedNameResolution();return}
  const next=automaticNameResolutionCandidates(8),candidates=next.items;if(!candidates.length)return;for(const a of candidates)state.nameResolutionAttempted.add(nameResolutionKey(a));if(next.budgeted)state.nameResolutionAutoRemaining=Math.max(0,state.nameResolutionAutoRemaining-candidates.length);state.nameResolutionInFlight=true;updateNameResolutionActivityDomInPlace();try{const data=await requestBatch(candidates,'Name resolution took too long. NewzDeck will retry this batch.');if(!current())return;if(Number(data.retryable||0)){const seconds=Math.max(2,Number(data.backoff_seconds||5));state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,Date.now()+seconds*1000)}}catch(e){if(!current()||e.code==='browse-cancelled')return;for(const a of candidates){if(received.has(articleKey(a)))continue;const key=nameResolutionKey(a);state.nameResolutionAttempted.delete(key);state.nameResolutionDeferred.set(key,{message:String(e?.message||'Filename probe failed'),until:Date.now()+5000,code:'request_error'})}state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,Date.now()+5000);queueNameResolutionResultRender()}finally{state.nameResolutionInFlight=false;if(group===state.selectedGroup){updateNameResolutionActivityDomInPlace();scheduleObfuscatedNameResolution()}}
}

function binaryNameResolutionInfo(members){
  const resolved=members.map(x=>x.a?.name_resolution).filter(Boolean);
  const withHint=resolved.reduce((best,r)=>r.title_hint&&(!best||
    archiveTitlePriority(r.title_source)>archiveTitlePriority(best.title_source))?r:best,null);
  return {resolved:!!resolved.length,hint:withHint?.title_hint||'',
    source:withHint?.title_source||withHint?.metadata_source||withHint?.archive_source||(resolved.length?'yEnc header':'')};
}
function archiveTitlePriority(source){
  if(source==='NFO sidecar'||source==='Text sidecar')return 3;
  if(source==='PAR2 index'||source==='PAR2 metadata')return 2;
  return source&&source!=='yEnc header'?1:0;
}

function binarySetDescriptor(a){
  const filename=String(a?.media?.filename||'').replace(/^.*[\\/]/,'').trim();if(!filename)return null;
  let base='',family='',order=0,volume=false,pattern='',m=null;
  if((m=filename.match(/^(.*?)[._\- ]part0*(\d{1,5})\.rar$/i))){base=m[1];family='RAR';order=Number(m[2]);volume=true;pattern='rar_part';}
  else if((m=filename.match(/^(.*?)\.r(\d{2,3})$/i))){base=m[1];family='RAR';order=Number(m[2])+2;volume=true;pattern='rar_legacy';}
  else if((m=filename.match(/^(.*?)\.rar$/i))){base=m[1];family='RAR';order=1;pattern='rar_main';}
  else if((m=filename.match(/^(.*?)\.z(\d{2,3})$/i))){base=m[1];family='ZIP';order=Number(m[2]);volume=true;pattern='zip_split';}
  else if((m=filename.match(/^(.*?)\.zip$/i))){base=m[1];family='ZIP';order=999999;pattern='zip_main';}
  else if((m=filename.match(/^(.*?\.7z)\.(\d{3,5})$/i))){base=m[1];family='7Z';order=Number(m[2]);volume=true;pattern='7z_split';}
  else if((m=filename.match(/^(.*?)\.7z$/i))){base=m[1];family='7Z';order=1;pattern='7z_main';}
  else if((m=filename.match(/^(.*?)\.vol(\d+)[+_](\d+)\.par2$/i))){base=m[1];family='PAR2';order=Number(m[2]);volume=true;pattern='par2_volume';}
  else if((m=filename.match(/^(.*?)\.par2$/i))){base=m[1];family='PAR2';order=1;pattern='par2_main';}
  else if((m=filename.match(/^(.*?)\.(\d{3,5})$/i))){base=m[1];family='SPLIT';order=Number(m[2]);volume=true;pattern='numeric_split';}
  else if((m=filename.match(/^(.*?)\.(sfv|nfo|srr|txt|nzb)$/i))){base=m[1];family='SIDECAR';order=999998;pattern='sidecar';}
  else return null;
  base=normalizeBinarySetBase(base);if(base.length<3)return null;
  const poster=String(a.from||'').trim().toLocaleLowerCase(),normalized=base.replace(/\s+/g,' ').toLocaleLowerCase();
  return{key:`${articleGroup(a)}|${poster}|${normalized}`,base,family,order,volume,pattern,filename};
}
function binarySetFamily(group){
  const families=new Set(group.members.map(x=>x.descriptor.family));
  if(families.has('RAR'))return'RAR archive set';if(families.has('7Z'))return'7-Zip archive set';if(families.has('ZIP'))return'ZIP archive set';if(families.has('PAR2')&&families.size===1)return'PAR2 recovery set';if(families.has('SPLIT'))return'Split binary set';return'Binary package';
}
function binaryMemberRole(x){const family=x?.descriptor?.family||'';return family==='PAR2'?'parity':family==='SIDECAR'?'sidecar':'payload'}
function missingOrdinalRanges(values,start=1){
  const orders=[...new Set(values.filter(Number.isSafeInteger))].sort((a,b)=>a-b);
  const ranges=[];
  let expected=start;
  for(const order of orders){
    if(order<expected)continue;
    if(order>expected)ranges.push([expected,order-1]);
    expected=order+1;
  }
  return ranges;
}
function binarySequenceHealth(group){
  const byPattern=new Map();
  for(const {descriptor} of group.members||[]){
    const orders=byPattern.get(descriptor.pattern)||[];
    if(!orders.length)byPattern.set(descriptor.pattern,orders);
    orders.push(descriptor.order);
  }
  const missing=[];
  let missingCount=0;
  const add=(pattern,start,format,required=null)=>{
    const values=byPattern.get(pattern);
    if(!values)return;
    if(required&&!byPattern.has(required[0])){missingCount++;missing.push(required[1]);}
    for(const [first,last] of missingOrdinalRanges(values,start)){
      missingCount+=last-first+1;
      for(let order=first;order<=last&&missing.length<8;order++)missing.push(format(order));
    }
  };
  add('rar_part',1,n=>`part${String(n).padStart(2,'0')}.rar`);
  add('rar_legacy',2,n=>`.r${String(n-2).padStart(2,'0')}`,['rar_main','.rar']);
  add('zip_split',1,n=>`.z${String(n).padStart(2,'0')}`,['zip_main','.zip']);
  add('7z_split',1,n=>`.7z.${String(n).padStart(3,'0')}`);
  add('numeric_split',1,n=>`.${String(n).padStart(3,'0')}`);
  return {missing,missingCount};
}
function binaryPackageHealth(group){
  const seq=binarySequenceHealth(group),members=group.members||[],incomplete=members.filter(x=>!isSelectableMedia(x.a)),payload=members.filter(x=>binaryMemberRole(x)==='payload'),parity=members.filter(x=>binaryMemberRole(x)==='parity'),sidecars=members.filter(x=>binaryMemberRole(x)==='sidecar'),hasPar2=parity.length>0;
  let level='good',label='Likely complete',detail='All loaded package files are complete and no internal archive-volume gaps were detected.';
  if(seq.missingCount){level='bad';label=`Missing ${seq.missingCount} volume${seq.missingCount===1?'':'s'}`;detail=`Detected archive gap${seq.missingCount===1?'':'s'}: ${seq.missing.slice(0,6).join(', ')}${seq.missingCount>6?'…':''}`;}
  else if(incomplete.length){level=hasPar2?'warn':'bad';label=hasPar2?'Incomplete • PAR2 present':'Incomplete articles';detail=`${incomplete.length} loaded file${incomplete.length===1?' is':'s are'} missing one or more Usenet segments${hasPar2?'; PAR2 recovery files are present in the package.':'.'}`;}
  else if(!payload.length){level='neutral';label='Recovery files';detail='This set contains recovery or sidecar files but no archive payload is loaded yet.';}
  if(group.structural&&group.structuralConfidence==='medium'&&!seq.missingCount&&!incomplete.length&&payload.length){level='warn';label='Probable package';detail=`${group.structuralReason||'Posting structure suggests these files belong together'}. Expand the package to verify before queueing.`;}
  return{level,label,detail,missing:seq.missing,missingCount:seq.missingCount,incomplete,payload,parity,sidecars,hasPar2,queueReady:!seq.missingCount&&!incomplete.length&&payload.length>0&&!(group.structural&&group.structuralConfidence==='medium')};
}
function partitionBinaryBucket(members){
  const ordered=[...members].sort((x,y)=>Number(y.a.article||0)-Number(x.a.article||0)),parts=[];let current=[],seen=new Set(),previousTs=0;
  const flush=()=>{if(current.length)parts.push(current);current=[];seen=new Set();previousTs=0};
  for(const x of ordered){const filename=x.descriptor.filename.toLocaleLowerCase(),ts=Date.parse(x.a.date||'');const repeated=seen.has(filename),largeGap=previousTs&&Number.isFinite(ts)&&Math.abs(previousTs-ts)>36*60*60*1000;if(repeated||largeGap)flush();current.push(x);seen.add(filename);if(Number.isFinite(ts))previousTs=ts;}
  flush();return parts;
}
function structuralFileOrdinal(a){
  const subject=String(a?.subject||''),filename=String(a?.media?.filename||''),cut=filename?subject.toLocaleLowerCase().indexOf(filename.toLocaleLowerCase()):-1,prefix=cut>=0?subject.slice(0,cut):subject.split(/\byenc\b/i)[0];
  const rx=/(?:\(|\[|\b)(\d{1,5})\s*(?:\/|of)\s*(\d{1,5})(?:\)|\]|\b)/ig,matches=[];let m;while((m=rx.exec(prefix))){const part=Number(m[1]),total=Number(m[2]);if(part>0&&part<=total&&total>1&&total<=10000)matches.push({part,total})}return matches.length?matches[0]:null;
}
function structuralBinaryDescriptor(a){
  const explicit=binarySetDescriptor(a);if(explicit)return explicit;const filename=String(a?.media?.filename||'').replace(/^.*[\\/]/,'').trim();if(!filename)return null;const ext=(filename.match(/\.([^.]+)$/)||[])[1]?.toLocaleLowerCase()||'',family=ext==='par2'?'PAR2':['sfv','nfo','srr','txt'].includes(ext)?'SIDECAR':ext==='rar'||/^r\d{2,3}$/.test(ext)?'RAR':ext==='zip'||/^z\d{2,3}$/.test(ext)?'ZIP':ext==='7z'?'7Z':/^\d{3,5}$/.test(ext)?'SPLIT':'FILE';return{key:'',base:filename,family,order:0,volume:false,pattern:'structural',filename};
}
function structuralSizePattern(members){
  const sizes=members.map(x=>Number(x.a.bytes||0)).filter(n=>n>=1024*1024).sort((a,b)=>a-b);if(sizes.length<3)return false;const median=sizes[Math.floor(sizes.length/2)]||1,similar=sizes.filter(n=>n/median>=.72&&n/median<=1.28).length;return similar/Math.max(1,sizes.length)>=.65;
}
function makeStructuralGroup(members,positionByIndex,{confidence='high',reason='Posting structure'}={}){
  members=[...members].sort((x,y)=>Number(y.a.article||0)-Number(x.a.article||0));const newest=members[0],firstPosition=Math.min(...members.map(x=>positionByIndex.get(x.index)??Number.MAX_SAFE_INTEGER)),nameResolution=binaryNameResolutionInfo(members),hint=nameResolution.hint||'';
  const title=hint?cleanBinaryPackageTitle(hint):'Obfuscated package',poster=String(newest?.a?.from||'').toLocaleLowerCase(),key=`structural|${articleGroup(newest.a)}|${poster}|${Number(newest.a.article||0)}|${members.length}`;
  const group={key,base:title,displayTitle:title,nameResolution,members,firstPosition,newest,bytes:members.reduce((n,x)=>n+Number(x.a.bytes||0),0),structural:true,structuralConfidence:confidence,structuralReason:reason};group.health=binaryPackageHealth(group);return group;
}
function buildStructuralBinarySets(items,usedKeys,positionByIndex){
  const candidates=[];for(const item of items){const a=item.a,key=articleKey(a);if(usedKeys.has(key)||!a?.media)continue;const filename=String(a.media.filename||''),hint=String(a.name_resolution?.title_hint||'');if(!hint&&!filenameLooksObfuscated(filename,a.subject))continue;const descriptor=structuralBinaryDescriptor(a);if(!descriptor)continue;candidates.push({...item,descriptor});}
  const groups=[],consumed=new Set();
  const hintBuckets=new Map();for(const x of candidates){const hint=String(x.a.name_resolution?.title_hint||'').trim();if(!hint)continue;const poster=String(x.a.from||'').trim().toLocaleLowerCase(),normalized=hint.replace(/[._ -]+/g,' ').trim().toLocaleLowerCase();const key=`${articleGroup(x.a)}|${poster}|${normalized}`;if(!hintBuckets.has(key))hintBuckets.set(key,[]);hintBuckets.get(key).push(x)}
  for(const members of hintBuckets.values()){for(const part of partitionBinaryBucket(members)){if(part.length<2)continue;const group=makeStructuralGroup(part,positionByIndex,{confidence:'high',reason:'Matching recovered archive/metadata title'});groups.push(group);for(const x of part)consumed.add(articleKey(x.a));}}
  const posterBuckets=new Map();for(const x of candidates){if(consumed.has(articleKey(x.a)))continue;const poster=String(x.a.from||'').trim().toLocaleLowerCase();if(!poster)continue;if(!posterBuckets.has(poster))posterBuckets.set(poster,[]);posterBuckets.get(poster).push(x)}
  for(const members of posterBuckets.values()){
    members.sort((x,y)=>Number(y.a.article||0)-Number(x.a.article||0));let current=[];
    const flush=()=>{if(current.length<3){current=[];return}const ordinals=current.map(x=>structuralFileOrdinal(x.a)).filter(Boolean),totals=new Map();for(const o of ordinals)totals.set(o.total,(totals.get(o.total)||0)+1);const bestTotal=[...totals.entries()].sort((a,b)=>b[1]-a[1])[0],ordinalStrong=!!bestTotal&&bestTotal[1]>=Math.max(2,Math.ceil(current.length*.5));const archiveSignals=current.filter(x=>['RAR','ZIP','7Z','SPLIT','PAR2'].includes(x.descriptor.family)).length,sizeStrong=structuralSizePattern(current);if(ordinalStrong||(current.length>=4&&archiveSignals>=Math.ceil(current.length*.6)&&sizeStrong)){const confidence=ordinalStrong?'high':'medium',reason=ordinalStrong?`Matching file counters (${bestTotal[0]} files)`:'Tight posting sequence with matching binary sizes';groups.push(makeStructuralGroup(current,positionByIndex,{confidence,reason}));for(const x of current)consumed.add(articleKey(x.a));}current=[]};
    let prev=null;for(const x of members){if(!prev){current=[x];prev=x;continue}const ts=Date.parse(x.a.date||''),pts=Date.parse(prev.a.date||''),timeGap=Number.isFinite(ts)&&Number.isFinite(pts)?Math.abs(pts-ts):0,articleGap=Math.abs(Number(prev.a.article||0)-Number(x.a.article||0)),sameWindow=(!timeGap||timeGap<=90*1000)&&articleGap<=800;if(!sameWindow)flush();current.push(x);prev=x}flush();
  }
  return groups;
}
function buildBinarySets(items){
  const buckets=new Map(),descriptorByKey=new Map(),positionByIndex=new Map(items.map((item,pos)=>[item.index,pos])),usedKeys=new Set();
  for(const item of items){const descriptor=binarySetDescriptor(item.a);if(!descriptor)continue;descriptorByKey.set(articleKey(item.a),descriptor);if(!buckets.has(descriptor.key))buckets.set(descriptor.key,[]);buckets.get(descriptor.key).push({...item,descriptor});}
  const groups=[];for(const[bucketKey,bucketMembers]of buckets){for(const members of partitionBinaryBucket(bucketMembers)){if(members.length<2||!members.some(x=>binaryMemberRole(x)==='payload'&&x.descriptor.volume))continue;members.sort((x,y)=>(x.descriptor.order-y.descriptor.order)||Number(y.a.article||0)-Number(x.a.article||0));const firstPosition=Math.min(...members.map(x=>positionByIndex.get(x.index)??Number.MAX_SAFE_INTEGER));const newest=members.reduce((best,x)=>Number(x.a.article||0)>Number(best.a.article||0)?x:best,members[0]);const base=members[0].descriptor.base,key=`${bucketKey}|${Number(newest.a.article||0)}`,nameResolution=binaryNameResolutionInfo(members);const group={key,base,displayTitle:cleanBinaryPackageTitle(nameResolution.hint||base),nameResolution,members,firstPosition,newest,bytes:members.reduce((n,x)=>n+Number(x.a.bytes||0),0)};group.health=binaryPackageHealth(group);groups.push(group);for(const x of members)usedKeys.add(articleKey(x.a));}}
  for(const group of buildStructuralBinarySets(items,usedKeys,positionByIndex)){groups.push(group);for(const x of group.members)descriptorByKey.set(articleKey(x.a),x.descriptor)}
  groups.sort((a,b)=>a.firstPosition-b.firstPosition);return{groups,descriptorByKey};
}

let archiveProjection=null;
const ARCHIVE_PAGE_SIZE=80;
const archivePanelState=new Map();
function currentArchivePanel(){
  const key=state.activeBrowserTabId||groupStateKey();
  if(!archivePanelState.has(key)){
    if(archivePanelState.size>=BROWSER_TAB_LIMIT)archivePanelState.delete(archivePanelState.keys().next().value);
    const tab=state.browserTabs.find(item=>item.id===key);
    const saved=tab?.view?.archive_completeness;
    const completeness=['hide-confirmed','hide-incomplete','all'].includes(saved)?saved:tab?.view?.show_missing_parts?'all':'hide-confirmed';
    archivePanelState.set(key,{offset:0,expanded:new Set(),completeness});
  }
  return archivePanelState.get(key);
}
function setArchiveCompleteness(value){
  const panel=currentArchivePanel();
  panel.completeness=value;panel.offset=0;
  const tab=state.browserTabs.find(item=>item.id===state.activeBrowserTabId);
  if(tab){tab.view={...tab.view,archive_completeness:value,show_missing_parts:value==='all'};saveUiSettings()}
  renderArticles({preserveScroll:false,reason:'archive-completeness'});
}
function archiveIdentity(members,related){
  const metadata=binaryNameResolutionInfo(members);
  if(metadata.hint)return metadata;
  for(const {a} of [...members,...related]){
    if(a.collection_name)return {hint:a.collection_name,source:'Collection metadata'};
    const subject=String(a.subject||'').split(/\byEnc\b/i)[0];
    const filename=a.media?.filename;
    const start=filename?subject.toLowerCase().indexOf(filename.toLowerCase()):-1;
    if(start<0)continue;
    const prefix=subject.slice(0,start).replace(/\[\s*\d+\s*\/\s*\d+\s*\]/g,'').replace(/[\s"'[\]:-]+$/g,'').trim();
    if(prefix.length>=5&&/[a-z]{3}/i.test(prefix)&&!/^alt\.binaries\./i.test(prefix))
      return {hint:prefix.slice(0,200),source:'Posted subject (suggested title)'};
  }
  return metadata;
}
function archiveGroups(articles){
  if(archiveProjection?.source===articles&&archiveProjection.length===articles.length)return archiveProjection.groups;
  const buckets=new Map(),extras=new Map(),groups=[];
  for(let index=0;index<articles.length;index++){
    const a=articles[index],descriptor=binarySetDescriptor(a);
    if(!descriptor)continue;
    const primary=['RAR','ZIP','7Z'].includes(descriptor.family);
    if(!primary&&!['PAR2','SIDECAR'].includes(descriptor.family))continue;
    const key=primary?`${descriptor.key}|${descriptor.family}`:descriptor.key;
    const target=primary?buckets:extras;
    if(!target.has(key))target.set(key,[]);
    target.get(key).push({a,index,descriptor});
  }
  const claims=new Map();
  for(const members of buckets.values()){
    const baseKey=members[0].descriptor.key;
    claims.set(baseKey,(claims.get(baseKey)||0)+1);
  }
  for(const [key,members] of buckets){
    const baseKey=members[0].descriptor.key;
    const parts=partitionBinaryBucket(members);
    for(const part of parts){
      part.sort((a,b)=>a.descriptor.order-b.descriptor.order);
      const first=part[0], context=first.descriptor;
      const extra=claims.get(baseKey)===1&&parts.length===1?(extras.get(baseKey)||[]):[];
      const related=extra.filter(item=>Math.abs(Date.parse(item.a.date)-Date.parse(first.a.date))<=36*60*60*1000);
      groups.push({key:`${state.providerId}|${key}|${articleKey(first.a)}`,first,index:first.index,family:context.family,
        title:archiveIdentity(part,related).hint||context.base,members:part,related});
    }
  }
  groups.sort((a,b)=>a.index-b.index);
  const sampleGroups=new WeakMap();
  for(const group of groups){
    const sample=archiveSampleMember(group.members,{sidecar:!!archiveSidecarCandidate(group.related)});
    if(sample)sampleGroups.set(sample.a,group);
  }
  archiveProjection={source:articles,length:articles.length,groups,sampleGroups};
  return groups;
}
function archiveMissingVolumeSummary(volumes,patterns){
  const notes=[];
  if(patterns.has('zip_split')&&!patterns.has('zip_main'))notes.push('missing .zip main volume');
  if(patterns.has('rar_legacy')&&!patterns.has('rar_main'))notes.push('missing .rar main volume');
  if(!volumes.length)return notes.join(', ');
  const ranges=missingOrdinalRanges(volumes.map(({descriptor})=>descriptor.order),patterns.has('rar_legacy')?2:1);
  if(ranges.length){
    const preview=ranges.slice(0,3).map(([start,end])=>start===end?String(start):`${start}–${end}`).join(', ');
    notes.push(`volume gaps ${preview}${ranges.length>3?` (+${ranges.length-3} more)`:''}`);
  }
  return notes.join('; ');
}
function archiveMissingEvidence(group){
  const incomplete=group.members.filter(({a})=>Number(a.segment_total)>1&&Number(a.segment_count)<Number(a.segment_total)).length;
  const volumes=group.members.filter(({descriptor})=>descriptor.volume);
  const patterns=new Set(group.members.map(({descriptor})=>descriptor.pattern));
  const missingVolumeRanges=archiveMissingVolumeSummary(volumes,patterns),possibleGap=!!missingVolumeRanges;
  const now=Date.now();
  const confirmed=group.members.some(({a})=>{
    const u=a.archiveUnavailable;
    return u&&u.expires>now&&(u.session===activeBrowseSession||(u.provider===state.providerId&&u.group===articleGroup(a)));
  });
  return {incomplete,possibleGap,missingVolumeRanges,confirmed};
}
function archiveStatusLabel(evidence){
  const base=evidence.confirmed?'Missing parts':evidence.incomplete||evidence.possibleGap?'Possible gaps':'No gaps found in checked headers';
  return evidence.missingVolumeRanges?`${base} (${evidence.missingVolumeRanges})`:base;
}
function renderArchiveList(){
  const root=els.articlesList,panel=currentArchivePanel();
  const query=state.articleSearchTerm.trim(),spamLevel=state.showFilteredSpam?0:state.spamFilterLevel;
  const visibleMember=articleFilter('all','',state.articleStatusFilter||'all',!!state.showBlockedPosters,spamLevel);
  const queryMatch=articleFilter('all',query,'all',true,0);
  const results=[];
  let hidden=0;
  for(const group of archiveGroups(state.articles)){
    const members=group.members.filter(({a})=>visibleMember(a));
    if(!members.length||!members.some(({a})=>queryMatch(a)))continue;
    const related=group.related.filter(({a})=>visibleMember(a));
    const visibleGroup={...group,members,related,first:members[0],title:archiveIdentity(members,related).hint||members[0].descriptor.base};
    const evidence=archiveMissingEvidence(group);
    if((panel.completeness!=='all'&&evidence.confirmed)||
      (panel.completeness==='hide-incomplete'&&(evidence.incomplete||evidence.possibleGap))){hidden++;continue}
    results.push({group:visibleGroup,members,evidence});
  }
  updateArticleSearchUi(results.length);
  panel.offset=Math.min(panel.offset,Math.max(0,Math.ceil(results.length/ARCHIVE_PAGE_SIZE)-1)*ARCHIVE_PAGE_SIZE);
  const rows=results.slice(panel.offset,panel.offset+ARCHIVE_PAGE_SIZE).map(({group,members,evidence},index)=>{
    const open=panel.expanded.has(group.key),details=open?archiveDetailsMarkup(group,members,visibleMember):'';
    const status=archiveStatusLabel(evidence),badgeClass=evidence.confirmed?'missing':evidence.incomplete||evidence.possibleGap?'gaps':'complete';
    const bytes=members.reduce((sum,{a})=>sum+Number(a.bytes||0),0);
    const originalBase=group.first?.descriptor?.base||'';
    const metadata=archiveIdentity(members,group.related);
    const originalNote=originalBase&&group.title!==originalBase?`<small class="archive-original-name">Posted as ${escapeHtml(originalBase)}${metadata.source?` • ${escapeHtml(metadata.source)}`:''}</small>`:'';
    return `<details class="binary-set-wrap archive-set" data-archive-row="${index}" ${open?'open':''}><summary class="binary-set-row" data-binary-set-key="${escapeHtml(group.key)}"><div class="archive-summary-main"><strong>${escapeHtml(group.title)}</strong>${originalNote}</div><div class="archive-summary-meta"><span>${group.family} • ${members.length} ${members.length===1?'volume':'volumes'} • ${formatBytes(bytes)}</span><span class="archive-badge ${badgeClass}">${escapeHtml(status)}</span></div></summary><div class="archive-details">${details}</div></details>`;
  });
  const emptyReveal=hidden>0?`<div class="archive-empty-actions"><button type="button" class="secondary-btn" id="archiveEmptyShowMissing">Show ${hidden} hidden ${hidden===1?'archive':'archives'}</button></div>`:'';
  const nav=results.length>ARCHIVE_PAGE_SIZE?`<div class="binary-summary-controls"><button type="button" class="ghost-btn" data-archive-step="-1" ${panel.offset?'':'disabled'} data-icon="left">Previous archives</button><span>${panel.offset+1}–${Math.min(results.length,panel.offset+ARCHIVE_PAGE_SIZE)} of ${results.length}</span><button type="button" class="ghost-btn" data-archive-step="1" ${panel.offset+ARCHIVE_PAGE_SIZE<results.length?'':'disabled'} data-icon="right" data-icon-end>Next archives</button></div>`:'';
  root.innerHTML=`<div class="binary-list-summary"><div class="binary-summary-copy"><strong>${results.length} ${results.length===1?'archive':'archives'}</strong><span id="archiveHiddenSummary">${hidden?`${hidden} hidden by archive completeness`:'From catalogued newsgroup headers'}</span></div></div>${rows.join('')||`<div class="empty-state"><h3>No archives match this view</h3><p>Adjust the filters or let the catalogue load more headers.</p>${emptyReveal}</div>`}${nav}${continuousSentinelMarkup()}`;
  const emptyBtn=root.querySelector('#archiveEmptyShowMissing');
  if(emptyBtn)emptyBtn.onclick=()=>{setArchiveCompleteness('all');$('archiveCompleteness')?.focus()};
  for(const button of root.querySelectorAll('[data-archive-step]'))button.onclick=()=>{
    panel.offset+=Number(button.dataset.archiveStep)*ARCHIVE_PAGE_SIZE;
    renderArticles({preserveScroll:false,reason:'archive-results-page'});
    root.querySelector('.archive-set summary')?.focus();
  };
  for(const element of root.querySelectorAll('[data-archive-row]')){
    const {group,members}=results[panel.offset+Number(element.dataset.archiveRow)];
    element.querySelector('summary').oncontextmenu=e=>{e.preventDefault();showContextMenu(e.clientX,e.clientY,browseMenuItems(members.map(x=>x.a)),e.currentTarget)};
    backgroundArchiveRows.set(element,{group,members,visibleMember});
    element.addEventListener('toggle',()=>{
      if(!element.isConnected)return;
      if(element.open){
        panel.expanded.add(group.key);
        if(panel.expanded.size>ARCHIVE_PAGE_SIZE)panel.expanded.delete(panel.expanded.values().next().value);
        const details=element.querySelector('.archive-details');
        if(!details.hasChildNodes())details.innerHTML=archiveDetailsMarkup(group,members,visibleMember);
      }else panel.expanded.delete(group.key);
    });
    element.addEventListener('click',event=>{
      const button=event.target.closest('[data-archive-inspect]');
      if(button)void inspectArchiveContents(group,members,button);
      const check=event.target.closest('[data-archive-check]');
      if(check)void checkArchiveAvailability(members,check);
      const nearby=event.target.closest('[data-archive-nearby]');
      if(nearby)void findNearbyArchiveParts(members,nearby);
      if(event.target.closest('[data-archive-easynews]'))openEasynewsSearch(group,members,element.querySelector('[data-archive-compare]'));
      const compare=event.target.closest('[data-archive-compare]');
      if(compare)compare.nextElementSibling.click();
    });
    element.addEventListener('change',event=>{
      const input=event.target.closest('[data-archive-candidate]');
      if(!input)return;
      const file=input.files?.[0];
      input.value='';
      if(file)void reviewArchiveNzb(group,members,file,input.previousElementSibling);
    });
  }
}
function archiveDetailsMarkup(group,members,visibleMember){
  const related=group.related.filter(({a})=>visibleMember(a));
  const names=[...new Set(members.flatMap(({a})=>a.name_resolution?.archive_names||[]))].slice(0,100);
  const metadata=binaryNameResolutionInfo(members);
  const sample=archiveSampleMember(members,{sidecar:!!archiveSidecarCandidate(group.related)}),result=sample?.a?.archive_inspection||members.find(({a})=>a.archive_inspection)?.a?.archive_inspection;
  const entries=Array.isArray(result?.entries)&&result.entries.length?result.entries:null;
  const coverage=result?.coverage||(names.length?'partial':'unavailable');
  const coverageLabel=coverage==='complete'?'Complete file list':coverage==='partial'?'Partial file list':coverage==='password_required'?'Password required':'Contents unavailable from loaded headers';
  const coverageClass=coverage==='complete'?'complete':coverage==='password_required'?'password':coverage==='partial'?'partial':'';
  const entryMarkup=entries
    ?`<div class="archive-entries-list">${entries.map(entry=>{
        const metaParts=[];
        if(typeof entry.size==='number')metaParts.push(formatBytes(entry.size));
        if(entry.mtime)metaParts.push(escapeHtml(entry.mtime));
        if(entry.encrypted)metaParts.push('Encrypted');
        return `<div class="archive-entry-row"><span class="archive-entry-path" title="${escapeHtml(entry.path||entry.name)}">${escapeHtml(entry.path||entry.name)}</span><span class="archive-entry-meta">${metaParts.join(' • ')}</span></div>`;
      }).join('')}</div>`
    :(names.length?`<div class="archive-entries-list">${names.map(name=>`<div class="archive-entry-row"><span class="archive-entry-path">${escapeHtml(name)}</span></div>`).join('')}</div>`:'');
  const inspectButton=sample&&(!names.length&&!entries||result?.error)?`<button type="button" class="mini-btn" data-archive-inspect>${result?'Retry inspection':'Inspect contents'}</button><div data-archive-inspect-status role="status">${result?.error?'Inspection failed':result?'No names found':'Not yet inspected'}</div>`:'';
  const noSample=!sample&&!result&&!names.length?'<p>A partial archive header and a related metadata file are unavailable in the loaded headers.</p>':'';
  const canSearchNearby=members.some(({a})=>!a.complete&&a.segments?.some(part=>part.article&&part.message_id));
  const easynews=state.settingsData?.easynews_web_enabled===true;
  return `<div class="binary-package-details"><div class="archive-section"><strong>Posted volumes</strong>${members.slice(0,100).map(({a,descriptor})=>`<div>${escapeHtml(descriptor.filename)}${a.complete?'':` • ${Number(a.segment_count)||0} of ${Number(a.segment_total)||'unknown'} Usenet parts loaded`}</div>`).join('')}${members.length>100?'<p>Showing the first 100 volumes.</p>':''}</div>${related.length?`<div class="archive-section"><strong>Recovery and sidecar files</strong>${related.slice(0,40).map(({descriptor})=>`<div>${escapeHtml(descriptor.filename)}</div>`).join('')}</div>`:''}<div class="archive-section"><div class="archive-section-head"><strong>${coverageLabel}</strong>${coverageClass?`<span class="archive-badge ${coverageClass}">${escapeHtml(coverage.replace('_',' '))}</span>`:''}${metadata.source?`<small>${escapeHtml(metadata.source)}</small>`:''}</div>${entryMarkup}${noSample}${result?.reason?`<p>${escapeHtml(result.reason)}</p>`:''}${result?.error?`<p>${escapeHtml(result.error)}</p>`:''}${inspectButton}</div><div class="archive-section"><div class="archive-actions-row"><button type="button" class="mini-btn" data-archive-check>Check availability</button>${canSearchNearby?'<button type="button" class="mini-btn" data-archive-nearby>Search nearby for parts</button>':''}<button type="button" class="mini-btn" data-archive-compare>Compare an NZB…</button><input type="file" accept=".nzb,application/x-nzb" data-archive-candidate hidden>${easynews?'<button type="button" class="mini-btn" data-archive-easynews>Search on Easynews…</button>':''}</div><div data-archive-check-status role="status"></div></div></div>`;
}
function updateEasynewsSearchControl(){
  $('easynewsGlobalSearchBtn')?.classList.toggle('hidden',state.settingsData?.easynews_web_enabled!==true);
}
function openEasynewsSearch(group=null,members=[],compareButton=null){
  const dialog=$('easynewsSearchDialog');
  if(!dialog||dialog.open)return;
  state.easynewsContext=group&&members.length?{group,members,compareButton}:null;
  const query=$('easynewsSearchQuery');
  const volume=members.find(({a})=>!a.complete);
  query.value=[group?.title||state.articleSearchTerm.trim(),volume?.descriptor.filename||''].filter(Boolean).join(' ');
  $('easynewsSearchStatus').textContent='';
  $('easynewsAlternateLink').classList.add('hidden');
  $('easynewsResumeRow')?.classList.toggle('hidden',!state.easynewsContext);
  dialog.showModal();
  query.focus();
}
async function launchEasynewsSearch(){
  const button=$('easynewsOpenBtn'),done=beginButtonActivity(button,'Opening…');
  const status=$('easynewsSearchStatus'),alternate=$('easynewsAlternateLink');
  try{
    const result=await api('/api/app/open-easynews',{});
    status.textContent=result.native
      ?'Opening Easynews with your saved browser settings.'
      :'The launcher is unavailable. You can explicitly open Easynews in your current browser.';
    alternate.classList.toggle('hidden',result.native);
  }catch(error){status.textContent=error.message}
  finally{done()}
}
function archiveActionAbort(statusEl,timeoutMs){
  archiveForegroundCount++;
  cancelBackgroundDetails();
  const controller=new AbortController();
  const parent=state.browseAbortController?.signal;
  const onParentAbort=()=>controller.abort();
  if(parent){
    if(parent.aborted)controller.abort();
    else parent.addEventListener('abort',onParentAbort,{once:true});
  }
  const container=statusEl?.closest('.archive-section')||statusEl?.parentElement;
  const row=container?.querySelector('.archive-actions-row')||container;
  let cancelBtn=null;
  if(row&&typeof document!=='undefined'){
    cancelBtn=document.createElement('button');
    cancelBtn.type='button';
    cancelBtn.className='mini-btn archive-cancel-btn';
    cancelBtn.textContent='Cancel';
    cancelBtn.onclick=()=>controller.abort();
    row.append(cancelBtn);
  }
  return {
    options:{timeoutMs,signal:controller.signal},
    signal:controller.signal,
    cleanup(){
      archiveForegroundCount--;
      parent?.removeEventListener?.('abort',onParentAbort);
      cancelBtn?.remove?.();
      scheduleBackgroundDetails();
      scheduleCatalogue();
    },
  };
}
async function findNearbyArchiveParts(members,button){
  const section=button.closest('.archive-section')||button.parentElement;
  const status=section.querySelector('[data-archive-check-status]');
  if(!activeBrowseSession||state.browseStopped){status.textContent='Refresh the group to search nearby headers.';return}
  const volume=members.find(({a})=>!a.complete&&a.segments?.some(part=>part.article&&part.message_id))?.a;
  if(!volume)return;
  const anchor=volume.segments.find(part=>part.article&&part.message_id),session=activeBrowseSession;
  const done=beginButtonActivity(button,'Searching nearby…');
  const action=archiveActionAbort(status,12000);
  try{
    const result=await api('/api/articles/archive-nearby',browsePayload({provider_id:state.providerId,group:articleGroup(volume),
      article:Number(anchor.article),segments:volume.segments.map(part=>({part:Number(part.part),message_id:part.message_id})),
    }),action.options);
    if(session!==activeBrowseSession||!status.isConnected)return;
    const checks=result.checks||[];
    const found=checks.some(check=>check.matches.length);
    const inspected=checks.some(check=>typeof check.headers==='number');
    status.textContent=found?'Possible parts found. Compare a matching NZB before queueing.'
      :inspected?'No candidates found for this volume in the checked ranges.':'No provider could check this volume.';
    for(const check of checks){
      const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
      const coverage=check.reason||`${check.headers} headers checked${check.range_complete?'':' (partial range)'}`;
      summary.textContent=`${check.provider} • ${coverage}${check.matches.length?` • ${check.matches.length} possible`:''}`;
      for(const candidate of check.matches){
        const item=document.createElement('li');
        item.textContent=`Part ${candidate.part} ${candidate.message_id}`;
        list.append(item);
      }
      if(check.matches.length){details.append(summary,list);status.append(details)}
      else if(summary.textContent){const p=document.createElement('p');p.textContent=summary.textContent;status.append(p)}
    }
  }catch(error){
    if(session===activeBrowseSession&&button.isConnected){
      status.textContent=action.signal.aborted?'Nearby header search cancelled.':error.message;
    }
  }finally{action.cleanup();done()}
}
async function reviewArchiveNzb(group,members,file,button){
  const section=button.closest('.archive-section')||button.parentElement;
  const status=section?.querySelector('[data-archive-check-status]');
  if(!activeBrowseSession||state.browseStopped){if(status)status.textContent='Refresh the group to compare an NZB.';return}
  if(state.currentNzbPreview){if(status)status.textContent='Close the current NZB review before opening another.';return}
  if(file.size>16*1024*1024){if(status)status.textContent='Choose an NZB smaller than 16 MB for archive comparison.';return}
  const session=activeBrowseSession,provider=state.providerId,signal=state.browseAbortController?.signal;
  const incomplete=members.filter(({a})=>!a.complete);
  const volumes=(incomplete.length?incomplete:members).slice(0,100).map(({a,descriptor})=>({
    filename:descriptor?.filename||a.media?.filename||a.subject||'',
    total:Number(a.segment_total)||0,
    segments:segmentPayload(a).map(part=>({part:Number(part.part),message_id:part.message_id})),
  }));
  const done=beginButtonActivity(button,'Comparing…');
  try{
    const preview=await uploadNzbForInspection(file,provider,signal);
    if(session!==activeBrowseSession||!button.isConnected)return;
    const result=await api('/api/articles/archive-recovery/review',browsePayload({
      provider_id:provider,group:articleGroup(members[0].a),token:preview.token,volumes,
    }),browseRequestOptions());
    if(session!==activeBrowseSession||!button.isConnected||state.currentNzbPreview)return;
    if(result.release_title&&result.matches?.length){
      const matched=(incomplete.length?incomplete:members)[result.matches[0].volume]?.a;
      if(matched){
        matched.name_resolution={...matched.name_resolution,title_hint:result.release_title,title_source:'NZB release metadata'};
        group.title=result.release_title;
        archiveProjection=null;
        const heading=button.closest('.archive-set')?.querySelector('.archive-summary-main strong');
        if(heading)heading.textContent=group.title;
      }
    }
    renderNzbPreview({...preview,archiveOrigin:button,archiveProvider:provider,archiveSession:session,archiveReview:{
      token:result.review,matches:result.matches,candidates:result.candidates||[],title:group.title,downloadProvider:result.download_provider,
    }});
    els.nzbCollectionName.focus();
  }catch(error){if(session===activeBrowseSession&&button.isConnected&&status)status.textContent=error.message}
  finally{done()}
}
function sampleArchiveAvailabilityIds(candidates,maxIds=32){
  const known=new Set();let unseenCount=0,totalExpected=0;
  for(const {a} of candidates){
    const loadedSegs=(a.segments||[]).filter(part=>part.message_id);
    const total=Math.max(Number(a.segment_total||0),loadedSegs.length);
    totalExpected+=total;
    unseenCount+=Math.max(0,total-loadedSegs.length);
    for(const part of loadedSegs)known.add(part.message_id);
  }
  const all=[...known],totalKnown=all.length,sampled=totalKnown>maxIds;
  const ids=sampled?Array.from({length:maxIds},(_,i)=>all[Math.round(i*(totalKnown-1)/Math.max(1,maxIds-1))]):all;
  return {ids,totalKnown,unseenCount,totalExpected,sampled};
}
async function checkArchiveAvailability(members,button){
  const section=button.closest('.archive-section')||button.parentElement;
  const status=section.querySelector('[data-archive-check-status]');
  if(!activeBrowseSession||state.browseStopped){status.textContent='Refresh the group to check availability.';return}
  const candidates=members;
  const {ids,totalKnown,unseenCount,totalExpected,sampled}=sampleArchiveAvailabilityIds(candidates);
  if(!ids.length){status.textContent='The missing parts have no known message IDs. Look for an NZB from the original post.';return}
  const session=activeBrowseSession,groupName=articleGroup(candidates[0].a);
  button.disabled=true;status.textContent='Checking known parts…';
  const action=archiveActionAbort(status,16000);
  try{
    const result=await api('/api/articles/archive-availability',browsePayload({provider_id:state.providerId,
      group:groupName,message_ids:ids}),action.options);
    if(session!==activeBrowseSession||!button.isConnected)return;
    const found=new Map(),absentIds=new Set();let unverified=0,unchecked=0;
    for(const part of result.parts||[]){
      if(part.provider)found.set(part.provider,(found.get(part.provider)||0)+1);
      else if(result.providers_considered>0&&part.checks?.length===result.providers_considered&&part.checks.every(check=>check.status==='absent'))absentIds.add(part.message_id);
      else if(part.checks?.some(check=>check.status==='unchecked'))unchecked++;
      else unverified++;
    }
    const labels=[...found].map(([name,count])=>`${count} found on ${name}`);
    if(absentIds.size)labels.push(`${absentIds.size} unavailable from checked providers`);
    if(unchecked)labels.push(`${unchecked} unchecked (timed out)`);
    if(unverified)labels.push(`${unverified} unverified`);
    if(unseenCount>0)labels.push(`${unseenCount} of ${totalExpected} segments unseen — search nearby headers or compare an NZB`);
    if(sampled)labels.push(`Sampled ${ids.length} of ${totalKnown.toLocaleString()} known parts (estimate)`);
    else if(!unseenCount&&candidates.some(({a})=>!a.complete))labels.push('Unseen parts can be checked after finding their message IDs or a matching NZB');
    status.textContent=labels.join(' • ')||'No parts could be verified.';
    for(const {a} of candidates){
      const missing=(a.segments||[]).some(part=>absentIds.has(`<${String(part.message_id||'').replace(/^<|>$/g,'')}>`));
      a.archiveUnavailable=missing?{provider:state.providerId,group:groupName,session,expires:Date.now()+60000}:null;
    }
    archiveProjection=null;
    const detailsEl=button.closest('details.archive-set');
    const summaryBadge=detailsEl?.querySelector('summary .archive-badge');
    if(summaryBadge&&absentIds.size){
      summaryBadge.className='archive-badge missing';
      summaryBadge.textContent='Missing parts';
      if(isArchiveMode()&&currentArchivePanel().completeness!=='all'){
        renderArticles({reason:'archive-availability'});
        $('archiveCompleteness')?.focus({preventScroll:true});
        toast(`${absentIds.size} unavailable ${absentIds.size===1?'part':'parts'}. Choose Show all archives to see the result.`);
      }
    }
  }catch(error){
    if(session===activeBrowseSession&&button.isConnected){
      status.textContent=action.signal.aborted?'Availability check cancelled.':error.message;
    }
  }finally{action.cleanup();if(button.isConnected)button.disabled=false}
}
function archiveSampleEligible(a){
  const total=Number(a.segment_total||1);
  if(total===1)return Number(a.bytes||0)>80*1024&&a.segments?.[0]?.article&&a.segments[0].message_id;
  return total>1&&a.segments?.some(s=>Number(s.part)===1&&s.article&&s.message_id);
}
function archiveSampleMember(members,{sidecar=false}={}){
  let later;
  for(const member of members){
    const {a,descriptor}=member;
    if(!archiveSampleEligible(a))continue;
    if(descriptor.order===1||descriptor.pattern==='zip_main')return member;
    if(descriptor.family==='RAR'&&(!later||descriptor.order<later.descriptor.order))later=member;
  }
  return later||(sidecar?members.find(({a})=>a.segments?.some(s=>s.article&&s.message_id)):undefined);
}
function archiveSidecarCandidate(related=[]){
  const priority=({descriptor})=>descriptor.pattern==='par2_main'?0:/\.par2$/i.test(descriptor.filename)?1:
    /\.nzb$/i.test(descriptor.filename)?2:/\.nfo$/i.test(descriptor.filename)?3:4;
  const item=related.filter(({a,descriptor})=>Number(a.segment_total||1)===1&&a.segments?.length===1&&a.bytes>0&&a.bytes<=64*1024
    &&a.segments[0].article&&a.segments[0].message_id&&/\.(?:par2|nzb|sfv|nfo|txt)$/i.test(descriptor?.filename||''))
    .sort((l,r)=>priority(l)-priority(r)||l.a.bytes-r.a.bytes)[0];
  if(!item)return null;
  const seg=item.a.segments[0];
  return {article:Number(seg.article),message_id:seg.message_id,filename:item.descriptor?.filename||''};
}
function archiveTailSegments(a,group){
  const descriptor=binarySetDescriptor(a),family=descriptor?.family;
  if(family!=='ZIP'&&family!=='7Z')return [];
  let vol=a,highest=descriptor.order;
  for(const {a:member,descriptor} of group?.members||[]){
    if(descriptor.family!==family)continue;
    if(family==='ZIP'&&descriptor.pattern==='zip_main'){vol=member;break}
    if(family==='7Z'&&descriptor.order>highest){vol=member;highest=descriptor.order}
  }
  const total=Number(vol.segment_total||1);
  const single=descriptor.pattern==='7z_split'&&vol!==a&&total===1;
  if(!Number.isSafeInteger(total)||(!single&&total<2))return [];
  const segment=part=>vol.segments?.find(s=>Number(s.part)===part&&
    Number.isSafeInteger(Number(s.article))&&Number(s.article)>0&&typeof s.message_id==='string'&&s.message_id.trim());
  const last=segment(total);
  if(!last)return [];
  return [total>2&&segment(total-1),last].filter(Boolean).map(s=>({
    article:Number(s.article),message_id:s.message_id,part:Number(s.part),total,...(single?{split_volume:true}:{})
  }));
}
function fetchArchiveContents(a,group,options,{background=false}={}){
  const sidecar=archiveSidecarCandidate(group?.related);
  const first=a.segments.find(s=>Number(s.part)===1&&s.article&&s.message_id)||
    (sidecar||Number(a.segment_total||1)===1?a.segments.find(s=>s.article&&s.message_id):null);
  if(!first?.article||!first?.message_id)return null;
  const rar=binarySetDescriptor(a)?.family==='RAR'&&a.segments.length>=2?a.segments
    .map(s=>({article:Number(s.article),message_id:s.message_id,part:Number(s.part)}))
    .filter(s=>Number.isSafeInteger(s.article)&&s.article>0&&Number.isSafeInteger(s.part)&&s.part>=2&&
      typeof s.message_id==='string'&&s.message_id.trim()).sort((l,r)=>l.part-r.part).slice(0,5000):[];
  const tail=archiveTailSegments(a,group);
  return api('/api/articles/archive-contents',browsePayload({provider_id:state.providerId,
    group:articleGroup(a),message_id:first.message_id,article:first.article,segment_total:Number(a.segment_total||1),
    background,...(sidecar?{sidecar}:{}),...(tail.length?{tail_segments:tail}:{}),...(rar.length?{rar_segments:rar}:{}),
  }),options);
}
function applyArchiveInspection(a,result,group=null){
  const index=loadedArticlePosition(articleKey(a));
  if(index<0)return;
  const current=state.articles[index];
  current.archive_inspection=result;
  current.archive_inspection_sidecar=archiveSidecarCandidate(group?.related)?.message_id||'';
  if(result.names?.length||result.title){
    const members=(archiveProjection?.sampleGroups.get(current)||archiveGroups(state.articles)
      .find(g=>g.members.some(member=>member.a===current)))?.members||[{a:current}];
    const existing=binaryNameResolutionInfo(members),source=result.title_source||result.source;
    const useExisting=existing.hint&&(!result.title||archiveTitlePriority(existing.source)>=archiveTitlePriority(source));
    const title=useExisting?existing.hint:result.title,titleSource=useExisting?existing.source:source;
    for(const {a:volume} of members){
      const resolution={...volume.name_resolution};
      if(result.par2)resolution.par2=result.par2;
      if(result.names?.length&&(volume===current||!resolution.archive_names?.length||result.coverage==='complete')){
        resolution.archive_names=result.names;
        resolution.archive_source=result.source;
      }
      if(title&&(!resolution.title_hint||archiveTitlePriority(titleSource)>archiveTitlePriority(resolution.title_source))){
        resolution.title_hint=title;
        resolution.title_source=titleSource;
      }
      volume.name_resolution=resolution;
    }
  }
  archiveProjection=null;
  if(!isArchiveMode())return;
  for(const row of els.articlesList.querySelectorAll('.archive-set')){
    const info=backgroundArchiveRows.get(row);
    if(!info?.members.some(member=>articleKey(member.a)===articleKey(a)))continue;
    const metadata=binaryNameResolutionInfo(info.members);
    if(metadata.hint&&metadata.hint!==info.group.title){
      info.group.title=metadata.hint;
      const title=row.querySelector('.archive-summary-main');
      title.querySelector('strong').textContent=metadata.hint;
      let original=title.querySelector('.archive-original-name');
      if(!original){original=document.createElement('small');original.className='archive-original-name';title.append(original)}
      original.textContent=`Posted as ${info.group.first.descriptor.base}${metadata.source?` • ${metadata.source}`:''}`;
    }
    const details=row.querySelector('.archive-details');
    if(row.open&&!details.contains(document.activeElement)&&!details.querySelector('.archive-cancel-btn')){
      details.innerHTML=archiveDetailsMarkup(info.group,info.members,info.visibleMember);
    }
  }
}
async function inspectArchiveContents(group,members,button){
  const a=archiveSampleMember(members,{sidecar:!!archiveSidecarCandidate(group.related)})?.a,session=activeBrowseSession;
  const status=button.parentElement.querySelector('[data-archive-inspect-status]');
  if(!a)return;
  if(!session||state.browseStopped){status.textContent='Refresh the group to inspect archive contents.';return}
  button.disabled=true;status.textContent='Reading archive header…';
  const action=archiveActionAbort(status,45000);
  try{
    const result=await fetchArchiveContents(a,group,action.options);
    if(!result||session!==activeBrowseSession)return;
    applyArchiveInspection(a,result,group);
    if(isArchiveMode()){
      renderArticles({reason:'archive-inspection'});
      const summary=[...els.articlesList.querySelectorAll('[data-binary-set-key]')].find(row=>row.dataset.binarySetKey===group.key);
      summary?.focus();
    }
  }catch(error){
    if(button.isConnected&&session===activeBrowseSession){
      const msg=action.signal.aborted?'Archive inspection cancelled.':error.message;
      a.archive_inspection={...(a.archive_inspection||{}),error:msg};
      status.textContent='Inspection failed — '+msg;button.textContent='Retry inspection';
    }
  }finally{action.cleanup();if(button.isConnected)button.disabled=false}
}

function binarySetSelectionState(group){const selectable=group.members.filter(x=>isSelectableMedia(x.a)),selected=selectable.filter(x=>state.selectedItems.has(articleKey(x.a))).length;return{selectable,selected,all:!!selectable.length&&selected===selectable.length,partial:selected>0&&selected<selectable.length};}
function binaryPackageExpandedMarkup(group){
  const h=group.health||binaryPackageHealth(group),missing=h.missing.length?`<span class="binary-package-warning"><b>Missing</b> ${escapeHtml(h.missing.slice(0,8).join(', '))}${h.missingCount>8?'…':''}</span>`:'';
  const resolved=group.nameResolution?.resolved?`<span class="binary-package-name-source"><b>Name source</b> ${escapeHtml(group.nameResolution.source||'yEnc header')}</span>`:'',structural=group.structural?`<span class="binary-package-name-source"><b>Grouping</b> ${escapeHtml(group.structuralReason||'Posting structure')} • ${escapeHtml(group.structuralConfidence||'probable')} confidence</span>`:'';
  return `<div class="binary-package-details"><span><b>Payload</b> ${h.payload.length.toLocaleString()}</span><span><b>PAR2</b> ${h.parity.length.toLocaleString()}</span><span><b>Sidecars</b> ${h.sidecars.length.toLocaleString()}</span><span><b>Header complete</b> ${(group.members.length-h.incomplete.length).toLocaleString()}/${group.members.length.toLocaleString()}</span>${resolved}${structural}${missing}<span class="binary-package-health-note ${h.level}">${escapeHtml(h.detail)}</span></div>`;
}
function binarySetRowMarkup(group){
  const sel=binarySetSelectionState(group),expanded=state.expandedBinarySets.has(group.key),health=group.health||binaryPackageHealth(group),poster=group.newest?.a?.from||'',date=group.newest?.a?.date||'',downloaded=group.members.filter(x=>state.downloadedIndex.has(itemDownloadKey(x.a))).length,queued=group.members.filter(x=>state.queuedIndex.has(itemDownloadKey(x.a))).length;
  const status=downloaded===group.members.length?'<span class="binary-set-state done">Downloaded</span>':queued?`<span class="binary-set-state">${queued}/${group.members.length} queued</span>`:'',resolved=group.nameResolution?.resolved?`<span class="binary-name-resolved" title="Recovered from ${escapeHtml(group.nameResolution.source||'yEnc header')}">NAME RESOLVED</span>`:'',structural=group.structural?`<span class="binary-name-resolved" title="${escapeHtml(group.structuralReason||'Connected by posting structure')}">STRUCTURAL MATCH</span>`:'';
  const queueTitle=health.queueReady?'Add every loaded file in this package to the download queue':health.detail;
  return `<div class="binary-set-wrap ${expanded?'expanded':''}" data-binary-set-wrap="${escapeHtml(group.key)}"><div class="binary-set-row ${sel.all?'selected':''} ${sel.partial?'partial':''}" data-binary-set-key="${escapeHtml(group.key)}" aria-selected="${sel.all?'true':'false'}"><button class="binary-set-expand" type="button" title="${expanded?'Collapse':'Show'} package files"><i class="ui-icon ${expanded?'down':'right'}" aria-hidden="true"></i></button><span class="binary-set-icon"><i class="ui-icon folder" aria-hidden="true"></i></span><div class="binary-set-main"><div class="binary-set-title"><span class="media-chip archive">PACKAGE</span><strong title="${escapeHtml(group.base)}">${escapeHtml(group.displayTitle)}</strong><span class="binary-set-count">${group.members.length.toLocaleString()} files</span><span class="binary-health ${health.level}" title="${escapeHtml(health.detail)}">${escapeHtml(health.label)}</span>${status}</div><div class="binary-set-meta"><span>${escapeHtml(binarySetFamily(group))}</span><span>${formatBytes(group.bytes)}</span><span>${shortDate(date)}</span>${health.hasPar2?'<span class="parity-meta">PAR2</span>':''}${resolved}${structural}<span class="poster">${escapeHtml(poster)}</span></div></div><button class="binary-set-select mini-btn" type="button">${sel.all?'Selected':sel.partial?`${sel.selected}/${sel.selectable.length} selected`:'Select package'}</button><button class="binary-set-queue icon-only" type="button" ${health.queueReady?'':'disabled'} title="${escapeHtml(queueTitle)}" data-icon="download">Download</button></div>${expanded?`${binaryPackageExpandedMarkup(group)}<div class="binary-set-members">${group.members.map(x=>articleRowMarkup(x.a,x.index,{member:true})).join('')}</div>`:''}</div>`;
}
function articleRowMarkup(a,index,{member=false}={}){
  const media=a.media,key=articleKey(a),selected=state.selectedItems.has(key),dkey=itemDownloadKey(a),downloaded=!!media&&state.downloadedIndex.has(dkey),queued=!!media&&state.queuedIndex.has(dkey),binaryMode=isAllPostsMode(),fragment=isUnresolvedMultipartFragment(a),queueable=!fragment&&isSelectableMedia(a),unresolved=!media&&isUnresolvedDownloadCandidate(a),attempted=unresolved&&state.nameResolutionAttempted.has(nameResolutionKey(a));
  const ext=String(media?.extension||'').toUpperCase(),opaque=!!a.opaque_multipart,chip=media?`<span class="media-chip ${media.kind}">${escapeHtml(binaryMode&&ext?ext:media.kind.toUpperCase())}</span>`:opaque?'<span class="media-chip archive">BINARY</span>':'<span class="media-chip file">POST</span>';
  const comp=Number(a.segment_total||0)>1?`<span class="completion ${a.complete?'':'incomplete'}">${Number(a.segment_count||0).toLocaleString()}/${Number(a.segment_total||0).toLocaleString()} segments</span>`:'';const check=queueable&&selected?'<span class="row-selection-check" aria-hidden="true"><i class="ui-icon check" aria-hidden="true"></i></span>':'';const dl=downloaded?'<span class="completion">Downloaded</span>':queued?'<span class="completion">Queued</span>':'';
  const filename=String(media?.filename||'').trim(),opaqueTitle=opaque?(a.complete?'Obfuscated multipart binary':'Incomplete multipart binary'):'',primary=binaryMode&&filename?filename:(opaqueTitle||a.subject||filename||'Post'),secondary=binaryMode&&String(a.subject||'').trim()&&String(a.subject||'').trim()!==primary?`<small title="${escapeHtml(a.subject||'')}">${escapeHtml(a.subject||'')}</small>`:'',failure=unresolved?state.nameResolutionFailures.get(nameResolutionKey(a)):'',classification=unresolved?nameResolutionClassification(a):null,deferred=unresolved?state.nameResolutionDeferred.get(nameResolutionKey(a)):null,resolving=!!(unresolved&&attempted&&state.nameResolutionInFlight&&!failure&&!classification&&!deferred),classificationChip=classification?.kind==='opaque'?`<span class="name-resolved-chip opaque" title="${escapeHtml(classification.rawName?`yEnc supplied the opaque/extensionless source name: ${classification.rawName}`:classification.message)}">OBFUSCATED NAME</span>`:classification?.kind==='not_supplied'?`<span class="name-resolved-chip unresolved" title="${escapeHtml(classification.message)}">NO FILENAME</span>`:classification?.kind==='article_unavailable'?`<span class="name-resolved-chip unresolved" title="${escapeHtml(classification.message)}">ARTICLE UNAVAILABLE</span>`:'',resolved=a.name_resolution?`<span class="name-resolved-chip" title="Recovered from ${escapeHtml(a.name_resolution.title_source||a.name_resolution.metadata_source||a.name_resolution.archive_source||a.name_resolution.source||'yEnc header')}">Resolved</span>`:classificationChip?classificationChip:failure?`<span class="name-resolved-chip unresolved" title="${escapeHtml(failure)}">NAME UNAVAILABLE</span>`:deferred?`<span class="name-resolved-chip resolving" title="${escapeHtml(deferred.message||'Provider temporarily unavailable')}">RETRYING…</span>`:resolving?'<span class="name-resolved-chip resolving">RESOLVING…</span>':'';
  const inspection=a.unknown_inspection||null;
  const inspectionBadge=inspection?.status==='fragment'?`<span class="name-resolved-chip unresolved" title="Decoded yEnc part ${Number(inspection.part)}/${Number(inspection.total)}; not a complete file">FRAGMENT ${Number(inspection.part)}/${Number(inspection.total)}</span>`:inspection?.status==='possible_complete'?'<span class="name-resolved-chip" title="Single yEnc article; download still requires verification">SINGLE ARTICLE</span>':inspection?.status==='unknown_encoding'?'<span class="name-resolved-chip unresolved">TYPE UNKNOWN</span>':'';
  const inspectAction=binaryMode&&!member&&(!media||inspection)?`<button class="article-row-inspect mini-btn" type="button" data-index="${index}" title="Inspect a bounded NNTP BODY prefix for yEnc metadata and file signatures">Identify</button>`:'';
  const fragmentAction=binaryMode&&!member&&inspection?.can_save_fragment&&inspection?.status==='fragment'?`<button class="article-row-save-fragment mini-btn" type="button" data-index="${index}" title="Save only this decoded yEnc article as a .part file (4 MB maximum)">Save .part</button>`:'';
  const action=binaryMode&&!member?(queueable?`<button class="article-row-download mini-btn${unresolved&&(failure||classification?.kind==='not_supplied'||classification?.kind==='article_unavailable')?'':' icon-only'}" data-icon="download" type="button" data-index="${index}" title="${unresolved?(classification?.kind==='opaque'?'Download this binary; NewzDeck will preserve the opaque yEnc token and infer the file type after transfer':'NewzDeck will try the yEnc filename first and fall back safely if necessary'):'Add this binary to the download queue'}">${unresolved&&(failure||classification?.kind==='not_supplied'||classification?.kind==='article_unavailable')?'Download anyway':'Download'}</button>`:(fragment?'<span class="binary-row-incomplete">Unresolved fragment</span>':!a.complete?'<span class="binary-row-incomplete">Incomplete</span>':'')):'';
  return `<div class="article-row ${member?'binary-set-member':''} ${articleStatusClass(a)} ${queueable?'selectable':''} ${selected?'selected':''} ${state.selectedArticleKey===key?'active keyboard-active':''}" data-index="${index}" data-download-key="${escapeHtml(dkey)}" aria-selected="${selected?'true':'false'}" title="${escapeHtml(postTooltip(a))}"><div class="article-top">${chip}<div class="article-subject"><span title="${escapeHtml(postTooltip(a))}">${escapeHtml(primary)}</span>${secondary}</div>${resolved}${inspectionBadge}${articleStatusBadge(a)}${check}${inspectAction}${fragmentAction}${action}</div><div class="article-meta"><span>${shortDate(a.date)}</span><span>${formatBytes(a.bytes)}</span><span class="poster">${escapeHtml(a.from)}</span>${opaque?`<span class="opaque-grouping">Grouped by ${escapeHtml(a.opaque_grouping||'yEnc part counter')}</span>`:''}${comp}${dl}</div></div>`;
}
function renderBinarySetPreview(group){
  if(!group)return;const sel=binarySetSelectionState(group),health=group.health||binaryPackageHealth(group),names=group.members.slice(0,8).map(x=>x.a.media?.filename||x.a.subject||'File');els.previewBadge.className='preview-badge active';els.previewBadge.textContent='BINARY PACKAGE';els.previewContent.className='preview-content';els.previewContent.innerHTML=`<div class="preview-details binary-set-preview"><h3>${escapeHtml(group.displayTitle||group.base)}</h3><div class="preview-meta-grid"><div class="meta-card"><label>Package</label><b>${escapeHtml(binarySetFamily(group))}</b></div><div class="meta-card"><label>Files</label><b>${group.members.length.toLocaleString()}</b></div><div class="meta-card"><label>Total size</label><b>${formatBytes(group.bytes)}</b></div><div class="meta-card"><label>Health</label><b>${escapeHtml(health.label)}</b></div></div><div class="binary-set-preview-files">${names.map(n=>`<span>${escapeHtml(n)}</span>`).join('')}${group.members.length>names.length?`<em>+ ${(group.members.length-names.length).toLocaleString()} more files</em>`:''}</div><button id="selectPreviewBinarySet" class="preview-action">${sel.all?'Clear package selection':'Select complete package'}</button><button id="downloadPreviewBinarySet" data-icon="download" class="preview-download" ${health.queueReady?'':'disabled'}>Add package to queue</button><p class="preview-note">${escapeHtml(health.detail)} Package health is based on headers currently loaded in this newsgroup and can improve as older headers are loaded.</p></div>`;$('selectPreviewBinarySet')?.addEventListener('click',()=>toggleBinarySetSelection(group));$('downloadPreviewBinarySet')?.addEventListener('click',e=>downloadItems(group.members.map(x=>x.a),e.currentTarget));
}
function toggleBinarySetSelection(group){const sel=binarySetSelectionState(group),clear=sel.all;for(const x of sel.selectable){const key=articleKey(x.a);if(clear)state.selectedItems.delete(key);else state.selectedItems.set(key,x.a)}if(!clear&&sel.selectable.length)state.selectionAnchorKey=articleKey(sel.selectable[0].a);updateSelectionBar();updateSelectionDomInPlace();renderBinarySetPreview(group);}
function wireArticleRows(root=els.articlesList){root.querySelectorAll('.article-row').forEach(r=>{r.onclick=e=>{if(e.target.closest('button'))return;handleMediaSelectionClick(Number(r.dataset.index),e)};r.ondblclick=e=>{const a=state.articles[Number(r.dataset.index)];if(['image','video'].includes(a?.media?.kind)&&a.complete){e.preventDefault();state.activeMediaSetKey='';openMediaViewer(a)}};r.oncontextmenu=e=>{e.preventDefault();const a=state.articles[Number(r.dataset.index)];if(!a)return;showContextMenu(e.clientX,e.clientY,articleMenuItems(a,{label:'Preview / details',icon:'info',action:()=>{handleMediaSelectionClick(Number(r.dataset.index),e);renderPreviewDetails(a,true)}}))}});root.querySelectorAll('.article-row-download').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const a=state.articles[Number(btn.dataset.index)];if(a)downloadItems([a],btn)});root.querySelectorAll('.article-row-inspect').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const a=state.articles[Number(btn.dataset.index)];if(a)inspectUnknownArticle(a,btn)});root.querySelectorAll('.article-row-save-fragment').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const a=state.articles[Number(btn.dataset.index)];if(a)saveUnknownFragment(a,btn)});}
// List rows have different heights, so they are drawn in blocks. A block far from view
// keeps its height and drops its rows, so a long list costs no more than a short one.
const LIST_BLOCK_ROWS=100;
let listBlocks=null;
function resetListBlocks(){listBlocks?.observer.disconnect();listBlocks=null}
function listUnitMarkup(unit){return unit.type==='group'?binarySetRowMarkup(unit.group):articleRowMarkup(unit.item.a,unit.item.index)}
function renderListBlocks(host,units){
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const block=listBlocks?.byNode.get(entry.target);
      if(block)(entry.isIntersecting?mountListBlock:unmountListBlock)(block);
    }
  },{root:els.articlesList,rootMargin:'1500px 0px'});
  listBlocks={host,observer,units,blocks:[],byNode:new Map(),byRow:new Map(),boundary:-1};
  const fragment=document.createDocumentFragment();
  for(let start=0;start<units.length;start+=LIST_BLOCK_ROWS){
    const node=document.createElement('div'),block={node,start,end:Math.min(units.length,start+LIST_BLOCK_ROWS),mounted:false};
    node.className='list-block';
    for(let i=start;i<block.end;i++){
      const unit=units[i];
      if(unit.type==='group'){
        listBlocks.byRow.set(unit.group.key,block);
        for(const member of unit.group.members)if(!listBlocks.byRow.has(member.index))listBlocks.byRow.set(member.index,block);
      }else listBlocks.byRow.set(unit.item.index,block);
    }
    listBlocks.blocks.push(block);listBlocks.byNode.set(node,block);fragment.appendChild(node);
  }
  host.appendChild(fragment);
  const [first,...rest]=listBlocks.blocks;
  if(!first)return;
  mountListBlock(first);
  const rowHeight=rest.length?(first.node.offsetHeight/(first.end-first.start)||60):0;
  for(const block of rest)block.node.style.height=Math.round(rowHeight*(block.end-block.start))+'px';
  for(const block of listBlocks.blocks)observer.observe(block.node);
}
function mountListBlock(block){
  if(block.mounted||!listBlocks)return;
  block.mounted=true;
  const before=block.node.getBoundingClientRect(),above=before.bottom<=els.articlesList.getBoundingClientRect().top;
  block.node.innerHTML=listBlocks.units.slice(block.start,block.end).map(listUnitMarkup).join('');
  block.node.style.height='';
  wireArticleRows(block.node);wireBinarySetRows(block.node);
  placeListBoundary(block);
  // Rows above the view may be taller or shorter than estimated. Keep the view still.
  if(above)els.articlesList.scrollTop+=block.node.getBoundingClientRect().height-before.height;
}
function unmountListBlock(block){
  // A block holding the keyboard focus stays, so the focus is not lost.
  if(!block.mounted||block.node.contains(document.activeElement))return;
  block.node.style.height=block.node.getBoundingClientRect().height+'px';
  block.node.textContent='';
  block.mounted=false;
}
function listRowNode(index){
  const block=listBlocks?.host.isConnected?listBlocks.byRow.get(index):null;
  if(block)mountListBlock(block);
  return els.articlesList.querySelector(typeof index==='number'?`[data-index="${index}"]`:`.binary-set-row[data-binary-set-key="${CSS.escape(index)}"]`);
}
function placeListBoundary(block){
  const position=listBlocks.boundary;
  if(position<block.start||position>=block.end||!block.mounted)return;
  block.node.insertBefore(newContentBoundaryNode(),block.node.children[position-block.start]||null);
}
function updateListBoundary(){
  els.articlesList.querySelectorAll('.new-content-boundary').forEach(x=>x.remove());
  listBlocks.boundary=-1;
  if(state.searchMode||(els.articleSort?.value||'newest')!=='newest')return;
  const fresh=unit=>unit.type==='group'?unit.group.members.some(x=>isArticleNew(x.a)):isArticleNew(unit.item.a);
  let sawNew=false;
  for(let i=0;i<listBlocks.units.length;i++){
    if(fresh(listBlocks.units[i])){sawNew=true;continue}
    if(sawNew){listBlocks.boundary=i;placeListBoundary(listBlocks.blocks[Math.floor(i/LIST_BLOCK_ROWS)]);return}
  }
  if(sawNew)listBlocks.host.insertAdjacentElement('afterend',newContentBoundaryNode());
}
function newContentBoundaryNode(){const d=document.createElement('div');d.className='new-content-boundary';d.innerHTML='<span>NEW SINCE LAST VISIT</span><small>Previously available posts continue below</small>';return d}
function isUnresolvedMultipartFragment(a){
  const mp=a?.multipart||{},total=Math.max(Number(mp.total||0),Number(a?.segment_total||0)),count=Number(a?.segment_count||0);
  if(a?.multipart_fragment)return true;
  return total>1&&!a?.opaque_multipart&&count<=1&&!a?.media&&/\byenc\b/i.test(String(a?.subject||''));
}
function binaryDisplayUnitInfo(unit){
  if(unit.type==='group'){
    const h=unit.group.health||binaryPackageHealth(unit.group),a=unit.group.newest?.a||{};
    return{queueReady:!!h.queueReady,pending:false,incomplete:!h.queueReady,date:Date.parse(a.date||'')||Number(a.article||0),size:Number(unit.group.bytes||0),name:String(unit.group.displayTitle||unit.group.base||''),files:Number(unit.group.members?.length||0),health:h.level==='good'?0:h.level==='warn'?1:h.level==='neutral'?2:3};
  }
  const a=unit.item.a,fragment=isUnresolvedMultipartFragment(a),queueReady=!fragment&&!!(a?.media&&a.complete),unresolved=!fragment&&isUnresolvedDownloadCandidate(a),failure=unresolved?state.nameResolutionFailures.get(nameResolutionKey(a)):'',classification=unresolved?nameResolutionClassification(a):null,deferred=unresolved?state.nameResolutionDeferred.get(nameResolutionKey(a)):null,pending=!!(unresolved&&!failure&&!classification),nameUnavailable=!!(unresolved&&(failure||classification)),opaqueName=classification?.kind==='opaque',noFilename=classification?.kind==='not_supplied',articleUnavailable=classification?.kind==='article_unavailable',actionable=queueReady||unresolved;
  return{queueReady,actionable,pending,nameUnavailable,opaqueName,noFilename,articleUnavailable,incomplete:fragment||!actionable,fragment,date:Date.parse(a.date||'')||Number(a.article||0),size:Number(a.bytes||0),name:String(a.media?.filename||a.raw_yenc_name||a.subject||''),files:1,health:queueReady?0:pending?1:opaqueName?1:nameUnavailable?2:3};
}
function binaryMinimumBytes(){const value=Math.max(0,Number(state.binaryMinSizeValue||0)),unit=String(state.binaryMinSizeUnit||'MB').toUpperCase();return value*(unit==='GB'?1024*1024*1024:1024*1024)}
function binaryDisplayUnitPassesStatus(unit){const info=binaryDisplayUnitInfo(unit),mode=state.binaryPackageFilter||'downloadable';if(mode==='all')return true;if(mode==='incomplete')return info.incomplete;return info.actionable??info.queueReady}
function binaryDisplayUnitVisible(unit){const info=binaryDisplayUnitInfo(unit);return binaryDisplayUnitPassesStatus(unit)&&info.size>=binaryMinimumBytes()}
function sortBinaryDisplayUnits(units){
  const mode=state.binaryPackageSort||'newest',text=v=>String(v||'').toLocaleLowerCase();return [...units].sort((x,y)=>{const a=binaryDisplayUnitInfo(x),b=binaryDisplayUnitInfo(y);if(mode==='oldest')return a.date-b.date;if(mode==='largest')return b.size-a.size||b.date-a.date;if(mode==='smallest')return a.size-b.size||b.date-a.date;if(mode==='name')return text(a.name).localeCompare(text(b.name))||b.date-a.date;if(mode==='files')return b.files-a.files||b.size-a.size;if(mode==='health')return a.health-b.health||b.date-a.date;return b.date-a.date});
}
function binaryBrowserControlsMarkup(){
  const f=state.binaryPackageFilter||'downloadable',s=state.binaryPackageSort||'newest',v=Math.max(0,Number(state.binaryMinSizeValue||0)),u=['MB','GB'].includes(state.binaryMinSizeUnit)?state.binaryMinSizeUnit:'MB';return `<div class="binary-summary-controls"><label>Show <select class="binary-package-filter"><option value="downloadable" ${f==='downloadable'?'selected':''}>Downloadable</option><option value="all" ${f==='all'?'selected':''}>All</option><option value="incomplete" ${f==='incomplete'?'selected':''}>Incomplete only</option></select></label><label class="binary-summary-min-size" title="Only show reconstructed binaries and packages at or above this total size. 0 disables the cutoff.">Min size <span class="binary-min-size-wrap"><input class="binary-package-min-size" aria-label="Minimum browse size" inputmode="decimal" min="0" max="1000000" step="0.1" type="number" value="${escapeHtml(String(v))}"/><select class="binary-package-min-unit" aria-label="Minimum browse size unit"><option value="MB" ${u==='MB'?'selected':''}>MB</option><option value="GB" ${u==='GB'?'selected':''}>GB</option></select></span></label><label>Sort <select class="binary-package-sort"><option value="newest" ${s==='newest'?'selected':''}>Newest</option><option value="oldest" ${s==='oldest'?'selected':''}>Oldest</option><option value="largest" ${s==='largest'?'selected':''}>Largest</option><option value="smallest" ${s==='smallest'?'selected':''}>Smallest</option><option value="name" ${s==='name'?'selected':''}>Name A–Z</option><option value="files" ${s==='files'?'selected':''}>Most files</option><option value="health" ${s==='health'?'selected':''}>Best health</option></select></label></div>`;
}
function wireBinarySetRows(root){
  root.querySelectorAll('.binary-set-row').forEach(row=>{const group=state.binarySetGroups.get(row.dataset.binarySetKey);if(!group)return;row.onclick=e=>{if(e.target.closest('button'))return;toggleBinarySetSelection(group)};row.ondblclick=e=>{if(e.target.closest('button'))return;e.preventDefault();if(state.expandedBinarySets.has(group.key))state.expandedBinarySets.delete(group.key);else state.expandedBinarySets.add(group.key);renderArticles({preserveScroll:true})};row.oncontextmenu=e=>{e.preventDefault();const health=group.health||binaryPackageHealth(group);showContextMenu(e.clientX,e.clientY,[...browseMenuItems(group.members.map(x=>x.a)),{label:'Select entire package',icon:'check-square',action:()=>{for(const x of group.members.filter(x=>isSelectableMedia(x.a)))state.selectedItems.set(articleKey(x.a),x.a);updateSelectionBar();updateSelectionDomInPlace();renderBinarySetPreview(group)}},{label:'Add package to download queue',icon:'download',disabled:!health.queueReady,action:()=>downloadItems(group.members.map(x=>x.a))},{label:state.expandedBinarySets.has(group.key)?'Collapse package files':'Show package files',icon:'list',action:()=>{if(state.expandedBinarySets.has(group.key))state.expandedBinarySets.delete(group.key);else state.expandedBinarySets.add(group.key);renderArticles({preserveScroll:true})}},{separator:true},{label:'Mark package seen',icon:'eye',action:()=>setArticlesSeen(group.members.map(x=>x.a),true,{toastResult:true})}] )};row.querySelector('.binary-set-expand').onclick=e=>{e.stopPropagation();if(state.expandedBinarySets.has(group.key))state.expandedBinarySets.delete(group.key);else state.expandedBinarySets.add(group.key);renderArticles({preserveScroll:true})};row.querySelector('.binary-set-select').onclick=e=>{e.stopPropagation();toggleBinarySetSelection(group)};row.querySelector('.binary-set-queue').onclick=e=>{e.stopPropagation();downloadItems(group.members.map(x=>x.a),e.currentTarget)};});
}
function renderList(items){
  state.binarySetGroups.clear();let body='',rows=null;
  if(isAllPostsMode()&&state.groupBinarySets){
    const filter=state.binaryPackageFilter||'downloadable',itemType=filter==='all'?'':`${filter} `;
    const built=buildBinarySets(items),groupMemberKeys=new Set(),units=[];
    for(const group of built.groups){
      state.binarySetGroups.set(group.key,group);
      units.push({type:'group',group});
      for(const member of group.members){
        groupMemberKeys.add(articleKey(member.a));
        if(filter==='downloadable'&&!group.health.queueReady&&isSelectableMedia(member.a)){
          units.push({type:'article',item:member});
        }
      }
    }
    for(const item of items){
      if(!groupMemberKeys.has(articleKey(item.a)))units.push({type:'article',item});
    }
    const sorted=sortBinaryDisplayUnits(units),visible=sorted.filter(binaryDisplayUnitVisible),queueable=units.filter(u=>binaryDisplayUnitInfo(u).queueReady).length,pending=units.filter(u=>binaryDisplayUnitInfo(u).pending).length,opaqueNames=units.filter(u=>binaryDisplayUnitInfo(u).opaqueName).length,noFilenames=units.filter(u=>binaryDisplayUnitInfo(u).noFilename).length,articleUnavailable=units.filter(u=>binaryDisplayUnitInfo(u).articleUnavailable).length,nameUnavailable=units.filter(u=>{const i=binaryDisplayUnitInfo(u);return i.nameUnavailable&&!i.opaqueName&&!i.noFilename&&!i.articleUnavailable}).length,incomplete=units.filter(u=>binaryDisplayUnitInfo(u).incomplete).length,fragments=units.filter(u=>binaryDisplayUnitInfo(u).fragment).length,statusVisible=units.filter(binaryDisplayUnitPassesStatus),statusHidden=units.length-statusVisible.length,sizeHidden=statusVisible.filter(u=>binaryDisplayUnitInfo(u).size<binaryMinimumBytes()).length,obfuscated=nameResolutionCandidates({manual:true,limit:Number.MAX_SAFE_INTEGER}).length;
    const resolver=`<button class="binary-resolve-btn mini-btn" type="button" ${state.nameResolutionInFlight||state.smartBinaryPending?'disabled':''}>${state.smartBinaryPending?'Reconstructing packages…':state.nameResolutionInFlight?'Resolving names…':obfuscated?`Resolve names (${obfuscated.toLocaleString()})`:'Resolve more names'}</button>`;
    body=`<div class="binary-list-summary"><div class="binary-summary-copy"><strong>${visible.length.toLocaleString()} ${itemType}item${visible.length===1?'':'s'} shown</strong><span title="Counts for loaded results before the Show and Min size filters.">${queueable.toLocaleString()} named/ready • ${pending.toLocaleString()} resolving names${opaqueNames?` • ${opaqueNames.toLocaleString()} obfuscated yEnc name${opaqueNames===1?'':'s'}`:''}${noFilenames?` • ${noFilenames.toLocaleString()} no filename supplied`:''}${articleUnavailable?` • ${articleUnavailable.toLocaleString()} article unavailable`:''}${nameUnavailable?` • ${nameUnavailable.toLocaleString()} other filename unavailable`:''} • ${built.groups.length.toLocaleString()} release package${built.groups.length===1?'':'s'} • ${incomplete.toLocaleString()} incomplete${fragments?` • ${fragments.toLocaleString()} unresolved segment fragment${fragments===1?'':'s'}`:''}${statusHidden?` • ${statusHidden.toLocaleString()} hidden by Show`:''}${sizeHidden?` • ${sizeHidden.toLocaleString()} below ${escapeHtml(formatBytes(binaryMinimumBytes()))}`:''}</span></div>${binaryBrowserControlsMarkup()}${resolver}</div>`+(visible.length?'':`<div class="binary-filter-empty"><strong>No items match these filters in the loaded results.</strong><span>${statusHidden&&filter!=='all'?'Set Show to All to see more loaded items. ':''}${sizeHidden?'Lower Min size to include smaller items. ':''}${!state.searchMode&&hasNextBrowsePage()?'Load more header pages to browse further.':''}</span></div>`);
    rows=visible;
  }else if(isAllPostsMode()){
    const resolver=`<button class="binary-resolve-btn mini-btn" type="button" ${state.nameResolutionInFlight||state.smartBinaryPending?'disabled':''}>${state.smartBinaryPending?'Reconstructing packages…':state.nameResolutionInFlight?'Resolving names…':'Resolve names'}</button>`;body=`<div class="binary-list-summary raw"><strong>Raw posts</strong><span>${items.length.toLocaleString()} grouped header item${items.length===1?'':'s'} • Raw mode exposes incomplete fragments for troubleshooting</span>${resolver}</div>`;
  }
  rows=rows||items.map(item=>({type:'article',item}));
  els.articlesList.innerHTML=body+'<div class="list-blocks"></div>'+continuousSentinelMarkup();
  renderListBlocks(els.articlesList.querySelector('.list-blocks'),rows);
  els.articlesList.querySelector('.binary-package-filter')?.addEventListener('change',e=>{state.binaryPackageFilter=e.currentTarget.value;saveGroupPreferences({binary_package_filter:state.binaryPackageFilter});renderArticles({preserveScroll:false})});els.articlesList.querySelector('.binary-package-sort')?.addEventListener('change',e=>{state.binaryPackageSort=e.currentTarget.value;saveGroupPreferences({binary_package_sort:state.binaryPackageSort});renderArticles({preserveScroll:false})});const packageMinInput=els.articlesList.querySelector('.binary-package-min-size'),packageMinUnit=els.articlesList.querySelector('.binary-package-min-unit'),applyPackageMinSize=()=>{const value=Math.max(0,Math.min(1000000,Number(packageMinInput?.value||0)||0));state.binaryMinSizeValue=value;state.binaryMinSizeUnit=['MB','GB'].includes(packageMinUnit?.value)?packageMinUnit.value:'MB';saveUiSettings();renderArticles({preserveScroll:false})};packageMinInput?.addEventListener('change',applyPackageMinSize);packageMinInput?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}});packageMinUnit?.addEventListener('change',applyPackageMinSize);
  els.articlesList.querySelector('.binary-resolve-btn')?.addEventListener('click',()=>resolveObfuscatedNames({manual:true}));updateNewContentBoundaryDom();
}

function thumbnailTaskKey(index,pkey,role='item',generation=state.galleryGeneration,setKey=''){if(role==='set-cover'&&setKey)return relatedCoverTaskKey(setKey);return `${generation}|${state.thumbnailOrderRevision||0}|${role}|${index}|${pkey}`}
function thumbnailHolderRegistryKey(index,role='item',generation=state.galleryGeneration){return `${generation}|${role}|${index}`}
function registerThumbnailHolderNode(node,index=null,role=null){
  if(!node)return null;const resolvedIndex=index==null?Number(node.dataset.thumbIndex??node.dataset.thumbImageIndex):Number(index);const resolvedRole=role||node.dataset.thumbRole||'item';if(!Number.isFinite(resolvedIndex))return node;node.dataset.thumbRole=resolvedRole;state.thumbHolderRegistry.set(thumbnailHolderRegistryKey(resolvedIndex,resolvedRole),node);return node;
}
function unregisterThumbnailHolder(index,role='item'){state.thumbHolderRegistry.delete(thumbnailHolderRegistryKey(index,role))}
function rebuildThumbnailHolderRegistry(root=els.articlesList,{clear=true}={}){
  if(clear)state.thumbHolderRegistry.clear();root?.querySelectorAll?.('[data-thumb-index],img.thumb-img[data-thumb-image-index]').forEach(node=>registerThumbnailHolderNode(node));
}
function thumbnailHolder(index,role='item'){
  const key=thumbnailHolderRegistryKey(index,role),cached=state.thumbHolderRegistry.get(key);if(cached?.isConnected){state.thumbHolderRegistryStats.hits++;return cached}if(cached)state.thumbHolderRegistry.delete(key);
  state.thumbHolderRegistryStats.fallbacks++;const safeRole=String(role).replace(/"/g,'\\"'),selector=`[data-thumb-index="${index}"][data-thumb-role="${safeRole}"],img.thumb-img[data-thumb-image-index="${index}"][data-thumb-role="${safeRole}"]`;const node=els.articlesList.querySelector(selector)||els.previewContent?.querySelector?.(selector);return node?registerThumbnailHolderNode(node,index,role):null
}
function observeThumbnails({reuse=false,root=els.articlesList}={}){
  if(!reuse||!thumbObserver){
    if(thumbObserver)thumbObserver.disconnect();
    thumbObserver=new IntersectionObserver(entries=>{
      const rootRect=els.articlesList.getBoundingClientRect();
      entries.filter(entry=>entry.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top).forEach(entry=>{
        const holder=entry.target;if(!holder.isConnected)return;thumbObserver?.unobserve(holder);const r=entry.boundingClientRect;
        const visible=r.bottom>rootRect.top&&r.top<rootRect.bottom;
        const distance=visible?0:Math.min(Math.abs(r.top-rootRect.bottom),Math.abs(rootRect.top-r.bottom));
        queueThumbnail(Number(holder.dataset.thumbIndex),visible?0:1,distance,holder.dataset.thumbRole||'item');
      });
    },{root:els.articlesList,rootMargin:'1000px 0px 1800px 0px',threshold:.01});
  }
  root?.querySelectorAll?.('[data-thumb-index]:not([data-thumb-observed])').forEach(el=>{registerThumbnailHolderNode(el);el.dataset.thumbObserved='1';el.dataset.thumbBornAt=String(Date.now());thumbObserver.observe(el)});
  scheduleThumbnailDemandScan();ensureThumbnailWatchdog();
}
function scheduleThumbnailDemandScan(){
  if(thumbDemandRaf)return;
  thumbDemandRaf=requestAnimationFrame(()=>{thumbDemandRaf=0;scanThumbnailDemand()});
}
function ensureThumbnailWatchdog(){
  if(thumbWatchdogTimer)return;
  thumbWatchdogTimer=setInterval(()=>{if(state.activeView==='browse'&&state.selectedGroup){scanThumbnailDemand();scanRelatedSetCoverDemand();scheduleBackgroundDetails()}},1000);
}
function scanRelatedSetCoverDemand(){activateRelatedSetCovers({margin:0})}

function thumbnailTaskQueued(index,a,role='item'){
  if(!a)return false;return state.thumbQueued.has(thumbnailTaskKey(index,previewKey(a),role,state.galleryGeneration));
}
function galleryViewportAnchor(rootRect){
  const x=Math.max(rootRect.left+8,Math.min(rootRect.right-8,rootRect.left+rootRect.width*.5));
  for(const y of [rootRect.top+12,rootRect.top+Math.min(rootRect.height*.35,220),rootRect.bottom-12]){
    for(const el of document.elementsFromPoint(x,y)){const card=el.closest?.('.media-card,.media-set-card');if(card&&els.articlesList.contains(card))return card}
  }
  return els.articlesList.querySelector('.media-card,.media-set-card');
}
function thumbnailDemandCandidates(rootRect){
  const anchor=galleryViewportAnchor(rootRect);if(!anchor)return[];const grid=anchor.parentElement;if(!grid)return[];
  const before=state.browseScrollDirection>=0?48:150,after=state.browseScrollDirection>=0?190:72,out=[];let node=anchor;
  for(let i=0;i<before&&node;i++,node=node.previousElementSibling){const holder=node.querySelector?.('[data-thumb-index]');if(holder)out.unshift(holder)}
  node=anchor;for(let i=0;i<after&&node;i++,node=node.nextElementSibling){const holder=node.querySelector?.('[data-thumb-index]');if(holder&&!out.includes(holder))out.push(holder)}
  return out;
}
function thumbnailGeometryKey(index,role='item'){return `${index}|${role}`}
function scanThumbnailDemand(){
  if(!els.articlesList||!state.selectedGroup||effectiveViewMode()!=='gallery')return;
  const root=els.articlesList.getBoundingClientRect(),now=Date.now(),velocity=Math.abs(Number(state.browseScrollVelocity||0)),down=state.browseScrollDirection>=0;
  const idleBoost=(Date.now()-Number(state.lastBrowseScrollTs||0)>700&&state.thumbActive===0)?root.height*1.5:0;const baseLead=Math.max(1900,Math.min(14000,root.height*(2.2+Math.min(5,velocity*2))+state.thumbConcurrency*90+idleBoost));
  const marginAfter=down?baseLead:Math.max(1200,baseLead*.45),marginBefore=down?Math.max(900,baseLead*.35):baseLead;
  const holders=thumbnailDemandCandidates(root),demandTarget=Math.max(12,state.thumbConcurrency*2),alreadyDemanded=state.thumbQueue.length+state.thumbActive;let demanded=alreadyDemanded;
  const geometry=new Map();
  for(const holder of holders){
    const index=Number(holder.dataset.thumbIndex),role=holder.dataset.thumbRole||'item',a=state.articles[index];
    if(!a?.media||!a.complete||!['image','video'].includes(a.media.kind))continue;
    // One layout read per nearby holder per animation frame. Queue scoring below
    // reuses this snapshot instead of repeatedly forcing Chromium layout.
    const r=holder.getBoundingClientRect();const visible=r.bottom>root.top&&r.top<root.bottom,near=r.bottom>root.top-marginBefore&&r.top<root.bottom+marginAfter;
    const distance=visible?0:(r.top>=root.bottom?r.top-root.bottom:root.top-r.bottom);geometry.set(thumbnailGeometryKey(index,role),{visible,distance,top:r.top,bottom:r.bottom});
    if(!near)continue;
    if(!holder.dataset.thumbBornAt)holder.dataset.thumbBornAt=String(now);
    const cached=a.media.kind==='image'?state.imageThumbCache.get(previewKey(a)):state.videoThumbCache.get(previewKey(a));
    if(cached?.url){updateThumbnailDom(index,cached,role);continue}
    const prepared=state.previewCache.get(previewKey(a));
    if(a.media.kind==='image'&&prepared?.url){replaceThumbnailHolderWithImage(holder,index,prepared.url,role,{fallback:true});continue}
    // A deferred image owns its one recovery timer; do not reissue the same failing
    // thumbnail request every watchdog/scroll scan while that timer is pending.
    if(role==='item'&&['1','running'].includes(holder.dataset.thumbDeferredRecovery)){
      if(visible&&holder.dataset.thumbDeferredRecovery==='1')scheduleDeferredFullPreviewRecovery(index,role);
      continue;
    }
    if(!thumbnailTaskQueued(index,a,role)&&queueThumbnail(index,visible?0:1,distance,role))demanded++;
    const born=Number(holder.dataset.thumbBornAt||now);
    if(visible&&a.media.kind==='image'&&now-born>=6000&&thumbnailFullRecoveryIdle(now))escalateVisibleImageThumbnail(index,role);
    if(demanded>=demandTarget&&!visible&&((down&&r.top>root.bottom)||(!down&&r.bottom<root.top)))break;
  }
  state.thumbGeometry=geometry;state.thumbGeometryTs=performance.now();
  queueThumbnailsAhead(holders,demanded,demandTarget,down,down?marginAfter:marginBefore);
}
// The gallery builds tiles only near the view, so the server ran out of work while the page waited.
// Ask for the next photos in display order too, up to the same look-ahead distance.
// They wait behind every photo on screen, and stop while a download runs.
// Off switch for one release: localStorage newzdeckThumbLookAhead = off.
const THUMB_LOOK_AHEAD=(()=>{try{return localStorage.getItem('newzdeckThumbLookAhead')!=='off'}catch{return true}})();
function queueThumbnailsAhead(holders,demanded,target,down,lead){
  const window=galleryWindow,edge=holders[down?holders.length-1:0];
  if(!THUMB_LOOK_AHEAD||!window?.items?.length||!edge||demanded>=target||activeDownloadTraffic())return;
  const start=window.positions.get(articleKey(state.articles[Number(edge.dataset.thumbIndex)]));
  if(start===undefined)return;
  const columns=Math.max(1,Number(window.layout?.columns||1)),stride=Math.max(1,Number(window.layout?.stride||1)),step=down?1:-1;
  const most=Math.floor(lead/stride)*columns;
  for(let n=1;n<=most&&demanded<target;n++){
    const item=window.items[start+n*step];if(!item)break;
    const a=item.a;if(!a?.complete||a.media?.kind!=='image'||state.imageThumbCache.has(previewKey(a))||thumbnailTaskQueued(item.index,a,'item'))continue;
    if(queueThumbnail(item.index,1,Math.ceil(n/columns)*stride,'item'))demanded++;
  }
}


function thumbnailFullRecoveryIdle(now=Date.now()){const since=now-Number(state.lastBrowseScrollTs||0),velocity=Math.abs(Number(state.browseScrollVelocity||0)),foreground=state.thumbQueue.filter(t=>t.role!=='set-cover'&&Number(t.priority??1)===0).length;return since>=900&&velocity<.05&&state.thumbActive===0&&foreground===0&&!activeDownloadTraffic()}
const THUMB_DEFER_SOFT_MS=2800;
const THUMB_DEFER_FORCE_MS=8000;
const THUMB_DEFER_MAX_MS=12000;
const THUMB_DEFER_RETRY_MS=450;
const THUMB_RECOVERY_TIMEOUT_MS=12000;
function thumbnailDeferredRecoveryReady(waitMs,now=Date.now()){
  if(thumbnailFullRecoveryIdle(now))return true;
  // Once the browser has been stationary for a little while, allow one
  // isolated full-preview fallback even while background thumbnails continue.
  if(waitMs>=THUMB_DEFER_FORCE_MS)return true;
  const quiet=now-Number(state.lastBrowseScrollTs||0)>=800&&Math.abs(Number(state.browseScrollVelocity||0))<.05;
  return waitMs>=THUMB_DEFER_SOFT_MS&&quiet&&!activeDownloadTraffic();
}
function withThumbnailRecoveryTimeout(promise,ms=THUMB_RECOVERY_TIMEOUT_MS){
  let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Full-image recovery timed out. Retry the preview.')),ms)})]).finally(()=>clearTimeout(timer));
}
function escalateVisibleImageThumbnail(index,role='item',{force=false}={}){
  const a=state.articles[index];if(!a?.media||a.media.kind!=='image'||!a.complete||state.thumbEscalationActive>=1||(!force&&!thumbnailFullRecoveryIdle()))return false;
  const pkey=previewKey(a),holder=thumbnailHolder(index,role);
  if(state.previewCache.get(pkey)?.url){if(holder)replaceThumbnailHolderWithImage(holder,index,state.previewCache.get(pkey).url,role,{fallback:true});return true}
  if(state.thumbEscalations.has(pkey))return true;
  const generation=state.galleryGeneration,group=state.selectedGroup,provider=state.providerId,stable=articleKey(a);
  const current=()=>generation===state.galleryGeneration&&group===state.selectedGroup&&provider===state.providerId&&articleKey(state.articles[index])===stable;
  if(holder?.dataset.thumbDeferredRecovery==='1'){
    holder.dataset.thumbDeferredRecovery='running';holder.innerHTML='<span></span><small>Recovering full image preview…</small>';
  }
  state.thumbEscalationActive++;
  const request=withThumbnailRecoveryTimeout(fetchPrepared(a,{timeoutMs:THUMB_RECOVERY_TIMEOUT_MS})).then(data=>{
    if(!current())return;
    if(!data?.url)throw new Error('Full-image recovery returned no preview. Retry the preview.');
    const live=thumbnailHolder(index,role);if(live)replaceThumbnailHolderWithImage(live,index,data.url,role,{fallback:true});
  }).catch(error=>{
    // Never silently leave a spinner behind if the fallback fails.
    if(current()&&thumbnailHolder(index,role))markThumbnailError(index,error,'image',role);
  }).finally(()=>{
    state.thumbEscalationActive=Math.max(0,state.thumbEscalationActive-1);
    state.thumbEscalations.delete(pkey);scheduleThumbnailDemandScan();
  });
  state.thumbEscalations.set(pkey,request);return true;
}
function queueThumbnail(index,priority=1,distance=0,role='item',options=null){
  if(state.browseStopped||photoGalleryNeedsProviderPassword())return false;
  const a=state.articles[index];if(!a||!a.media||!a.complete||!['image','video'].includes(a.media.kind))return false;
  const holder=thumbnailHolder(index,role),setKey=role==='set-cover'?String(options?.setKey||holder?.closest?.('.media-set-card')?.dataset?.setKey||''):'';const pkey=previewKey(a),generation=state.galleryGeneration,browseSession=state.browseSessionToken,qkey=thumbnailTaskKey(index,pkey,role,generation,setKey);
  if(role==='item'&&['1','running'].includes(holder?.dataset.thumbDeferredRecovery))return false;
  if(state.unsupportedMediaKeys.has(pkey))return false;
  const cached=a.media.kind==='image'?state.imageThumbCache.get(pkey):state.videoThumbCache.get(pkey);
  if(cached?.url){if(role==='set-cover')updateMediaSetCoverDom({index,setKey,browseSession,sourceArticleKey:articleKey(a)},index,cached,articleKey(a));else updateThumbnailDom(index,cached,role);return false}
  if(priority===0&&(backgroundRequest||backgroundArchiveControllers.size))cancelBackgroundDetails();
  if(role==='set-cover'){
    const existing=state.thumbQueue.find(t=>t.qkey===qkey);
    if(existing){
      const oldPriority=Number(existing.priority??1),nextPriority=Math.min(oldPriority,Number(priority??1));
      existing.index=index;existing.pkey=pkey;existing.kind=a.media.kind;existing.setKey=setKey;existing.priority=nextPriority;existing.distance=nextPriority===0?0:Math.min(Math.max(0,Number(existing.distance||0)),Math.max(0,Number(distance||0)));existing.bytes=Number(a.bytes||0);existing.generation=generation;existing.browseSession=browseSession;existing.sourceArticleKey=articleKey(a);existing.group=articleGroup(a);existing.provider=state.providerId;if(nextPriority===0&&!Number(existing.firstVisibleAt||0))existing.firstVisibleAt=Date.now();
      state.thumbQueued.add(qkey);
      if(nextPriority<oldPriority)state.relatedCoverStats.queuePromotions=Number(state.relatedCoverStats.queuePromotions||0)+1;
      pumpThumbQueue();return false;
    }
    if(state.thumbActiveTasks.has(qkey))return false;
  }else if(state.thumbQueued.has(qkey))return false;
  if(holder&&!holder.dataset.thumbBornAt)holder.dataset.thumbBornAt=String(Date.now());
  const queuedAt=Date.now();state.thumbQueued.add(qkey);state.thumbQueue.push({index,pkey,qkey,kind:a.media.kind,role,setKey,priority,distance,bytes:Number(a.bytes||0),queuedAt,firstVisibleAt:Number(priority??1)===0?queuedAt:0,generation,orderRevision:state.thumbnailOrderRevision,browseSession,sourceArticleKey:articleKey(a),group:articleGroup(a),provider:state.providerId});pumpThumbQueue();return true;
}
function liveThumbnailTaskScore(task){
  const now=Date.now(),stableKey=String(task?.sourceArticleKey||'');let scoreIndex=Number(task?.index),scoreArticle=state.articles[scoreIndex];if(stableKey&&(!scoreArticle||articleKey(scoreArticle)!==stableKey)){const found=typeof loadedArticlePosition==='function'?loadedArticlePosition(stableKey):state.articles.findIndex(x=>articleKey(x)===stableKey);scoreIndex=found>=0?found:-1}const geo=scoreIndex>=0?state.thumbGeometry.get(thumbnailGeometryKey(scoreIndex,task.role)):null;const visible=geo?!!geo.visible:Number(task.priority??1)===0,distance=geo?Number(geo.distance||0):Math.max(0,Number(task.distance||0));
  if(visible&&!Number(task.firstVisibleAt||0))task.firstVisibleAt=now;
  const mb=Math.max(0,Number(task.bytes||0)/1048576),sizePenalty=Math.min(240000,Math.log2(1+mb)*26000),ageSec=Math.max(0,(now-Number(task.queuedAt||now))/1000),ageCredit=Math.min(sizePenalty*.9,ageSec*14000);
  return(visible?0:1)*1e9+Math.max(0,distance)*1000+Math.max(0,sizePenalty-ageCredit);
}
function resolveThumbnailTaskArticle(task){
  let liveIndex=Number(task?.index),a=state.articles[liveIndex];const stableKey=String(task?.sourceArticleKey||'');
  if(stableKey&&(!a||articleKey(a)!==stableKey)){
    liveIndex=typeof loadedArticlePosition==='function'?loadedArticlePosition(stableKey):state.articles.findIndex(x=>articleKey(x)===stableKey);
    if(liveIndex<0){perfRecord('thumbnail_task_identity',0,true,{reason:'stale-missing'});return null}
    a=state.articles[liveIndex];task.index=liveIndex;task.pkey=previewKey(a);task.bytes=Number(a?.bytes||0);perfRecord('thumbnail_task_identity',0,true,{reason:'relocated'});
  }
  if(!a?.media||!a.complete||!['image','video'].includes(a.media.kind)||a.media.kind!==task.kind||articleGroup(a)!==task.group){perfRecord('thumbnail_task_identity',0,true,{reason:'incompatible-media'});return null}
  return a;
}
// A queued photo the view has moved far away from, after a jump, is dropped before it
// starts, so it costs no provider data. The scan asks for it again if the view comes back.
// The look-ahead reaches at most 14,000 px, so this never drops a photo it just asked for.
const THUMB_TOO_FAR_PX=16000;
function thumbnailTaskTooFar(t){
  const window=galleryWindow,layout=window?.layout;if(t.role!=='item'||!layout)return false;
  const a=state.articles[t.index],pos=a?window.positions.get(articleKey(a)):undefined;if(pos===undefined)return false;
  const top=mediaWindowLogicalOffset(mediaWindowScrollOffset(window),layout),at=layout.position(pos).top;
  return at<top-THUMB_TOO_FAR_PX||at>top+layout.viewport+THUMB_TOO_FAR_PX;
}
function pumpThumbQueue(){
  while(state.thumbActive<state.thumbConcurrency&&state.thumbQueue.length){
    const kept=[];for(const t of state.thumbQueue){const targetOK=t.role!=='set-cover'||!!relatedSetCardByKey(t.setKey),sameContext=t.group===state.selectedGroup&&t.provider===state.providerId,galleryIdentityAvailable=!!t.sourceArticleKey||!!state.articles[t.index];const live=t.role==='set-cover'?(sameContext&&t.browseSession===state.browseSessionToken&&targetOK):(t.generation===state.galleryGeneration&&t.orderRevision===state.thumbnailOrderRevision&&sameContext&&galleryIdentityAvailable&&targetOK&&!thumbnailTaskTooFar(t));if(live)kept.push(t);else state.thumbQueued.delete(t.qkey||t.pkey)}state.thumbQueue=kept;
    if(!state.thumbQueue.length)return;
    // r9: visible Related Media covers own up to two *reserved* slots inside the
    // existing global thumbnail limit. Gallery work cannot refill those slots while
    // visible covers are waiting, so queue admission is bounded without increasing
    // provider/preview concurrency.
    const reserveTarget=relatedCoverReserveTarget(),nonCoverActive=Math.max(0,state.thumbActive-state.thumbSetActive),nonCoverLimit=Math.max(0,state.thumbConcurrency-reserveTarget);
    let pos=-1,best=Number.POSITIVE_INFINITY,reservedCoverPos=-1,reservedCoverAge=-1;
    for(let i=0;i<state.thumbQueue.length;i++){
      const t=state.thumbQueue[i],age=Date.now()-Number(t.queuedAt||Date.now());
      if(t.kind==='video'&&state.thumbVideoActive>=state.videoThumbConcurrency)continue;
      if(t.role==='set-cover'){
        const visible=Number(t.priority??1)===0;
        if(state.thumbSetActive>=state.setCoverConcurrency)continue;
        if(visible&&state.thumbSetActive<reserveTarget){if(age>reservedCoverAge){reservedCoverAge=age;reservedCoverPos=i}continue}
        if(shouldThrottleRelatedSetCovers()&&!visible){scheduleRelatedSetCoverResume();continue}
      }else if(reserveTarget>0&&nonCoverActive>=nonCoverLimit){
        // Preserve the reserved capacity. The next completed main-gallery task will
        // be replaced by a visible cover instead of another gallery task.
        continue;
      }
      const score=liveThumbnailTaskScore(t);if(score<best){best=score;pos=i}
    }
    if(reservedCoverPos>=0)pos=reservedCoverPos;
    if(pos<0)return;
    const task=state.thumbQueue.splice(pos,1)[0];if(!resolveThumbnailTaskArticle(task)){state.thumbQueued.delete(task.qkey||task.pkey);continue}const sampleStarted=performance.now(),queueStartedAt=Date.now(),queuedAt=Number(task.queuedAt||queueStartedAt),startGeo=state.thumbGeometry.get(thumbnailGeometryKey(task.index,task.role)),startVisible=startGeo?!!startGeo.visible:Number(task.priority??1)===0;if(startVisible&&!Number(task.firstVisibleAt||0))task.firstVisibleAt=queueStartedAt;const firstVisibleAt=Number(task.firstVisibleAt||0),queueWaitMs=Math.max(0,queueStartedAt-queuedAt),prefetchDwellMs=Math.max(0,(firstVisibleAt||queueStartedAt)-queuedAt),visibleWaitMs=firstVisibleAt?Math.max(0,queueStartedAt-firstVisibleAt):0;perfRecord('thumbnail_queue',queueWaitMs,true,{reason:thumbnailDemandClass(task)});if(prefetchDwellMs>0)perfRecord('thumbnail_prefetch_dwell',prefetchDwellMs,true,{reason:String(task.role||'item')});if(firstVisibleAt)perfRecord('thumbnail_visible_wait',visibleWaitMs,true,{reason:String(task.role||'item')});
    state.thumbActive++;state.thumbActiveTasks.set(task.qkey,Date.now());if(task.kind==='video')state.thumbVideoActive++;if(task.role==='set-cover'){state.thumbSetActive++;const s=state.relatedCoverStats;s.started++;s.totalQueueWaitMs+=queueWaitMs;s.maxQueueWaitMs=Math.max(Number(s.maxQueueWaitMs||0),queueWaitMs)};
    updateBrowseStop();
    (async()=>{
      let sampleOK=false;
      try{
        const sameContext=task.group===state.selectedGroup&&task.provider===state.providerId,coverSessionLive=task.role==='set-cover'&&sameContext&&task.browseSession===state.browseSessionToken,galleryTaskLive=task.role!=='set-cover'&&task.generation===state.galleryGeneration&&task.orderRevision===state.thumbnailOrderRevision&&sameContext;
        if(!(coverSessionLive||galleryTaskLive)){if(task.role==='set-cover')state.relatedCoverStats.staleSessionDrops++;return}
        const a=resolveThumbnailTaskArticle(task);if(!a)return;
        let data,coverResult=null;if(task.kind==='video')data=await fetchVideoThumbnail(a,task);else if(task.role==='set-cover'){coverResult=await fetchMediaSetCover(task,a);data=coverResult.data}else data=await fetchImageThumbnail(a,task);sampleOK=true;
        const completionContext=task.group===state.selectedGroup&&task.provider===state.providerId,coverCompletionLive=task.role==='set-cover'&&completionContext&&task.browseSession===state.browseSessionToken,galleryCompletionLive=task.role!=='set-cover'&&task.generation===state.galleryGeneration&&task.orderRevision===state.thumbnailOrderRevision&&completionContext;
        if(task.kind==='image'&&data?.suppressed_small){
          a.small_image_suppressed=true;state.articleProjection=null;a.media_meta={...(a.media_meta||{}),width:Number(data.width||0),height:Number(data.height||0)};if(state.groupRelatedMedia)state.mediaSetIndexValid=false;
          state.imageThumbCache.delete(task.pkey);state.selectedItems.delete(articleKey(a));
          if(galleryCompletionLive){if(!queueUnavailableMediaHide(a,task.index,task.role))renderArticles({preserveScroll:true,reason:'thumbnail-hide'});}
          return;
        }
        if(coverCompletionLive&&coverResult){if(task.generation!==state.galleryGeneration)state.relatedCoverStats.crossGenerationPaints++;updateMediaSetCoverDom(task,coverResult.index,data,coverResult.articleKey)}else if(task.role==='set-cover'&&coverResult)state.relatedCoverStats.staleSessionDrops++;else if(galleryCompletionLive)updateThumbnailDom(task.index,data,task.role)
      }catch(e){const sameContext=task.group===state.selectedGroup&&task.provider===state.providerId,live=task.role==='set-cover'?(sameContext&&task.browseSession===state.browseSessionToken):(task.generation===state.galleryGeneration&&task.orderRevision===state.thumbnailOrderRevision&&sameContext),info=friendlyPreviewError(e);if(live&&info.code!=='browse_cancelled')markThumbnailError(task.index,e,task.kind,task.role,task.setKey);else if(task.role==='set-cover'&&!live)state.relatedCoverStats.staleSessionDrops++;}
      finally{const runMs=performance.now()-sampleStarted;if(task.role==='set-cover'){const s=state.relatedCoverStats;if(sampleOK)s.completed++;else s.failed++;s.totalRunMs+=runMs;s.maxRunMs=Math.max(Number(s.maxRunMs||0),runMs)}state.thumbActive--;state.thumbActiveTasks.delete(task.qkey);if(task.kind==='video')state.thumbVideoActive--;if(task.role==='set-cover')state.thumbSetActive--;state.thumbQueued.delete(task.qkey||task.pkey);recordPreviewSample(runMs,sampleOK);pumpThumbQueue();scheduleThumbnailDemandScan();updateBrowseStop();}
    })();
  }
}
const previewPromiseEntries=new Map();
async function fetchPrepared(a,{timeoutMs=0,signal=null,preload=false}={}){
  const key=previewKey(a);
  if(state.previewCache.has(key))return state.previewCache.get(key);
  let entry=previewPromiseEntries.get(key);
  if(!entry){
    const session=activeBrowseSession,controller=new AbortController();
    const browseSignal=state.browseAbortController?.signal;
    const onBrowseAbort=()=>controller.abort('superseded');
    if(browseSignal){
      if(browseSignal.aborted)controller.abort('superseded');
      else browseSignal.addEventListener('abort',onBrowseAbort,{once:true});
    }
    const started=performance.now();
    const promise=api('/api/preview/prepare',browsePayload({provider_id:state.providerId,group:articleGroup(a),segments:segmentPayload(a),media:a.media,...(preload?{preload:true}:{})}),{...(timeoutMs?{timeoutMs,timeoutMessage:'Full-image recovery timed out. Retry the preview.'}:{}),signal:controller.signal})
      .then(data=>{
        if(!data?.deferred&&session===activeBrowseSession&&state.previewPromises.get(key)===promise){
          boundedCacheSet(state.previewCache,key,data,browseCacheLimits().preview);
        }
        perfRecord('preview',performance.now()-started,true);
        return data;
      })
      .catch(e=>{perfRecord('preview',performance.now()-started,false);throw e})
      .finally(()=>{
        if(browseSignal)browseSignal.removeEventListener('abort',onBrowseAbort);
        if(state.previewPromises.get(key)===promise)state.previewPromises.delete(key);
        if(previewPromiseEntries.get(key)===entry)previewPromiseEntries.delete(key);
      });
    entry={promise,controller,consumers:0,preload};
    previewPromiseEntries.set(key,entry);
    state.previewPromises.set(key,promise);
  }
  entry.consumers++;
  if(!signal)return entry.promise.finally(()=>{entry.consumers=Math.max(0,entry.consumers-1)});
  return new Promise((resolve,reject)=>{
    if(signal.aborted){
      entry.consumers=Math.max(0,entry.consumers-1);
      if(entry.consumers===0)entry.controller.abort('viewer-cancelled');
      const err=new Error('Image loading cancelled.');err.code='viewer-cancelled';reject(err);return;
    }
    const onSignalAbort=()=>{
      entry.consumers=Math.max(0,entry.consumers-1);
      if(entry.consumers===0)entry.controller.abort('viewer-cancelled');
      const err=new Error('Image loading cancelled.');err.code='viewer-cancelled';reject(err);
    };
    signal.addEventListener('abort',onSignalAbort,{once:true});
    entry.promise.then(
      val=>{signal.removeEventListener('abort',onSignalAbort);entry.consumers=Math.max(0,entry.consumers-1);resolve(val)},
      err=>{signal.removeEventListener('abort',onSignalAbort);entry.consumers=Math.max(0,entry.consumers-1);reject(err)}
    );
  });
}
async function persistThumbnail(token,dataUrl){
  if(!token||!dataUrl)return {thumbnail_url:dataUrl};
  return api('/api/thumbnail/store',{token,data_url:dataUrl});
}
function captureImageThumbnail(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const finish=(err,value)=>{img.onload=null;img.onerror=null;err?reject(err):resolve(value)};
    img.onload=()=>{try{
      const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)return finish(new Error('Image dimensions were unavailable.'));
      const max=480,scale=Math.min(1,max/Math.max(w,h)),cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));
      const canvas=document.createElement('canvas');canvas.width=cw;canvas.height=ch;const ctx=canvas.getContext('2d',{alpha:false});
      ctx.fillStyle='#0a1119';ctx.fillRect(0,0,cw,ch);ctx.drawImage(img,0,0,cw,ch);finish(null,{dataUrl:canvas.toDataURL('image/jpeg',.78),width:w,height:h});
    }catch(e){finish(e)}};
    img.onerror=()=>finish(new Error('The image could not be decoded for a thumbnail.'));
    img.src=url;
  });
}
function thumbnailErrorReason(e){const raw=String(e?.data?.error_code||e?.code||(e?.status?`http-${e.status}`:'request-failed')).trim().toLocaleLowerCase();return raw.replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'request-failed'}
function videoThumbnailError(code,message){const e=new Error(message);e.code=code;return e}
function videoThumbnailPostFailureReason(e){return thumbnailErrorReason(e)}
function recordPairedThumbnailTransport(totalMs,serverMs,ok,reason){const server=Number(serverMs);if(!Number.isFinite(server)||server<0)return;perfRecord('thumbnail_server_pair',server,ok,{reason});perfRecord('thumbnail_transport_gap',Math.max(0,Number(totalMs||0)-server),ok,{reason})}function recordPairedVideoThumbnailTransport(totalMs,serverMs,ok,reason){const server=Number(serverMs);if(!Number.isFinite(server)||server<0)return;perfRecord('video_thumbnail_server_pair',server,ok,{reason});perfRecord('video_thumbnail_transport_gap',Math.max(0,Number(totalMs||0)-server),ok,{reason})}
async function thumbnailImageApiTimed(payload,options={},reason='primary',task=null){
  const demand=thumbnailDemandClass(task,reason==='speculative'?'speculative-page':'item');
  const timed=async request=>{const started=performance.now();try{const data=await request(),total=performance.now()-started,traceReason=`${demand}-${reason}`;perfRecord('thumbnail_http',total,true,{reason:traceReason});recordPairedThumbnailTransport(total,data?.thumbnail_server_ms,true,traceReason);return data}catch(e){if(e?.code==='thumbnail-channel-off')throw e;const total=performance.now()-started,errorReason=thumbnailErrorReason(e),traceReason=`${demand}-${errorReason}`;perfRecord('thumbnail_http',total,false,{reason:traceReason});recordPairedThumbnailTransport(total,e?.data?.thumbnail_server_ms,false,traceReason);throw e}};
  if(thumbChannelFits(reason,task,options)){try{return await timed(()=>thumbChannelRequest(payload,options?.signal||null))}catch(e){if(e?.code!=='thumbnail-channel-off')throw e}}
  await acquireThumbnailHttpAdmission(task,options?.signal||null,reason==='speculative'?'speculative-page':'item');
  try{return await timed(()=>api('/api/thumbnail/image',payload,options))}finally{releaseThumbnailHttpAdmission()}
}
async function finishImageThumbnailResponseTimed(a,data){const started=performance.now();try{const result=await finishImageThumbnailResponse(a,data);perfRecord('thumbnail_post',performance.now()-started,true,{reason:String(data?.method||'response')});return result}catch(e){perfRecord('thumbnail_post',performance.now()-started,false,{reason:thumbnailErrorReason(e)});throw e}}
async function finishImageThumbnailResponse(a,data){
  const key=previewKey(a);if(data?.suppressed_small)return {...data,url:''};let url=data?.thumbnail_url||'';
  if(!url&&data?.source_url&&data?.thumbnail_token){
    const captured=await captureImageThumbnail(data.source_url);const stored=await persistThumbnail(data.thumbnail_token,captured.dataUrl);url=stored.thumbnail_url||captured.dataUrl;data.width=captured.width;data.height=captured.height;
  }
  if(!url)throw new Error('Could not create a persistent thumbnail for this image.');
  const result={...data,url};boundedCacheSet(state.imageThumbCache,key,result,browseCacheLimits().thumb);state.unpreviewableMediaKeys.delete(key);scheduleRelatedSetCoverActivation();return result;
}
async function fetchImageThumbnail(a,task=null){
  const key=previewKey(a);if(state.imageThumbCache.has(key))return state.imageThumbCache.get(key);const isolated=['set-cover','set-probe'].includes(task?.role||''),promiseMap=isolated?state.setCoverImagePromises:state.imageThumbPromises,promiseKey=isolated?`${String(task?.setKey||'set')}|${key}`:key;if(promiseMap.has(promiseKey))return promiseMap.get(promiseKey);
  const payload=browsePayload({provider_id:state.providerId,group:articleGroup(a),segments:segmentPayload(a),media:a.media,thumbnail_lanes:thumbnailLaneHint(a,task),content_filter:browserPerfMode()});const started=performance.now();let thumbnailOK=false;
  const request=(async()=>{
    let thumbnailError=null;
    try{return await finishImageThumbnailResponseTimed(a,await thumbnailImageApiTimed(payload,browseRequestOptions(task?.requestTimeoutMs?{timeoutMs:Number(task.requestTimeoutMs),timeoutMessage:'Related Media cover timed out. You can retry this cover.'}:{}),'primary',task))}
    catch(e){thumbnailError=e;if(thumbnailFailureSkipsFullFallback(e))throw e;if(['set-cover','set-probe'].includes(task?.role||''))throw e;if((task?.role||'item')==='item'&&!thumbnailFullRecoveryIdle()){e.deferFullPreview=true;throw e}}
    const recoveryStarted=performance.now();let recoveryOK=false,recoveryReason='full-preview';
    try{
      const full=await fetchPrepared(a);
      if(full?.url){
        try{const result=await finishImageThumbnailResponseTimed(a,await thumbnailImageApiTimed(payload,browseRequestOptions(),'retry-after-full-preview',task));recoveryOK=true;recoveryReason='thumbnail-retry';return result}
        catch(e){recoveryReason=`full-preview-${thumbnailErrorReason(e)}`;const result={...full,url:full.url,kind:'image',method:'full-preview-fallback',thumbnail_fallback:true};boundedCacheSet(state.imageThumbCache,key,result,browseCacheLimits().thumb);state.unpreviewableMediaKeys.delete(key);recoveryOK=true;return result}
      }
      recoveryReason='full-preview-empty';
    }catch(e){recoveryReason=thumbnailErrorReason(e)}
    finally{perfRecord('thumbnail_recovery',performance.now()-recoveryStarted,recoveryOK,{reason:recoveryReason})}
    throw thumbnailError||new Error('Could not load an image preview for this post.');
  })().then(result=>{thumbnailOK=true;return result}).finally(()=>{perfRecord('thumbnail',performance.now()-started,thumbnailOK);promiseMap.delete(promiseKey)});
  promiseMap.set(promiseKey,request);return request;
}

async function fetchVideoThumbnail(a,task=null){
  const key=previewKey(a);if(state.videoThumbCache.has(key))return state.videoThumbCache.get(key);if(state.videoThumbPromises.has(key))return state.videoThumbPromises.get(key);
  const requestId=`v-${Date.now().toString(36)}-${(++videoThumbRequestSeq).toString(36)}`,requestSession=String(state.browseSessionToken||''),requestStarted=performance.now();
  const payload=browsePayload({provider_id:state.providerId,group:articleGroup(a),segments:segmentPayload(a),media:a.media,content_filter:browserPerfMode(),video_request_id:requestId,client_video_active:Number(state.thumbVideoActive||0),client_thumb_active:Number(state.thumbActive||0)}),demand=thumbnailDemandClass(task,'item');
  perfRecord('video_thumbnail_client_lifecycle',0,true,{reason:`start-active-${Math.min(99,Number(state.thumbVideoActive||0))}`});
  const request=(async()=>{
    let data;const httpStarted=performance.now();
    try{data=await api('/api/thumbnail/video',payload,browseRequestOptions());const total=performance.now()-httpStarted,reason=`video-${demand}-primary`;perfRecord('video_thumbnail_http',total,true,{reason});perfRecord('video_thumbnail_client_lifecycle',performance.now()-requestStarted,true,{reason:'completed'});recordPairedVideoThumbnailTransport(total,data?.thumbnail_server_ms,true,reason)}
    catch(e){const total=performance.now()-httpStarted,reason=`video-${demand}-${thumbnailErrorReason(e)}`;perfRecord('video_thumbnail_http',total,false,{reason});if(e?.code==='browse-cancelled')perfRecord('video_thumbnail_client_cancel',performance.now()-requestStarted,true,{reason:requestSession===String(state.browseSessionToken||'')?'same-session':'superseded'});else perfRecord('video_thumbnail_client_lifecycle',performance.now()-requestStarted,false,{reason:thumbnailErrorReason(e)});recordPairedVideoThumbnailTransport(total,e?.data?.thumbnail_server_ms,false,reason);throw e}
    const postStarted=performance.now(),sampleClass=data?.partial?'partial':'complete';let postOK=false,postReason=`${demand}-${sampleClass}-${String(data?.method||'response')}`;
    try{
      let url=data.thumbnail_url||'';
      if(!url&&data.sample_url&&data.browser_supported){
        const captured=await captureVideoFrame(data.sample_url);
        if(data.thumbnail_token){let stored;try{stored=await persistThumbnail(data.thumbnail_token,captured.dataUrl)}catch(e){throw videoThumbnailError(`thumb-store-${thumbnailErrorReason(e)}`,String(e?.message||'Could not persist the video thumbnail.'))}url=stored.thumbnail_url||captured.dataUrl}else url=captured.dataUrl;data.width=captured.width;data.height=captured.height;data.duration=captured.duration;postReason=`${demand}-${sampleClass}-browser-frame`;
      }
      if(!url)throw videoThumbnailError(data.browser_supported?'frame-unavailable':'ffmpeg-required',data.browser_supported?'Could not decode a frame from the video sample.':'This video format needs FFmpeg for automatic thumbnails.');
      const result={...data,url};boundedCacheSet(state.videoThumbCache,key,result,Math.max(96,Math.floor(browseCacheLimits().thumb*.28)));state.unpreviewableMediaKeys.delete(key);scheduleRelatedSetCoverActivation();postOK=true;return result;
    }catch(e){const failureReason=videoThumbnailPostFailureReason(e);postReason=`${demand}-${sampleClass}-${failureReason}`;if(['browser-decode-failed','ffmpeg-required'].includes(failureReason)){const policyCode=failureReason==='browser-decode-failed'?'browser-decode':failureReason;perfRecord('video_thumbnail_policy',0,true,{reason:`${demand}-${sampleClass}-${policyCode}-nr`})}throw e}
    finally{perfRecord('video_thumbnail_post',performance.now()-postStarted,postOK,{reason:postReason})}
  })().finally(()=>state.videoThumbPromises.delete(key));
  state.videoThumbPromises.set(key,request);return request;
}
// Videos often open on black. After a blank frame, look again at these times, if the sample reaches them.
const VIDEO_FRAME_RETRY_TIMES=[1.5,3],VIDEO_FRAME_SEEK_MS=1500;
function captureVideoFrame(url){
  return new Promise((resolve,reject)=>{
    const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.src=url;
    video.style.cssText='position:absolute;width:2px;height:2px;opacity:.001;pointer-events:none;left:-10000px;top:0';document.body.appendChild(video);
    let done=false,first=null,seekTimer=0,later=[];const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(seekTimer);try{video.pause();video.removeAttribute('src');video.load();video.remove();}catch{}err?reject(err):resolve(value)};
    const seek=at=>{video.addEventListener('seeked',capture,{once:true});clearTimeout(seekTimer);if(first)seekTimer=setTimeout(()=>finish(null,first),VIDEO_FRAME_SEEK_MS);try{video.currentTime=at}catch{capture()}};
    const capture=()=>{if(done)return;clearTimeout(seekTimer);try{const w=video.videoWidth,h=video.videoHeight;if(!w||!h)return first?finish(null,first):finish(videoThumbnailError('sample-no-frame','The video sample did not expose a frame.'));const maxW=480,scale=Math.min(1,maxW/w),cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));const canvas=document.createElement('canvas');canvas.width=cw;canvas.height=ch;const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0,cw,ch);const blank=pictureLooksBlank(canvas);if(blank&&first)return later.length?seek(later.shift()):finish(null,first);const value={dataUrl:canvas.toDataURL('image/jpeg',.78),width:w,height:h,duration:Number.isFinite(Number(video.duration))?Number(video.duration):0};if(!blank)return finish(null,value);first=value;if(!later.length)return finish(null,first);seek(later.shift());}catch(e){first?finish(null,first):finish(videoThumbnailError('frame-capture-failed',String(e?.message||'The browser could not capture a video frame.')))}};
    const timer=setTimeout(()=>first?finish(null,first):finish(videoThumbnailError('browser-frame-timeout','Video thumbnail timed out.')),12000);
    video.addEventListener('error',()=>first?finish(null,first):finish(videoThumbnailError('browser-decode-failed','The browser could not decode this video sample.')),{once:true});
    video.addEventListener('loadeddata',()=>{
      const d=Number(video.duration);if(Number.isFinite(d)&&d>1&&video.seekable?.length){const start=Math.min(.75,d*.05);later=VIDEO_FRAME_RETRY_TIMES.filter(t=>t>start&&t<d-.1);seek(start)}else capture();
    },{once:true});
    video.load();
  });
}
function thumbnailTokenFromUrl(url){const m=String(url||'').match(/\/thumb\/([0-9a-f]{32})(?:[?#]|$)/i);return m?m[1]:''}
function thumbnailLooksVisuallyBlank(img){
  if(!img||img.dataset.thumbFallback==='full'||!img.naturalWidth||!img.naturalHeight)return false;
  return pictureLooksBlank(img);
}
// One flat color, such as a black or white frame. Works for photos, video frames and drawings.
function pictureLooksBlank(picture){
  try{
    const size=24,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return false;ctx.drawImage(picture,0,0,size,size);const px=ctx.getImageData(0,0,size,size).data;
    let minR=255,minG=255,minB=255,maxR=0,maxG=0,maxB=0,sum=0,sum2=0,n=0;
    for(let i=0;i<px.length;i+=4){if(px[i+3]<8)continue;const r=px[i],g=px[i+1],b=px[i+2],y=.2126*r+.7152*g+.0722*b;minR=Math.min(minR,r);minG=Math.min(minG,g);minB=Math.min(minB,b);maxR=Math.max(maxR,r);maxG=Math.max(maxG,g);maxB=Math.max(maxB,b);sum+=y;sum2+=y*y;n++;}
    if(!n)return true;const mean=sum/n,variance=Math.max(0,sum2/n-mean*mean),spread=Math.max(maxR-minR,maxG-minG,maxB-minB);
    return spread<=5&&variance<=3.0;
  }catch{return false}
}
async function recoverVisuallyBlankThumbnail(img){
  if(!img||img.dataset.thumbVisualRecovering==='1')return;img.dataset.thumbVisualRecovering='1';
  const index=Number(img.dataset.thumbImageIndex),role=img.dataset.thumbRole||'item',a=state.articles[index];if(!a?.media||a.media.kind!=='image')return;
  const key=previewKey(a),token=thumbnailTokenFromUrl(img.getAttribute('src')||img.src);state.thumbFailureCache.delete(key);state.imageThumbCache.delete(key);
  try{
    if(token)await api('/api/thumbnail/invalidate',{token,visual_blank:true}).catch(()=>{});
    const full=await fetchPrepared(a);if(!full?.url)throw new Error('Full preview did not provide an image URL.');
    const result={...full,url:full.url,kind:'image',method:'full-preview-visual-recovery',thumbnail_fallback:true};
    boundedCacheSet(state.imageThumbCache,key,result,browseCacheLimits().thumb);state.unpreviewableMediaKeys.delete(key);const current=els.articlesList.querySelector(`img.thumb-img[data-thumb-image-index="${index}"][data-thumb-role="${role}"]`);
    if(current===img){const parent=img.parentElement,loader=document.createElement('div');loader.className='thumb-loader';loader.dataset.thumbIndex=String(index);loader.dataset.thumbRole=role;loader.innerHTML='<span></span><small>Repairing preview…</small>';img.replaceWith(loader);replaceThumbnailHolderWithImage(loader,index,result.url,role,{fallback:!!result.thumbnail_fallback});}
  }catch(e){if(img.isConnected)recoverBrokenThumbnail(img)}
}
function forceThumbnailPaintRefresh(img){
  if(!img||!img.isConnected||img.dataset.thumbPaintRefresh==='1')return;img.dataset.thumbPaintRefresh='1';
  const repaint=()=>{if(!img.isConnected)return;img.classList.add('thumb-paint-refresh');void img.offsetHeight;requestAnimationFrame(()=>{if(!img.isConnected)return;img.classList.remove('thumb-paint-refresh');void img.offsetHeight;requestAnimationFrame(()=>{if(img.isConnected)delete img.dataset.thumbPaintRefresh;});});};
  if(typeof img.decode==='function'){Promise.resolve().then(()=>img.decode()).catch(()=>{}).finally(repaint);}else requestAnimationFrame(repaint);
}
// Browser-paint validation: only obvious blank or decoder-fill images are hidden.
// Every canvas inspection is queued, so loading many previews cannot freeze the UI.
// v3.7.11: inspect decoded pixels at two-dimensional coverage, including
// near-black cards and gray partial JPEG decoder fills. Deliberately do not
// infer corruption from merely low contrast or a photographic border.
function imagePreviewPixelDefect(pixels,width,height){
  if(!pixels||width<24||height<24||pixels.length<width*height*4)return '';
  const count=width*height,point=(x,y)=>(y*width+x)*4;
  const make=()=>({n:0,rs:0,gs:0,bs:0,ls:0,l2:0,neutrals:0,min:255,max:0});
  const rows=Array.from({length:height},make),cols=Array.from({length:width},make);
  let opaque=0,min=255,max=0,sum=0,sumSq=0,nearBlack=0,nearWhite=0,gray=0;
  let minR=255,minG=255,minB=255,maxR=0,maxG=0,maxB=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=point(x,y),r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3];
    if(a<8)continue;opaque++;
    const lum=.2126*r+.7152*g+.0722*b,neutral=Math.max(r,g,b)-Math.min(r,g,b)<=14;
    min=Math.min(min,lum);max=Math.max(max,lum);sum+=lum;sumSq+=lum*lum;
    minR=Math.min(minR,r);minG=Math.min(minG,g);minB=Math.min(minB,b);
    maxR=Math.max(maxR,r);maxG=Math.max(maxG,g);maxB=Math.max(maxB,b);
    if(r<=24&&g<=24&&b<=29)nearBlack++;
    if(r>=241&&g>=241&&b>=241)nearWhite++;
    if(Math.max(r,g,b)-Math.min(r,g,b)<=10)gray++;
    const row=rows[y],col=cols[x];
    row.n++;col.n++;row.rs+=r;col.rs+=r;row.gs+=g;col.gs+=g;row.bs+=b;col.bs+=b;
    row.ls+=lum;col.ls+=lum;row.l2+=lum*lum;col.l2+=lum*lum;
    if(neutral){row.neutrals++;col.neutrals++}
    row.min=Math.min(row.min,lum);col.min=Math.min(col.min,lum);
    row.max=Math.max(row.max,lum);col.max=Math.max(col.max,lum);
  }
  if(opaque<count*.05)return 'blank';
  const variance=Math.max(0,sumSq/opaque-(sum/opaque)**2);
  if(Math.max(maxR-minR,maxG-minG,maxB-minB)<=8&&variance<=8)return 'blank';
  if((nearBlack/opaque>=.975||nearWhite/opaque>=.985)&&variance<=140)return 'blank';
  if(gray/opaque>=.995&&variance<=25&&max-min<=40)return 'blank';
  const sumRange=(strips,from,to)=>{
    const result=make();
    for(let i=from;i<to;i++){
      const v=strips[i];result.n+=v.n;result.rs+=v.rs;result.gs+=v.gs;result.bs+=v.bs;result.ls+=v.ls;result.l2+=v.l2;
      result.neutrals+=v.neutrals;result.min=Math.min(result.min,v.min);result.max=Math.max(result.max,v.max);
    }
    return result;
  };
  const side=(axis,fromStart)=>{
    const strips=axis==='x'?cols:rows,length=strips.length,other=axis==='x'?height:width;
    for(const fraction of [.30,.34,.38,.42,.46,.50,.54,.58,.62,.66,.70]){
      const edge=Math.round(length*fraction),tailLen=fromStart?edge:length-edge;
      if(tailLen<length*.29||tailLen>length*.72)continue;
      const tail=fromStart?sumRange(strips,0,edge):sumRange(strips,edge,length);
      const head=fromStart?sumRange(strips,edge,length):sumRange(strips,0,edge);
      if(tail.n<length*other*.27||!head.n)continue;
      const r=tail.rs/tail.n,g=tail.gs/tail.n,b=tail.bs/tail.n,l=tail.ls/tail.n;
      const spread=Math.max(r,g,b)-Math.min(r,g,b),v=Math.max(0,tail.l2/tail.n-l*l);
      const hv=Math.max(0,head.l2/head.n-(head.ls/head.n)**2);
      if(spread>13||tail.neutrals/tail.n<.95||hv<250||head.max-head.min<55||v>60)continue;
      let close=0;
      for(let pos=fromStart?0:edge;pos<(fromStart?edge:length);pos++)for(let cross=0;cross<other;cross++){
        const x=axis==='x'?pos:cross,y=axis==='x'?cross:pos,i=point(x,y);
        if(pixels[i+3]>=8&&Math.abs(pixels[i]-r)<=17&&Math.abs(pixels[i+1]-g)<=17&&Math.abs(pixels[i+2]-b)<=17)close++;
      }
      if(close/tail.n<.96)continue;
      let strongestSeam=0;
      for(let at=Math.max(1,edge-5);at<=Math.min(length-1,edge+5);at++){
        let seam=0,seamN=0;
        for(let cross=0;cross<other;cross++){
          const x0=axis==='x'?at-1:cross,y0=axis==='x'?cross:at-1,x1=axis==='x'?at:cross,y1=axis==='x'?cross:at;
          const a=point(x0,y0),bidx=point(x1,y1);
          seam+=Math.abs(pixels[a]-pixels[bidx])+Math.abs(pixels[a+1]-pixels[bidx+1])+Math.abs(pixels[a+2]-pixels[bidx+2]);seamN++;
        }
        if(seamN)strongestSeam=Math.max(strongestSeam,seam/seamN);
      }
      if(strongestSeam>=26)return 'partial';
    }
    return '';
  };
  return side('y',false)||side('y',true)||side('x',false)||side('x',true)||'';
}
function inspectLoadedImagePreview(img){
  if(!img?.naturalWidth||!img?.naturalHeight)return 'decode';
  try{
    const size=64,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return '';
    ctx.drawImage(img,0,0,size,size);
    return imagePreviewPixelDefect(ctx.getImageData(0,0,size,size).data,size,size);
  }catch(_e){return ''} // Canvas restrictions alone are not proof of a broken image.
}
function suppressBrokenPreview(img,reason){
  if(!img?.isConnected)return false;
  const index=Number(img.dataset.thumbImageIndex),role=img.dataset.thumbRole||'item',a=state.articles[index];
  if(!a||a.media?.kind!=='image')return false;
  const card=img.closest('.media-card');if(card?.dataset.articleKey&&card.dataset.articleKey!==articleKey(a))return false;
  if(role==='set-cover'&&img.dataset.thumbSetKey&&mediaSetKey(a)!==img.dataset.thumbSetKey)return false;
  const info={code:'image_visual_invalid',label:'Broken image',message:reason==='blank'?'The image rendered blank.':'The image preview was incomplete or could not be decoded.',retryable:false};
  const key=previewKey(a),token=thumbnailTokenFromUrl(img.getAttribute('src')||img.src);
  state.imageThumbCache.delete(key);state.previewCache.delete(key);state.thumbImageRecovery.delete(key);
  rememberPreviewUnavailable(a,info);
  if(token)void api('/api/thumbnail/invalidate',{token,visual_blank:true}).catch(()=>{});
  queueUnavailableMediaHide(a,index,role);return true;
}
function queueLoadedImageQualityCheck(img){
  if(!img||img.dataset.thumbQualityQueued==='1')return;
  const index=Number(img.dataset.thumbImageIndex),a=state.articles[index];if(!a||a.media?.kind!=='image')return;
  img.dataset.thumbQualityQueued='1';
  state.thumbQualityQueue.push({img,index,stable:articleKey(a),group:state.selectedGroup,provider:state.providerId});
  if(!state.thumbQualityTimer)state.thumbQualityTimer=setTimeout(runLoadedImageQualityChecks,16);
}
function runLoadedImageQualityChecks(){
  state.thumbQualityTimer=null;
  const task=state.thumbQualityQueue.shift();if(!task)return;
  const {img,index,stable,group,provider}=task,a=state.articles[index];
  if(img.isConnected&&a?.media?.kind==='image'&&articleKey(a)===stable&&group===state.selectedGroup&&provider===state.providerId){
    const reason=inspectLoadedImagePreview(img);
    if(reason)suppressBrokenPreview(img,reason);
    else {state.thumbImageRecovery.delete(previewKey(a));state.thumbDeferredRecoveryStarted.delete(previewKey(a));}
  }
  if(state.thumbQualityQueue.length)state.thumbQualityTimer=setTimeout(runLoadedImageQualityChecks,16);
}
function handleThumbnailImageLoaded(img){
  if(!img||img.dataset.thumbLoadHandled==='1')return;
  img.dataset.thumbLoadHandled='1';
  const a=state.articles[Number(img.dataset.thumbImageIndex)];
  if(a?.media?.kind==='image')queueLoadedImageQualityCheck(img);
  else if(a)state.thumbImageRecovery.delete(previewKey(a));
}
function wireThumbnailImages(root=els.articlesList){
  root?.querySelectorAll('img.thumb-img[data-thumb-image-index]:not([data-thumb-image-wired])').forEach(img=>{
    img.dataset.thumbImageWired='1';img.addEventListener('load',()=>handleThumbnailImageLoaded(img),{once:true});img.addEventListener('error',()=>recoverBrokenThumbnail(img),{once:true});
    armGalleryImageLoadWatchdog(img);if(img.complete)queueMicrotask(()=>{if(!img.isConnected)return;if(img.naturalWidth&&img.naturalHeight)handleThumbnailImageLoaded(img);else recoverBrokenThumbnail(img)});
  });
}
async function recoverBrokenThumbnail(img){
  if(!img||img.dataset.thumbRecovering==='1')return;img.dataset.thumbRecovering='1';const index=Number(img.dataset.thumbImageIndex),role=img.dataset.thumbRole||'item',a=state.articles[index];if(!a?.media)return;
  const key=previewKey(a),kind=a.media.kind,attempt=Number(state.thumbImageRecovery.get(key)||0)+1;state.thumbImageRecovery.set(key,attempt);state.thumbFailureCache.delete(key);if(kind==='image')state.imageThumbCache.delete(key);else state.videoThumbCache.delete(key);
  const token=thumbnailTokenFromUrl(img.getAttribute('src')||img.src);if(token)api('/api/thumbnail/invalidate',{token}).catch(()=>{});
  if(role==='set-cover'){if(kind==='image'&&attempt>=2){suppressBrokenPreview(img,'decode');return}const card=img.closest('.media-set-card'),setKey=String(img.dataset.thumbSetKey||card?.dataset?.setKey||''),group=mediaSetGroupByKey(setKey),rep=group?mediaSetRepresentative(group):null;if(!card||!rep?.a)return;const loader=document.createElement('div');loader.className=`thumb-loader ${rep.a.media?.kind==='video'?'video-thumb-loader':''}`;loader.dataset.thumbIndex=String(rep.index);loader.dataset.thumbRole='set-cover';loader.dataset.thumbSetKey=setKey;loader.innerHTML='<span></span><small>Recovering cover…</small>';img.replaceWith(loader);registerThumbnailHolderNode(loader,rep.index,'set-cover');card.dataset.setCoverIndex=String(rep.index);card.dataset.setCoverState='pending';queueThumbnail(rep.index,0,0,'set-cover',{setKey});return}
  const parent=img.parentElement;parent?.querySelector('.video-play-overlay')?.remove();const loader=document.createElement('div');loader.className=`thumb-loader ${kind==='video'?'video-thumb-loader':''}`;loader.dataset.thumbIndex=String(index);loader.dataset.thumbRole=role;loader.innerHTML=`<span></span><small>${attempt===1?'Recovering thumbnail…':'Loading full preview fallback…'}</small>`;img.replaceWith(loader);registerThumbnailHolderNode(loader,index,role);
  if(attempt===1){queueThumbnail(index,0,0,role);return}
  try{const data=await fetchPrepared(a);if(!data?.url)throw new Error('Full preview did not provide an image URL.');const holder=thumbnailHolder(index,role);if(!holder)return;if(kind!=='image')throw new Error('Full-image fallback is only available for image posts.');replaceThumbnailHolderWithImage(holder,index,data.url,role,{fallback:true});}
  catch(e){if(thumbnailHolder(index,role))markThumbnailError(index,e,kind,role)}
}
function replaceThumbnailHolderWithImage(holder,index,url,role='item',{isVideo=false,fallback=false}={}){
  const a=state.articles[index];if(!holder||!a||!url)return null;
  const img=document.createElement('img');img.className='thumb-img';img.alt=isVideo?`Video thumbnail for ${a.media?.filename||'video'}`:(a.media?.filename||'Image');img.decoding='async';img.dataset.thumbImageIndex=String(index);img.dataset.thumbRole=role;img.dataset.thumbImageWired='1';if(role==='set-cover'){const setKey=holder.closest?.('.media-set-card')?.dataset?.setKey||holder.dataset.thumbSetKey||'';if(setKey)img.dataset.thumbSetKey=setKey}if(fallback)img.dataset.thumbFallback='full';
  img.addEventListener('load',()=>handleThumbnailImageLoaded(img),{once:true});
  img.addEventListener('error',()=>recoverBrokenThumbnail(img),{once:true});
  holder.replaceWith(img);registerThumbnailHolderNode(img,index,role);
  if(isVideo)img.insertAdjacentHTML('afterend','<div class="video-play-overlay"><span><i class="ui-icon play" aria-hidden="true"></i></span></div>');
  img.src=url;armGalleryImageLoadWatchdog(img);return img;
}
function updateMediaSetCoverDom(task,sourceIndex,data,sourceArticleKey=''){
  const setKey=String(task?.setKey||''),card=relatedSetCardByKey(setKey),stableKey=String(sourceArticleKey||task?.sourceArticleKey||'');let liveIndex=Number(sourceIndex),a=state.articles[liveIndex];if(stableKey&&(!a||articleKey(a)!==stableKey)){const found=typeof loadedArticlePosition==='function'?loadedArticlePosition(stableKey):state.articles.findIndex(x=>articleKey(x)===stableKey);if(found>=0){liveIndex=found;a=state.articles[found]}}if(!a||!data?.url)return false;if(card?.querySelector('.media-set-cover .thumb-img'))return true;let holder=card?.querySelector('.media-set-cover .thumb-loader,.media-set-cover .thumb-error')||thumbnailHolder(Number(task?.index),'set-cover');if(!holder){state.relatedCoverStats.domTargetMisses++;scheduleRelatedSetCoverActivation();return false}
  const oldIndex=Number(holder.dataset.thumbIndex);a.media_meta={...(a.media_meta||{}),width:Number(data.width||0),height:Number(data.height||0),duration:Number(data.duration||0)};if(Number.isFinite(oldIndex))unregisterThumbnailHolder(oldIndex,'set-cover');const img=replaceThumbnailHolderWithImage(holder,liveIndex,data.url,'set-cover',{isVideo:a.media?.kind==='video'});if(img){img.dataset.thumbSetKey=setKey;if(card){card.dataset.setCoverIndex=String(liveIndex);card.dataset.setCoverState='loaded'}}return !!img;
}
function updateThumbnailDom(index,data,role='item'){
  const holder=thumbnailHolder(index,role),a=state.articles[index],isVideo=a?.media?.kind==='video';if(a&&data)a.media_meta={...(a.media_meta||{}),width:Number(data.width||0),height:Number(data.height||0),duration:Number(data.duration||0)};if(!holder)return;
  replaceThumbnailHolderWithImage(holder,index,data.url,role,{isVideo});const card=els.articlesList.querySelector(`.media-card[data-index="${index}"]`),meta=card?.querySelector('.media-card-info > div');if(meta&&a?.media_meta?.width&&a.media_meta.height&&!meta.querySelector('.media-dims'))meta.insertAdjacentHTML('beforeend',`<span class="media-dims">${a.media_meta.width.toLocaleString()}×${a.media_meta.height.toLocaleString()}${a.media_meta.duration?' • '+formatDuration(a.media_meta.duration):''}</span>`);
}
function friendlyPreviewError(error){
  const data=error?.data||{},message=data.error||error?.message||String(error||'Preview unavailable');
  const rawCode=String(data.error_code||error?.code||'preview_failed').trim().toLocaleLowerCase(),code=rawCode.replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'preview_failed';
  const clientPermanent=['browser-decode-failed','ffmpeg-required'].includes(code),label=data.error_label||(code==='browser-decode-failed'?'Browser codec unavailable':code==='ffmpeg-required'?'Video decoder unavailable':'Preview unavailable');
  const retryable=typeof data.retryable==='boolean'?data.retryable:!clientPermanent;
  return {message,label,code,retryable};
}
function thumbnailFailureSkipsFullFallback(error){
  const info=friendlyPreviewError(error);return info.retryable===false&&['article_missing','multipart_incomplete','decode_failed','browse_cancelled','segments_missing','segment_reference_missing','segment_limit_exceeded','preview_too_large','media_not_previewable','video_sample_empty'].includes(info.code);
}
function isDefinitiveUnsupportedMedia(info){return info?.retryable===false&&['decode_failed','browser-decode-failed','ffmpeg-required'].includes(info.code)}
const hiddenPreviewRetries=new Map();let hiddenPreviewTimer=null;
// A passing problem must not hide a photo until the next refresh. Try again after
// two minutes and once more after ten. Missing or broken posts stay hidden.
function scheduleHiddenPreviewRestore(key,info){
  if(!info?.retryable&&info?.code!=='deferred_preview_exhausted')return;
  const entry=hiddenPreviewRetries.get(key)||{attempts:0,at:0};
  if(entry.attempts>=2)return;
  entry.attempts++;entry.at=Date.now()+(entry.attempts===1?120000:600000);
  hiddenPreviewRetries.delete(key);hiddenPreviewRetries.set(key,entry);
  if(hiddenPreviewRetries.size>5000)hiddenPreviewRetries.delete(hiddenPreviewRetries.keys().next().value);
  if(!hiddenPreviewTimer)hiddenPreviewTimer=setTimeout(restoreHiddenPreviews,30000);
}
function restoreHiddenPreviews(){
  hiddenPreviewTimer=null;
  const active=!document.hidden&&!state.browseStopped&&state.activeView==='browse',now=Date.now(),prefix=`${state.providerId}|${state.selectedGroup}|`;
  let waiting=false,restored=0;
  for(const [key,entry] of hiddenPreviewRetries){
    if(!entry.at)continue;
    if(entry.at>now||!active){waiting=true;continue}
    entry.at=0;
    if(state.unsupportedMediaKeys.has(key)||!state.unpreviewableMediaKeys.delete(key))continue;
    state.thumbFailureCache.delete(key);state.imageThumbCache.delete(key);
    if(key.startsWith(prefix))restored++;
  }
  if(restored){state.articleProjection=null;if(state.groupRelatedMedia)state.mediaSetIndexValid=false;renderArticles({preserveScroll:true,reason:'preview-retry'})}
  if(waiting)hiddenPreviewTimer=setTimeout(restoreHiddenPreviews,30000);
}
function rememberPreviewUnavailable(a,info){
  if(!a)return false;
  const key=previewKey(a);state.thumbDeferredRecoveryStarted.delete(key);state.articleProjection=null;if(a.media?.kind!=='video')state.unpreviewableMediaKeys.add(key);if(state.groupRelatedMedia)state.mediaSetIndexValid=false;
  if(a.media?.kind!=='video'&&isDefinitiveUnsupportedMedia(info))state.unsupportedMediaKeys.add(key);
  else if(a.media?.kind!=='video')scheduleHiddenPreviewRestore(key,info);
  state.thumbFailureCache.set(key,{info,expires:isDefinitiveUnsupportedMedia(info)?Number.MAX_SAFE_INTEGER:Date.now()+(info.retryable?120000:1800000)});
  if(a.media?.kind!=='video'){const articleId=articleKey(a);state.selectedItems.delete(articleId);if(state.selectedArticleKey===articleId){state.selectedArticleKey='';resetPreview()}if(state.viewerKey===articleId)closeMediaViewer();}
  return true;
}
function rememberUnsupportedMedia(a,info){return !!(a&&isDefinitiveUnsupportedMedia(info)&&rememberPreviewUnavailable(a,info))}

function flushUnavailableMediaHides(){
  state.unavailableHideTimer=null;
  const batch=[...state.unavailableHideQueue.values()];
  state.unavailableHideQueue.clear();
  if(els.contentFilter.value==='all')return;
  const live=batch.some(x=>x.group===state.selectedGroup&&x.provider===state.providerId&&
    state.articles[loadedArticlePosition(articleKey(x.a))]===x.a);
  if(live)renderArticles({preserveScroll:true,reason:'thumbnail-hide'});
}
function queueUnavailableMediaHide(a,index,role='item'){
  if(!a||a.media?.kind==='video'||els.contentFilter.value==='all')return false;const key=`${articleKey(a)}|${role}`;state.unavailableHideQueue.set(key,{a,index,role,generation:state.galleryGeneration,group:state.selectedGroup,provider:state.providerId});
  if(!state.unavailableHideTimer)state.unavailableHideTimer=setTimeout(flushUnavailableMediaHides,70);return true;
}
function scheduleDeferredFullPreviewRecovery(index,role='item'){
  const a=state.articles[index];if(!a?.media||a.media.kind!=='image')return;
  const group=state.selectedGroup,provider=state.providerId,stable=articleKey(a),pkey=previewKey(a),timerKey=`${provider}|${group}|${stable}|${role}`;
  if(state.thumbDeferredRecoveryTimers.has(timerKey))return;
  const starts=state.thumbDeferredRecoveryStarted||(state.thumbDeferredRecoveryStarted=new Map());
  const initial=thumbnailHolder(index,role),saved=Number(starts.get(pkey)||0),element=Number(initial?.dataset?.thumbDeferredSince||0),started=saved||element||Date.now();
  if(!saved)starts.set(pkey,started);
  if(initial?.dataset?.thumbDeferredRecovery==='1')initial.dataset.thumbDeferredSince=String(started);
  const clear=()=>state.thumbDeferredRecoveryTimers.delete(timerKey);
  const tick=()=>{
    if(group!==state.selectedGroup||provider!==state.providerId){clear();return}
    const liveIndex=state.articles.findIndex(item=>item&&articleKey(item)===stable);
    if(liveIndex<0||state.unpreviewableMediaKeys?.has(pkey)){clear();return}
    const holder=thumbnailHolder(liveIndex,role),elapsed=Math.max(0,Date.now()-started);
    const active=!!state.thumbEscalations.get(pkey)||holder?.dataset?.thumbDeferredRecovery==='running';
    if(elapsed>=THUMB_DEFER_MAX_MS&&!active){
      // Terminal failure is based on stable article identity, not the current
      // loader DOM node. Offscreen/virtualized cards still reach this deadline.
      clear();const error=new Error('Deferred image recovery exceeded its deadline.');error.deferredRecoveryExpired=true;
      markThumbnailError(liveIndex,error,'image',role);return;
    }
    if(active){
      // An actual full-image recovery owns its separate 12-second request timeout.
      // Keep the timer alive as a safety net for a failed/missing completion.
      if(elapsed>=THUMB_DEFER_MAX_MS+THUMB_RECOVERY_TIMEOUT_MS+1200){clear();const error=new Error('Full-image recovery did not finish.');error.deferredRecoveryExpired=true;markThumbnailError(liveIndex,error,'image',role);return}
      state.thumbDeferredRecoveryTimers.set(timerKey,setTimeout(tick,THUMB_DEFER_RETRY_MS));return;
    }
    if(holder?.isConnected&&holder.dataset.thumbDeferredRecovery==='1'){
      const root=els.articlesList.getBoundingClientRect(),r=holder.getBoundingClientRect(),visible=r.bottom>root.top&&r.top<root.bottom;
      if(visible&&state.thumbEscalationActive<1&&thumbnailDeferredRecoveryReady(elapsed)){
        clear();if(escalateVisibleImageThumbnail(liveIndex,role,{force:true}))return;
      }
    }
    // Even if the holder is offscreen, removed during virtualization, or
    // replaced by another loader, continue until it recovers or expires.
    state.thumbDeferredRecoveryTimers.set(timerKey,setTimeout(tick,THUMB_DEFER_RETRY_MS));
  };
  state.thumbDeferredRecoveryTimers.set(timerKey,setTimeout(tick,THUMB_DEFER_RETRY_MS));
}
function markThumbnailError(index,error,kind='image',role='item',setKey=''){
  const info=friendlyPreviewError(error),a=state.articles[index],pkey=a?previewKey(a):'';
  if(a&&role==='item'&&kind==='image'&&state.unpreviewableMediaKeys.has(pkey))return;
  // v3.7.13: a deferred preview must conclude in an image or a gallery removal,
  // never an indefinitely renewed loader or a permanent Retry card.
  if(a&&role==='item'&&kind==='image'&&(error?.deferredRecoveryExpired||(!error?.deferFullPreview&&state.thumbDeferredRecoveryStarted.has(pkey)))){
    const terminal={code:'deferred_preview_exhausted',label:'Image unavailable',message:'The image could not be recovered within the preview limit.',retryable:false};
    state.imageThumbCache.delete(pkey);state.previewCache.delete(pkey);rememberPreviewUnavailable(a,terminal);
    if(!queueUnavailableMediaHide(a,index,role))renderArticles({preserveScroll:true});return;
  }
  if(error?.deferFullPreview&&a&&role==='item'){
    const starts=state.thumbDeferredRecoveryStarted,prior=Number(starts.get(pkey)||0),started=prior||Date.now();
    if(!prior){starts.set(pkey,started);if(starts.size>2048)starts.delete(starts.keys().next().value)}
    if(Date.now()-started>=THUMB_DEFER_MAX_MS){const terminal=new Error('Deferred image recovery exceeded its deadline.');terminal.deferredRecoveryExpired=true;markThumbnailError(index,terminal,kind,role);return}
    const holder=thumbnailHolder(index,role);if(holder){holder.className='thumb-loader';holder.setAttribute('data-thumb-index',String(index));holder.dataset.thumbRole=role;holder.dataset.thumbDeferredRecovery='1';holder.dataset.thumbDeferredSince=String(started);registerThumbnailHolderNode(holder,index,role);holder.innerHTML='<span></span><small>Waiting briefly for preview recovery…</small>'}
    scheduleDeferredFullPreviewRecovery(index,role);return;
  }
  if(role==='set-cover'&&info.code==='media_set_unavailable'){
    // v3.7.21: A failed three-member cover sample does not establish that the
    // entire dated Image Set is missing or not downloadable. Retain the set card,
    // without endlessly retrying the failed cover or hiding the original posts.
    if(setKey)state.mediaSetBrokenKeys.add(setKey);
    const card=relatedSetCardByKey(setKey);
    if(card){
      const holder=card.querySelector('.media-set-cover .thumb-loader,.media-set-cover .thumb-error');
      if(holder){const oldIndex=Number(holder.dataset.thumbIndex);if(Number.isFinite(oldIndex))unregisterThumbnailHolder(oldIndex,'set-cover');holder.className='thumb-error';holder.removeAttribute('data-thumb-index');holder.innerHTML='<span>!</span><small>Cover unavailable</small><em>Set items remain available; turn Image Sets OFF to browse individually.</em>'}
      card.dataset.setCoverState='failed';
    }
    return
  }
  if(role==='set-cover'){
    if(a&&isDefinitiveUnsupportedMedia(info))rememberPreviewUnavailable(a,info);
    const card=relatedSetCardByKey(setKey),holder=card?.querySelector('.media-set-cover .thumb-loader,.media-set-cover .thumb-error')||thumbnailHolder(index,role);if(!holder)return;const oldIndex=Number(holder.dataset.thumbIndex);if(Number.isFinite(oldIndex))unregisterThumbnailHolder(oldIndex,role);holder.className='thumb-error';holder.removeAttribute('data-thumb-index');holder.dataset.thumbRole='set-cover';holder.dataset.thumbSetKey=setKey;if(card)card.dataset.setCoverState='failed';holder.innerHTML=`<span>!</span><small>Cover unavailable</small><em class="error-label">${escapeHtml(info.label||'Cover unavailable')}</em><em>${escapeHtml(String(info.message||'').slice(0,120))}</em>${info.retryable?'<button type="button" class="thumb-retry">Retry</button>':''}`;
    holder.querySelector('.thumb-retry')?.addEventListener('click',e=>{e.stopPropagation();const liveCard=relatedSetCardByKey(setKey)||holder.closest('.media-set-card'),group=mediaSetGroupByKey(setKey||liveCard?.dataset.setKey||''),rep=group?mediaSetRepresentative(group):null;if(!rep?.a)return;state.thumbFailureCache.delete(previewKey(rep.a));holder.className=`thumb-loader ${rep.a.media?.kind==='video'?'video-thumb-loader':''}`;holder.setAttribute('data-thumb-index',String(rep.index));holder.dataset.thumbRole='set-cover';holder.dataset.thumbSetKey=setKey;holder.innerHTML='<span></span><small>Retrying cover…</small>';registerThumbnailHolderNode(holder,rep.index,'set-cover');if(liveCard){liveCard.dataset.setCoverIndex=String(rep.index);liveCard.dataset.setCoverState='pending'}queueThumbnail(rep.index,0,0,'set-cover',{setKey})});return
  }
  if(a&&rememberPreviewUnavailable(a,info)&&els.contentFilter.value!=='all'){if(queueUnavailableMediaHide(a,index,role))return;renderArticles({preserveScroll:true});return}
  if(a&&!state.thumbFailureCache.has(previewKey(a)))state.thumbFailureCache.set(previewKey(a),{info,expires:Date.now()+(info.retryable?120000:1800000)});
  const holder=thumbnailHolder(index,role);if(!holder)return;
  unregisterThumbnailHolder(index,role);delete holder.dataset.thumbDeferredRecovery;delete holder.dataset.thumbDeferredSince;holder.className='thumb-error';holder.removeAttribute('data-thumb-index');holder.innerHTML=`<span>!</span><small>${kind==='video'?'Video thumbnail unavailable':'Preview unavailable'}</small><em class="error-label">${escapeHtml(info.label)}</em><em>${escapeHtml(String(info.message||'').slice(0,140))}</em>${info.retryable?'<button type="button" class="thumb-retry">Retry</button>':''}`;
  holder.querySelector('.thumb-retry')?.addEventListener('click',e=>{e.stopPropagation();const a=state.articles[index];if(a)state.thumbFailureCache.delete(previewKey(a));holder.className=`thumb-loader ${kind==='video'?'video-thumb-loader':''}`;holder.setAttribute('data-thumb-index',String(index));holder.dataset.thumbRole=role;registerThumbnailHolderNode(holder,index,role);holder.innerHTML=`<span></span><small>Retrying ${kind==='video'?'video thumbnail':'preview'}…</small>`;queueThumbnail(index,0,0,role);});
}

function isSelectableMedia(a){return !!(a?.complete&&(a?.media||isUnresolvedDownloadCandidate(a)))}
function selectRangeTo(index,{add=false}={}){
  const clicked=state.articles[index];if(!isSelectableMedia(clicked))return;
  const visible=filteredArticles();const clickedKey=articleKey(clicked);const clickedPos=visible.findIndex(x=>articleKey(x.a)===clickedKey);const anchorPos=visible.findIndex(x=>articleKey(x.a)===state.selectionAnchorKey);
  if(!add)state.selectedItems.clear();
  if(clickedPos<0||anchorPos<0){state.selectedItems.set(clickedKey,clicked);state.selectionAnchorKey=clickedKey;return}
  const start=Math.min(anchorPos,clickedPos),end=Math.max(anchorPos,clickedPos);
  for(let i=start;i<=end;i++){const item=visible[i]?.a;if(isSelectableMedia(item))state.selectedItems.set(articleKey(item),item)}
}
function handleMediaSelectionClick(index,e){
  const a=state.articles[index];if(!a)return;const key=articleKey(a);const selectable=isSelectableMedia(a);const additive=!!(e.ctrlKey||e.metaKey);const range=!!e.shiftKey;
  if(selectable){if(range){selectRangeTo(index,{add:additive||isAllPostsMode()})}else if(additive||isAllPostsMode()){if(state.selectedItems.has(key))state.selectedItems.delete(key);else state.selectedItems.set(key,a);state.selectionAnchorKey=key}else{state.selectedItems.clear();state.selectedItems.set(key,a);state.selectionAnchorKey=key}}
  state.selectedArticleKey=key;state.activeMediaSetKey='';updateSelectionBar();updateSelectionDomInPlace();updateActiveArticleDomInPlace();if(isAllPostsMode()){renderPreviewDetails(a,true);document.querySelector('.preview-pane')?.classList.add('open')}
}
function viewportSelectableArticles(){
  if(!state.selectedGroup)return[];const listRect=els.articlesList.getBoundingClientRect();const seen=new Set(),out=[];
  els.articlesList.querySelectorAll('.media-card[data-index],.article-row[data-index],.binary-set-row[data-binary-set-key]').forEach(node=>{const r=node.getBoundingClientRect();if(r.bottom<=listRect.top||r.top>=listRect.bottom)return;if(node.dataset.binarySetKey){const group=state.binarySetGroups.get(node.dataset.binarySetKey);for(const x of group?.members||[]){const a=x.a,key=articleKey(a);if(isSelectableMedia(a)&&!seen.has(key)){seen.add(key);out.push(a)}}return}const a=state.articles[Number(node.dataset.index)];if(!isSelectableMedia(a))return;const key=articleKey(a);if(!seen.has(key)){seen.add(key);out.push(a)}});return out;
}
function updateSelectionBar(){
  const hint=els.selectionBar?.querySelector?.('.selection-hint');if(hint)hint.textContent=isAllPostsMode()?'Click rows to select multiple • Shift-click selects a range':'Ctrl-click toggles • Shift-click selects a range';
  const count=state.selectedItems.size;const hasLoaded=filteredArticles().some(x=>isSelectableMedia(x.a));const viewport=(state.selectedGroup)?viewportSelectableArticles():[],noun=isAllPostsMode()?'file':'item';
  els.selectionBar.classList.toggle('hidden',!state.selectedGroup||count===0);els.selectionCount.textContent=`${count.toLocaleString()} ${noun}${count===1?'':'s'} selected${count?' across loaded headers':''}`;els.downloadSelectedBtn.textContent=`Add selected to queue${count?` (${count.toLocaleString()})`:''}`;els.downloadSelectedBtn.disabled=count===0;els.clearSelectionBtn.disabled=count===0;els.selectVisibleBtn.disabled=viewport.length===0;els.selectLoadedBtn.disabled=!hasLoaded;els.invertSelectionBtn.disabled=!hasLoaded;
}
function selectViewport(){for(const a of viewportSelectableArticles())state.selectedItems.set(articleKey(a),a);updateSelectionBar();updateSelectionDomInPlace();if(state.viewerOpen)updateViewerSelectionState();}
function selectAllLoaded(){for(const a of filteredArticles().map(x=>x.a)){if(isSelectableMedia(a))state.selectedItems.set(articleKey(a),a)}updateSelectionBar();updateSelectionDomInPlace();if(state.viewerOpen)updateViewerSelectionState();}
function invertVisibleSelection(){for(const a of filteredArticles().map(x=>x.a)){if(!isSelectableMedia(a))continue;const key=articleKey(a);if(state.selectedItems.has(key))state.selectedItems.delete(key);else state.selectedItems.set(key,a)}updateSelectionBar();updateSelectionDomInPlace();if(state.viewerOpen)updateViewerSelectionState();}
function clearSelection(){state.selectedItems.clear();state.selectionAnchorKey='';updateSelectionBar();updateSelectionDomInPlace();if(state.viewerOpen)updateViewerSelectionState();}
function setView(mode){if(isAllPostsMode()||state.viewMode===mode)return;state.viewMode=mode;saveGroupPreferences({view_mode:mode});renderArticles();}
function updateActiveArticleDomInPlace(){
  els.articlesList.querySelectorAll('.media-card[data-index],.article-row[data-index]').forEach(node=>{const a=state.articles[Number(node.dataset.index)];const active=!!a&&articleKey(a)===state.selectedArticleKey;node.classList.toggle('active',active);node.classList.toggle('keyboard-active',active)});
}
function selectArticle(index){
  const a=state.articles[index];if(!a)return;state.selectedArticleKey=articleKey(a);updateActiveArticleDomInPlace();renderPreviewDetails(a,true);document.querySelector('.preview-pane')?.classList.add('open');
}
function viewerSetMembers(a){return viewerItemsForSet(mediaSetKey(a))}

let viewerNavigationCache=null,viewerRenderRevision=0,viewerDirection=1;
function viewerNavigationProjection(){
  const source=filteredArticles(),evidence=mediaSetEvidence();
  if(viewerNavigationCache?.source===source&&viewerNavigationCache.length===source.length&&
     viewerNavigationCache.evidence===evidence&&viewerNavigationCache.evidenceLength===evidence.length)return viewerNavigationCache;
  const items=[],positions=new Map(),sets=new Map();
  for(const {a} of source){
    if(!a.complete||!['image','video'].includes(a.media?.kind))continue;
    positions.set(articleKey(a),items.length);
    items.push(a);
    const key=mediaSetKey(a);
    if(!evidence.qualified.has(key))continue;
    let bucket=sets.get(key);
    if(!bucket){bucket={items:[],positions:new Map(),qualified:true};sets.set(key,bucket)}
    bucket.positions.set(articleKey(a),bucket.items.length);
    bucket.items.push(a);
  }
  for(const bucket of sets.values()){
    if(bucket.items[0]?.media?.kind!=='image')continue;
    bucket.items.sort((left,right)=>(classifyMediaSet(left)?.sequence?.index||0)-(classifyMediaSet(right)?.sequence?.index||0)||articleKey(left).localeCompare(articleKey(right)));
    bucket.items.forEach((article,index)=>bucket.positions.set(articleKey(article),index));
  }
  viewerNavigationCache={source,length:source.length,evidence,evidenceLength:evidence.length,items,positions,sets};
  return viewerNavigationCache;
}
function viewerItemsForSet(key){
  const bucket=key&&viewerNavigationProjection().sets.get(key);
  return bucket?.qualified?bucket.items:[];
}
function viewerNavigation(){
  const current=viewerCurrentArticle();
  const key=state.viewerSetOnly&&current?mediaSetKey(current):state.groupRelatedMedia?state.activeMediaSetKey:'';
  const projection=viewerNavigationProjection(),bucket=key&&projection.sets.get(key);
  return bucket?.qualified?bucket:projection;
}
function viewerItems(){return viewerNavigation().items}
function viewerCurrentArticle(){return state.articles[loadedArticlePosition(state.viewerKey)]||null}
function viewerActiveDownloads(){const c=state.downloadSnapshot?.counts||{};return Number(c.downloading||0)+Number(c.queued||0)+Number(c.retry_wait||0)>0}
function viewerInfoMarkup(a,data=null){const dims=data?.width&&data?.height?`${Number(data.width).toLocaleString()} × ${Number(data.height).toLocaleString()}`:'Loading…';const set=viewerSetMembers(a);return `<div class="viewer-info-grid"><span>Filename</span><b>${escapeHtml(a.media?.filename||a.subject||'—')}</b><span>Poster</span><b>${escapeHtml(a.from||'—')}</b><span>Newsgroup</span><b>${escapeHtml(articleGroup(a)||'—')}</b><span>Article</span><b>#${Number(a.article||0).toLocaleString()} • ${Number(a.segment_count||0)}/${Number(a.segment_total||0)} parts</b><span>Size</span><b>${formatBytes(data?.size||a.bytes||0)}</b><span>Dimensions</span><b>${escapeHtml(dims)}</b><span>Date</span><b>${escapeHtml(a.date?new Date(a.date).toLocaleString():'—')}</b>${set.length?`<span>Media set</span><b>${set.length.toLocaleString()} related ${set.length===1?'file':'files'}</b>`:''}<span>Message-ID</span><code>${escapeHtml(a.message_id||'—')}</code><span>Subject</span><b class="viewer-info-wide">${escapeHtml(a.subject||'—')}</b></div>`}
function updateViewerInfo(a,data=null){
  if(!els.viewerInfo||!a)return;
  if(data)state.viewerInfoData=data;
  if(state.viewerInfoOpen)els.viewerInfo.innerHTML=viewerInfoMarkup(a,state.viewerInfoData);
  els.viewerInfo.classList.toggle('hidden',!state.viewerInfoOpen);
  els.viewerInfoBtn?.classList.toggle('active',state.viewerInfoOpen);
}
function updateViewerSelectionState(){
  const a=viewerCurrentArticle();if(!a)return;const selected=state.selectedItems.has(articleKey(a));els.viewerSelectBtn.textContent=selected?'Selected':'Select';els.viewerSelectBtn.classList.toggle('active',selected);const downloaded=state.downloadedIndex.has(itemDownloadKey(a)),queued=state.queuedIndex.has(itemDownloadKey(a));els.viewerQueueBtn.textContent=downloaded?'Downloaded':queued?'Queued':'Download';els.viewerQueueBtn.disabled=downloaded||queued;
  const set=viewerSetMembers(a);if(els.viewerSetBtn){els.viewerSetBtn.classList.toggle('hidden',!set.length);els.viewerSetBtn.classList.toggle('active',state.viewerSetOnly&&set.length>0);els.viewerSetBtn.textContent=set.length?(state.viewerSetOnly?`Set ${set.length}`:`View set ${set.length}`):'View set'}
}
function applyViewerZoom(){
  const a=viewerCurrentArticle(),img=els.viewerStage.querySelector('img');const isImage=a?.media?.kind==='image';const mode=state.viewerMode||'fit';state.viewerFit=mode==='fit';
  for(const btn of [els.viewerFitBtn,els.viewerFillBtn,els.viewerActualBtn,els.viewerZoomOutBtn,els.viewerZoomInBtn,els.viewerRotateBtn])if(btn)btn.disabled=!isImage;
  els.viewerStage.classList.toggle('video-mode',!isImage);els.viewerStage.classList.toggle('fit',isImage&&mode==='fit');els.viewerStage.classList.toggle('fill',isImage&&mode==='fill');els.viewerStage.classList.toggle('actual',isImage&&mode==='actual');els.viewerStage.classList.toggle('pannable',isImage&&mode==='actual');els.viewerFitBtn?.classList.toggle('active',isImage&&mode==='fit');els.viewerFillBtn?.classList.toggle('active',isImage&&mode==='fill');els.viewerActualBtn?.classList.toggle('active',isImage&&mode==='actual'&&Math.abs(state.viewerZoom-1)<.01);els.viewerZoomLabel.textContent=!isImage?'Video':mode==='fit'?'Fit':mode==='fill'?'Fill':`${Math.round(state.viewerZoom*100)}%`;
  if(!img)return;img.classList.add('viewer-image-rotatable');img.style.transform=`rotate(${state.viewerRotation}deg)`;if(mode!=='actual'){img.style.width='';img.style.height='';return}if(img.naturalWidth){img.style.width=`${Math.max(1,Math.round(img.naturalWidth*state.viewerZoom))}px`;img.style.height='auto'}
}
function setViewerMode(mode){state.viewerMode=['fit','fill','actual'].includes(mode)?mode:'fit';if(state.viewerMode!=='actual')state.viewerZoom=1;applyViewerZoom();if(els.viewerStage){els.viewerStage.scrollLeft=0;els.viewerStage.scrollTop=0}}
function setViewerFit(fit){setViewerMode(fit?'fit':'actual')}
function setViewerFill(){setViewerMode('fill')}
function setViewerActual(){state.viewerZoom=1;setViewerMode('actual')}
function zoomViewer(delta,anchor=null){const a=viewerCurrentArticle(),img=els.viewerStage.querySelector('img');if(a?.media?.kind!=='image'||!img)return;const oldZoom=state.viewerMode==='actual'?state.viewerZoom:Math.min(1,Math.max(.1,(img.clientWidth||img.naturalWidth)/(img.naturalWidth||1)));const rect=els.viewerStage.getBoundingClientRect(),ax=anchor?.x??rect.width/2,ay=anchor?.y??rect.height/2;const contentX=els.viewerStage.scrollLeft+ax,contentY=els.viewerStage.scrollTop+ay;state.viewerMode='actual';state.viewerFit=false;state.viewerZoom=Math.max(.1,Math.min(8,Math.round((Math.max(.1,oldZoom)+delta)*100)/100));applyViewerZoom();requestAnimationFrame(()=>{const ratio=state.viewerZoom/Math.max(.01,oldZoom);els.viewerStage.scrollLeft=Math.max(0,contentX*ratio-ax);els.viewerStage.scrollTop=Math.max(0,contentY*ratio-ay)})}
function rotateViewer(){const a=viewerCurrentArticle();if(a?.media?.kind!=='image')return;state.viewerRotation=(state.viewerRotation+90)%360;applyViewerZoom()}
function setViewerToolsOpen(open){$('viewerTools').classList.toggle('open',open);$('viewerMoreBtn').setAttribute('aria-expanded',String(open))}
function toggleViewerInfo(){state.viewerInfoOpen=!state.viewerInfoOpen;updateViewerInfo(viewerCurrentArticle())}
function toggleViewerSet(){const a=viewerCurrentArticle(),members=viewerSetMembers(a);if(!members.length)return;state.viewerSetOnly=!state.viewerSetOnly;updateViewerSelectionState();renderMediaViewer(a,{keepMode:true})}
const VIEWER_DECODED_MAX_ITEMS=3,VIEWER_DECODED_MAX_PIXELS=48000000,VIEWER_DECODED_MAX_BYTES=16*1024*1024;
const viewerDecodedCache=new Map();
let viewerDecodedPixels=0,viewerDecodedBytes=0,viewerLoadController=null,viewerPreloadController=null,viewerPreloadKey='';
function clearViewerDecodedCache(){
  viewerDecodedCache.clear();viewerDecodedPixels=0;viewerDecodedBytes=0;
}
function storeViewerDecoded(key,entry){
  if(!key||!entry?.image)return;
  if(entry.pixels>VIEWER_DECODED_MAX_PIXELS||entry.bytes>VIEWER_DECODED_MAX_BYTES)return;
  const existing=viewerDecodedCache.get(key);
  if(existing){viewerDecodedPixels-=existing.pixels;viewerDecodedBytes-=existing.bytes;viewerDecodedCache.delete(key)}
  while(viewerDecodedCache.size>=VIEWER_DECODED_MAX_ITEMS||viewerDecodedPixels+entry.pixels>VIEWER_DECODED_MAX_PIXELS||viewerDecodedBytes+entry.bytes>VIEWER_DECODED_MAX_BYTES){
    const oldest=viewerDecodedCache.keys().next().value;
    if(!oldest)break;
    const old=viewerDecodedCache.get(oldest);
    viewerDecodedCache.delete(oldest);
    viewerDecodedPixels=Math.max(0,viewerDecodedPixels-(old?.pixels||0));
    viewerDecodedBytes=Math.max(0,viewerDecodedBytes-(old?.bytes||0));
  }
  viewerDecodedCache.set(key,entry);
  viewerDecodedPixels+=entry.pixels;
  viewerDecodedBytes+=entry.bytes;
}
function scheduleViewerPreload(){
  clearTimeout(state.viewerPreloadTimer);
  const revision=viewerRenderRevision;
  state.viewerPreloadTimer=setTimeout(async()=>{
    if(!state.viewerOpen||viewerRenderRevision!==revision||viewerActiveDownloads()||document.hidden||state.browseStopped)return;
    const {items,positions}=viewerNavigation(),pos=positions.get(state.viewerKey);
    const next=items[pos+viewerDirection];
    if(next?.media?.kind!=='image'||!(next.bytes>0&&next.bytes<=4*1024*1024))return;
    const nextKey=previewKey(next);
    if(viewerDecodedCache.has(nextKey))return;
    if(viewerPreloadController&&viewerPreloadKey!==nextKey)viewerPreloadController.abort();
    const controller=new AbortController();
    viewerPreloadController=controller;viewerPreloadKey=nextKey;
    const started=performance.now();
    try{
      const data=state.previewCache.has(nextKey)?state.previewCache.get(nextKey):await fetchPrepared(next,{signal:controller.signal,preload:true});
      if(controller.signal.aborted||!state.viewerOpen||viewerRenderRevision!==revision||data?.deferred||!data?.url)return;
      const image=await viewerImageRequest(data.url,next.media.filename,'low');
      if(controller.signal.aborted||!state.viewerOpen||viewerRenderRevision!==revision)return;
      const pixels=Math.max(0,Number(image.naturalWidth||0)*Number(image.naturalHeight||0));
      const bytes=Math.max(0,Number(data.size||next.bytes||0));
      storeViewerDecoded(nextKey,{url:data.url,image,pixels,bytes,data});
      perfRecord('viewer_preload',performance.now()-started,true);
    }catch(_error){perfRecord('viewer_preload',performance.now()-started,false)}
    finally{if(viewerPreloadController===controller){viewerPreloadController=null;viewerPreloadKey=''}}
  },350);
}
function closeMediaViewer(){if(!els.mediaViewer)return;viewerRenderRevision++;viewerLoadController?.abort();viewerLoadController=null;viewerPreloadController?.abort();viewerPreloadController=null;viewerPreloadKey='';clearViewerDecodedCache();viewerNavigationCache=null;clearTimeout(state.viewerPreloadTimer);const ret=state.viewerReturnState;state.viewerOpen=false;state.viewerKey='';state.viewerSetOnly=false;state.viewerInfoOpen=false;state.viewerDrag=null;state.activeMediaSetKey='';closeAppDialog(els.mediaViewer);els.viewerStage.innerHTML='';els.viewerInfo?.classList.add('hidden');state.viewerReturnState=null;if(!isAllPostsMode()&&state.groupRelatedMedia)renderRelatedMediaPane(null,{incremental:true});if(ret)requestAnimationFrame(()=>{restoreBrowsePosition(ret.anchors,ret.scrollTop);if(ret.key){state.selectedArticleKey=ret.key;updateActiveArticleDomInPlace();setMediaWindowPosition(galleryWindow,ret.key);const idx=loadedArticlePosition(ret.key),node=idx>=0?els.articlesList.querySelector(`[data-index="${idx}"]`):null;if(node){const list=els.articlesList.getBoundingClientRect(),r=node.getBoundingClientRect();if(r.top<list.top||r.bottom>list.bottom)node.scrollIntoView({block:'nearest'})}}})}
async function openMediaViewer(a){
  if(a?.complete&&['image','video'].includes(a.media?.kind))cancelBackgroundDetails();
  if(!a?.media||!['image','video'].includes(a.media.kind)||!a.complete)return;const setMatch=!!(state.groupRelatedMedia&&state.activeMediaSetKey&&mediaSetKey(a)===state.activeMediaSetKey);if(!setMatch)state.activeMediaSetKey='';state.viewerReturnState={scrollTop:Number(els.articlesList.scrollTop||0),anchors:captureBrowseAnchors(),key:articleKey(a)};state.viewerOpen=true;viewerDirection=1;state.viewerKey=articleKey(a);state.selectedArticleKey=articleKey(a);state.viewerMode='fit';state.viewerFit=true;state.viewerZoom=1;state.viewerRotation=0;state.viewerSetOnly=setMatch;state.viewerInfoOpen=false;openAppDialog(els.mediaViewer);await renderMediaViewer(a)
}
function classifyViewerError(error,aborted){
  if(aborted||error?.code==='viewer-cancelled')return {title:'Loading cancelled',detail:'Click Retry to load this image.'};
  const msg=String(error?.message||'Unexpected error'),code=String(error?.code||'');
  if(code==='article_missing'||/\b(?:430|423)\b|missing|expired/i.test(msg))return {title:'Article unavailable',detail:'This post is missing or expired on the provider.'};
  if(code==='ui-timeout'||/timed?\s*out/i.test(msg))return {title:'Loading timed out',detail:'The provider took too long to respond.'};
  if(error?.name==='EncodingError'||/decode|codec|corrupt/i.test(msg))return {title:'Could not decode image',detail:'The file format is unsupported or damaged.'};
  return {title:'Could not load image',detail:msg};
}
function viewerImageRequest(url,alt,priority='high'){
  const image=document.createElement('img');
  image.alt=alt;image.draggable=false;
  if(priority)try{image.fetchPriority=priority}catch(_e){}
  image.src=url;
  return image.decode().then(()=>image);
}
async function renderMediaViewer(a,{keepMode=false}={}){
  if(!state.viewerOpen||!a)return;
  const key=articleKey(a),pkey=previewKey(a),isVideo=a.media?.kind==='video',revision=++viewerRenderRevision;
  const isCurrent=()=>state.viewerOpen&&viewerRenderRevision===revision&&state.viewerKey===key;
  clearTimeout(state.viewerPreloadTimer);
  viewerLoadController?.abort();
  const loadController=new AbortController();
  viewerLoadController=loadController;
  if(viewerPreloadController&&viewerPreloadKey!==pkey){viewerPreloadController.abort();viewerPreloadController=null;viewerPreloadKey=''}
  state.viewerKey=key;state.viewerInfoData=null;
  if(!keepMode){state.viewerRotation=0;if(isVideo)state.viewerMode='fit'}
  els.viewerTitle.textContent=a.media?.filename||a.subject;
  els.viewerMeta.textContent=`${a.from||'Unknown poster'} • ${formatBytes(a.bytes)} • ${shortDate(a.date)}`;
  const navigation=viewerNavigation(),{items,positions}=navigation,pos=positions.get(key)??-1;
  const setScope=navigation!==viewerNavigationProjection();
  els.viewerPosition.textContent=pos>=0?`${(pos+1).toLocaleString()} of ${items.length.toLocaleString()}${setScope?' • media set':''}`:'';
  els.viewerPrevBtn.disabled=pos<=0;els.viewerNextBtn.disabled=pos<0||pos>=items.length-1;
  updateViewerSelectionState();updateViewerInfo(a);
  const decodedEntry=!isVideo?viewerDecodedCache.get(pkey):null;
  if(decodedEntry?.image){
    viewerDecodedCache.delete(pkey);
    viewerDecodedCache.set(pkey,decodedEntry);
    const img=decodedEntry.image;
    els.viewerStage.replaceChildren(img);
    els.viewerMeta.textContent=`${a.from||'Unknown poster'} • ${formatBytes(decodedEntry.bytes||a.bytes)} • ${img.naturalWidth.toLocaleString()}×${img.naturalHeight.toLocaleString()} • ${shortDate(a.date)}`;
    updateViewerInfo(a,{...decodedEntry.data,width:img.naturalWidth,height:img.naturalHeight});
    applyViewerZoom();
    scheduleViewerPreload();
    return;
  }
  const cached=isVideo?null:state.imageThumbCache.get(pkey);
  els.viewerStage.innerHTML=`<div class="viewer-loading"><span></span><p id="viewerLoadingText">Fetching ${isVideo?'video':'full image'}…</p><button type="button" class="secondary-btn viewer-cancel-btn">Cancel</button></div>`;
  els.viewerStage.querySelector('.viewer-cancel-btn')?.addEventListener('click',()=>loadController.abort('viewer-cancelled'),{once:true});
  if(cached?.url){
    const thumb=document.createElement('img');
    thumb.alt='Thumbnail while the full image loads';thumb.draggable=false;thumb.dataset.viewerPreview='1';thumb.src=cached.url;
    thumb.addEventListener('load',()=>{if(isCurrent()&&els.viewerStage.contains(thumb))applyViewerZoom()},{once:true});
    const pill=document.createElement('div');pill.className='viewer-preview-pill';pill.setAttribute('role','status');
    pill.innerHTML='<span>Preview • Loading full resolution…</span><button type="button" class="secondary-btn viewer-cancel-btn">Cancel</button>';
    pill.querySelector('.viewer-cancel-btn').addEventListener('click',()=>loadController.abort('viewer-cancelled'),{once:true});
    els.viewerStage.replaceChildren(thumb,pill);
    els.viewerMeta.textContent+=' • Loading full image…';
  }
  const preparedFromCache=state.previewCache.has(pkey);
  const prepared=fetchPrepared(a,{signal:loadController.signal});
  applyViewerZoom();
  try{
    let data=await prepared;
    if(!isCurrent())return;
    if(isVideo){
      const video=document.createElement('video');video.className='viewer-video';video.controls=true;video.autoplay=true;video.preload='metadata';
      video.addEventListener('loadedmetadata',()=>{
        if(!isCurrent())return;
        const dims=video.videoWidth&&video.videoHeight?` • ${video.videoWidth.toLocaleString()}×${video.videoHeight.toLocaleString()}`:'';
        els.viewerMeta.textContent=`${a.from||'Unknown poster'} • ${formatBytes(data.size||a.bytes)}${dims}${Number.isFinite(video.duration)?' • '+formatDuration(video.duration):''} • ${shortDate(a.date)}`;
        updateViewerInfo(a,{...data,width:video.videoWidth,height:video.videoHeight});
      },{once:true});
      video.src=data.url;els.viewerStage.replaceChildren(video);
    }else{
      const statusText=$('viewerLoadingText');
      if(statusText)statusText.textContent='Decoding full image…';
      let image;
      try{image=await viewerImageRequest(data.url,a.media.filename,'high')}
      catch(error){
        if(!isCurrent()||loadController.signal.aborted)return;
        if(!data.cached&&!preparedFromCache)throw error;
        state.previewCache.delete(pkey);
        data=await fetchPrepared(a,{signal:loadController.signal});
        if(!isCurrent())return;
        image=await viewerImageRequest(data.url,a.media.filename,'high');
      }
      if(!isCurrent())return;
      const stage=els.viewerStage,previous=stage.querySelector('img');
      const cx=(stage.scrollLeft+stage.clientWidth/2)/Math.max(1,previous?.clientWidth||1),cy=(stage.scrollTop+stage.clientHeight/2)/Math.max(1,previous?.clientHeight||1);
      stage.replaceChildren(image);
      els.viewerMeta.textContent=`${a.from||'Unknown poster'} • ${formatBytes(data.size||a.bytes)} • ${image.naturalWidth.toLocaleString()}×${image.naturalHeight.toLocaleString()} • ${shortDate(a.date)}`;
      updateViewerInfo(a,{...data,width:image.naturalWidth,height:image.naturalHeight});
      applyViewerZoom();
      if(previous&&state.viewerMode==='actual'){stage.scrollLeft=Math.max(0,cx*image.clientWidth-stage.clientWidth/2);stage.scrollTop=Math.max(0,cy*image.clientHeight-stage.clientHeight/2)}
      storeViewerDecoded(pkey,{url:data.url,image,pixels:Math.max(0,image.naturalWidth*image.naturalHeight),bytes:Math.max(0,Number(data.size||a.bytes||0)),data});
    }
    scheduleViewerPreload();
  }catch(error){
    if(!isCurrent())return;
    const classified=isVideo?{title:'Could not load video',detail:error?.message||'Unexpected error'}:classifyViewerError(error,loadController.signal.aborted);
    const retry=document.createElement('button');retry.type='button';retry.className='secondary-btn';retry.textContent='Retry';
    retry.onclick=()=>{state.previewCache.delete(pkey);viewerDecodedCache.delete(pkey);void renderMediaViewer(a,{keepMode:true})};
    els.viewerStage.innerHTML=`<div class="viewer-error"><strong>${escapeHtml(classified.title)}</strong><span>${escapeHtml(classified.detail)}</span></div>`;
    els.viewerStage.firstElementChild.append(retry);
  }
}
function navigateViewer(delta){
  const {items,positions}=viewerNavigation();if(!items.length)return;
  const position=positions.get(state.viewerKey)??0,next=Math.max(0,Math.min(items.length-1,position+delta));
  if(next===position)return;
  viewerDirection=Math.sign(delta);
  const a=items[next];state.selectedArticleKey=articleKey(a);void renderMediaViewer(a);
}
function toggleViewerSelection(){const a=viewerCurrentArticle();if(!a)return;const key=articleKey(a);if(state.selectedItems.has(key))state.selectedItems.delete(key);else{state.selectedItems.set(key,a);state.selectionAnchorKey=key}updateViewerSelectionState();updateSelectionBar();updateSelectionDomInPlace()}
function viewerWheel(e){if(!state.viewerOpen||viewerCurrentArticle()?.media?.kind!=='image'||isEditableTarget(e.target))return;e.preventDefault();const r=els.viewerStage.getBoundingClientRect();zoomViewer(e.deltaY<0?.15:-.15,{x:e.clientX-r.left,y:e.clientY-r.top})}
function viewerPointerDown(e){if(!state.viewerOpen||state.viewerMode!=='actual'||e.button!==0||!e.target.closest('img'))return;state.viewerDrag={x:e.clientX,y:e.clientY,left:els.viewerStage.scrollLeft,top:els.viewerStage.scrollTop};els.viewerStage.classList.add('dragging');try{els.viewerStage.setPointerCapture(e.pointerId)}catch{}}
function viewerPointerMove(e){const d=state.viewerDrag;if(!d)return;els.viewerStage.scrollLeft=d.left-(e.clientX-d.x);els.viewerStage.scrollTop=d.top-(e.clientY-d.y)}
function viewerPointerUp(e){if(!state.viewerDrag)return;state.viewerDrag=null;els.viewerStage.classList.remove('dragging');try{els.viewerStage.releasePointerCapture(e.pointerId)}catch{}}

function updateSelectionDomInPlace(){
  els.articlesList.querySelectorAll('.media-card[data-index],.article-row[data-index]').forEach(node=>{const a=state.articles[Number(node.dataset.index)];if(!a)return;const selected=state.selectedItems.has(articleKey(a));node.classList.toggle('selected',selected);node.setAttribute('aria-selected',selected?'true':'false');const stage=node.querySelector('.thumb-stage');if(stage){stage.querySelector('.selection-check')?.remove();if(selected&&isSelectableMedia(a))stage.insertAdjacentHTML('beforeend','<span class="selection-check" aria-hidden="true"><i class="ui-icon check" aria-hidden="true"></i></span>')}const top=node.querySelector('.article-top');if(top){top.querySelector('.row-selection-check')?.remove();if(selected&&isSelectableMedia(a))top.insertAdjacentHTML('beforeend','<span class="row-selection-check" aria-hidden="true"><i class="ui-icon check" aria-hidden="true"></i></span>')}});
  els.articlesList.querySelectorAll('.binary-set-row[data-binary-set-key]').forEach(node=>{const group=state.binarySetGroups.get(node.dataset.binarySetKey);if(!group)return;const sel=binarySetSelectionState(group);node.classList.toggle('selected',sel.all);node.classList.toggle('partial',sel.partial);node.setAttribute('aria-selected',sel.all?'true':'false');const btn=node.querySelector('.binary-set-select');if(btn)btn.textContent=sel.all?'Selected':sel.partial?`${sel.selected}/${sel.selectable.length} selected`:'Select set';});
}
function resetPreview(){
  if(!isAllPostsMode()){renderRelatedMediaPane(null,{incremental:false});return}
  if(relatedSetObserver){relatedSetObserver.disconnect();relatedSetObserver=null}setBrowseSidePaneHeader('MEDIA','Preview','READY',false);els.previewContent.className='preview-content preview-empty';
  els.previewContent.innerHTML='<div class="preview-orb"><i class="ui-icon list" aria-hidden="true"></i></div><h3>Binary newsgroup browser</h3><p>All Posts uses a compact filename-first list. Connected RAR, ZIP, 7-Zip, PAR2, and split-file volumes can collapse into one selectable package.</p><div class="feature-mini"><span><i class="ui-icon check" aria-hidden="true"></i></span> Connected binary sets</div><div class="feature-mini"><span><i class="ui-icon check" aria-hidden="true"></i></span> Multipart file assembly</div><div class="feature-mini"><span><i class="ui-icon check" aria-hidden="true"></i></span> Queue complete sets together</div>';
}
function renderPreviewDetails(a,auto=false){
  if(!isAllPostsMode()){renderRelatedMediaPane(null,{incremental:true});return}
  markArticleSeen(a);els.previewBadge.className=`preview-badge ${a.media?'active':''}`;els.previewBadge.textContent=a.media?a.media.kind.toUpperCase():'ARTICLE';
  const canDownload=isSelectableMedia(a),canPreview=!!(a.media&&a.complete&&['image','video'].includes(a.media?.kind));const unresolved=canDownload&&!a.media,mediaName=a.media?.filename||(unresolved?'Filename not resolved yet — download remains available':'No directly downloadable binary detected');const cached=state.previewCache.get(previewKey(a));
  if(cached&&canPreview){showPreparedPreview(a,cached);return}
  els.previewContent.className='preview-content';
  if(auto&&a.media?.kind==='image'&&a.complete){els.previewBadge.textContent='LOADING';els.previewContent.innerHTML=`<div class="preview-loading"><div class="preview-spinner"></div><h3>Loading image…</h3><p>${escapeHtml(mediaName)}</p></div>`;preparePreview(a);return}
  const previewLabel=canPreview?(a.media?.kind==='video'?'Load video preview':'Load preview'):a.media?.kind==='file'?'No preview for this file type':unresolved?'Filename resolution required for preview':a.media&&!a.complete?'Multipart set is incomplete':'No media detected';
  els.previewContent.innerHTML=`<div class="preview-details"><h3>${escapeHtml(a.subject)}</h3><div class="preview-meta-grid"><div class="meta-card"><label>Detected</label><b>${escapeHtml(a.media?.kind||'Article')}</b></div><div class="meta-card"><label>Size</label><b>${formatBytes(a.bytes)}</b></div><div class="meta-card"><label>Segments</label><b>${a.segment_count}/${a.segment_total}</b></div><div class="meta-card"><label>Date</label><b>${escapeHtml(shortDate(a.date))}</b></div></div><div class="meta-card" style="margin-bottom:12px"><label>Binary file</label><b title="${escapeHtml(mediaName)}">${escapeHtml(mediaName)}</b></div><div class="preview-identity-grid"><div><label>Newsgroup</label><b>${escapeHtml(articleGroup(a))}</b></div><div><label>Poster</label><b>${escapeHtml(a.from||'—')}</b></div><div class="wide"><label>Message-ID</label><code>${escapeHtml(a.message_id||'—')}</code></div></div><button id="preparePreviewBtn" class="preview-action" ${canPreview?'':'disabled'}>${previewLabel}</button>${(!a.media||a.unknown_inspection)?`<button id="inspectUnknownBtn" class="preview-action">Identify article</button>`:''}${a.unknown_inspection?.status==='fragment'?`<button id="saveUnknownFragmentBtn" class="preview-download">Save decoded article (.part)</button>`:''}${a.unknown_inspection?`<div class="meta-card"><label>Binary inspection</label><b>${escapeHtml(a.unknown_inspection.signature?.label||a.unknown_inspection.yenc_filename||a.unknown_inspection.status)}</b><small>${escapeHtml(a.unknown_inspection.message||'')}</small></div>`:''}${canDownload?`<button id="downloadPreviewBtn" data-icon="download" class="preview-download">${unresolved?'Resolve & add to queue':'Add this file to queue'}</button>`:''}<p class="preview-note">${unresolved?'NewzDeck will try to recover the yEnc filename first. If the original name is unavailable, the complete binary will still download under a stable generated name and its file type will be identified after transfer.':'Images and videos can be previewed in-app. Other binary files can be selected and queued directly without downloading their bodies during search.'}</p></div>`;
  if(canPreview)$('preparePreviewBtn').onclick=()=>preparePreview(a);if(canDownload)$('downloadPreviewBtn').onclick=e=>downloadItems([a],e.currentTarget);if($('inspectUnknownBtn'))$('inspectUnknownBtn').onclick=e=>inspectUnknownArticle(a,e.currentTarget);if($('saveUnknownFragmentBtn'))$('saveUnknownFragmentBtn').onclick=e=>saveUnknownFragment(a,e.currentTarget)
}

async function preparePreview(a){
  els.previewBadge.textContent='LOADING';
  try{const data=await fetchPrepared(a);if(state.selectedArticleKey===articleKey(a))showPreparedPreview(a,data);updateThumbnailDom(state.articles.indexOf(a),data);}
  catch(e){const info=friendlyPreviewError(e);if(rememberUnsupportedMedia(a,info)){renderArticles({preserveScroll:true,reason:'thumbnail-hide'});toast('Post hidden from media views because no supported binary attachment was found.');return}toast(e.message,'error');if(state.selectedArticleKey===articleKey(a))renderPreviewFailure(a,e)}
}
function showPreparedPreview(a,data){
  els.previewBadge.textContent='PREVIEW';els.previewBadge.className='preview-badge active';els.previewContent.className='preview-content';
  const media=data.kind==='image'?`<img src="${data.url}" alt="${escapeHtml(data.filename)}">`:`<video src="${data.url}" controls autoplay preload="metadata"></video>`;
  const viewerButton=['image','video'].includes(data.kind)?'<button id="openViewerBtn" class="preview-download" data-icon="expand">Open media viewer</button>':'';
  els.previewContent.innerHTML=`<div class="media-stage">${media}</div><div class="media-filebar"><strong>${escapeHtml(data.filename)}</strong><span>${formatBytes(data.size)} • ${data.cached?'cached locally':'retrieved from Usenet'}</span>${viewerButton}<button id="downloadPreparedBtn" data-icon="download" class="preview-download">Add to queue</button></div>`;
  $('openViewerBtn')?.addEventListener('click',()=>openMediaViewer(a));$('downloadPreparedBtn').onclick=e=>downloadItems([a],e.currentTarget);
}
function renderPreviewFailure(a,error){
  const info=friendlyPreviewError(error);els.previewBadge.textContent='ERROR';els.previewContent.className='preview-content';els.previewContent.innerHTML=`<div class="preview-failure"><span>!</span><div class="preview-failure-code">${escapeHtml(info.label)}</div><h3>Could not preview this post</h3><p>${escapeHtml(info.message)}</p>${info.retryable?'<button id="retryPreviewBtn" class="preview-action">Retry preview</button>':''}</div>`;if(info.retryable)$('retryPreviewBtn').onclick=()=>preparePreview(a);
}

function browserSetCollectionId(){return `browser-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`}
function browserSetCollectionRole(a){
  const filename=String(a?.media?.filename||'').toLocaleLowerCase(),descriptor=binarySetDescriptor(a);if(descriptor?.family==='SIDECAR')return'auxiliary';
  if(filename.endsWith('.par2'))return /\.vol\d+[+_]\d+\.par2$/i.test(filename)?'recovery_par2':'par2';return'payload';
}
function browserSetCollectionAssignments(items){
  const assignments=new Map();if(!isAllPostsMode()||!state.groupBinarySets||!state.binarySetGroups.size)return assignments;const keys=new Set(items.map(articleKey));
  for(const group of state.binarySetGroups.values()){
    if(!group.health.queueReady||!group.members.every(x=>isSelectableMedia(x.a)&&keys.has(articleKey(x.a))))continue;
    const collectionId=browserSetCollectionId(),required=group.members.filter(x=>browserSetCollectionRole(x.a)!=='auxiliary').length;
    const meta={id:collectionId,name:group.displayTitle||group.base,expected:group.members.length,required};
    for(const {a} of group.members)assignments.set(articleKey(a),{...meta,role:browserSetCollectionRole(a)});
  }
  return assignments;
}
async function resolveNamesForDownload(items,providerId,current,originals,options){
  for(let offset=0;offset<items.length;offset+=12){
    const groups=new Map();
    for(const article of items.slice(offset,offset+12)){
      if(!groups.has(article.group))groups.set(article.group,[]);
      groups.get(article.group).push(article);
      if(current())state.nameResolutionAttempted.add(nameResolutionKey(article));
    }
    for(const [group,articles] of groups){
      try{
        const data=await api('/api/articles/resolve-names',{provider_id:providerId,group,download_fallback:true,items:articles.map(nameResolutionPayload)},options);
        if(current())recordNameResolutionFailures(data.results||[]);
        const results=new Map((data.results||[]).map(result=>[result.client_key,result]));
        for(const article of articles){
          const result=results.get(articleKey(article));
          if(!result?.resolved||!result.media?.filename){
            if(result?.raw_yenc_name)article.raw_yenc_name=result.raw_yenc_name;
            continue;
          }
          article.media=result.media;
          delete article.raw_yenc_name;
          if(current())applyNameResolutionResultToArticle(originals.get(articleKey(article)),result);
        }
      }catch(e){
        if(!current())continue;
        for(const article of articles){
          const key=nameResolutionKey(article);
          state.nameResolutionAttempted.delete(key);state.nameResolutionFailures.delete(key);
          state.nameResolutionDeferred.set(key,{message:String(e?.message||'Filename probe failed'),until:Date.now()+5000,code:'request_error'});
        }
        state.nameResolutionBackoffUntil=Math.max(state.nameResolutionBackoffUntil,Date.now()+5000);
      }
    }
  }
}
async function downloadItems(items,button=null){
  const selected=items.filter(isSelectableMedia);if(!selected.length){toast(isAllPostsMode()?'No complete downloadable binaries selected.':'No complete media items selected.','error');return}
  const old=button?.textContent;if(button){button.disabled=true;button.textContent='Preparing…'}
  const providerId=state.providerId,browseGroup=state.selectedGroup,generation=trackedGroupGeneration;
  const current=()=>providerId===state.providerId&&browseGroup===state.selectedGroup&&generation===trackedGroupGeneration;
  const originals=new Map(selected.map(article=>[articleKey(article),article]));
  const valid=selected.map(article=>({...article,group:articleGroup(article),segments:segmentPayload(article),
    media:article.media&&{...article.media},multipart:structuredClone(article.multipart)}));
  const unresolved=valid.filter(isUnresolvedDownloadCandidate);
  const options=browseRequestOptions({timeoutMs:12000,timeoutMessage:'Filename probe timed out; NewzDeck will download with a generated name and recover the type after transfer.'});
  const collectionAssignments=browserSetCollectionAssignments(valid.filter(a=>a.media)),collectionIds=new Set();
  downloadBulkQueueActive++;
  // Let the browser paint the initial queueing state before processing large sets.
  await new Promise(resolve=>setTimeout(resolve,0));
  try{
    if(unresolved.length){await resolveNamesForDownload(unresolved,providerId,current,originals,options);if(button)button.textContent='Adding…'}
    const byGroup=new Map();for(const a of valid){const g=a.group;if(!g)continue;if(!byGroup.has(g))byGroup.set(g,[]);byGroup.get(g).push(a)}
    let added=0,dupes=0,fallbackAdded=0;const warnings=[],submittedKeys=new Set(),failedKeys=new Set();
    let submittedBatches=0;
    for(const [group,groupItems] of byGroup){
      const payload=groupItems.map(a=>{const collection=collectionAssignments.get(articleKey(a)),role=collection?.role||'';if(collection)collectionIds.add(collection.id);return{client_key:articleKey(a),segments:a.segments,media:a.media||{},allow_unresolved:!a.media,subject:a.subject||'',from:a.from||'',message_id:a.message_id||'',article:a.article,multipart:a.multipart||null,raw_yenc_name:a.raw_yenc_name||'',...(collection?{source:'browser_set',collection_id:collection.id,collection_name:collection.name,collection_expected:collection.expected,collection_required_expected:collection.required,destination_subdir:collection.name,collection_role:role,is_auxiliary:role==='auxiliary',is_par2:role==='par2'||role==='recovery_par2',is_par2_volume:role==='recovery_par2'}:{source:'browser_loose',destination_root:true})}});
      // Keep actual package members together; submit loose files in small bounded
      // batches so selecting hundreds does not become one unresponsive HTTP request.
      const packageBatches=new Map(),loose=[];
      for(const entry of payload){if(entry.source==='browser_set'&&entry.collection_id){if(!packageBatches.has(entry.collection_id))packageBatches.set(entry.collection_id,[]);packageBatches.get(entry.collection_id).push(entry)}else loose.push(entry)}
      const batches=[...packageBatches.values()];for(let offset=0;offset<loose.length;offset+=12)batches.push(loose.slice(offset,offset+12));
      for(const batch of batches){
        if(button)button.textContent=`Adding… ${added.toLocaleString()} / ${valid.length.toLocaleString()}`;
        try{
          const data=await api('/api/downloads/add',{provider_id:providerId,group,items:batch});
          added+=data.added?.length||0;fallbackAdded+=(data.added||[]).filter(x=>x?.generated_name).length;dupes+=data.duplicates?.length||0;
          for(const row of data.added||[])if(row.client_key)submittedKeys.add(String(row.client_key));
          for(const row of data.failed||[])if(row.client_key)failedKeys.add(String(row.client_key));
          if(data.disk_warning)warnings.push(data.disk_warning);
          for(const warning of data.warnings||[])warnings.push(String(warning));
        }catch(e){
          for(const item of batch)if(item.client_key)failedKeys.add(String(item.client_key));
          warnings.push(`${batch.length} file${batch.length===1?'':'s'} not confirmed queued: ${e.message}. Check Downloads before retrying.`);
        }
        submittedBatches++;
        // A yielding boundary prevents large Image Set submissions from starving
        // tab interactions and rendering; do not change SAB job semantics.
        if(submittedBatches%3===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    if(added){const packageCount=collectionIds.size;toast(packageCount?`${added} file${added===1?'':'s'} added as ${packageCount} grouped package${packageCount===1?'':'s'}.`:`${added} file${added===1?'':'s'} added to the download queue${fallbackAdded?` • ${fallbackAdded} will use safe generated names if the original filename stays unavailable`:''}.`,'success')}
    if(dupes)toast(`${dupes} item${dupes===1?' was':'s were'} already queued.`);if(warnings[0])toast(warnings[0],'error');
    // Preserve failed/unknown submissions for a safe manual retry. Never clear
    // the whole selection after a partially accepted SAB queue request.
    for(const x of valid){const key=articleKey(x);if(current()&&submittedKeys.has(key)&&!failedKeys.has(key))state.selectedItems.delete(key)}
    if(failedKeys.size)toast(`${failedKeys.size} file${failedKeys.size===1?'':'s'} could not be queued; they remain selected.`, 'error');
    updateSelectionBar();renderArticles();await loadDownloads();
  }catch(e){toast(e.message,'error')}finally{downloadBulkQueueActive=Math.max(0,downloadBulkQueueActive-1);if(button){button.disabled=false;button.textContent=old}if(state.viewerOpen)updateViewerSelectionState()}
}


// This timer measures scheduling stalls without retaining browsing or download history.
(function startDownloadUiLagMonitor(){
  let last=Date.now();
  setInterval(()=>{
    const now=Date.now(),lag=Math.max(0,now-last-1000);
    last=now;downloadUiLagLastCheckAt=now;downloadUiLagLastMs=lag;
    if(lag>downloadUiLagPeakMs)downloadUiLagPeakMs=lag;
    if(lag>=250)downloadUiLagEpisodes++;
  },1000);
})();
function uiMotionReduced(){return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches}
function replayUiAnimation(el,cls='ui-fresh',ms=460){if(!el||uiMotionReduced())return;el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);window.setTimeout(()=>el.classList.remove(cls),ms)}
function animateMainView(view){const map={browse:els.browseView,downloads:els.downloadsView,diagnostics:els.diagnosticsView,automation:els.automationView,discover:els.discoverView};requestAnimationFrame(()=>replayUiAnimation(map[view],'view-enter',420))}
function animateDynamicSurface(el){requestAnimationFrame(()=>replayUiAnimation(el,'content-enter',360))}
function formatSpeed(n){return n>0?`${formatBytes(n)}/s`:'—'}
function formatEta(seconds){seconds=Number(seconds||0);if(!Number.isFinite(seconds)||seconds<=0)return '—';if(seconds<60)return `${Math.ceil(seconds)}s`;if(seconds<3600)return `${Math.ceil(seconds/60)}m`;const h=Math.floor(seconds/3600),m=Math.ceil((seconds%3600)/60);return `${h}h ${m}m`}
const compactGroupsLayout=matchMedia('(max-width:760px)');
function setCompactGroupsOpen(open,{focus=true}={}){
  const useDrawer=compactGroupsLayout.matches&&open;
  $('browseView').toggleAttribute('data-groups-open',useDrawer);
  $('openGroupsPane').setAttribute('aria-expanded',String(useDrawer));
  if(focus)(useDrawer?$('groupSearch'):$('openGroupsPane')).focus({preventScroll:true});
}
function automationNavTab(){return ['indexers','profiles'].includes(state.automationTab)?'setup':state.automationTab}
function updateAutomationNav(){document.querySelectorAll('.sidebar [data-auto-tab]').forEach(b=>b.classList.toggle('active',(state.activeView==='automation'&&b.dataset.autoTab===automationNavTab())||(state.activeView==='diagnostics'&&b.dataset.autoTab==='health')));document.querySelectorAll('.sidebar .nav-item').forEach(b=>{if(b.classList.contains('active'))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})}
function openHealth(tab=state.healthTab||'automation'){state.healthTab=tab;if(tab==='diagnostics')setMainView('diagnostics');else void activateAutomationTab('health')}
function setMainView(view){
  const viewChanged=state.activeView!==view;
  if(view!=='browse'&&$('browseView').hasAttribute('data-groups-open'))setCompactGroupsOpen(false,{focus:false});
  if(state.activeView==='browse'&&view!=='browse'){
    state.browseScrollTop=els.articlesList.scrollTop;state.lastRelatedCoverSnapshot=relatedCoverSchedulerSummaryText();
    browseResumePage=browseForegroundLoading?browseRequestedPage:0;stopBrowse();
  }
  if(view!=='browse'){clearTimeout(browseLiveTick);browseLiveTick=null;clearTimeout(browseLiveTimer);browseLiveTimer=null}
  state.activeView=view;els.browseView.classList.toggle('hidden',view!=='browse');els.downloadsView.classList.toggle('hidden',view!=='downloads');els.diagnosticsView.classList.toggle('hidden',view!=='diagnostics');els.automationView?.classList.toggle('hidden',view!=='automation');els.discoverView?.classList.toggle('hidden',view!=='discover');
  $('navBrowse').classList.toggle('active',view==='browse');$('navDownloads').classList.toggle('active',view==='downloads');$('navDiscover')?.classList.toggle('active',view==='discover');updateAutomationNav();
  if(viewChanged&&view==='automation'&&els.automationView)els.automationView.scrollTop=0;
  animateMainView(view);
  if(view==='downloads'){loadDownloads({livePatch:true});scheduleNextDownloadPoll(0)}else if(view==='diagnostics')loadDiagnostics();else if(view==='automation'){loadAutomation({quiet:true});renderAutomation()}else if(view==='discover'){initDiscoverControls();loadDiscover()}else if(view==='browse')requestAnimationFrame(()=>{
    if(state.activeView!=='browse')return;
    if(viewChanged&&browseLiveTickAllowed())updateBrowseLiveStatus();
    if(browseResumePage){const page=browseResumePage;browseResumePage=0;loadArticles({page});return}
    els.articlesList.scrollTop=state.browseScrollTop||0;
    if(state.selectedGroup&&!activeBrowseSession){resetAutomaticBrowse();rotateBrowsePreviewSession();}
    wireCatalogueControls();scheduleThumbnailDemandScan();scheduleRelatedSetCoverActivation();
  });
}
function formatUptime(seconds){seconds=Math.max(0,Number(seconds||0));const d=Math.floor(seconds/86400),h=Math.floor((seconds%86400)/3600),m=Math.floor((seconds%3600)/60);return d?`${d}d ${h}h`:h?`${h}h ${m}m`:`${m}m`}
function healthClass(status){return status==='connected'?'good':status==='error'?'bad':'standby'}
async function loadDiagnostics({userInitiated=false}={}){
  const done=userInitiated?beginButtonActivity($('refreshDiagnosticsBtn'),'Refreshing…'):()=>{};
  const started=Date.now();
  try{
    // Independent lightweight liveness check before the expensive aggregation.
    const ping=await api('/api/diagnostics/ping',null,{timeoutMs:1200});
    if(!ping?.ok)throw new Error('Backend heartbeat did not respond.');
    if(state.activeView==='diagnostics'&&$('diagUptime'))$('diagUptime').textContent=`${formatUptime(ping.uptime_seconds||0)} • heartbeat live; refreshing full diagnostics`;
    void loadDownloads({render:false,quiet:true}).then(d=>{if(d&&state.activeView==='diagnostics')renderDownloadMetrics(d)});
    state.diagnosticsSnapshot=await api('/api/diagnostics',null,{timeoutMs:4500,timeoutMessage:'Full Diagnostics is delayed by application load. Lightweight backend heartbeat is responding.'});
    renderDiagnostics();
  }catch(e){
    if(state.activeView==='diagnostics')toast(e.message,'error');
  }finally{
    downloadUiLagLastCheckAt=Math.max(downloadUiLagLastCheckAt,started);
    done();
  }
}
function diagnosticProblems(d){
  const problems=[],providers=d.providers||[],cloud=d.metadata_cloud||{},disk=d.storage?.disk||{},fault=d.downloads?.telemetry?.engine_fault;
  if(d.providers&&!providers.length)problems.push('No Usenet provider is set up.');
  for(const p of providers)if(p.status==='error')problems.push(`${p.name}: ${p.last_error||'could not connect'}`);
  if(fault)problems.push(`Download engine: ${fault}`);
  if(Number(disk.free||0)>0&&Number(disk.free)<2*1024**3)problems.push(`Only ${formatBytes(disk.free)} is free on the download drive.`);
  if(['offline','error','degraded','unavailable'].includes(String(cloud.status||'')))problems.push(`Movie and TV details service is ${cloud.status}.`);
  if(cloud.compatible===false)problems.push('NewzDeck needs an update to reach the movie and TV details service.');
  return problems;
}
function renderDiagnosticVerdict(d){
  const box=$('diagVerdict');if(!box)return;
  if(!state.diagnosticsSnapshot){box.className='diag-verdict';box.textContent='Checking…';return}
  const problems=diagnosticProblems(d);box.className=`diag-verdict ${problems.length?'bad':'good'}`;
  box.innerHTML=problems.length?`<strong>${problems.length} problem${problems.length===1?'':'s'} to fix</strong><ul>${problems.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul>`:'<strong>Everything is working</strong>';
}
function renderDiagnostics(){
  renderDiagnosticVerdict(state.diagnosticsSnapshot||{});
  const d=state.diagnosticsSnapshot||{},conn=d.connections||{},storage=d.storage||{},disk=storage.disk||{},cache=storage.thumbnail_cache||{};
  $('diagMemory').textContent=formatBytes(d.memory_bytes||0);$('diagDiskFree').textContent=formatBytes(disk.free||0);$('diagDiskPath').textContent=disk.path||'Download folder';
  const pipelineDepth=Math.max(1,...(Array.isArray(conn.pools)?conn.pools.map(x=>Number(x.pipeline_enabled===false?1:x.pipeline_depth||1)): [1]));$('diagConnections').textContent=Number(conn.active||0).toLocaleString();const connTarget=Number(conn.effective_capacity||conn.capacity||0);$('diagConnectionsDetail').textContent=`${Number(conn.open||0)} warm • ${connTarget} active target / ${Number(conn.capacity||0)} download slots${Number(conn.configured||0)?` • ${Number(conn.configured||0)} configured`:''} • pipeline ×${pipelineDepth}`;
  $('diagRetries').textContent=Number(conn.retries||0).toLocaleString();$('diagFailures').textContent=`${Number(conn.failed_segments||0).toLocaleString()} failed segments`;
  $('diagThumbCache').textContent=formatBytes(cache.bytes||0);$('diagThumbFiles').textContent=`${Number(cache.files||0).toLocaleString()} cached thumbnails`; $('diagUptime').textContent=formatUptime(d.uptime_seconds||0);
  const cloud=d.metadata_cloud||{},cloudStatus=String(cloud.status||'unknown').toUpperCase();if($('diagCloudStatus')){$('diagCloudStatus').textContent=cloudStatus;$('diagCloudStatus').className=`cloud-health ${cloud.status||'unknown'}`;const cloudBits=[];if(cloud.server_version)cloudBits.push(`Server v${cloud.server_version}`);if(cloud.tmdb_status&&cloud.tmdb_status!=='unknown')cloudBits.push(`TMDB ${String(cloud.tmdb_status).toUpperCase()}`);else if(cloud.tmdb_status_detail)cloudBits.push(String(cloud.tmdb_status_detail));if(cloud.circuit_open)cloudBits.push(`retry in ~${Number(cloud.circuit_retry_seconds||0)}s`);if(cloud.cached_fallbacks)cloudBits.push(`${Number(cloud.cached_fallbacks)} cached fallback${Number(cloud.cached_fallbacks)===1?'':'s'}`);$('diagCloudDetail').textContent=cloudBits.join(' • ')||(cloud.url||'api.newzdeck.com');$('diagCloudAuth').textContent=cloud.authenticated?'REGISTERED':'NOT REGISTERED';$('diagCloudAuth').className=`cloud-health ${cloud.authenticated?'online':'unknown'}`;$('diagCloudAuthDetail').textContent=cloud.compatible===false?`Client update required • minimum v${cloud.min_client_version||'?'}`:(cloud.authenticated?'Per-installation credential active':'Will register automatically when required');}
  const providers=d.providers||[];const good=providers.filter(p=>p.status==='connected').length,bad=providers.filter(p=>p.status==='error').length,activelyTransferring=providers.filter(p=>p.runtime_active).length;$('diagProviderSummary').textContent=providers.length?`${activelyTransferring} transferring • ${good-activelyTransferring} connected idle • ${bad} with errors • ${providers.length-good-bad} standby`:'No providers configured';
  $('providerHealthRows').innerHTML=providers.length?providers.map(p=>{const pool=p.pool||{},rate=p.success_rate==null?'—':`${Number(p.success_rate).toFixed(1)}%`,lat=p.last_latency_ms?`${Number(p.last_latency_ms).toFixed(0)} ms`:'—',statusLabel=p.runtime_active?'ACTIVE':String(p.status||'standby').toUpperCase();return `<div class="provider-health-row"><span><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.host)}:${Number(p.port)}</small><em class="provider-role-note">${escapeHtml((p.role||'primary')+' provider')}${p.runtime_source==='sabnzbd'?' • SAB runtime':''}</em></span><span><b class="health-pill ${healthClass(p.status)}">${escapeHtml(statusLabel)}</b></span><span>${lat}</span><span>${rate}</span><span>${Number(pool.active||0)}/${Number(pool.capacity||0)}<small>${Number(pool.open||0)} warm</small></span><span>${formatBytes(p.bytes||0)}</span><span>${Number(pool.retries||0).toLocaleString()}</span><span class="${p.last_error?'health-error':'health-clear'}" title="${escapeHtml(p.last_error||'')}">${escapeHtml(p.last_error||'None')}</span></div>`}).join(''):'<div class="diag-empty">Add an NNTP provider to see health information.</div>';
  const dl=d.downloads||{},counts=dl.counts||{},searches=d.searches||[],tel=dl.telemetry||{},stats=dl.statistics||{},thumbDecode=d.thumbnail_decode||{},thumbTransfer=d.thumbnail_transfer||{},thumbHelper=thumbDecode.helper||{},thumbCatalog=d.thumbnail_catalog||{},thumbToken=thumbCatalog.token_cache||{};$('diagEngineActivity').innerHTML=`<div><span>Download engine</span><strong>${Number(counts.downloading||0)} downloading • ${Number(counts.queued||0)} queued</strong></div><div><span>Transfer speed</span><strong>${formatSpeed(dl.speed_bps||0)}</strong></div><div><span>Statistics ledger</span><strong>${stats.statistics_source?`${formatBytes(stats.total_downloaded_bytes||0)} total • ${Number(stats.average_coverage_percent||0).toFixed(0)}% timed coverage • ${Number(stats.history_accounted_jobs||0).toLocaleString()} completions accounted`:'Legacy/session statistics'}</strong></div><div><span>Pipeline rates</span><strong>Net ${formatSpeed(tel.network_rate_bps||0)} • Decode ${Number(tel.decode_rate_bps||0)?formatSpeed(tel.decode_rate_bps):'—'} • Disk ${Number(tel.disk_rate_bps||0)?formatSpeed(tel.disk_rate_bps):'—'}</strong></div><div><span>Active-card continuity</span><strong>${Number(tel.active_card_continuity_bridges||0).toLocaleString()} SAB handoff bridge${Number(tel.active_card_continuity_bridges||0)===1?'':'s'}</strong></div><div><span>Snapshot consistency</span><strong>${Number(tel.snapshot_consistency_mismatches||0).toLocaleString()} correction${Number(tel.snapshot_consistency_mismatches||0)===1?'':'s'} • raw remaining ${formatBytes(tel.engine_remaining_bytes_raw||0)} / visible ${formatBytes(tel.visible_remaining_bytes||0)}</strong></div><div><span>Downloads snapshot latency</span><strong>p50 ${Number(tel.snapshot_p50_ms||0).toFixed(0)} ms • p95 ${Number(tel.snapshot_p95_ms||0).toFixed(0)} ms • p99 ${Number(tel.snapshot_p99_ms||0).toFixed(0)} ms • ${Number(tel.snapshot_sample_count||0)} samples</strong></div><div><span>Downloads API view</span><strong>${escapeHtml(String(tel.downloads_api_scope||'all'))} • prepare ${Number(tel.downloads_api_prepare_ms||0).toFixed(0)} ms • provider cache ${Number((dl.connections||{}).provider_health_cache_age_seconds||0).toFixed(1)}s old</strong></div><div><span>SAB Queue/History transport</span><strong>${Number(tel.sab_read_resets||0).toLocaleString()} reset${Number(tel.sab_read_resets||0)===1?'':'s'} absorbed • ${Number(tel.sab_read_stale_uses||0).toLocaleString()} short cached read${Number(tel.sab_read_stale_uses||0)===1?'':'s'} • ${Number(tel.sab_stale_snapshot_suppressed||0).toLocaleString()} stale snapshot${Number(tel.sab_stale_snapshot_suppressed||0)===1?'':'s'} suppressed</strong></div><div><span>SAB control-plane recovery</span><strong>${Number(tel.engine_transient_probe_misses||0).toLocaleString()} transient probe miss${Number(tel.engine_transient_probe_misses||0)===1?'':'es'} • ${Number(tel.engine_recovery_deferred||0).toLocaleString()} disruptive recoveries deferred • ${Number(tel.engine_launch_recoveries||0).toLocaleString()} real launch recoveries</strong></div><div><span>Authoritative SAB identity</span><strong>${Number(tel.identity_cross_adoptions_blocked||0).toLocaleString()} cross-generation adoption${Number(tel.identity_cross_adoptions_blocked||0)===1?'':'s'} blocked • ${Number(tel.identity_authoritative_key_repairs||0).toLocaleString()} current-key repair${Number(tel.identity_authoritative_key_repairs||0)===1?'':'s'}</strong></div><div><span>Historical SAB quarantine</span><strong>${Number(tel.stale_engine_ports_seen||0).toLocaleString()} stale engine observation${Number(tel.stale_engine_ports_seen||0)===1?'':'s'} • ${Number(tel.stale_engine_live_slots_paused||0).toLocaleString()} hidden slot${Number(tel.stale_engine_live_slots_paused||0)===1?'':'s'} paused • ${Number(tel.stale_engines_shutdown||0).toLocaleString()} empty engine${Number(tel.stale_engines_shutdown||0)===1?'':'s'} shut down</strong></div><div><span>Stale duplicate queue cleanup</span><strong>${Number(tel.stale_duplicate_queue_cleanups||0).toLocaleString()} proven duplicate${Number(tel.stale_duplicate_queue_cleanups||0)===1?'':'s'} removed</strong></div><div><span>Completion monitor</span><strong>${Number(tel.completion_control_failures||0).toLocaleString()} control failure${Number(tel.completion_control_failures||0)===1?'':'s'} • ${Number(tel.completion_backoff_seconds||0).toFixed(0)}s backoff</strong></div><div><span>Engine fault</span><strong>${tel.engine_fault?escapeHtml(String(tel.engine_fault)):'None'}</strong></div><div><span>SAB config stability</span><strong>${Number(tel.config_sync_attempts||0).toLocaleString()} sync${Number(tel.config_sync_attempts||0)===1?'':'s'} • ${Number(tel.config_sync_failures||0).toLocaleString()} incomplete • ${Number(tel.config_retry_storms_suppressed||0).toLocaleString()} retry storm${Number(tel.config_retry_storms_suppressed||0)===1?'':'s'} suppressed</strong></div><div><span>One-package state corrections</span><strong>${Number(tel.multiple_active_slot_corrections||0).toLocaleString()} multi-Active correction${Number(tel.multiple_active_slot_corrections||0)===1?'':'s'} • ${Number(tel.progress_regression_corrections||0).toLocaleString()} progress regression${Number(tel.progress_regression_corrections||0)===1?'':'s'} corrected</strong></div><div><span>Engine pause recovery</span><strong>${tel.engine_pause_mismatch?'RECOVERING':tel.engine_idle_paused?'Idle (SAB paused, no work)':`${Number(tel.engine_pause_reassert_count||0).toLocaleString()} resume reassertion${Number(tel.engine_pause_reassert_count||0)===1?'':'s'}`}</strong></div><div><span>Import ownership recovery</span><strong>${Number(tel.import_dead_owner_reclaims||0).toLocaleString()} dead-runtime reclaim${Number(tel.import_dead_owner_reclaims||0)===1?'':'s'}</strong></div><div><span>Hidden-transfer cleanup</span><strong>${Number(tel.removed_orphan_cleanup_count||0).toLocaleString()} verified cleanup${Number(tel.removed_orphan_cleanup_count||0)===1?'':'s'}</strong></div><div><span>Thumbnail BODY</span><strong>${Number(thumbTransfer.runs||0)?`avg ${Math.round(Number(thumbTransfer.average_ms||0))} ms • ${Number(thumbTransfer.parallel_runs||0)} parallel • max ${Number(thumbTransfer.max_lanes||1)} lanes`:'No samples yet'}</strong></div><div><span>Thumbnail decode</span><strong>${Number(thumbDecode.runs||0)?`avg ${Math.round(Number(thumbDecode.average_decode_ms||0))} ms • wait ${Math.round(Number(thumbDecode.average_wait_ms||0))} ms • WIC ${Number(thumbDecode.wic_runs||0)} / fallback ${Number(thumbDecode.fallback_runs||0)}`:`${Number(thumbDecode.workers||0)} workers • no samples yet`}</strong></div><div><span>Native thumbnail workers</span><strong>${Number(thumbHelper.jobs||0)?`${Number(thumbHelper.jobs||0)} jobs • ${Number(thumbHelper.process_launches_avoided||0)} launches avoided • ${Number(thumbHelper.reuse_rate_percent||0)}% reuse • ${Number(thumbHelper.blank_rejections||0)} native blank rejects`:`${Number(thumbHelper.workers||0)} persistent workers ready`}</strong></div><div><span>Thumbnail RAM index</span><strong>${Number(thumbCatalog.entries||0).toLocaleString()} entries • ${Number(thumbCatalog.hits||0).toLocaleString()} hits • ${Number(thumbCatalog.filesystem_fallbacks||0).toLocaleString()} FS fallbacks • token ${Number(thumbToken.hits||0).toLocaleString()} hits</strong></div><div><span>Next-page warming</span><strong>${Number(state.speculativeThumbStats.completed||0)} warmed • ${Number(state.speculativeThumbStats.cancelled||0)} yielded</strong></div><div><span>Thumbnail DOM registry</span><strong>${Number(state.thumbHolderRegistry.size||0).toLocaleString()} live • ${Number(state.thumbHolderRegistryStats.hits||0).toLocaleString()} direct hits • ${Number(state.thumbHolderRegistryStats.fallbacks||0).toLocaleString()} fallbacks</strong></div><div><span>Recovery health</span><strong>${Number(tel.soft_misses||0)} soft misses • ${Number(tel.native_parts||0).toLocaleString()} native blocks</strong></div><div><span>Header searches</span><strong>${searches.length} entire-group search${searches.length===1?'':'es'} active</strong></div><div><span>Browser timings</span><strong>${escapeHtml(perfSummaryText())}</strong></div><div><span>Related Media cover scheduler</span><strong>${escapeHtml(relatedCoverSchedulerSummaryText())}</strong></div><div><span>Preview cache</span><strong>${formatBytes(storage.preview_cache_bytes||0)}</strong></div><div><span>Download scratch</span><strong>${formatBytes(storage.download_temp_bytes||0)}</strong></div><div><span>Persistent data</span><strong>${formatBytes(storage.data_bytes||0)}</strong></div><div><span>NZB automation</span><strong>${d.automation?.watch_enabled?`Watch on • ${Number(d.automation.watch_imported||0)} imported${Number(d.automation.watch_failed||0)?` • ${Number(d.automation.watch_failed)} failed`:''}`:'Watch folder off'}${d.automation?.bandwidth?.active?` • cap ${Number(d.automation.bandwidth.limit_mb_s||0)} MB/s`:''}</strong></div>`;
  const events=d.events||[];$('diagEvents').innerHTML=events.length?events.slice(0,30).map(e=>`<div class="diag-event ${escapeHtml(e.level||'info')}"><span>${new Date(Number(e.ts||0)*1000).toLocaleTimeString()}</span><div><strong>${escapeHtml((e.area||'app').toUpperCase())}</strong><p>${escapeHtml(e.message||'')}</p></div></div>`).join(''):'<div class="diag-empty">No recent reliability events. That is a good sign.</div>';
}
async function probeProviders(){const b=$('probeProvidersBtn'),old=b.textContent;b.disabled=true;b.textContent='Testing…';try{const r=await api('/api/diagnostics/probe',{});state.diagnosticsSnapshot=r.diagnostics;renderDiagnostics();const failed=(r.results||[]).filter(x=>!x.ok).length;toast(failed?`${failed} provider test${failed===1?'':'s'} failed.`:'Provider health tests passed.',failed?'error':'success')}catch(e){toast(e.message,'error')}finally{b.disabled=false;b.textContent=old}}
async function copyDiagnostics(){try{const d=await api('/api/diagnostics/report');const report=`${d.report}\nBrowser timings: ${perfSummaryText()}\nUI event-loop lag: last=${downloadUiLagLastMs}ms peak=${downloadUiLagPeakMs}ms episodes >=250ms=${downloadUiLagEpisodes}\nDownloads refresh: last full age=${downloadLastFullAppliedAt?Date.now()-downloadLastFullAppliedAt:'never'}ms last fresh pulse age=${downloadLastFreshPulseAt?Date.now()-downloadLastFreshPulseAt:'never'}ms pulse failures=${downloadPulseFailures} bulk submission active=${downloadBulkQueueActive}\nRelated Media covers: ${relatedCoverSchedulerSummaryText()}\nRelated Media before leaving Newsgroups: ${state.lastRelatedCoverSnapshot||'No browse-leave snapshot captured yet.'}`;if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(report);toast('Diagnostic report copied.','success')}else await copyText(report)}catch(e){toast(e.message,'error')}}
function downloadVisible(job){
  const term=String(state.downloadSearchTerm||'').trim().toLowerCase();if(term){const hay=[job.filename,job.collection_name,job.provider_name,job.origin_provider_name,job.group,job.status,job.post_status,job.category].join(' ').toLowerCase();if(!hay.includes(term))return false;}
  const f=state.downloadFilter,s=job.status,post=String(job.post_status||'');
  if(f==='active')return ['downloading','retry_wait','cancelling'].includes(s);
  if(f==='queued')return s==='queued';
  if(f==='post'){
    // A terminal SAB transfer failure is a Failed download, not post-processing.
    // Keep completed/import-side failures in Post-processing so Retry Import remains
    // available, but route bad/expired posts only to the Failed tab.
    if(['failed','cancelled'].includes(s))return false;
    return ['queued','waiting','verifying','repairing','extracting','importing','needs_password','needs_tool','needs_attention','blocked','failed','cancelled'].includes(post);
  }
  if(f==='completed')return s==='completed'&&['','completed','not_needed','disabled'].includes(post);
  if(f==='failed')return ['failed','cancelled'].includes(s)||['failed','needs_attention','needs_tool','blocked','cancelled'].includes(post);
  return true;
}
function failedDownloadIds(jobs=state.downloadSnapshot?.jobs||[]){
  const view=state.downloadSnapshot?.view||{};
  if(String(view.scope||'')==='failed'&&Array.isArray(view.matching_ids))return [...new Set(view.matching_ids.map(String).filter(Boolean))];
  return [...new Set((jobs||[]).filter(job=>{const s=String(job?.status||''),post=String(job?.post_status||'');return ['failed','cancelled'].includes(s)||['failed','needs_attention','needs_tool','blocked','cancelled'].includes(post)}).map(job=>String(job?.id||'')).filter(Boolean))];
}
function completedHistoryCount(downloads=state.downloadSnapshot||{}){
  const view=downloads.view||{};
  if(view.scope==='completed')return Math.max(0,Number(view.total||0));
  return Math.max(0,Number(downloads.counts?.completed||0));
}
function updateRemoveAllCompletedButton(downloads=state.downloadSnapshot||{}){
  const btn=$('removeAllCompletedBtn');if(!btn)return;
  const count=completedHistoryCount(downloads),show=state.downloadFilter==='completed'&&count>0;
  btn.classList.toggle('hidden',!show);
  btn.disabled=!show||state.removingAllCompleted;
  btn.textContent=state.removingAllCompleted?'Removing completed history…':show?`Remove all completed (${count.toLocaleString()})`:'Remove all completed';
}
async function removeAllCompletedDownloads(){
  if(state.removingAllCompleted||state.downloadFilter!=='completed')return;
  const count=completedHistoryCount();if(!count){updateRemoveAllCompletedButton();return}
  if(!await confirmAction({title:`Remove all ${count.toLocaleString()} completed download${count===1?'':'s'} from history?`,message:'This clears all Completed history pages, not just the visible page.\nDownloaded files and imported media will NOT be deleted. Active, queued, post-processing and failed downloads will be kept.',confirmLabel:'Clear history',cancelLabel:'Keep history',danger:true}))return;
  state.removingAllCompleted=true;updateRemoveAllCompletedButton();
  try{
    // A named action is crucial: general 'remove' may delete SAB staging files.
    const outcome=await api('/api/downloads/control',{action:'clear_completed',id:'',value:null,ids:null},{timeoutMs:90000,timeoutMessage:'Clearing Completed history timed out. Refresh Downloads to verify the result before trying again.'});
    if(state.downloadFilter==='completed'){state.downloadHistoryLimit=50;state.downloadHistoryOffset=0;state.downloadHistoryLoaded=[]}
    const fresh=await loadDownloads({render:true,quiet:false});
    if(!fresh)throw new Error('Completed history was cleared, but the refreshed download state could not be retrieved. Refresh Downloads to verify the result.');
    const cleared=Number(outcome?.cleared_completed_count??count),retained=Math.max(0,Number(outcome?.retained_completed_count||0));
    toast(`Cleared ${cleared.toLocaleString()} completed history entr${cleared===1?'y':'ies'}. Downloaded files were preserved.${retained?` ${retained.toLocaleString()} unfinished entr${retained===1?'y remains':'ies remain'} protected.`:''}`,retained?'warning':'success');
  }catch(e){toast(e.message,'error');if(state.downloadFilter==='completed'){state.downloadHistoryOffset=0;state.downloadHistoryLoaded=[]}await loadDownloads({render:true,quiet:true})}
  finally{state.removingAllCompleted=false;updateRemoveAllCompletedButton()}
}
function updateRemoveAllFailedButton(jobs=state.downloadSnapshot?.jobs||[]){
  const btn=$('removeAllFailedBtn');if(!btn)return;const ids=failedDownloadIds(jobs),show=state.downloadFilter==='failed'&&ids.length>0;btn.classList.toggle('hidden',!show);btn.disabled=!show;btn.textContent=show?`Remove all failed (${ids.length.toLocaleString()})`:'Remove all failed';
}
async function removeAllFailedDownloads(){
  const btn=$('removeAllFailedBtn'),ids=failedDownloadIds();if(!ids.length){updateRemoveAllFailedButton();return}
  const noun=ids.length===1?'failed download':'failed downloads';
  if(!await confirmAction({title:`Remove all ${ids.length.toLocaleString()} ${noun}?`,message:'This removes their download entries and any leftover temporary files. Files already in your library are left alone.',confirmLabel:'Remove all',cancelLabel:'Keep them',danger:true}))return;
  const old=btn?.textContent||'Remove all failed';if(btn){btn.disabled=true;btn.textContent=`Removing ${ids.length.toLocaleString()}…`}
  try{
    state.downloadSnapshot=await api('/api/downloads/control',{action:'remove',id:'',value:null,ids});
    recalculatePreviewConcurrency();for(const id of ids)state.selectedDownloads.delete(String(id));rebuildDownloadIndexes();renderDownloads();updateDownloadBadgesInPlace();if(state.viewerOpen)updateViewerSelectionState();toast(`Removed ${ids.length.toLocaleString()} ${noun}.`,'success');
  }catch(e){
    toast(e.message,'error');await loadDownloads({quiet:true});
  }finally{if(btn?.isConnected){btn.disabled=false;btn.textContent=old;updateRemoveAllFailedButton()}}
}
function updateDownloadNavSummary(downloads=state.downloadSnapshot||{}){
  const c=downloads.counts||{},retryWaiting=Number(c.retry_wait||0),activeNow=Number(c.downloading||0)+Number(c.cancelling||0)+retryWaiting,queueActivity=activeNow+Number(c.queued||0);
  if(els.downloadNavBadge){els.downloadNavBadge.textContent=queueActivity;els.downloadNavBadge.classList.toggle('hidden',queueActivity===0)}
}
async function loadDownloads({render=true,livePatch=false,quiet=false}={}){
  const requestId=++downloadSnapshotRequestId,filter=state.downloadFilter;
  try{
    const terminalView=['completed','failed'].includes(filter);
    const scope=terminalView?filter:'live';
    const limit=terminalView?Math.max(1,Math.min(500,Number(state.downloadHistoryLimit||50))):200;
    const offset=terminalView?Math.max(0,Number(state.downloadHistoryOffset||0)):0;
    const downloads=await api(`/api/downloads?scope=${encodeURIComponent(scope)}&limit=${limit}&offset=${offset}`,null,{timeoutMs:3500,timeoutMessage:'Downloads status took too long to respond. NewzDeck will retry automatically.'});
    // Reject both an older browser request and an older backend snapshot. The
    // latter matters when Windows resumes from sleep and queued HTTP responses can
    // complete in an unexpected order.
    const snapshotSeq=Number(downloads?.snapshot_seq||0);
    if(requestId!==downloadSnapshotRequestId||filter!==state.downloadFilter||(snapshotSeq&&snapshotSeq<downloadSnapshotAppliedSeq))return downloads;
    if(snapshotSeq)downloadSnapshotAppliedSeq=snapshotSeq;
    if(terminalView){
      const incoming=Array.isArray(downloads.jobs)?downloads.jobs:[];
      if(offset===0)state.downloadHistoryLoaded=incoming;
      else{
        const byId=new Map(state.downloadHistoryLoaded.map(row=>[String(row.id),row]));
        for(const row of incoming)byId.set(String(row.id),row);
        state.downloadHistoryLoaded=[...byId.values()];
      }
      downloads.jobs=[...state.downloadHistoryLoaded];
    }
    downloadLastFullAppliedAt=Date.now();
    state.downloadSnapshot=downloads;recalculatePreviewConcurrency();updateDownloadNavSummary(downloads);
    const changed=rebuildDownloadIndexes();
    const settingsOpen=els.settingsModal&&!els.settingsModal.classList.contains('hidden');
    if(render&&state.activeView==='downloads'&&!settingsOpen)renderDownloads({livePatch});
    if(downloads.snapshot_stale&&state.activeView==='downloads'&&$('downloadQueueState')){
      const age=Number(downloads.snapshot_stale_age_seconds||0);
      $('downloadQueueState').textContent=`Status refreshing • last confirmed snapshot ${Math.max(0,Math.round(age))}s old`;
    }
    if(changed){if(state.activeView==='browse'&&state.viewMode==='list'&&state.selectedGroup)renderArticles();else updateDownloadBadgesInPlace();if(state.viewerOpen)updateViewerSelectionState();}
    return downloads;
  }catch(e){
    if(requestId!==downloadSnapshotRequestId||filter!==state.downloadFilter)return;
    if(!quiet&&!state.serviceTransition&&state.activeView==='downloads')toast(e.message,'error');
    if(state.activeView==='downloads'&&!state.serviceTransition&&downloadLastFullAppliedAt&&Date.now()-downloadLastFullAppliedAt>5000&&$('downloadQueueState')){
      $('downloadQueueState').textContent=`Status delayed • ${Math.round((Date.now()-downloadLastFullAppliedAt)/1000)}s since last full update`;
    }
  }
}
function downloadCompletedSortValue(item){
  const completed=Number(item?.completed_ts||0);
  if(Number.isFinite(completed)&&completed>0)return completed;
  const started=Number(item?.started_ts||0), created=Number(item?.created_ts||0);
  return Math.max(Number.isFinite(started)?started:0,Number.isFinite(created)?created:0);
}
function sortDownloadsForCurrentView(items){
  const out=[...(items||[])];
  if(state.downloadFilter==='completed'){
    out.sort((a,b)=>{
      const aCompleted=Number(a?.completed_ts||0), bCompleted=Number(b?.completed_ts||0);
      if(aCompleted!==bCompleted && (aCompleted>0||bCompleted>0))return bCompleted-aCompleted;
      const aRank=Number(a?.history_rank??1e9), bRank=Number(b?.history_rank??1e9);
      if(aRank!==bRank && (aRank<1e9||bRank<1e9))return aRank-bRank;
      const byFallback=downloadCompletedSortValue(b)-downloadCompletedSortValue(a);
      if(byFallback)return byFallback;
      return String(b?.id||'').localeCompare(String(a?.id||''));
    });
  }
  return out;
}
function visibleDownloadJobs(){return sortDownloadsForCurrentView((state.downloadSnapshot?.jobs||[]).filter(downloadVisible))}
function updateDownloadSelectionBar(){
  const count=state.selectedDownloads.size;els.downloadSelectionBar.classList.toggle('hidden',count===0);els.downloadSelectionCount.textContent=`${count.toLocaleString()} selected`;
}
function handleDownloadRowSelection(id,e){
  if(e.target.closest('button,select,a,input'))return;const jobs=visibleDownloadJobs(),add=!!(e.ctrlKey||e.metaKey),range=!!e.shiftKey;
  if(range&&state.downloadSelectionAnchor){const a=jobs.findIndex(j=>String(j.id)===state.downloadSelectionAnchor),b=jobs.findIndex(j=>String(j.id)===id);if(!add)state.selectedDownloads.clear();if(a>=0&&b>=0){for(let i=Math.min(a,b);i<=Math.max(a,b);i++)state.selectedDownloads.add(String(jobs[i].id));}else state.selectedDownloads.add(id)}
  else if(add){if(state.selectedDownloads.has(id))state.selectedDownloads.delete(id);else state.selectedDownloads.add(id);state.downloadSelectionAnchor=id}
  else{state.selectedDownloads.clear();state.selectedDownloads.add(id);state.downloadSelectionAnchor=id}
  renderDownloads();
}
function downloadRetryCountdown(job){const ts=Number(job.retry_at_ts||0);if(!ts)return 0;return Math.max(0,Math.ceil(ts-Date.now()/1000))}
function downloadDiagnosticsText(job){
  const errors=Array.isArray(job.segment_errors)?job.segment_errors:[];
  const lines=[
    `NewzDeck download diagnostics`,
    `File: ${job.filename||''}`,
    `Status: ${job.status||''}`,
    `Status detail: ${job.status_detail||''}`,
    `Newsgroup: ${job.group||''}`,
    `Primary provider: ${job.provider_name||''}`,
    `Origin provider: ${job.origin_provider_name||''}`,
    `Blocks: ${Number(job.successful_parts||0)} good / ${Number(job.total_parts||0)} total; ${Number(job.failed_parts||0)} failed`,
    `Downloaded: ${formatBytes(job.downloaded_bytes||0)} / ${formatBytes(job.expected_bytes||0)}`,
    `Current speed: ${formatSpeed(job.speed_bps||0)}; peak: ${formatSpeed(job.peak_speed_bps||0)}; connections: ${Number(job.connections_used||0)}`,
    `Pipeline: ${job.pipeline||'standard'}; native decoded parts: ${Number(job.native_parts||0)}`,
    `Retries: ${Number(job.retry_count||0)}; recovered blocks: ${Number(job.recovered_parts||0)}; reused blocks: ${Number(job.resumed_parts||0)}`,
    `SAB PAR2 outcome: ${job.repair_outcome||'not_observed'}; verification observed: ${job.verification_observed===true?'yes':'no'}; repair attempted: ${job.repair_attempted===true?'yes':'no'}; extra PAR2 fetched: ${job.par2_fetch_observed===true?'yes':'no'}`,
    `SAB repair summary: ${job.repair_summary||'—'}`,
    `SAB failure class: ${job.failure_class||'—'}; post-processing time: ${Number(job.postproc_seconds||0)}s; recovery block counts: ${job.recovery_blocks_reported===true?'reported':'not reported by SAB'}`,
    `Failure: ${job.error_label||''} ${job.error||''}`,
    `Suggested action: ${job.error_suggestion||''}`,
    `Filename recovery: ${job.filename_recovery_source||'—'}${job.filename_recovery_exact?' (exact)':''}`,
    `Filename recovery hint: ${job.filename_recovery_hint||'—'}${job.filename_recovery_hint_source?` via ${job.filename_recovery_hint_source}`:''}`,
  ];
  if(Array.isArray(job.sab_stage_log)&&job.sab_stage_log.length){
    lines.push('',`SAB repair/post-processing history:`);
    for(const line of job.sab_stage_log)lines.push(`- ${line}`);
  }
  if(errors.length){
    lines.push('',`Failed blocks (${errors.length} shown):`);
    for(const f of errors){
      lines.push(`- Part ${f.part||Number(f.index||0)+1}: ${f.label||f.code||'failed'} — ${f.error||''}`);
      for(const a of (f.attempts||[]))lines.push(`    ${a.provider||'Provider'} attempt ${a.attempt||'?'}: ${a.label||a.code||''} — ${a.error||''}`);
    }
  }
  return lines.join('\n');
}
async function toggleDownloadDetails(id){const filter=state.downloadFilter,key=String(id);if(state.expandedDownloads.has(key)){state.expandedDownloads.delete(key);renderDownloads();return}let job=(state.downloadSnapshot?.jobs||[]).find(j=>String(j.id)===key);if(job&&job.details_loaded===false){try{const d=await api(`/api/downloads?scope=detail&id=${encodeURIComponent(key)}`,null,{timeoutMs:3500});if(filter!==state.downloadFilter)return;const detail=(d.jobs||[])[0];if(detail){state.downloadSnapshot.jobs=(state.downloadSnapshot.jobs||[]).map(x=>String(x.id)===key?detail:x);if(['completed','failed'].includes(filter))state.downloadHistoryLoaded=state.downloadHistoryLoaded.map(x=>String(x.id)===key?detail:x)}}catch(e){toast(e.message,'error');return}}state.expandedDownloads.add(key);renderDownloads()}
function copyDownloadJobDiagnostics(id){const job=(state.downloadSnapshot?.jobs||[]).find(j=>String(j.id)===String(id));if(job)copyText(downloadDiagnosticsText(job))}
function packageStatusLabel(pkg){
  const s=String(pkg.status||'queued'),p=String(pkg.post_status||'');
  if(String(pkg.direct_unpack_status||'')==='active'&&s==='downloading')return 'DOWNLOADING + UNPACKING';
  // Transfer failure is terminal download state even though SAB labels its history
  // post-processing field Failed. Do not mislabel a bad post as POST FAILED.
  if(s==='failed')return 'FAILED';if(s==='cancelled')return 'CANCELLED';
  if(p==='repairing')return 'REPAIRING';if(p==='verifying')return 'VERIFYING';if(p==='extracting')return 'EXTRACTING';if(p==='importing')return pkg.import_stalled?'IMPORT STALLED':'IMPORTING';
  if(p==='needs_password')return 'PASSWORD NEEDED';if(p==='failed')return String(pkg.import_status||'')==='failed'?'IMPORT FAILED':'POST FAILED';
  const labels={post_processing:'POST-PROCESSING',repair_needed:'REPAIR NEEDED',retry_wait:'RETRY WAIT',downloading:'DOWNLOADING',queued:'QUEUED',failed:'FAILED',cancelled:'CANCELLED',completed:'COMPLETED'};
  return labels[s]||String(s).replaceAll('_',' ').toUpperCase();
}
function postPipelineHtml(pkg){
  const p=String(pkg.post_status||''),status=String(pkg.status||'');
  const stages=[['download','Download'],['verify','Verify'],['repair','Repair'],['extract','Unpack'],['import','Import'],['done','Done']];
  if(String(pkg.direct_unpack_status||'')==='active'){return `<div class="package-pipeline">${stages.map(([key,label])=>`<span class="${['download','extract'].includes(key)?'active':''}"><i></i>${label}</span>`).join('')}</div>`;}
  let rank=0;
  if(status==='completed'||status==='repair_needed'||p)rank=1;
  if(['verifying','repairing','extracting','importing','completed','not_needed','needs_tool','failed','needs_password'].includes(p))rank=2;
  if(['repairing','extracting','importing','completed'].includes(p))rank=3;
  if(['extracting','importing','completed'].includes(p))rank=4;
  if(['importing','completed'].includes(p))rank=5;
  if(['completed','not_needed','disabled'].includes(p)||status==='completed'&&!p)rank=6;
  const active=p==='repairing'?'repair':p==='extracting'?'extract':p==='importing'?'import':p==='verifying'?'verify':status==='downloading'?'download':'';
  return `<div class="package-pipeline">${stages.map(([key,label],i)=>`<span class="${i<rank?'done':''} ${key===active?'active':''}"><i></i>${label}</span>`).join('')}</div>`;
}
function packageHealthHtml(pkg){
  const h=pkg.health||{},state=String(h.state||'healthy'),repair=String(pkg.repair_outcome||h.repair_outcome||'');
  if(repair==='repaired')return `<span class="package-health healthy">PAR2 REPAIRED</span>`;
  if(repair==='unrecoverable')return `<span class="package-health incomplete">PAR2 UNRECOVERABLE</span>`;
  if(state==='healthy')return `<span class="package-health healthy">HEALTHY</span>`;
  const needed=Number(h.estimated_blocks_needed||0),available=Number(h.recovery_blocks_available||0);
  const detail=needed?`${needed} needed • ${available} available`:h.missing_articles?`${Number(h.missing_articles)} unavailable article blocks`:'';
  return `<span class="package-health ${escapeHtml(state)}">${escapeHtml(h.label||'Needs attention')}${detail?` • ${escapeHtml(detail)}`:''}</span>`;
}
function postProgressPresentation(item,keyPrefix='job'){
  const status=String(item?.post_status||''),active=['queued','verifying','repairing','extracting','importing'].includes(status);
  let progress=Math.max(0,Math.min(100,Number(item?.post_progress||0))),known=item?.post_progress_known===true;
  const id=String(item?.id||item?.identity||'');
  if(!id||!active)return {status,progress,known,indeterminate:active&&!known};
  const key=`${keyPrefix}:${id}`,now=Date.now(),prior=state.postProgressMemory.get(key);
  if(known){state.postProgressMemory.set(key,{status,progress,known:true,ts:now});}
  else if(prior&&prior.status===status&&prior.known===true&&now-Number(prior.ts||0)<=2500){progress=Number(prior.progress||0);known=true;}
  else if(!prior||prior.status!==status){state.postProgressMemory.set(key,{status,progress:0,known:false,ts:now});}
  return {status,progress,known,indeterminate:active&&!known};
}
function downloadPackage(pkg,allJobs){
  const ids=new Set((pkg.job_ids||[]).map(String)),children=allJobs.filter(j=>ids.has(String(j.id))),visibleChildren=children.filter(downloadVisible);
  const expanded=state.expandedCollections.has(String(pkg.id));
  const expected=Number(pkg.expected_bytes||0),done=Number(pkg.downloaded_bytes||0),pct=expected?Math.max(0,Math.min(100,Math.round(done/expected*100))):0;
  const postView=postProgressPresentation(pkg,'package'),postStatus=postView.status,postProgress=postView.progress,postActive=['queued','verifying','repairing','extracting','importing'].includes(postStatus),postKnown=postView.known,postIndeterminate=postView.indeterminate;
  const packageProgressPct=String(pkg.status||'')==='completed'&&postActive?(postKnown?postProgress:35):pct;
  const packageProgressClass=String(pkg.status||'')==='completed'&&postActive?`post-active${postIndeterminate?' indeterminate':''}`:'';
  const packageProgressText=String(pkg.status||'')==='completed'&&postActive?(postKnown?`${postStatus.replaceAll('_',' ')} ${postProgress}%`:`${postStatus.replaceAll('_',' ')} • working`):`${pct}% • ${formatBytes(done)} / ${formatBytes(expected)}`;
  const packageEtaSeconds=Number(pkg.eta_seconds||0)>0?Number(pkg.eta_seconds):Number(pkg.speed_bps||0)>0&&expected>done?((expected-done)/Number(pkg.speed_bps)):0;
  const eta=packageEtaSeconds>0?formatEta(packageEtaSeconds):'';
  const h=pkg.health||{},recoveryDeferred=Number(pkg.deferred_recovery_files||0);
  const canPause=children.some(j=>['queued','downloading'].includes(j.status)&&!j.paused),canResume=children.some(j=>['queued','downloading'].includes(j.status)&&j.paused),canRetry=!pkg.release_failure_recorded&&children.some(j=>['failed','cancelled','retry_wait'].includes(j.status));
  const canCancel=children.some(j=>['queued','downloading','retry_wait','cancelling'].includes(j.status));
  const canRecovery=recoveryDeferred>0&&(Number(h.missing_bytes||0)>0||['repairable','repair_tool_needed','recovery_limited','incomplete'].includes(String(h.state||'')));
  const speed=Number(pkg.speed_bps||0)?formatSpeed(pkg.speed_bps):pkg.status==='completed'&&Number(pkg.peak_speed_bps||0)?`Peak ${formatSpeed(pkg.peak_speed_bps)}`:'—';
  const recoveryText=Number(h.recovery_blocks_queued||0)||Number(h.recovery_blocks_deferred||0)?`${Number(h.recovery_blocks_queued||0)} recovery blocks queued • ${Number(h.recovery_blocks_deferred||0)} deferred`:'No recovery volumes needed';
  const body=expanded?`<div class="download-package-body">${visibleChildren.length?visibleChildren.map(downloadRow).join(''):'<div class="package-empty-filter">No files in this package match the active filter.</div>'}</div>`:'';
  const automationLabel=String(pkg.automation_label||''),automationRelease=String(pkg.automation_release_title||''),automationDestination=String(pkg.automation_destination||''),displayName=String(pkg.display_name||pkg.name||'Imported NZB');
  const oneTimeMedia=String(pkg.automation_source||'')==='manual_media_grab';
  const automationLine=automationLabel?`<div class="package-automation-target">${automationRelease?`<div class="package-automation-release" title="${escapeHtml(automationRelease)}"><span>Release</span><b>${escapeHtml(automationRelease)}</b></div>`:`<div class="package-automation-release"><b>${oneTimeMedia?'One-time media import':'Automation download'}</b></div>`}${automationDestination?`<div class="package-automation-destination" title="${escapeHtml(automationDestination)}"><span>${oneTimeMedia?'Destination':'Library'}</span><b>${escapeHtml(automationDestination)}</b></div>`:''}</div>`:'';
  const canRetryImport=['needs_attention','failed'].includes(String(pkg.post_status||''))&&['automation_grab','manual_media_grab'].includes(String(pkg.automation_source||''))&&String(pkg.status||'')==='completed';
  return `<section class="download-package ${escapeHtml(String(pkg.status||''))}" data-package-id="${escapeHtml(String(pkg.id))}">
    <div class="download-package-head">
      <button type="button" class="package-chevron" data-package-toggle="${escapeHtml(String(pkg.id))}" title="${expanded?'Collapse':'Expand'} package"><i class="ui-icon ${expanded?'down':'right'}" aria-hidden="true"></i></button>
      <div class="package-title"><div class="package-title-line"><strong title="${escapeHtml(automationRelease||pkg.name||'Imported NZB')}">${escapeHtml(displayName)}</strong>${pkg.category?`<em class="package-category">${escapeHtml(pkg.category)}</em>`:''}<em class="download-priority ${escapeHtml(pkg.priority||'normal')}">${escapeHtml(String(pkg.priority||'normal').toUpperCase())}</em></div>${automationLine}<small>${Number(pkg.files||0)} required files${Number(pkg.optional_files||0)?` • ${Number(pkg.optional_files)} optional${Number(pkg.optional_skipped_files||0)?` (${Number(pkg.optional_skipped_files)} skipped)`:''}`:''} • ${formatBytes(expected)}${Number(pkg.recovery_files||0)?` • ${Number(pkg.recovery_files)} recovery file${Number(pkg.recovery_files)===1?'':'s'}`:''}${Number(pkg.average_speed_bps||0)&&['completed','failed'].includes(String(pkg.status||''))?` • avg ${formatSpeed(pkg.average_speed_bps)}`:''}${Number(pkg.duration_seconds||0)&&['completed','failed'].includes(String(pkg.status||''))?` • ${formatEta(pkg.duration_seconds)}`:''}</small>${packageHealthHtml(pkg)}</div>
      <div class="package-status"><span class="download-status-chip ${escapeHtml(String(pkg.status||''))}">${escapeHtml(packageStatusLabel(pkg))}</span><small>${escapeHtml(pkg.post_message||recoveryText)}</small></div>
      <div class="package-progress"><div class="download-progress-track ${packageProgressClass}"><div class="download-progress-fill" style="width:${packageProgressPct}%"></div></div><small><span>${packageProgressText}${String(pkg.direct_unpack_status||'')==='active'&&String(pkg.status||'')!=='completed'?` • ${postKnown?`Unpack ${postProgress}%`:'Unpacking'}`:''}</span><span>${String(pkg.status||'')==='completed'&&postActive?(postKnown?'Post-processing':'Working…'):`${speed}${eta?` • ETA ${eta}`:''}`}</span></small></div>
      <div class="package-connections"><b>${Number(pkg.connections_used||0)} conn.</b><span>${Number(pkg.completed_files||0)}/${Number(pkg.files||0)} files</span></div>
      <div class="package-actions"><select class="package-priority-select" data-package-priority="${pkg.id}" title="Package priority"><option value="high" ${pkg.priority==='high'?'selected':''}>High</option><option value="normal" ${pkg.priority==='normal'?'selected':''}>Normal</option><option value="low" ${pkg.priority==='low'?'selected':''}>Low</option></select>${children.some(j=>j.status==='queued')?`<button class="icon-only" data-package-action="move_top" data-package-id="${pkg.id}" title="Move package to top" data-icon="to-top">Top</button><button class="icon-only" data-package-action="move_bottom" data-package-id="${pkg.id}" title="Move package to bottom" data-icon="to-bottom">Bottom</button>`:''}${canPause?`<button class="icon-only" data-package-action="pause" data-package-id="${pkg.id}" title="Pause package" data-icon="pause">Pause</button>`:''}${canResume?`<button class="icon-only" data-package-action="resume" data-package-id="${pkg.id}" title="Resume package" data-icon="play">Resume</button>`:''}${canRetry?`<button class="icon-only" data-package-action="retry" data-package-id="${pkg.id}" title="Retry failed files" data-icon="refresh">Retry failed</button>`:''}${canRetryImport?`<button class="recovery" data-package-retry-import="${pkg.id}">Retry import</button>`:''}${canRecovery?`<button class="recovery" data-package-action="fetch_recovery" data-package-id="${pkg.id}">Fetch recovery</button>`:''}${canCancel?`<button class="danger icon-only" data-package-action="cancel" data-package-id="${pkg.id}" title="Cancel package" data-icon="cancel">Cancel</button>`:''}<button class="danger subtle icon-only" data-package-action="remove" data-package-id="${pkg.id}" title="Remove package" data-icon="trash">Remove</button></div>
      <div class="package-pipeline-wrap">${postPipelineHtml(pkg)}</div>
    </div>${body}</section>`;
}
function downloadStructureSignature(d,allJobs,collections){
  const jobs=(allJobs||[]).map(j=>[String(j.id||''),String(j.status||''),String(j.post_status||''),!!j.paused,String(j.priority||''),String(j.collection_id||''),Number(j.queue_order||0),!!j.release_failure_recorded,String(j.integrity_status||''),!!j.post_message,state.expandedDownloads.has(String(j.id||''))?1:0]);
  const packages=(collections||[]).map(p=>[String(p.id||''),String(p.status||''),String(p.post_status||''),String(p.priority||''),Number(p.queue_order||0),String(p.health?.state||''),Number(p.deferred_recovery_files||0),!!p.import_stalled,Math.floor(Number(p.import_heartbeat_age_seconds||0)/15),(p.job_ids||[]).map(String).join(','),state.expandedCollections.has(String(p.id||''))?1:0]);
  return JSON.stringify([state.downloadFilter,String(state.downloadSearchTerm||''),jobs,packages]);
}
function patchProgressContainerLive(current,fresh){
  if(!current||!fresh)return;
  current.className=fresh.className;
  const currentTrack=current.querySelector('.download-progress-track'),freshTrack=fresh.querySelector('.download-progress-track');
  if(currentTrack&&freshTrack){
    currentTrack.className=freshTrack.className;
    const currentFill=currentTrack.querySelector('.download-progress-fill'),freshFill=freshTrack.querySelector('.download-progress-fill');
    if(currentFill&&freshFill){const nextWidth=freshFill.style.width||'';if(currentFill.style.width!==nextWidth)currentFill.style.width=nextWidth;}
  }
  const currentSmall=current.querySelector('small'),freshSmall=fresh.querySelector('small');
  if(currentSmall&&freshSmall){
    const a=[...currentSmall.children],b=[...freshSmall.children];
    if(a.length===b.length){for(let i=0;i<a.length;i++){if(a[i].textContent!==b[i].textContent)a[i].textContent=b[i].textContent;}}
    else currentSmall.innerHTML=freshSmall.innerHTML;
  }
}
function copyLiveSections(current,fresh,selectors){
  if(!current||!fresh)return;
  current.className=fresh.className;
  for(const selector of selectors){
    const a=current.querySelector(selector),b=fresh.querySelector(selector);if(!a||!b)continue;
    if(selector==='.package-progress'||selector==='.download-progress-cell'){patchProgressContainerLive(a,b);continue;}
    a.className=b.className;a.innerHTML=b.innerHTML;
  }
}
function patchDownloadRowLive(row,job){
  const template=document.createElement('template');template.innerHTML=downloadRow(job).trim();const fresh=template.content.firstElementChild;if(!fresh)return;
  copyLiveSections(row,fresh,['.download-status-wrap','.download-progress-cell','.download-meta','.download-health-chips','.download-post-row']);
}
function patchDownloadPackageLive(section,pkg,allJobs){
  const template=document.createElement('template');template.innerHTML=downloadPackage(pkg,allJobs).trim();const fresh=template.content.firstElementChild;if(!fresh)return;
  copyLiveSections(section,fresh,['.package-status','.package-progress','.package-connections','.package-title > small','.package-health','.package-pipeline-wrap']);
  if(state.expandedCollections.has(String(pkg.id))){
    const jobsById=new Map((allJobs||[]).map(j=>[String(j.id),j]));
    section.querySelectorAll('.download-row[data-id]').forEach(row=>{const job=jobsById.get(String(row.dataset.id));if(job)patchDownloadRowLive(row,job)});
  }
}
function patchDownloadsLive(allJobs,collections){
  if(!els.downloadsList||!els.downloadsList.children.length)return false;
  const packageById=new Map((collections||[]).map(p=>[String(p.id),p]));
  const jobById=new Map((allJobs||[]).map(j=>[String(j.id),j]));
  for(const section of els.downloadsList.querySelectorAll('.download-package[data-package-id]')){const pkg=packageById.get(String(section.dataset.packageId));if(!pkg)return false;patchDownloadPackageLive(section,pkg,allJobs)}
  for(const row of els.downloadsList.querySelectorAll(':scope > .download-row[data-id]')){const job=jobById.get(String(row.dataset.id));if(!job)return false;patchDownloadRowLive(row,job)}
  return true;
}
function renderDownloadMetrics(d=state.downloadSnapshot||{}){
  const jobs=d.jobs||[],missingBlocks=jobs.reduce((n,j)=>n+Number(j.failed_parts||0),0),retryCount=jobs.reduce((n,j)=>n+Number(j.retry_count||0),0),recoveredCount=jobs.reduce((n,j)=>n+Number(j.recovered_parts||0),0);
  if($('dlMissingBlocks'))$('dlMissingBlocks').textContent=missingBlocks.toLocaleString();if($('dlRetryStats'))$('dlRetryStats').textContent=`${retryCount.toLocaleString()} provider retries • ${recoveredCount.toLocaleString()} recovered`;
  const conn=d.connections||{},yenc=conn.yenc||{},telemetry=d.telemetry||{},engine=d.engine||{},pipelineDepth=Math.max(1,...(Array.isArray(conn.pools)?conn.pools.map(x=>Number(x.pipeline_enabled===false?1:x.pipeline_depth||1)):[1]));
  const slotUtil=Number(telemetry.slot_utilization_pct||0),rarActive=Number(telemetry.rar_lanes_active||0),rarTarget=Number(telemetry.rar_lanes_target||0),inflight=Number(telemetry.inflight_articles||0),sabEngine=String(engine.name||'').toLowerCase()==='sabnzbd';
  const connTarget=Number(conn.effective_capacity||conn.capacity||0),sabActive=Number(conn.active||0),sabLive=Number(conn.live_active ?? conn.active ?? 0),sabCapacity=Number(conn.capacity||conn.configured||0);$('dlConnections').textContent=sabEngine?(sabCapacity?sabCapacity.toLocaleString():'—'):Number(conn.active||0).toLocaleString();$('dlConnectionsDetail').textContent=sabEngine?(engine.ready===false?`SAB engine reconnecting • ${sabCapacity.toLocaleString()} allocated`:conn.provider_stalled?`${sabCapacity.toLocaleString()} allocated • checking a sustained provider stall`:conn.provider_transient_idle?`${sabCapacity.toLocaleString()} allocated • SAB reconnect window`:`SAB-managed pool • up to ${sabCapacity.toLocaleString()} parallel connections${sabLive>0?` • ${sabLive.toLocaleString()} live now`:''}`):`${Number(conn.open||0)} warm • ${connTarget} active target / ${Number(conn.capacity||0)} download slots${Number(conn.configured||0)?` • ${Number(conn.configured||0)} configured`:''} • pipeline ×${pipelineDepth}${yenc.available?` • native yEnc x${Number(yenc.workers||0)}`:' • Python yEnc fallback'}${slotUtil?` • ${slotUtil.toFixed(0)}% target busy`:''}`;
  if($('dlNetworkRate'))$('dlNetworkRate').textContent=formatSpeed(telemetry.network_rate_bps||d.total_speed_bps||0);if($('dlDecodeRate'))$('dlDecodeRate').textContent=sabEngine?'Engine-managed':(Number(telemetry.decode_rate_bps||0)?formatSpeed(telemetry.decode_rate_bps):'—');if($('dlDiskRate'))$('dlDiskRate').textContent=sabEngine?'Engine-managed':(Number(telemetry.disk_rate_bps||0)?formatSpeed(telemetry.disk_rate_bps):'—');if($('dlSoftMisses'))$('dlSoftMisses').textContent=Number(telemetry.soft_misses||0).toLocaleString();if($('dlNativeParts'))$('dlNativeParts').textContent=sabEngine?'—':Number(telemetry.native_parts||0).toLocaleString();const bw=telemetry.bandwidth||{};if($('dlBandwidthState'))$('dlBandwidthState').textContent=bw.active?`${Number(bw.limit_mb_s||0).toFixed(Number(bw.limit_mb_s||0)%1?1:0)} MB/s`:(bw.enabled?'Unlimited now':'Unlimited');
  if($('dlEngineState'))$('dlEngineState').textContent=telemetry.engine_label||`NNTP → async yEnc → resumable partial • ${inflight.toLocaleString()} articles in flight${rarTarget>1?` • RAR read-ahead ${rarActive}/${rarTarget}`:''}`;
}
function renderDownloads({livePatch=false}={}){
  const d=state.downloadSnapshot||{}, c=d.counts||{}, jobs=visibleDownloadJobs();
  const retryWaiting=Number(c.retry_wait||0), activeNow=(c.downloading||0)+(c.cancelling||0)+retryWaiting, queueActivity=activeNow+(c.queued||0);
  const allJobs=d.jobs||[],collections=sortDownloadsForCurrentView(d.collections||[]);
  updateRemoveAllFailedButton(allJobs);updateRemoveAllCompletedButton(d);
  const missingBlocks=allJobs.reduce((n,j)=>n+Number(j.failed_parts||0),0);
  const retryCount=allJobs.reduce((n,j)=>n+Number(j.retry_count||0),0);
  const recoveredCount=allJobs.reduce((n,j)=>n+Number(j.recovered_parts||0),0);
  $('dlQueueCount').textContent=queueActivity;$('dlActiveCount').textContent=activeNow;$('dlCompletedCount').textContent=c.completed||0;$('dlFailedCount').textContent=(c.failed||0)+(c.cancelled||0);$('dlFolder').textContent=d.folder||'Downloads\\NewzDeck';
  $('dlSpeed').textContent=formatSpeed(d.total_speed_bps||0);if($('dlAverageSpeed'))$('dlAverageSpeed').textContent=`avg ${formatSpeed(d.average_speed_bps||0)}`;if($('dlRemaining'))$('dlRemaining').textContent=formatBytes(d.remaining_bytes||0);if($('dlQueueEta'))$('dlQueueEta').textContent=d.queue_eta_seconds?formatEta(d.queue_eta_seconds):'—';
  const lifetime=d.statistics||{};
  if($('dlLifetimeDownloaded'))$('dlLifetimeDownloaded').textContent=formatBytes(Number(lifetime.total_downloaded_bytes||0));
  if($('dlLifetimeFiles'))$('dlLifetimeFiles').textContent=Number(lifetime.completed_files||0).toLocaleString();
  if($('dlLifetimeTime'))$('dlLifetimeTime').textContent=Number(lifetime.transfer_seconds||0)>0?formatUptime(lifetime.transfer_seconds):'—';
  if($('dlLifetimeAverage')){
    $('dlLifetimeAverage').textContent=Number(lifetime.average_speed_bps||0)>0?formatSpeed(lifetime.average_speed_bps):'—';
    const coverage=Math.max(0,Math.min(100,Number(lifetime.average_coverage_percent||0)));
    const note=$('dlLifetimeAverage').parentElement?.querySelector('small');
    if(note)note.textContent=(coverage>0&&coverage<99.5)?`weighted timed history • ${coverage.toFixed(0)}% coverage`:'weighted over timed transfers';
    $('dlLifetimeAverage').title=(coverage>0&&coverage<99.5)?`Average uses transfers with recoverable timing (${coverage.toFixed(1)}% of lifetime bytes). Deleted historical timing is not invented.`:'Lifetime weighted average over timed transfers';
  }
  if($('dlLifetimePeak'))$('dlLifetimePeak').textContent=Number(lifetime.peak_speed_bps||0)>0?formatSpeed(lifetime.peak_speed_bps):'—';
  if($('dlLifetimeRecovered'))$('dlLifetimeRecovered').textContent=Number(lifetime.recovered_blocks||0).toLocaleString();
  if($('dlStatsSince')){const since=Number(lifetime.tracking_since_ts||0);$('dlStatsSince').textContent=since?`Tracking since ${new Date(since*1000).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}`:'Lifetime statistics';}

  renderDownloadMetrics(d);
  const conn=d.connections||{},yenc=conn.yenc||{},telemetry=d.telemetry||{},engine=d.engine||{},pipelineDepth=Math.max(1,...(Array.isArray(conn.pools)?conn.pools.map(x=>Number(x.pipeline_enabled===false?1:x.pipeline_depth||1)):[1]));
  const slotUtil=Number(telemetry.slot_utilization_pct||0),rarActive=Number(telemetry.rar_lanes_active||0),rarTarget=Number(telemetry.rar_lanes_target||0),inflight=Number(telemetry.inflight_articles||0),sabEngine=String(engine.name||'').toLowerCase()==='sabnzbd';
  if(els.downloadOrganization)els.downloadOrganization.value=state.downloadOrganization||'flat';
  els.downloadNavBadge.textContent=queueActivity;els.downloadNavBadge.classList.toggle('hidden',queueActivity===0);els.pauseDownloadsBtn.textContent=d.paused?'Resume queue':'Pause queue';els.pauseDownloadsBtn.dataset.icon=d.paused?'play':'pause';
  const tel=d.telemetry||{},enginePauseMismatch=tel.engine_pause_mismatch===true,engineFault=String(tel.engine_fault||''),sabControlDegraded=tel.sab_control_degraded===true;
  $('downloadQueueState').textContent=d.paused?'Queue paused':engineFault?`Engine blocked • disk error — see Diagnostics`:sabControlDegraded?`SAB control channel refreshing${Number(c.queued||0)?` • ${Number(c.queued)} queued`:''}`:enginePauseMismatch?`Engine paused unexpectedly • recovering${Number(d.post_processing_active||0)?` • ${Number(d.post_processing_active)} post-processing`:''}`:`${c.downloading||0} active • ${c.queued||0} queued${retryWaiting?` • ${retryWaiting} waiting to retry`:''}${Number(c.cancelling||0)?` • ${Number(c.cancelling)} stopping`:''}${Number(d.post_processing_active||0)?` • ${Number(d.post_processing_active)} post-processing`:''}${Number(d.remaining_bytes||0)?` • ${formatBytes(d.remaining_bytes)} remaining`:''}`;
  const problemBanner=$('downloadProblemBanner');
  if(problemBanner){
    const failed=Number(c.failed||0), problemJobs=allJobs.filter(j=>Number(j.failed_parts||0)>0||['failed','retry_wait'].includes(j.status)||String(j.integrity_status||'')==='repair_needed').length;
    const repairable=collections.filter(x=>['repairable','repair_tool_needed'].includes(String(x.health?.state||''))).length;
    const providerIssue=sabEngine&&!!conn.provider_stalled&&!d.paused&&Number(conn.active||0)===0;
    const adapterVersion=String(engine.adapter_version||'').trim();
    const runtimeMismatch=sabEngine&&adapterVersion&&adapterVersion!==UI_VERSION;
    if(runtimeMismatch){
      problemBanner.classList.remove('hidden','recovering');problemBanner.classList.add('critical');
      problemBanner.innerHTML=`<div><strong>NewzDeck background runtime is from a different version</strong><span>This UI is v${escapeHtml(UI_VERSION)}, but the active download engine is adapter v${escapeHtml(adapterVersion)}.</span></div><div class="problem-banner-note">Fully exit the tray app and stop the NewzDeck background service, then launch this build again. Queue state is preserved.</div>`;
    }else if(problemJobs){
      problemBanner.classList.remove('hidden');problemBanner.classList.toggle('critical',failed>0);problemBanner.classList.toggle('recovering',failed===0&&(retryWaiting>0||repairable>0));
      problemBanner.innerHTML=`<div><strong>${repairable?`${repairable} NZB package${repairable===1?'':'s'} can use PAR2 recovery`:failed?`${failed} download${failed===1?' needs':'s need'} attention`:retryWaiting?`${retryWaiting} download${retryWaiting===1?' is':'s are'} recovering automatically`:'Download recovery active'}</strong><span>${missingBlocks?`${missingBlocks.toLocaleString()} unavailable block${missingBlocks===1?'':'s'} • `:''}${retryCount.toLocaleString()} provider retries • ${recoveredCount.toLocaleString()} blocks recovered from alternate providers</span></div><div class="problem-banner-note">Verified data is preserved. NewzDeck retries only missing blocks and can fetch deferred PAR2 recovery data when needed.</div>`;
    }else if(providerIssue&&conn.runtime_state_known!==false){
      const providerMessage=String(conn.provider_summary||'').trim(),probe=conn.provider_test||{},probeText=String(probe.summary||'').trim();problemBanner.classList.remove('hidden','critical');problemBanner.classList.add('recovering');problemBanner.innerHTML=`<div><strong>Usenet download engine has no live NNTP connection</strong><span>${escapeHtml(providerMessage||probeText||'NewzDeck is verifying the provider configuration, testing a real NNTP login, and reloading SABnzbd provider workers automatically.')}</span></div><div class="problem-banner-note">Provider state: ${Number(conn.configured_servers||0)}/${Number(conn.expected_servers||0)} configured • ${Number(conn.runtime_servers||0)}/${Number(conn.expected_servers||0)} runtime workers. The NZB is preserved; do not Grab it again.</div>`;
    }else{problemBanner.classList.add('hidden');problemBanner.classList.remove('critical','recovering');problemBanner.innerHTML=''}
  }
  const validIds=new Set(allJobs.map(j=>String(j.id)));for(const id of [...state.selectedDownloads])if(!validIds.has(id))state.selectedDownloads.delete(id);for(const id of [...state.expandedDownloads])if(!validIds.has(id))state.expandedDownloads.delete(id);const validCollections=new Set(collections.map(x=>String(x.id)));for(const id of [...state.expandedCollections])if(!validCollections.has(id))state.expandedCollections.delete(id);updateDownloadSelectionBar();
  const structureSignature=downloadStructureSignature(d,allJobs,collections);
  if(livePatch&&structureSignature===downloadDomSignature&&patchDownloadsLive(allJobs,collections))return;
  downloadDomSignature=structureSignature;
  const visibleCollectionIds=new Set();const packageHtml=[];
  for(const pkg of collections){const ids=new Set((pkg.job_ids||[]).map(String)),matching=allJobs.some(j=>ids.has(String(j.id))&&downloadVisible(j));if(!matching)continue;visibleCollectionIds.add(String(pkg.id));packageHtml.push(downloadPackage(pkg,allJobs));}
  const standalone=jobs.filter(j=>!j.collection_id||!visibleCollectionIds.has(String(j.collection_id))&&!collections.some(p=>String(p.id)===String(j.collection_id)));
  if(!packageHtml.length&&!standalone.length){const emptyCopy={active:['No active downloads','Downloads that are transferring or waiting to retry appear here.'],queued:['Nothing queued','Packages waiting for their turn appear here.'],post:['Nothing post-processing','Verification, repair and unpack activity appears here.'],completed:['No completed downloads','Finished downloads remain here until you clear completed history.'],failed:['No failed downloads','Downloads that need attention appear here.']}[state.downloadFilter]||['Nothing here','There are no downloads in this category.'];els.downloadsList.innerHTML=`<div class="downloads-empty"><span><i class="ui-icon download" aria-hidden="true"></i></span><h3>${emptyCopy[0]}</h3><p>${emptyCopy[1]}</p></div>`;return}
  els.downloadsList.innerHTML=packageHtml.join('')+standalone.map(downloadRow).join('');
  const view=d.view||{};
  if(['completed','failed'].includes(state.downloadFilter)&&view.has_more){
    const remaining=Math.max(0,Number(view.total||0)-Number(view.returned||0));
    els.downloadsList.insertAdjacentHTML('beforeend',`<div class="download-history-more"><button data-download-history-more>Load 50 more${remaining?` • ${remaining.toLocaleString()} remaining`:''}</button></div>`);
    const more=els.downloadsList.querySelector('[data-download-history-more]');
    if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Loading…';state.downloadHistoryOffset=(state.downloadHistoryLoaded||[]).length;state.downloadHistoryLimit=50;await loadDownloads({render:true,quiet:false})};
  }
  els.downloadsList.querySelectorAll('[data-package-toggle]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();const id=String(btn.dataset.packageToggle);if(state.expandedCollections.has(id))state.expandedCollections.delete(id);else state.expandedCollections.add(id);renderDownloads()});
  els.downloadsList.querySelectorAll('[data-package-action]').forEach(btn=>btn.onclick=async e=>{e.stopPropagation();const pkg=collections.find(x=>String(x.id)===String(btn.dataset.packageId));if(!pkg)return;const action=btn.dataset.packageAction,old=btn.textContent;if(['remove','cancel'].includes(action)){btn.disabled=true;btn.textContent=action==='remove'?'Removing…':'Cancelling…'}try{if(action==='fetch_recovery')await downloadControl('fetch_recovery','',pkg.id);else await downloadControl(action,'',null,pkg.job_ids||[])}finally{if(btn.isConnected){btn.disabled=false;btn.textContent=old}}});
  els.downloadsList.querySelectorAll('[data-package-retry-import]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();retryAutomationImport(btn.dataset.packageRetryImport,btn).then(()=>setTimeout(()=>loadDownloads(),700))});
  els.downloadsList.querySelectorAll('[data-package-priority]').forEach(sel=>{sel.onclick=e=>e.stopPropagation();sel.onchange=e=>{e.stopPropagation();const pkg=collections.find(x=>String(x.id)===String(sel.dataset.packagePriority));if(pkg)downloadControl('priority','',sel.value,pkg.job_ids||[])}});
  els.downloadsList.querySelectorAll('.download-row[data-id]').forEach(row=>{
    const job=allJobs.find(j=>String(j.id)===String(row.dataset.id));row.onclick=e=>handleDownloadRowSelection(row.dataset.id,e);
    if(job?.status==='queued'){row.draggable=true;row.addEventListener('dragstart',e=>{state.dragDownloadId=row.dataset.id;row.classList.add('dragging');e.dataTransfer.effectAllowed='move'});row.addEventListener('dragend',()=>{state.dragDownloadId='';row.classList.remove('dragging');els.downloadsList.querySelectorAll('.drag-over').forEach(x=>x.classList.remove('drag-over'))});row.addEventListener('dragover',e=>{if(!state.dragDownloadId||state.dragDownloadId===row.dataset.id)return;e.preventDefault();row.classList.add('drag-over')});row.addEventListener('dragleave',()=>row.classList.remove('drag-over'));row.addEventListener('drop',e=>{e.preventDefault();row.classList.remove('drag-over');reorderQueuedDownload(state.dragDownloadId,row.dataset.id)})}
    row.addEventListener('contextmenu',e=>{e.preventDefault();if(!job)return;showContextMenu(e.clientX,e.clientY,[
      {onlyWhenEnabled:true,label:job.paused?'Resume':'Pause',icon:job.paused?'play':'pause',disabled:!['queued','downloading'].includes(job.status),action:()=>downloadControl(job.paused?'resume':'pause',job.id)},
      {onlyWhenEnabled:true,label:Number(job.successful_parts||0)?'Retry missing blocks':'Retry',icon:'refresh',disabled:!['failed','cancelled','retry_wait'].includes(job.status),action:()=>downloadControl('retry',job.id)},
      {onlyWhenEnabled:true,label:'Copy failure diagnostics',icon:'copy',disabled:!job.error&&!Number(job.failed_parts||0),action:()=>copyDownloadJobDiagnostics(job.id)},
      {onlyWhenEnabled:true,label:'Enter archive password',icon:'key',disabled:String(job.post_status||'')!=='needs_password',action:()=>openArchivePassword(job.id)},
      {separator:true},{label:'High priority',checked:job.priority==='high',action:()=>downloadControl('priority',job.id,'high')},{label:'Normal priority',checked:!['high','low'].includes(job.priority),action:()=>downloadControl('priority',job.id,'normal')},{label:'Low priority',checked:job.priority==='low',action:()=>downloadControl('priority',job.id,'low')},{label:'Move to top',icon:'to-top',action:()=>downloadControl('move_top',job.id)},{label:'Move to bottom',icon:'to-bottom',action:()=>downloadControl('move_bottom',job.id)},{separator:true},{label:'Open download folder',icon:'folder-open',action:()=>api('/api/downloads/open-folder',{}).catch(err=>toast(err.message,'error'))},{label:['downloading','cancelling'].includes(job.status)||['queued','verifying','repairing','extracting','importing'].includes(String(job.post_status||''))?'Force remove':'Remove',icon:'trash',danger:true,action:()=>downloadControl('remove',job.id)}]);});
  });
  els.downloadsList.querySelectorAll('[data-dl-action]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();downloadControl(btn.dataset.dlAction,btn.dataset.id)});
  els.downloadsList.querySelectorAll('[data-dl-password]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();openArchivePassword(btn.dataset.dlPassword)});
  els.downloadsList.querySelectorAll('[data-dl-details]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();toggleDownloadDetails(btn.dataset.dlDetails)});
  els.downloadsList.querySelectorAll('[data-dl-copy]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();copyDownloadJobDiagnostics(btn.dataset.dlCopy)});
}

function downloadRow(job){
  const expected=Number(job.expected_bytes||0),done=Number(job.downloaded_bytes||0),postView=postProgressPresentation(job,'job'),postStatus=postView.status,postProgress=postView.progress;
  const activePost=['queued','verifying','repairing','extracting','importing'].includes(postStatus),waitingPost=postStatus==='waiting',blockedPost=['blocked','needs_password','failed','cancelled','needs_tool'].includes(postStatus),repairNeeded=String(job.integrity_status||'')==='repair_needed';
  const postKnown=postView.known,postIndeterminate=postView.indeterminate;
  let transferPct=expected?Math.round(done/expected*100):0;
  if(job.status==='completed')transferPct=100;else transferPct=Math.max(0,Math.min(99,transferPct));
  let pct=transferPct,progressText=`${transferPct}%`;
  if(job.status==='completed'&&activePost){pct=postKnown?postProgress:35;progressText=postKnown?`${postStatus.replaceAll('_',' ')} ${postProgress}%`:`${postStatus.replaceAll('_',' ')} • working`}
  else if(job.status==='completed'&&(waitingPost||blockedPost)){pct=100;progressText='Transfer 100%'}
  const connections=Number(job.connections_used||0),total=Number(job.total_parts||0),processed=Number(job.processed_parts??job.current_part??0),good=Number(job.successful_parts??job.current_part??0),failed=Number(job.failed_parts||0),retries=Number(job.retry_count||0),resumed=Number(job.resumed_parts||0);
  const blockHealth=total?`${good}/${total} good${failed?` • ${failed} unavailable`:''}${connections&&job.status==='downloading'?` • ${connections} conn.`:''}`:'';
  const size=job.status==='completed'?formatBytes(job.actual_size||done):`${formatBytes(done)}${expected?' / '+formatBytes(expected):''}`;const eta=job.status==='downloading'&&Number(job.speed_bps||0)>0&&expected>done?formatEta((expected-done)/Number(job.speed_bps)):'';
  const retrySecs=downloadRetryCountdown(job);
  let actions='';
  if(['queued','downloading'].includes(job.status))actions=`<button class="pause icon-only" data-icon="${job.paused?'play':'pause'}" title="${job.paused?'Resume':'Pause'}" data-dl-action="${job.paused?'resume':'pause'}" data-id="${job.id}">${job.paused?'Resume':'Pause'}</button><button class="danger icon-only" data-icon="cancel" title="Cancel" data-dl-action="cancel" data-id="${job.id}">Cancel</button><button class="danger icon-only" data-icon="trash" data-dl-action="remove" data-id="${job.id}" title="Stop immediately and remove this queue entry">Remove</button>`;
  else if(job.status==='retry_wait')actions=`<button data-dl-action="retry" data-id="${job.id}">Retry now</button><button class="danger icon-only" data-icon="cancel" title="Cancel" data-dl-action="cancel" data-id="${job.id}">Cancel</button><button class="danger icon-only" data-icon="trash" data-dl-action="remove" data-id="${job.id}" title="Remove">Remove</button>`;
  else if(job.status==='cancelling')actions=`<button class="danger" data-dl-action="remove" data-id="${job.id}">Force remove</button>`;
  else if(['failed','cancelled'].includes(job.status))actions=`${job.release_failure_recorded?'':`<button data-dl-action="retry" data-id="${job.id}">${good?'Retry missing':'Retry'}</button>`}<button class="danger icon-only" data-icon="trash" data-dl-action="remove" data-id="${job.id}" title="Remove">Remove</button>`;
  else if(job.status==='completed')actions=`${postStatus==='needs_password'?`<button class="password-action" data-dl-password="${job.id}">Enter password</button>`:''}${activePost?`<button class="danger" data-dl-action="cancel" data-id="${job.id}">Stop post</button>`:''}<button class="danger icon-only" data-icon="trash" data-dl-action="remove" data-id="${job.id}" title="Remove">Remove</button>`;
  const expanded=state.expandedDownloads.has(String(job.id));actions+=`<button class="details icon-only" data-icon="${expanded?'up':'down'}" title="${expanded?'Hide details':'Details'}" aria-expanded="${expanded}" data-dl-details="${job.id}">${expanded?'Hide details':'Details'}</button>`;
  const selected=state.selectedDownloads.has(String(job.id));let statusLabel=job.paused&&['queued','downloading'].includes(job.status)?'PAUSED':String(job.status||'').toUpperCase().replaceAll('_',' ');if(job.status==='retry_wait')statusLabel=retrySecs?`RETRY ${retrySecs}s`:'RETRYING';if(job.status==='completed'&&String(job.integrity_status||'')==='optional_missing')statusLabel='OPTIONAL SKIPPED';
  if(job.status==='completed'&&activePost)statusLabel=postStatus==='queued'?'POST QUEUED':postStatus.toUpperCase();
  else if(job.status==='completed'&&waitingPost)statusLabel='WAITING FOR NZB';
  else if(job.status==='completed'&&postStatus==='blocked')statusLabel='POST BLOCKED';
  else if(job.status==='completed'&&postStatus==='needs_password')statusLabel='PASSWORD NEEDED';
  else if(job.status==='completed'&&postStatus==='failed')statusLabel='POST FAILED';
  else if(job.status==='completed'&&postStatus==='cancelled')statusLabel='POST STOPPED';
  if(repairNeeded&&!['repairing','extracting','importing'].includes(postStatus))statusLabel='REPAIR NEEDED';
  const priority=String(job.priority||'normal'),recovered=Number(job.recovered_parts||0);const recoverySources=Object.entries(job.recovery_sources||{}).map(([name,count])=>`${name}: ${count}`).join(', ');const providerRoute=job.origin_provider_name&&job.origin_provider_name!==job.provider_name?`${escapeHtml(job.origin_provider_name)} → <b>${escapeHtml(job.provider_name||'')}</b>`:escapeHtml(job.provider_name||'');const postLabel=postStatus?postStatus.replaceAll('_',' ').toUpperCase():'';const nzb=job.source==='nzb'?`<span class="nzb-badge" title="${escapeHtml(job.collection_name||'Imported NZB')}">NZB</span>`:'';const role=String(job.collection_role||'');const roleBadge=role==='recovery_par2'?'<span class="role-badge recovery">PAR2 RECOVERY</span>':role==='par2'?'<span class="role-badge par2">PAR2 INDEX</span>':role==='auxiliary'?'<span class="role-badge auxiliary">OPTIONAL</span>':'';const post=postStatus&&postStatus!=='disabled'?`<span class="post-chip ${escapeHtml(postStatus)}">${escapeHtml(postLabel)}${postKnown&&activePost?` ${postProgress}%`:''}</span>`:'';
  const softRecheck=job.status==='retry_wait'&&['soft_missing','propagation'].includes(String(job.error_code||''));
  const filenameRecoveryChip=job.filename_recovery_exact?`<span class="block-chip reused" title="${escapeHtml(job.filename_recovery_source||'Recovered filename')}">NAME RECOVERED</span>`:(job.filename_recovery_hint?`<span class="block-chip phase" title="${escapeHtml((job.filename_recovery_hint_source||'Metadata')+': '+job.filename_recovery_hint)}">NAME HINT</span>`:'');
  const repairOutcome=String(job.repair_outcome||''),repairChip=repairOutcome==='repaired'?`<span class="recovery-chip" title="${escapeHtml(job.repair_summary||'SAB completed after repair activity')}">PAR2 REPAIRED</span>`:repairOutcome==='verified'?`<span class="block-chip reused" title="${escapeHtml(job.repair_summary||'SAB verification completed')}">PAR2 VERIFIED</span>`:repairOutcome==='unrecoverable'?`<span class="block-chip bad" title="${escapeHtml(job.repair_summary||'SAB reported insufficient article/recovery data')}">PAR2 UNRECOVERABLE</span>`:repairOutcome==='failed_unpack'?`<span class="block-chip bad">UNPACK FAILED</span>`:repairOutcome==='failed_password'?`<span class="block-chip bad">PASSWORD FAILURE</span>`:repairOutcome==='failed_filesystem'?`<span class="block-chip bad">DISK / FILE FAILURE</span>`:'';
  const healthChips=`${repairChip}${repairNeeded?`<span class="block-chip repair">PAR2 REPAIR • ${Number(job.repair_missing_blocks||failed)} MISSING</span>`:''}${failed&&!repairNeeded?`<span class="block-chip ${softRecheck?'retry':'bad'}">${softRecheck?'RECHECK':'MISSING'} ${failed}</span>`:''}${recovered?`<span class="recovery-chip" title="${escapeHtml(recoverySources)}">RECOVERED ${recovered}</span>`:''}${resumed?`<span class="block-chip reused">REUSED ${resumed}</span>`:''}${retries?`<span class="block-chip retry">PROVIDER RETRIES ${retries}</span>`:''}${filenameRecoveryChip}${job.transfer_phase&&job.status==='downloading'?`<span class="block-chip phase">${escapeHtml(String(job.transfer_phase).toUpperCase())}</span>`:''}`;
  const error=job.error?`<div class="download-error"><div class="download-error-head"><span class="download-error-code">${escapeHtml(job.error_label||'DOWNLOAD FAILED')}</span>${failed&&total?`<span>${failed} of ${total} blocks unavailable</span>`:''}</div><div class="download-error-message">${escapeHtml(job.error)}</div>${job.error_suggestion?`<div class="download-error-help"><b>What to do:</b> ${escapeHtml(job.error_suggestion)}</div>`:''}</div>`:'';
  const details=expanded?downloadDetailPanel(job):'';const detailText=job.status==='completed'&&postStatus&&postStatus!=='disabled'?(job.post_message||job.status_detail):(job.status_detail||'');
  const progressClass=activePost?`post-active${postIndeterminate?' indeterminate':''}`:(failed?'degraded':'');
  const rowName=String(job.display_name||job.filename||'Download'),releaseTitle=String(job.automation_release_title||''),sourceFilename=String(job.source_filename||job.filename||'');
  const identityLine=releaseTitle?`<span class="download-automation-release">Release: ${escapeHtml(releaseTitle)}${sourceFilename&&sourceFilename!==releaseTitle?` • payload ${escapeHtml(sourceFilename)}`:''}</span>`:'';
  return `<div class="download-row selectable ${selected?'selected':''} ${job.paused?'paused':''} ${job.status==='queued'?'queue-draggable':''} ${failed?'has-block-errors':''}" data-id="${job.id}">${job.status==='queued'?'<span class="queue-drag-grip" title="Drag to reorder"><i class="ui-icon grip" aria-hidden="true"></i></span>':''}<div class="download-name"><strong title="${escapeHtml(releaseTitle||sourceFilename)}">${escapeHtml(rowName)}</strong>${identityLine}<span>${escapeHtml(job.group||'')} • <span class="download-provider-route">${providerRoute}</span>${nzb}${roleBadge}${post}<em class="download-priority ${escapeHtml(priority)}">${escapeHtml(priority.toUpperCase())}</em></span><div class="download-health-chips">${healthChips}</div></div><div class="download-status-wrap"><span class="download-status-chip ${escapeHtml(job.status)} ${activePost?'post-active':''} ${postStatus==='blocked'?'blocked':''}">${escapeHtml(statusLabel)}</span>${detailText?`<small>${escapeHtml(detailText)}</small>`:''}</div><div class="download-progress-cell"><div class="download-progress-track ${progressClass}"><div class="download-progress-fill" style="width:${pct}%"></div></div><small><span>${progressText}${eta?` • ETA ${eta}`:''}</span><span>${job.status==='downloading'&&!job.paused?formatSpeed(job.speed_bps):size}</span></small></div><div class="download-meta"><b>${size}</b><span>${blockHealth||`${processed}/${total} processed`}</span></div><div class="download-row-actions">${actions}</div>${error}${job.post_message&&postStatus&&!['not_needed','disabled'].includes(postStatus)?`<div class="download-post-row"><b>${postStatus==='waiting'?'NZB state':'Post-processing'}</b><span>${escapeHtml(job.post_message)}</span></div>`:''}${details}</div>`;
}
function downloadDetailPanel(job){
  const errors=Array.isArray(job.segment_errors)?job.segment_errors:[], total=Number(job.total_parts||0),good=Number(job.successful_parts||0),failed=Number(job.failed_parts||0),processed=Number(job.processed_parts||0),retrySecs=downloadRetryCountdown(job);const recoverySources=Object.entries(job.recovery_sources||{}).map(([name,count])=>`${String(name)}: ${Number(count)}`).join(' • ')||'None';
  const sabManaged=job.source==='nzb'&&String(job.transfer_phase||'')==='sabnzbd',repairOutcome=String(job.repair_outcome||'not_observed').replaceAll('_',' '),repairSummary=String(job.repair_summary||'—');
  const metrics=[['Block health',`${good} good • ${failed} unavailable • ${Math.max(0,total-processed)} not processed`],['Current / peak speed',`${formatSpeed(job.speed_bps||0)} / ${formatSpeed(job.peak_speed_bps||0)}`],['Average speed',Number(job.average_speed_bps||0)?formatSpeed(job.average_speed_bps):'—'],['Transfer time',Number(job.duration_seconds||0)?formatEta(job.duration_seconds):'—'],['Connections',String(Number(job.connections_used||0))],['Pipeline',`${job.pipeline||'standard'}${Number(job.native_parts||0)?` • ${Number(job.native_parts)} native blocks`:''}`],['Retries',String(Number(job.retry_count||0))],['Recovered',sabManaged?repairSummary:`${Number(job.recovered_parts||0)} block(s) • ${recoverySources}`],['Reused on this run',`${Number(job.resumed_parts||0)} verified block(s)`],['Integrity',String(job.integrity_status||'unknown').replaceAll('_',' ')],['PAR2 outcome',sabManaged?repairOutcome:'—'],['Repair attempted',sabManaged?(job.repair_attempted===true?'Yes':'No observed repair'):'—'],['Extra PAR2 fetched',sabManaged?(job.par2_fetch_observed===true?'Yes':'No observed fetch'):'—'],['PAR2 block counts',sabManaged?(job.recovery_blocks_reported===true?'Reported by SAB':'Not reported by SAB'):(Number(job.repair_missing_bytes||0)?`${formatBytes(job.repair_missing_bytes)} • ${Number(job.repair_missing_blocks||0)} article blocks`:'—')],['Failure class',job.failure_class?String(job.failure_class).replaceAll('_',' '):'—'],['Post-processing time',Number(job.postproc_seconds||0)?formatEta(job.postproc_seconds):'—'],['Provider',job.provider_name||'—'],['Source',job.source==='nzb'?`NZB${job.collection_name?` • ${job.collection_name}`:''}`:'NewzDeck browser'],['Last activity',job.last_activity_ts?new Date(Number(job.last_activity_ts)*1000).toLocaleTimeString():'—'],['Last real progress',job.last_progress_ts?new Date(Number(job.last_progress_ts)*1000).toLocaleTimeString():'—'],['Next retry',job.status==='retry_wait'?(retrySecs?`in ${retrySecs}s`:'starting now'):'—'],['Post-processing',String(job.post_status||'')?`${String(job.post_status).replaceAll('_',' ')}${job.post_progress_known===true?` • ${Number(job.post_progress||0)}%`:job.post_indeterminate?' • working':''}${job.post_message?` • ${String(job.post_message)}`:''}`:'—'],['Filename recovery',job.filename_recovery_source?`${String(job.filename_recovery_source)}${job.filename_recovery_exact?' • exact':''}`:'—'],['Recovered name hint',job.filename_recovery_hint?`${String(job.filename_recovery_hint)}${job.filename_recovery_hint_source?` • ${String(job.filename_recovery_hint_source)}`:''}`:'—']];
  let failures='';
  if(errors.length){failures=`<div class="download-block-failures"><div class="download-detail-heading"><strong>Failed article blocks</strong><span>Showing ${errors.length}${errors.length>=40?' most recent':''}</span></div>${errors.map(f=>{const attempts=(f.attempts||[]).map(a=>`<div class="download-attempt"><b>${escapeHtml(a.provider||'Provider')}</b><span>${escapeHtml(a.label||a.code||'Failed')}</span><code>${escapeHtml(a.error||'')}</code></div>`).join('');return `<div class="download-block-failure"><div class="block-failure-title"><b>Part ${Number(f.part||Number(f.index||0)+1)}</b><span class="failure-kind ${escapeHtml(f.code||'')}">${escapeHtml(f.label||f.code||'Failed')}</span>${f.bytes?`<span>${formatBytes(f.bytes)}</span>`:''}</div><div class="block-failure-ref">${f.article!=null?`Article #${escapeHtml(f.article)} • `:''}${f.message_id?`Message-ID ${escapeHtml(f.message_id)}`:'No Message-ID available'}</div><div class="block-failure-message">${escapeHtml(f.error||'')}</div>${attempts?`<div class="download-attempts">${attempts}</div>`:''}</div>`}).join('')}</div>`}
  const repairHistory=Array.isArray(job.sab_stage_log)&&job.sab_stage_log.length?`<div class="download-block-failures"><div class="download-detail-heading"><strong>SAB repair history</strong><span>Observed Verify / PAR2 / post-processing messages</span></div>${job.sab_stage_log.map(line=>`<div class="download-block-failure"><div class="block-failure-message">${escapeHtml(line)}</div></div>`).join('')}</div>`:'';
  return `<div class="download-detail-panel"><div class="download-detail-top"><div><div class="download-detail-heading"><strong>Transfer diagnostics</strong><span>Block-level history for this file</span></div><div class="download-detail-grid">${metrics.map(([k,v])=>`<div><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('')}</div></div><div class="download-detail-actions"><button type="button" data-dl-copy="${job.id}">Copy diagnostics</button></div></div>${job.error_suggestion?`<div class="download-recovery-advice"><b>Recovery guidance</b><span>${escapeHtml(job.error_suggestion)}</span></div>`:''}${repairHistory}${failures}</div>`;
}
async function reorderQueuedDownload(sourceId,targetId){if(!sourceId||!targetId||sourceId===targetId)return;const queued=(state.downloadSnapshot?.jobs||[]).filter(j=>j.status==='queued').map(j=>String(j.id));const from=queued.indexOf(String(sourceId)),to=queued.indexOf(String(targetId));if(from<0||to<0)return;const [moved]=queued.splice(from,1);queued.splice(to,0,moved);await downloadControl('reorder','',queued)}
function openArchivePassword(jobId){state.archivePasswordJobId=String(jobId||'');if(!state.archivePasswordJobId)return;els.archivePasswordInput.value='';openAppDialog(els.archivePasswordModal);setTimeout(()=>els.archivePasswordInput.focus(),30)}
function closeArchivePassword(){closeAppDialog(els.archivePasswordModal);els.archivePasswordInput.value='';state.archivePasswordJobId=''}
async function submitArchivePassword(){const password=els.archivePasswordInput.value;if(!password){toast('Enter the archive password.','error');return}const id=state.archivePasswordJobId;els.archivePasswordSubmitBtn.disabled=true;try{await downloadControl('post_password',id,password);closeArchivePassword();toast('Password accepted. Retrying post-processing.','success')}finally{els.archivePasswordSubmitBtn.disabled=false}}
async function downloadControl(action,id='',value=null,ids=null){try{state.downloadSnapshot=await api('/api/downloads/control',{action,id,value,ids});recalculatePreviewConcurrency();if(ids||id){if(['remove','cancel','retry'].includes(action))for(const x of (ids||[id]))state.selectedDownloads.delete(String(x))}rebuildDownloadIndexes();renderDownloads();updateDownloadBadgesInPlace();if(state.viewerOpen)updateViewerSelectionState()}catch(e){toast(e.message,'error')}}
async function downloadBatch(action,value=null){const ids=[...state.selectedDownloads];if(!ids.length)return;await downloadControl(action,'',value,ids)}

function isEditableTarget(target){return !!target?.closest?.('input,textarea,select,[contenteditable="true"]')}

function keyboardMove(deltaMode){
  if(isArchiveMode()){
    const summaries=[...els.articlesList.querySelectorAll('.archive-set > summary')];
    if(!summaries.length)return;
    const current=summaries.indexOf(document.activeElement?.closest?.('.archive-set > summary')||document.activeElement);
    const step=deltaMode==='up'||deltaMode==='left'?-1:1;
    const nextIdx=current<0?(step>0?0:summaries.length-1):Math.max(0,Math.min(summaries.length-1,current+step));
    const target=summaries[nextIdx];
    target?.focus();
    target?.scrollIntoView({block:'nearest',inline:'nearest',behavior:scrollBehavior('instant')});
    return;
  }
  const window=galleryWindow?.host.isConnected?galleryWindow:null;
  const visible=window?.items||filteredArticles();
  if(!visible.length)return;
  let pos=window?.positions.get(state.selectedArticleKey)??visible.findIndex(({a})=>articleKey(a)===state.selectedArticleKey);
  if(pos<0)pos=0;
  const columns=window?.layout?.columns||1;
  const delta=deltaMode==='left'?-1:deltaMode==='right'?1:deltaMode==='up'?-columns:columns;
  const item=visible[Math.max(0,Math.min(visible.length-1,pos+delta))];
  state.selectedArticleKey=articleKey(item.a);
  const mounted=setMediaWindowPosition(window,state.selectedArticleKey);
  updateActiveArticleDomInPlace();
  if(mounted)return;
  renderPreviewDetails(item.a,false);
  requestAnimationFrame(()=>{
    let node=listRowNode(item.index);
    if(!node&&isAllPostsMode()&&state.groupBinarySets){
      for(const group of state.binarySetGroups.values()){
        if(group.members.some(x=>x.index===item.index)){
          node=els.articlesList.querySelector(`.binary-set-row[data-binary-set-key="${CSS.escape(group.key)}"]`);
          break;
        }
      }
    }
    node?.scrollIntoView({block:'nearest',inline:'nearest',behavior:scrollBehavior('instant')});
  });
}
function handleKeyboardShortcuts(e){
  if(e.defaultPrevented||e.target?.closest?.('[role="menu"],dialog[open]'))return;
  const dialog=activeAppDialog();
  if(dialog&&handleAppDialogKey(e,dialog))return;
  if(dialog&&dialog!==els.mediaViewer)return;
  if(!dialog&&e.key==='Escape'&&$('browseView').hasAttribute('data-groups-open')){
    e.preventDefault();setCompactGroupsOpen(false);return;
  }
  if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){
    const row=e.target?.closest?.('.group-row-wrap,.media-card,.article-row,.download-row,.binary-set-row');
    if(row){
      const rect=row.getBoundingClientRect();
      const opened=!row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
        clientX:Math.round(rect.left+Math.min(24,rect.width/2)),clientY:Math.round(rect.top+Math.min(24,rect.height/2))}));
      if(opened){e.preventDefault();return}
    }
  }
  if(state.viewerOpen){
    if([' ','Enter'].includes(e.key)&&e.target?.closest?.('button,a'))return;
    if(e.key==='Escape'){e.preventDefault();closeMediaViewer();return}
    if(e.key==='ArrowLeft'){e.preventDefault();navigateViewer(-1);return}
    if(e.key==='ArrowRight'){e.preventDefault();navigateViewer(1);return}
    if(e.key===' '){e.preventDefault();toggleViewerSelection();return}
    if(e.key==='Enter'||e.key.toLowerCase()==='f'){e.preventDefault();setViewerFit(true);return}
    if(e.key.toLowerCase()==='g'){e.preventDefault();setViewerFill();return}
    if(e.key.toLowerCase()==='i'){e.preventDefault();toggleViewerInfo();return}
    if(e.key.toLowerCase()==='s'){e.preventDefault();toggleViewerSet();return}
    if(e.key==='0'){e.preventDefault();setViewerActual();return}
    if(e.key==='+'||e.key==='='){e.preventDefault();zoomViewer(.25);return}
    if(e.key==='-'||e.key==='_'){e.preventDefault();zoomViewer(-.25);return}
    if(e.key.toLowerCase()==='r'){e.preventDefault();rotateViewer();return}
    return;
  }
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='t'&&state.activeView==='browse'&&recentlyClosedTabs.length){e.preventDefault();void restoreClosedBrowserTabs(recentlyClosedTabs.at(-1),{single:true});return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='w'&&state.activeView==='browse'&&state.activeBrowserTabId){e.preventDefault();closeBrowserTab(state.activeBrowserTabId);return}
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='t'&&state.activeView==='browse'&&state.selectedGroup){e.preventDefault();openGroupInNewTab(state.selectedGroup);return}
  if(isEditableTarget(e.target)||state.activeView!=='browse'||!state.selectedGroup)return;
  if([' ','Enter'].includes(e.key)&&e.target?.closest?.('button,a,summary'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();els.articleSearch.focus();els.articleSearch.select();showArticleSearchHistory();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();selectAllLoaded();return}
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();keyboardMove(e.key.replace('Arrow','').toLowerCase());return}
  if(e.key===' '){const a=state.articles[loadedArticlePosition(state.selectedArticleKey)];if(a&&isSelectableMedia(a)){e.preventDefault();const key=articleKey(a);if(state.selectedItems.has(key))state.selectedItems.delete(key);else{state.selectedItems.set(key,a);state.selectionAnchorKey=key}updateSelectionBar();updateSelectionDomInPlace()}return}
  if(e.key==='Enter'){const a=state.articles[loadedArticlePosition(state.selectedArticleKey)];if(['image','video'].includes(a?.media?.kind)&&a.complete){e.preventDefault();state.activeMediaSetKey='';openMediaViewer(a)}return}
}
const appDialogs=[];
function activeAppDialog(){return appDialogs.at(-1)?.element||null}
const dialogControls='button:not(:disabled),a[href],input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex="-1"])';
function appDialogControls(dialog){
  const visible=[...dialog.querySelectorAll(dialogControls)].filter(control=>{
    if(control.tabIndex<0||control.closest('[inert]')||!control.checkVisibility({visibilityProperty:true}))return false;
    let {top,bottom,left,right}=control.getBoundingClientRect();
    for(let p=control.parentElement;p;p=p.parentElement){
      const css=getComputedStyle(p),rect=p.getBoundingClientRect();
      // Scrollable ancestors can bring their descendants into view.
      if(/^(auto|scroll|overlay)$/.test(css.overflowY)){top=rect.top;bottom=rect.bottom}
      if(/^(auto|scroll|overlay)$/.test(css.overflowX)){left=rect.left;right=rect.right}
      if(/^(hidden|clip)$/.test(css.overflowY)){top=Math.max(top,rect.top+p.clientTop);bottom=Math.min(bottom,rect.top+p.clientTop+p.clientHeight)}
      if(/^(hidden|clip)$/.test(css.overflowX)){left=Math.max(left,rect.left+p.clientLeft);right=Math.min(right,rect.left+p.clientLeft+p.clientWidth)}
      if(top>=bottom||left>=right)return false;
      if(p===dialog)break;
    }
    return true;
  });
  return visible.filter(control=>{
    if(control.type!=='radio'||!control.name)return true;
    const group=visible.filter(other=>other.type==='radio'&&other.name===control.name&&other.form===control.form);
    return control===(group.find(other=>other.checked)||group[0]);
  });
}
function handleAppDialogKey(event,dialog){
  if(event.key==='Escape'){
    const close=dialog.querySelector('.close-btn,#viewerCloseBtn');
    if(close?.getClientRects().length){
      event.preventDefault();close.click();return true;
    }
  }
  if(event.key!=='Tab')return false;
  const controls=appDialogControls(dialog),current=controls.indexOf(document.activeElement);
  event.preventDefault();
  const next=event.shiftKey?(current<=0?controls.length-1:current-1):(current+1)%controls.length;
  (controls[next]||dialog).focus();
  return true;
}
const dialogInertRegions=new Set();
function syncDialogBackground(){
  for(const region of dialogInertRegions)region.inert=false;
  dialogInertRegions.clear();
  for(let branch=activeAppDialog();branch&&branch!==document.body;branch=branch.parentElement){
    for(const sibling of branch.parentElement.children){
      if(sibling===branch||sibling.inert||sibling.matches('dialog,script,style'))continue;
      sibling.inert=true;
      dialogInertRegions.add(sibling);
    }
  }
}
function openAppDialog(element){
  for(const entry of [...appDialogs].reverse()){
    if(entry.element.classList.contains('hidden'))finishAppDialog(entry.element);
  }
  if(appDialogs.some(entry=>entry.element===element))return;
  appDialogs.push({element,origin:document.activeElement});
  element.classList.remove('hidden');
  syncDialogBackground();
  (element.querySelector('.close-btn,#viewerCloseBtn')||appDialogControls(element)[0]||element).focus({preventScroll:true});
}
function closeAppDialog(element){
  element.classList.add('hidden');
  finishAppDialog(element);
}
function finishAppDialog(element){
  const index=appDialogs.findIndex(entry=>entry.element===element);
  if(index<0)return;
  const [{origin}]=appDialogs.splice(index,1);
  syncDialogBackground();
  if(index!==appDialogs.length)return;
  const parent=activeAppDialog();
  const target=origin!==document.body&&origin?.isConnected&&!origin.closest('[inert]')&&origin.getClientRects().length?origin:
    (parent&&appDialogControls(parent)[0])||$('settingsBtn');
  target?.focus({preventScroll:true});
}
function setupAppDialogs(){
  const elements=[...document.querySelectorAll('.modal, #mediaViewer')];
  const sync=new MutationObserver(changes=>{
    for(const {target} of changes){
      if(target.classList.contains('hidden'))finishAppDialog(target);
      else if(!appDialogs.some(entry=>entry.element===target))openAppDialog(target);
    }
  });
  for(const element of elements){
    element.setAttribute('role','dialog');element.setAttribute('aria-modal','true');element.tabIndex=-1;
    const heading=element.querySelector('.modal-head h2,.welcome-hero h1');
    if(heading){heading.id||=`${element.id}Title`;element.setAttribute('aria-labelledby',heading.id);}
    const close=element.querySelector('.close-btn,#viewerCloseBtn');
    if(close&&!close.hasAttribute('aria-label'))close.setAttribute('aria-label',element===els.mediaViewer?'Close viewer':'Close dialog');
    sync.observe(element,{attributes:true,attributeFilter:['class']});
  }
}


function updateVersionTuple(value=''){
  const nums=(String(value||'').match(/\d+/g)||[]).slice(0,4).map(Number);while(nums.length<4)nums.push(0);return nums;
}
function compareUpdateVersions(a,b){
  const aa=updateVersionTuple(a),bb=updateVersionTuple(b);for(let i=0;i<4;i++){if(aa[i]!==bb[i])return aa[i]>bb[i]?1:-1}return 0;
}
function renderOnlineUpdate(d={}){
  if(!els.onlineUpdateStatus)return;
  const latest=String(d.latest_version||d.installed_version||d.current_version||UI_VERSION).replace(/^v/i,'').trim()||UI_VERSION;
  const installed=String(d.installed_version||d.current_version||d.version||UI_VERSION).replace(/^v/i,'').trim()||UI_VERSION;
  const runtime=String(d.runtime_version||d.version||'').replace(/^v/i,'').trim();
  const effectiveCurrent=compareUpdateVersions(installed,UI_VERSION)>=0?installed:UI_VERSION;
  const runtimeMismatch=!!d.runtime_mismatch||(runtime&&compareUpdateVersions(runtime,installed)!==0)||compareUpdateVersions(installed,UI_VERSION)!==0;
  const available=compareUpdateVersions(latest,effectiveCurrent)>0;
  state.onlineUpdate={...d,latest_version:latest,installed_version:installed,runtime_version:runtime,update_available:available,runtime_mismatch:runtimeMismatch};
  if(d.online_feed===false){els.onlineUpdateStatus.textContent='Private development build';els.onlineUpdateDetail.textContent='No public update channel is configured. Manual Setup EXE updates remain available.';els.installOnlineUpdateBtn.disabled=true;$('aboutBtn')?.classList.remove('update-available');els.onlineReleaseNotes?.classList.add('hidden');return;}
  if(runtimeMismatch&&!available){
    els.onlineUpdateStatus.textContent='Runtime restart required';
    els.onlineUpdateDetail.textContent=`Installed v${installed} • backend ${runtime?`v${runtime}`:'version unknown'} • UI v${UI_VERSION}. NewzDeck will not offer the installed release as an update.`;
    els.installOnlineUpdateBtn.disabled=true;$('aboutBtn')?.classList.remove('update-available');els.onlineReleaseNotes?.classList.add('hidden');return;
  }
  if(d.feed_error&&!d.latest_version){els.onlineUpdateStatus.textContent='Update check unavailable';els.onlineUpdateDetail.textContent=d.feed_error;els.installOnlineUpdateBtn.disabled=true;$('aboutBtn')?.classList.remove('update-available');return;}
  els.onlineUpdateStatus.textContent=available?`NewzDeck v${latest} available`:`NewzDeck v${effectiveCurrent} is current`;
  if(available){
    const verified=!!d.verified_download;els.onlineUpdateDetail.textContent=verified?`Verified installer ready${d.installer_size?` • ${formatBytes(d.installer_size)}`:''}`:'Release found, but no SHA-256 checksum is published yet.';
    els.installOnlineUpdateBtn.disabled=!verified;$('aboutBtn')?.classList.toggle('update-available',true);
  }else{
    const checked=d.checked_at?`Checked ${new Date(Number(d.checked_at)*1000).toLocaleString()}`:'No newer release found.';
    els.onlineUpdateDetail.textContent=d.feed_error?`${checked} • Feed refresh failed; the installed version is still current.`:checked;
    els.installOnlineUpdateBtn.disabled=true;$('aboutBtn')?.classList.remove('update-available');
  }
  const notes=String(d.release_notes||'').trim();if(notes&&available){els.onlineReleaseNotes.classList.remove('hidden');els.onlineReleaseNotes.innerHTML=`<b>Release notes</b><p>${escapeHtml(notes.slice(0,3000)).replace(/\n/g,'<br>')}</p>`}else els.onlineReleaseNotes.classList.add('hidden');
}
async function checkOnlineUpdates(force=false,{quiet=false}={}){
  if(PORTABLE_EDITION)return null;
  if(els.checkUpdatesBtn){els.checkUpdatesBtn.disabled=true;if(!quiet)els.checkUpdatesBtn.textContent='Checking…'}
  try{const d=await api(`/api/update/status?online=1${force?'&force=1':''}`);renderOnlineUpdate(d);return d}catch(e){if(!quiet)toast(e.message,'error');if(els.onlineUpdateStatus){els.onlineUpdateStatus.textContent='Update check unavailable';els.onlineUpdateDetail.textContent=e.message}return null}finally{if(els.checkUpdatesBtn){els.checkUpdatesBtn.disabled=false;els.checkUpdatesBtn.textContent='Check now'}}
}
function beginManagedUpdateUiExit(resultEl,message){
  if(resultEl){resultEl.className='test-result';resultEl.textContent=message||'Update ready. Closing NewzDeck and handing off to Setup…'}
  // v3.6.92 launches the checksum-verified Setup directly. window.close() is an
  // immediate best-effort path; Setup invokes the installed NewzDeck launcher
  // after overlay to close any Chromium app-mode window that remains open.
  setTimeout(()=>{try{window.close()}catch{}},180);
}
async function installOnlineUpdate(){
  if(!state.onlineUpdate?.update_available)return;
  els.installOnlineUpdateBtn.disabled=true;els.onlineUpdateResult.className='test-result';els.onlineUpdateResult.textContent='Downloading and verifying the NewzDeck installer…';
  try{const d=await api('/api/update/online-install',{});if(d.handoff)beginManagedUpdateUiExit(els.onlineUpdateResult,d.message);else{els.onlineUpdateResult.className='test-result';els.onlineUpdateResult.textContent=d.message||'Verified update installer is ready.'}}
  catch(e){els.onlineUpdateResult.className='test-result error';els.onlineUpdateResult.textContent=e.message;els.installOnlineUpdateBtn.disabled=!state.onlineUpdate?.verified_download}
}
async function openAboutModal(){
  openAppDialog(els.aboutModal);
  els.updateResult.className='test-result hidden';els.updateResult.textContent='';els.onlineUpdateResult.className='test-result hidden';els.onlineUpdateResult.textContent='';
  try{
    const d=await api('/api/update/status');
    const installed=String(d.installed_version||d.current_version||d.version||UI_VERSION).replace(/^v/i,'').trim()||UI_VERSION;
    const runtime=String(d.runtime_version||d.version||'').replace(/^v/i,'').trim();
    const mismatch=!!d.runtime_mismatch||(runtime&&compareUpdateVersions(runtime,installed)!==0)||compareUpdateVersions(installed,UI_VERSION)!==0;
    if(els.aboutVersion)els.aboutVersion.textContent=`v${installed}`;
    els.aboutInstallStatus.textContent=d.installed?'Installed Windows app':'Portable app';
    els.aboutRuntimeStatus.textContent=mismatch?'Runtime version mismatch':(d.private_runtime?'Private Python runtime ready':'Runtime bootstrap required');
    if(els.aboutRuntimeVersion)els.aboutRuntimeVersion.textContent=mismatch?`Installed v${installed} • backend ${runtime?`v${runtime}`:'unknown'} • UI v${UI_VERSION}`:`Backend v${runtime||installed} matches installed v${installed}.`;
    els.aboutInstallPath.textContent=d.app_dir||'';els.aboutInstallPath.title=d.app_dir||'';
    els.aboutDataPath.textContent=d.data_dir||'';els.aboutDataPath.title=d.data_dir||'';
    els.updatePackageInput.disabled=PORTABLE_EDITION;els.installUpdateBtn.disabled=PORTABLE_EDITION||!els.updatePackageInput.files?.[0];
  }catch(e){if(els.aboutVersion)els.aboutVersion.textContent=`v${UI_VERSION}`;toast(e.message,'error')}
  checkOnlineUpdates(false,{quiet:true});
}
function closeAboutModal(){closeAppDialog(els.aboutModal)}
async function installSelectedUpdate(){
  const file=els.updatePackageInput.files?.[0];if(!file)return;
  if(!/^(NewzDeck|UsenetBrowser).*Setup.*\.exe$/i.test(file.name)&&!/^NewzDeckSetup.*\.exe$/i.test(file.name)){toast('Select a NewzDeckSetup.exe package.','error');return}
  els.installUpdateBtn.disabled=true;els.updateResult.className='test-result';els.updateResult.textContent='Staging update package…';
  try{
    const r=await fetch('/api/update/install',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(file.name)},body:file});
    let d={};try{d=await r.json()}catch{}
    if(!r.ok)throw new Error(d.error||`Update failed (${r.status})`);
    if(d.handoff)beginManagedUpdateUiExit(els.updateResult,d.message);else{els.updateResult.className='test-result';els.updateResult.textContent=d.message||'Update package staged.'}
  }catch(e){els.updateResult.className='test-result error';els.updateResult.textContent=e.message;els.installUpdateBtn.disabled=false}
}

$('manageProvidersBtn').onclick=openProviderModal;$('settingsBtn').onclick=()=>openSettingsModal('general');$('aboutBtn').onclick=openAboutModal;els.aboutCloseBtn.onclick=closeAboutModal;els.aboutModal.addEventListener('click',e=>{if(e.target===els.aboutModal)closeAboutModal()});els.openDataFolderBtn.onclick=async()=>{try{await api('/api/app/open-data',{})}catch(e){toast(e.message,'error')}};if(els.checkUpdatesBtn)els.checkUpdatesBtn.onclick=()=>checkOnlineUpdates(true);if(els.installOnlineUpdateBtn)els.installOnlineUpdateBtn.onclick=installOnlineUpdate;els.updatePackageInput.onchange=()=>{const f=els.updatePackageInput.files?.[0];els.updatePackageName.textContent=f?`${f.name} • ${formatBytes(f.size)}`:'No package selected';els.installUpdateBtn.disabled=!f};els.installUpdateBtn.onclick=installSelectedUpdate;document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeProviderModal());els.providerModal.addEventListener('click',e=>{if(e.target===els.providerModal)closeProviderModal()});$('newProviderBtn').onclick=newProvider;$('providerRole').onchange=()=>{if($('providerRole').value==='recovery'){$('providerUseBrowsing').checked=false;$('providerUsePreviews').checked=false;$('providerUseDownloads').checked=false;$('providerUseRecovery').checked=true}};
$('settingsBrowser')?.addEventListener('change',renderBrowserAvailability);
$('settingsPrivateBrowsing')?.addEventListener('change',renderBrowserAvailability);
$('easynewsGlobalSearchBtn')?.addEventListener('click',()=>openEasynewsSearch());
$('easynewsOpenBtn')?.addEventListener('click',launchEasynewsSearch);
$('easynewsCopyQueryBtn')?.addEventListener('click',()=>{
  const query=$('easynewsSearchQuery').value.trim();
  if(query)void copyText(query);
});
$('easynewsCompareNzbBtn')?.addEventListener('click',()=>$('easynewsCompareNzbInput')?.click());
$('easynewsCompareNzbInput')?.addEventListener('change',e=>{
  const file=e.target.files?.[0];
  e.target.value='';
  if(!file)return;
  const ctx=state.easynewsContext;
  $('easynewsSearchDialog')?.close();
  if(ctx?.group&&ctx?.members?.length){
    void reviewArchiveNzb(ctx.group,ctx.members,file,ctx.compareButton||$('easynewsGlobalSearchBtn'));
  }
});
$('settingsRelaunchBrowser')?.addEventListener('click',relaunchDesktopBrowser);
els.settingsCloseBtn.onclick=requestCloseSettings;els.settingsCancelBtn.onclick=closeSettingsModal;els.settingsSaveBtn.onclick=saveSettingsModal;els.settingsModal.addEventListener('click',e=>{if(e.target===els.settingsModal)void requestCloseSettings()});document.querySelectorAll('[data-settings-tab]').forEach(b=>b.onclick=()=>{switchSettingsTab(b.dataset.settingsTab);if(b.dataset.settingsTab==='background')refreshServiceSettings()});$('settingsChooseFolderBtn').onclick=settingsChooseDownloadFolder;$('settingsChooseWatchFolderBtn').onclick=settingsChooseWatchFolder;if($('settingsConfigBackupBtn'))$('settingsConfigBackupBtn').onclick=createConfigurationBackup;if($('settingsCompleteBackupBtn'))$('settingsCompleteBackupBtn').onclick=createCompleteBackup;if($('settingsRestoreBrowseBtn'))$('settingsRestoreBrowseBtn').onclick=()=>$('settingsRestoreInput').click();if($('settingsRestoreInput'))$('settingsRestoreInput').onchange=()=>inspectRestoreBackupFile($('settingsRestoreInput').files?.[0]);if($('settingsApplyRestoreBtn'))$('settingsApplyRestoreBtn').onclick=applyRestoreBackup;if($('settingsRestoreClearBtn'))$('settingsRestoreClearBtn').onclick=clearRestoreBackupSelection;$('settingsClearThumbCacheBtn').onclick=async()=>{const done=beginButtonActivity($('settingsClearThumbCacheBtn'),'Clearing thumbnails…');try{cancelBackgroundDetails();state.thumbQueue=[];state.thumbQueued.clear();const r=await api('/api/cache/clear',{});state.imageThumbCache.clear();state.videoThumbCache.clear();state.imageThumbPromises.clear();state.videoThumbPromises.clear();if(r.cache_generation)state.mediaCacheGeneration=r.cache_generation;for(const a of state.articles){if(a){delete a.cached_thumbnail_url;delete a.cached_thumbnail_token;}}if(state.selectedGroup)renderArticles({preserveScroll:true,reason:'thumb-cache-clear'});const warn=Number(r.errors||0)>0?` (${Number(r.errors)} file(s) could not be removed — close open viewers or retry)`:'';toast(`Cleared ${Number(r.removed||0).toLocaleString()} cached thumbnails.${warn}`,Number(r.errors||0)>0?'error':'success')}catch(e){toast(e.message,'error')}finally{done()}};$('settingsClearPreviewCacheBtn').onclick=async()=>{const done=beginButtonActivity($('settingsClearPreviewCacheBtn'),'Clearing previews…');try{cancelBackgroundDetails();clearTimeout(state.viewerPreloadTimer);state.viewerPreloadTimer=null;viewerPreloadController?.abort();clearViewerDecodedCache();const r=await api('/api/cache/preview/clear',{});state.previewCache.clear();state.previewPromises.clear();if(r.cache_generation)state.mediaCacheGeneration=r.cache_generation;resetPreview();const warn=Number(r.errors||0)>0?` (${Number(r.errors)} file(s) still in use)`:'';toast(`Cleared ${Number(r.removed||0).toLocaleString()} cached preview file${Number(r.removed||0)===1?'':'s'} (${formatBytes(Number(r.removed_bytes||0))}).${warn}`,Number(r.errors||0)>0?'error':'success')}catch(e){toast(e.message,'error')}finally{done()}};$('settingsRebuildHeaderIndexBtn')?.addEventListener('click',async()=>{const btn=$('settingsRebuildHeaderIndexBtn'),done=beginButtonActivity(btn,'Rebuilding…');try{const r=await api('/api/header-index/rebuild',{});await refreshHeaderIndexStatus({group:state.selectedGroup});toast(r.ok?'Local header index rebuilt cleanly.':`Rebuild check: ${r.integrity}`,r.ok?'success':'error')}catch(e){toast(e.message,'error')}finally{done()}});$('settingsClearHeaderIndexBtn')?.addEventListener('click',async()=>{const btn=$('settingsClearHeaderIndexBtn'),done=beginButtonActivity(btn,'Clearing…');try{const r=await api('/api/header-index/clear',{});await refreshHeaderIndexStatus({group:state.selectedGroup});toast(`Cleared ${Number(r.removed_articles||0).toLocaleString()} locally indexed headers. Bookmarks and downloads are untouched.`,'success')}catch(e){toast(e.message,'error')}finally{done()}});$('toggleGroupIndexBtn')?.addEventListener('click',toggleCurrentGroupHeaderIndex);$('searchLocalIndexBtn')?.addEventListener('click',()=>searchLocalHeaderIndex());$('settingsOpenDataBtn').onclick=async()=>{try{await api('/api/app/open-data',{})}catch(e){toast(e.message,'error')}};$('settingsProvidersBtn').onclick=async()=>{if(await requestCloseSettings())openProviderModal()};$('settingsDiagnosticsBtn').onclick=async()=>{if(await requestCloseSettings())openHealth('diagnostics')};if($('installServiceBtn'))$('installServiceBtn').onclick=installBackgroundService;if($('startServiceBtn'))$('startServiceBtn').onclick=()=>serviceSettingsControl('start');if($('stopServiceBtn'))$('stopServiceBtn').onclick=()=>serviceSettingsControl('stop');if($('restartServiceBtn'))$('restartServiceBtn').onclick=()=>serviceSettingsControl('restart');if($('repairServiceBtn'))$('repairServiceBtn').onclick=()=>serviceSettingsControl('repair');if($('launchTrayBtn'))$('launchTrayBtn').onclick=()=>serviceSettingsControl('launch_tray');if($('settingsTrayAutostart'))$('settingsTrayAutostart').onchange=async()=>{try{const r=await api('/api/service/control',{action:'tray_autostart',enabled:$('settingsTrayAutostart').checked});renderServiceSettings(r)}catch(e){toast(e.message,'error')}};
els.providerSelect.onchange=()=>{const oldGroup=state.selectedGroup,oldProvider=state.providerId;stopBrowse({render:false});if(oldGroup)endGroupVisit(oldGroup,oldProvider);if(state.groupSearchJob&&['queued','scanning','cancelling'].includes(state.groupSearchJob.status))api('/api/group-search/cancel',{id:state.groupSearchJob.id}).catch(()=>{});if(state.groupSearchPollTimer){clearInterval(state.groupSearchPollTimer);state.groupSearchPollTimer=null}closeMediaViewer();state.providerId=els.providerSelect.value;catalogueBeforeSearch=null;state.groups=[];state.groupsTotal=0;state.trackedGroupStatus={};startTrackedGroupRefresh();state.selectedGroup='';state.articles=[];state.nameResolutionAttempted.clear();state.nameResolutionFailures.clear();state.nameResolutionDeferred.clear();state.nameResolutionBackoffUntil=0;state.nameResolutionAutoRemaining=24;clearTimeout(state.nameResolutionTimer);state.nameResolutionTimer=null;clearNameResolutionResultRenderQueue();state.selectedArticleKey='';state.selectedItems.clear();state.selectionAnchorKey='';state.articlePage=1;state.articlePaging=null;state.loadedPages.clear();state.articleSearchTerm='';state.searchMode=false;state.groupSearchJob=null;state.continuousLoading=false;state.activeBrowserTabId='';els.articleSearch.value='';state.galleryGeneration++;state.thumbQueue=[];state.thumbQueued.clear();renderBrowserTabs();saveUiSettings();updateProviderState();renderGroups();els.groupsMoreWrap.classList.add('hidden');els.articleTitle.textContent='Articles';els.articleEyebrow.classList?.remove('is-search');els.articleEyebrow.textContent='NO GROUP SELECTED';els.articleSummary.classList.add('hidden');els.entireGroupSearchBtn.disabled=true;updateArticlePaging();resetPreview();renderArticles({preserveScroll:false,reason:'provider-change'});};
$('groupSearchBtn').onclick=()=>loadGroups();els.groupAllBtn.onclick=()=>{state.groupMode='all';renderGroups()};els.groupFavoritesBtn.onclick=()=>{state.groupMode='favorites';renderGroups()};els.groupRecentBtn.onclick=()=>{state.groupMode='recent';renderGroups()};if(els.newBookmarkFolderBtn)els.newBookmarkFolderBtn.onclick=createBookmarkFolder;if(els.clearRecentBtn)els.clearRecentBtn.onclick=clearCurrentProviderRecentGroups;
$('refreshGroupsBtn').onclick=()=>loadGroups({refresh:true});els.groupSearch.addEventListener('keydown',e=>{if(e.key==='Enter')loadGroups()});let groupSearchDebounce=null;els.groupSearch.addEventListener('input',()=>{clearTimeout(groupSearchDebounce);groupSearchDebounce=setTimeout(()=>loadGroups(),280)});els.groupSort.onchange=()=>loadGroups();els.loadMoreGroupsBtn.onclick=()=>loadGroups({append:true});
$('refreshArticlesBtn').onclick=()=>state.searchMode?(state.groupSearchJob?.source==='local_index'?searchLocalHeaderIndex(state.articlePage):loadEntireGroupSearchResults(state.articlePage)):leaveBrowsePositionMode({refresh:true})||loadArticles({page:state.articlePage,append:false,refresh:true});els.articleLimit.onchange=()=>{state.articlePage=1;saveGroupPreferences({article_limit:Number(els.articleLimit.value)});if(state.searchMode){if(state.groupSearchJob?.source==='local_index')searchLocalHeaderIndex(1);else loadEntireGroupSearchResults(1)}else loadArticles({page:1,append:false})};els.articleSort.onchange=()=>{state.mediaSetStreamAnchors.clear();changeArticleSort()};els.contentFilter.onchange=()=>{
  if(isAllPostsMode())state.nameResolutionAutoRemaining=Math.max(state.nameResolutionAutoRemaining,24);
  state.activeMediaSetKey='';
  resetPreview();
  saveGroupPreferences({content_filter:els.contentFilter.value});
  renderArticles({preserveScroll:false,reason:'show-filter'});
  scheduleBackgroundDetails(100);
};$('stopBrowseBtn')?.addEventListener('click',stopBrowse);els.galleryViewBtn.onclick=()=>setView('gallery');els.listViewBtn.onclick=()=>setView('list');

let mediaWindowFrame=0;
function scheduleMediaWindowPaint(){
  if(mediaWindowFrame)return;
  mediaWindowFrame=requestAnimationFrame(()=>{
    mediaWindowFrame=0;
    paintMediaWindow(galleryWindow);
    paintMediaWindow(relatedMediaWindow);
  });
}
function captureMediaWindowAnchor(window){
  if(!window?.host.isConnected)return null;
  const root=window.root.getBoundingClientRect();
  for(const node of window.host.children){
    const key=node.dataset.articleKey||node.dataset.setKey;
    if(!key)continue;
    const rect=node.getBoundingClientRect();
    if(rect.bottom>root.top&&rect.top<root.bottom)return {key,offset:rect.top-root.top};
  }
  return null;
}
const mediaWindowResizeObserver=new ResizeObserver(scheduleMediaWindowPaint);
mediaWindowResizeObserver.observe(els.articlesList);
mediaWindowResizeObserver.observe(els.previewContent);
function onBrowseScrollPerformance(){
  cancelBackgroundDetails();
  const now=performance.now(),top=els.articlesList.scrollTop,dt=Math.max(16,now-Number(state.lastBrowseScrollPerfTs||now)),raw=(top-Number(state.lastBrowseScrollTop||top))/dt;state.browseScrollVelocity=state.browseScrollVelocity*.65+raw*.35;if(Math.abs(raw)>.015)state.browseScrollDirection=raw>=0?1:-1;state.lastBrowseScrollTop=top;state.lastBrowseScrollPerfTs=now;state.lastBrowseScrollTs=Date.now();scheduleMediaWindowPaint();scheduleThumbnailDemandScan();scheduleCatalogue();scheduleBrowsingMemoryTrim();scheduleRelatedSetCoverResume();scheduleRelatedSetCoverActivation(140);
}
els.articlesList.addEventListener('scroll',onBrowseScrollPerformance,{passive:true});
els.articlesList.addEventListener('scroll',scheduleBrowsePositionSave,{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelBackgroundDetails();persistBrowsePosition()}
  else{scheduleBackgroundDetails();scheduleCatalogue();updateBrowseLiveStatus()}
});
// Closing the window: keep the position locally, and send unsaved tab changes if the revision is known.
function saveBrowsePositionOnExit(){
  persistBrowsePosition({save:false});
  const snapshot=uiSettingsSnapshot();
  if(!browserTabsRevision||JSON.stringify(snapshot.browser_tabs)===JSON.stringify(lastUiSettings.browser_tabs)&&!('browser_tabs' in pendingUiSettings))return false;
  api('/api/settings/save',{browser_tabs:snapshot.browser_tabs,active_browser_tab:snapshot.active_browser_tab,browser_tabs_revision:browserTabsRevision},{keepalive:true}).catch(()=>{});
  return true;
}
window.addEventListener('pagehide',event=>{if(!event.persisted)saveBrowsePositionOnExit();cancelBrowseSession({keepalive:true})});
els.previewContent?.addEventListener('scroll',()=>{scheduleMediaWindowPaint();scheduleRelatedSetCoverActivation(40)},{passive:true});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.activeView==='browse')scheduleRelatedSetCoverActivation()});
els.thumbnailSize.onchange=()=>{state.thumbnailSize=els.thumbnailSize.value;applyThumbnailSize();saveGroupPreferences({thumbnail_size:state.thumbnailSize});renderArticles()};els.continuousBrowseBtn.onclick=()=>{state.continuousMode=!state.continuousMode;updateContinuousButton();saveGroupPreferences({continuous_browse:state.continuousMode});updateArticlePaging();renderArticles()};els.groupRelatedBtn.onclick=()=>{state.groupRelatedMedia=!state.groupRelatedMedia;state.activeMediaSetKey='';state.mediaSetStreamAnchors.clear();resetMediaSetIndex();recalculatePreviewConcurrency();updateGroupRelatedButton();saveUiSettings();renderArticles({preserveScroll:false})};els.binaryPackagesBtn.onclick=()=>{if(state.groupBinarySets)return;state.groupBinarySets=true;state.nameResolutionAutoRemaining=Math.max(state.nameResolutionAutoRemaining,24);state.expandedBinarySets.clear();updateBrowseModeControls();saveUiSettings();renderArticles({preserveScroll:false})};els.rawPostsBtn.onclick=()=>{if(!state.groupBinarySets)return;state.groupBinarySets=false;state.expandedBinarySets.clear();updateBrowseModeControls();saveUiSettings();renderArticles({preserveScroll:false})};els.mutedPostersBtn.onclick=()=>{state.showBlockedPosters=!state.showBlockedPosters;updateMutedPostersButton();renderArticles()};
$('archiveCompleteness').onchange=event=>setArchiveCompleteness(event.target.value);
if(els.articleStatusFilter)els.articleStatusFilter.onchange=()=>{state.articleStatusFilter=els.articleStatusFilter.value;renderArticles({preserveScroll:true});saveGroupPreferences({status_filter:state.articleStatusFilter})};if(els.jumpFirstUnseenBtn)els.jumpFirstUnseenBtn.onclick=jumpToFirstUnseen;if(els.markAllSeenBtn)els.markAllSeenBtn.onclick=markAllCurrentGroupSeen;if(els.markSelectedSeenBtn)els.markSelectedSeenBtn.onclick=()=>markSelectedSeen(true);if(els.markSelectedUnseenBtn)els.markSelectedUnseenBtn.onclick=()=>markSelectedSeen(false);
if(els.spamFilterLevel)els.spamFilterLevel.onchange=()=>setSpamFilterLevel(Number(els.spamFilterLevel.value));
if(els.showFilteredSpamBtn)els.showFilteredSpamBtn.onclick=()=>{
  state.showFilteredSpam=!state.showFilteredSpam;
  renderArticles();
};
els.articleSearch.addEventListener('input',()=>scheduleLocalSearch(els.articleSearch.value));els.articleSearch.addEventListener('focus',showArticleSearchHistory);els.articleSearch.addEventListener('blur',hideArticleSearchHistory);window.addEventListener('resize',()=>{if(!els.articleSearchHistory?.classList.contains('hidden'))positionArticleSearchHistory()});document.querySelector('.media-browser-toolbar')?.addEventListener('scroll',()=>{if(!els.articleSearchHistory?.classList.contains('hidden'))positionArticleSearchHistory()},{passive:true});els.articleSearch.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.articleSearchTerm){e.preventDefault();clearArticleSearch();return}if(e.key==='Enter'){e.preventDefault();clearTimeout(state.articleSearchTimer);applyLocalSearch(els.articleSearch.value,{commit:true});els.articleSearchHistory?.classList.add('hidden')}});els.clearArticleSearchBtn.onclick=clearArticleSearch;
els.entireGroupSearchBtn.onclick=openEntireGroupSearch;els.closeGroupSearchModalBtn.onclick=closeEntireGroupSearch;els.savedSearchSelect.onchange=()=>{state.activeSavedSearchId=els.savedSearchSelect.value;const x=state.savedSearches.find(v=>v.id===state.activeSavedSearchId);els.deleteSavedSearchBtn.disabled=!x;if(x)applyEntireSearchCriteria(x)};els.saveCurrentSearchBtn.onclick=saveCurrentSearch;els.deleteSavedSearchBtn.onclick=deleteSavedSearch;els.groupSearchModal.addEventListener('click',e=>{if(e.target===els.groupSearchModal)closeEntireGroupSearch()});els.resumeEntireGroupSearchBtn.onclick=resumeEntireGroupSearch;els.startEntireGroupSearchBtn.onclick=startEntireGroupSearch;els.cancelEntireGroupSearchBtn.onclick=cancelEntireGroupSearch;els.viewEntireGroupSearchResultsBtn.onclick=viewEntireGroupSearchResults;els.entireGroupSearchInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();startEntireGroupSearch()}});els.exitGroupSearchBtn.onclick=exitEntireGroupSearch;
const photoNzbInput=$('photoNzbInput');
$('photoNzbBtn').onclick=()=>{
  if(state.selectedGroup&&state.providerId)photoNzbInput.click();
  else toast('Choose the newsgroup for these photo NZBs first.','error');
};
photoNzbInput.onchange=()=>{
  const files=Array.from(photoNzbInput.files||[]);
  photoNzbInput.value='';
  browsePhotoNzbs(files);
};
els.jumpDateBtn.onclick=jumpToBrowseDate;
els.articleJumpDateInput.addEventListener('input',updateJumpDateControl);
els.articleJumpDateInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();jumpToBrowseDate()}});
$('browseModeSelect').onchange=event=>{
  const mode=event.target.value,anchor=savedBrowsePosition();
  clearBrowsePositionModes();
  if(mode==='resume')state.browseAnchorArticle=anchor;
  if(mode==='new')state.browseSinceArticle=state.groupVisitBaseline[seenKey(state.selectedGroup)]||0;
  if(mode==='latest'||mode==='new')state.browseDirection='newest';
  state.articlePaging=null;
  loadArticles({page:1,pageJump:true,refresh:mode!=='resume'});
};
els.olderArticlesBtn.onclick=()=>state.searchMode||!state.continuousMode?goToArticlePage(state.articlePage+1):loadOlderArticles();els.newerArticlesBtn.onclick=()=>goToArticlePage(state.articlePage-1);els.latestArticlesBtn.onclick=()=>leaveBrowsePositionMode()||goToArticlePage(1);els.articleSummary.addEventListener('click',event=>{if(event.target.closest?.('[data-browse-mode]'))leaveBrowsePositionMode()});els.articlePageInput.addEventListener('change',()=>goToArticlePage(els.articlePageInput.value));els.articlePageInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();goToArticlePage(els.articlePageInput.value)}});
els.clearSelectionBtn.onclick=clearSelection;els.selectVisibleBtn.onclick=selectViewport;els.selectLoadedBtn.onclick=selectAllLoaded;els.invertSelectionBtn.onclick=invertVisibleSelection;els.downloadSelectedBtn.onclick=e=>downloadItems(Array.from(state.selectedItems.values()),e.currentTarget);
els.viewerCloseBtn.onclick=closeMediaViewer;$('viewerMoreBtn').onclick=()=>setViewerToolsOpen(!$('viewerTools').classList.contains('open'));els.mediaViewer.addEventListener('pointerdown',event=>{if(!event.target.closest('#viewerTools,#viewerMoreBtn'))setViewerToolsOpen(false)});els.viewerPrevBtn.onclick=()=>navigateViewer(-1);els.viewerNextBtn.onclick=()=>navigateViewer(1);els.viewerFitBtn.onclick=()=>setViewerFit(true);els.viewerFillBtn.onclick=setViewerFill;els.viewerActualBtn.onclick=setViewerActual;els.viewerZoomOutBtn.onclick=()=>zoomViewer(-.25);els.viewerZoomInBtn.onclick=()=>zoomViewer(.25);els.viewerRotateBtn.onclick=rotateViewer;els.viewerSetBtn.onclick=toggleViewerSet;els.viewerInfoBtn.onclick=toggleViewerInfo;els.viewerSelectBtn.onclick=toggleViewerSelection;els.viewerQueueBtn.onclick=e=>{const a=viewerCurrentArticle();if(a)downloadItems([a],e.currentTarget)};els.mediaViewer.addEventListener('click',e=>{if(e.target===els.mediaViewer)closeMediaViewer()});els.viewerStage.addEventListener('wheel',viewerWheel,{passive:false});els.viewerStage.addEventListener('pointerdown',viewerPointerDown);els.viewerStage.addEventListener('pointermove',viewerPointerMove);els.viewerStage.addEventListener('pointerup',viewerPointerUp);els.viewerStage.addEventListener('pointercancel',viewerPointerUp);els.viewerStage.addEventListener('dblclick',e=>{if(viewerCurrentArticle()?.media?.kind!=='image')return;e.preventDefault();state.viewerMode==='fit'?setViewerActual():setViewerFit(true)});

// ---- v2.4.0 Discover ------------------------------------------------------
function discoverSourceName(item){return String(item?.provider||'').toLowerCase()==='tmdb'?'TMDB':'Metadata'}
function discoverDateText(item){const d=item?.next_episode?.date||item?.date||item?.release_date||'';return d?autoFmtDate(d):(item?.year||'Date unknown')}
function discoverRatingText(item){const r=Number(item?.rating);return Number.isFinite(r)&&r>0?`${r.toFixed(1)}/10`:''}
function discoverLibraryBadge(item){const s=item?.library_status||{};if(!s.in_library)return '';if(s.wanted)return '<span class="discover-status wanted">WANTED</span>';if(s.has_file)return '<span class="discover-status library">IN LIBRARY</span>';return `<span class="discover-status monitored">${s.monitored?'MONITORED':'IN LIBRARY'}</span>`}
function discoverRegister(item){state.discoverItems.push(item);return state.discoverItems.length-1}
function discoverPosterMarkup(item,{eager=false}={}){if(item?.poster_url)return `<img loading="${eager?'eager':'lazy'}" decoding="async" fetchpriority="${eager?'high':'low'}" src="${escapeHtml(item.poster_url)}" alt="${escapeHtml(item.title||'Poster')}">`;const words=String(item?.title||'NewzDeck').split(/\s+/).slice(0,5).join(' ');return `<div class="discover-poster-fallback"><span>${item?.kind==='tv'?'TV':'MOVIE'}</span><strong>${escapeHtml(words)}</strong><em>${item?.year||''}</em></div>`}
function discoverCard(item){const i=discoverRegister(item),genres=(item.genres||[]).slice(0,2).join(' • '),date=item.next_episode?.date?`Next ${discoverDateText(item)}`:discoverDateText(item),liked=item.liked?' active':'';return `<article class="discover-card" data-discover-detail="${i}"><div class="discover-card-poster">${discoverPosterMarkup(item)}<span class="discover-kind ${item.kind==='tv'?'tv':'movie'}">${item.kind==='tv'?'TV':'MOVIE'}</span>${discoverLibraryBadge(item)}<div class="discover-card-hover"><button class="primary-btn compact" data-discover-open="${i}">Details</button><button class="secondary-btn compact" data-discover-quick-add="${i}" ${(item.library_status||{}).in_library?'disabled title="Already in library"':''} data-icon="plus">Add</button></div></div><div class="discover-card-copy"><h3 title="${escapeHtml(item.title||'')}">${escapeHtml(item.title||'Untitled')}</h3><p><span>${escapeHtml(String(date||''))}</span>${discoverRatingText(item)?`<b>${discoverRatingText(item)}</b>`:''}</p>${genres?`<small>${escapeHtml(genres)}</small>`:`<small>${escapeHtml(discoverSourceName(item))}${item.vote_count?` • ${Number(item.vote_count).toLocaleString()} votes`:''}</small>`}<div class="discover-card-actions"><button class="discover-icon-btn${liked}" data-discover-like="${i}" aria-label="More like this" title="More like this"><i class="ui-icon heart" aria-hidden="true"></i></button><button class="discover-icon-btn" data-discover-hide="${i}" aria-label="Not interested" title="Not interested"><i class="ui-icon close" aria-hidden="true"></i></button></div></div></article>`}
function discoverDetailKey(item){return `${item?.kind||'movie'}:${item?.tmdb_id||item?.metadata_id||item?.title||''}`}
function pruneDiscoverDetailCache(){
  const now=Date.now();
  for(const [key,entry] of state.discoverDetailCache){
    if(entry.expires<=now)state.discoverDetailCache.delete(key);
  }
}
function storeDiscoverDetail(key,value){
  pruneDiscoverDetailCache();
  const cache=state.discoverDetailCache;
  cache.delete(key);
  cache.set(key,{value,expires:Date.now()+600000});
  if(cache.size>100)cache.delete(cache.keys().next().value);
}
function discoverCachedDetail(item){
  pruneDiscoverDetailCache();
  const cache=state.discoverDetailCache,key=discoverDetailKey(item),entry=cache.get(key);
  if(!entry)return null;
  cache.delete(key);cache.set(key,entry);
  return entry.value;
}
function discoverDetailRequestPayload(item,interaction='open'){return {provider:'tmdb',metadata_id:item.metadata_id||item.tmdb_id,tmdb_id:item.tmdb_id,kind:item.kind,title:item.title,year:item.year,interaction}}
function fetchDiscoverDetail(item,{force=false,prefetch=false}={}){if(!item)return Promise.reject(new Error('Discover item is missing'));const key=discoverDetailKey(item),cached=!force&&discoverCachedDetail(item);if(cached)return Promise.resolve(cached);const existing=state.discoverDetailInflight[key];if(existing){if(!prefetch&&existing.prefetch){return existing.promise.then(value=>api('/api/discover/detail',discoverDetailRequestPayload(item,'open'),{timeoutMs:3500,timeoutMessage:'NewzDeck could not record this Discover view.'}).then(d=>{const next=d.item||value;storeDiscoverDetail(key,next);return next}).catch(()=>value))}return existing.promise}const interaction=prefetch?'prefetch':'open';const p=api('/api/discover/detail',discoverDetailRequestPayload(item,interaction),{timeoutMs:10000,timeoutMessage:'TMDB title details took too long. NewzDeck stopped waiting so Discover can recover.'}).then(d=>{const value=d.item||item;storeDiscoverDetail(key,value);return value}).finally(()=>{if(state.discoverDetailInflight[key]?.promise===p)delete state.discoverDetailInflight[key]});state.discoverDetailInflight[key]={promise:p,prefetch:!!prefetch};return p}
function scheduleDiscoverDetailPrefetch(item,element){if(!item||discoverCachedDetail(item))return;const key=discoverDetailKey(item);clearTimeout(state.discoverDetailPrefetchTimers[key]);state.discoverDetailPrefetchTimers[key]=setTimeout(()=>{delete state.discoverDetailPrefetchTimers[key];if(element&&!element.matches(':hover,:focus-within'))return;if(state.discoverDetailPrefetchActive>=state.discoverDetailPrefetchLimit)return;state.discoverDetailPrefetchActive++;fetchDiscoverDetail(item,{prefetch:true}).catch(()=>{}).finally(()=>{state.discoverDetailPrefetchActive=Math.max(0,state.discoverDetailPrefetchActive-1)})},650)}
function cancelDiscoverDetailPrefetch(item){const key=discoverDetailKey(item);clearTimeout(state.discoverDetailPrefetchTimers[key]);delete state.discoverDetailPrefetchTimers[key]}
function discoverWireCards(){document.querySelectorAll('[data-discover-detail]').forEach(c=>{const item=state.discoverItems[Number(c.dataset.discoverDetail)];c.onclick=e=>{if(e.target.closest('button'))return;openDiscoverDetail(item)};c.onmouseenter=()=>scheduleDiscoverDetailPrefetch(item,c);c.onmouseleave=()=>cancelDiscoverDetailPrefetch(item)});document.querySelectorAll('[data-discover-open]').forEach(b=>b.onclick=e=>{e.stopPropagation();openDiscoverDetail(state.discoverItems[Number(b.dataset.discoverOpen)])});document.querySelectorAll('[data-discover-quick-add]').forEach(b=>b.onclick=e=>{e.stopPropagation();openDiscoverDetail(state.discoverItems[Number(b.dataset.discoverQuickAdd)],{focusAdd:true})});document.querySelectorAll('[data-discover-like]').forEach(b=>b.onclick=e=>{e.stopPropagation();discoverPreference('like',state.discoverItems[Number(b.dataset.discoverLike)],b)});document.querySelectorAll('[data-discover-hide]').forEach(b=>b.onclick=e=>{e.stopPropagation();discoverPreference('hide',state.discoverItems[Number(b.dataset.discoverHide)],b)})}
function discoverFiltered(items){const hide=$('discoverHideLibrary')?.checked;return (items||[]).filter(x=>!(hide&&(x.library_status||{}).in_library))}
function discoverEmpty(title,text='Try changing your filters or refreshing Discover.',retry=false){return `<div class="discover-empty"><span><i class="ui-icon film" aria-hidden="true"></i></span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${retry?'<button class="secondary-btn" type="button" data-discover-retry>Retry</button>':''}</div>`}
function discoverErrorBlock(errors){const rows=(errors||[]).filter(Boolean);return rows.length?`<div class="discover-provider-warning"><b>Discover could not load all TMDB data.</b><span>${escapeHtml(rows.slice(0,2).join(' • '))}</span></div>`:''}
function discoverSection(section){const items=discoverFiltered(section.items||[]);if(!items.length)return '';const forYouGrid=section?.id==='for_you'&&state.discoverTab==='for_you';const layout=forYouGrid?'discover-grid discover-for-you-grid':'discover-row';return `<section class="discover-section${forYouGrid?' discover-for-you-section':''}"><div class="discover-section-head"><div><h2>${escapeHtml(section.title||'Discover')}</h2><p>${escapeHtml(section.subtitle||'')}</p></div><span>${items.length} title${items.length===1?'':'s'}</span></div><div class="${layout}">${items.map(discoverCard).join('')}</div></section>`}
function renderDiscoverHome(data,mode='home'){state.discoverItems=[];let sections=data?.sections||[];if(mode==='for_you')sections=sections.filter(x=>x.id==='for_you');const featured=mode==='home'||mode==='new'?data?.featured:null;let hero='';if(featured){const i=discoverRegister(featured);hero=`<section class="discover-hero"><div class="discover-hero-poster">${discoverPosterMarkup(featured,{eager:true})}</div><div class="discover-hero-copy"><span>${mode==='new'?'NEW RELEASE SPOTLIGHT':'FEATURED FOR YOU'}</span><h2>${escapeHtml(featured.title||'')}</h2><p>${escapeHtml((featured.overview||'').slice(0,420)||'Explore this title in NewzDeck Discover.')}</p><div>${featured.year?`<b>${featured.year}</b>`:''}${discoverRatingText(featured)?`<b>${discoverRatingText(featured)}</b>`:''}${(featured.genres||[]).slice(0,3).map(g=>`<em>${escapeHtml(g)}</em>`).join('')}</div><button class="primary-btn" data-discover-open="${i}">View details</button></div></section>`}const body=sections.map(discoverSection).join('');$('discoverContent').innerHTML=discoverErrorBlock(data?.errors)+hero+(body||discoverEmpty(mode==='for_you'?'Recommendations are still learning':'No releases found'));discoverWireCards();animateDynamicSurface($('discoverContent'))}
function discoverPaginationMarkup(data,where='bottom'){const current=Math.max(1,Number(data?.page||state.discoverPage||1)),total=Math.max(1,Number(data?.total_pages||1));if(total<=1)return '';const pages=[];for(let p=Math.max(1,current-2);p<=Math.min(total,current+2);p++)pages.push(p);if(!pages.includes(1))pages.unshift(1);if(!pages.includes(total))pages.push(total);const compact=[];let prev=0;for(const p of pages){if(prev&&p-prev>1)compact.push('gap');compact.push(p);prev=p}return `<nav class="discover-pagination ${where}" aria-label="Discover pages"><div class="discover-pagination-buttons"><button class="secondary-btn compact icon-only" data-discover-page="1" ${current<=1?'disabled':''} title="First page" data-icon="first">First</button><button class="secondary-btn compact icon-only" title="Previous page" data-icon="left" data-discover-page="${current-1}" ${current<=1?'disabled':''}>Previous</button>${compact.map(p=>p==='gap'?'<span class="discover-page-gap">…</span>':`<button class="discover-page-number${p===current?' active':''}" data-discover-page="${p}" ${p===current?'aria-current="page"':''}>${p}</button>`).join('')}<button class="secondary-btn compact icon-only" title="Next page" data-icon="right" data-discover-page="${current+1}" ${current>=total?'disabled':''}>Next</button><button class="secondary-btn compact icon-only" data-discover-page="${total}" ${current>=total?'disabled':''} title="Last available page" data-icon="last">Last</button></div><label class="discover-page-jump">Page <input data-discover-page-input type="number" min="1" max="${total}" value="${current}" inputmode="numeric"> <span>of ${total}</span></label></nav>`}
function wireDiscoverPagination(){document.querySelectorAll('[data-discover-page]').forEach(b=>b.onclick=()=>changeDiscoverPage(Number(b.dataset.discoverPage||1)));document.querySelectorAll('[data-discover-page-input]').forEach(inp=>{const go=()=>changeDiscoverPage(Number(inp.value||1));inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};inp.onchange=go})}
function changeDiscoverPage(page){const max=Math.max(1,Number(document.querySelector('[data-discover-page-input]')?.max||250));const next=Math.max(1,Math.min(max,Math.round(Number(page)||1)));if(next===Number(state.discoverPage||1))return;state.discoverPage=next;els.discoverView?.scrollTo({top:0,behavior:scrollBehavior()});loadDiscover({refresh:true})}
function renderDiscoverBrowse(data,title='Results'){state.discoverItems=[];const items=discoverFiltered(data?.items||[]),total=Number(data?.total_results||items.length),page=Math.max(1,Number(data?.page||1)),pages=Math.max(1,Number(data?.total_pages||1));state.discoverPage=page;const availability=Number(data?.source_total_pages||0)>500?' available':'';const pager=discoverPaginationMarkup({...data,page,total_pages:pages},'top');$('discoverContent').innerHTML=discoverErrorBlock(data?.errors)+`<section class="discover-section discover-browse-section"><div class="discover-section-head discover-browse-head"><div><h2>${escapeHtml(title)}</h2><p>${total.toLocaleString()} matching title${total===1?'':'s'}${pages>1?` • page ${page} of ${pages}${availability}`:''}${Number(data?.page_size||0)?` • up to ${Number(data.page_size)} per page`:''}</p></div></div>${pager}${items.length?`<div class="discover-grid discover-browse-grid">${items.map(discoverCard).join('')}</div>`:discoverEmpty('No matching titles')}${discoverPaginationMarkup({...data,page,total_pages:pages},'bottom')}</section>`;discoverWireCards();wireDiscoverPagination();animateDynamicSurface($('discoverContent'))}
function discoverLoading(text='Loading Discover…'){$('discoverContent').innerHTML=`<div class="discover-loading"><span></span><h3>${escapeHtml(text)}</h3><p>Fetching TMDB metadata, artwork, and recommendations through the NewzDeck Metadata Service.</p></div>`}
async function loadDiscoverGenres(kind){kind=kind==='tv'?'tv':'movie';if((state.discoverGenres[kind]||[]).length){renderDiscoverGenreOptions(kind);return}try{const d=await metadataApi('/api/discover/genres',{kind});state.discoverGenres[kind]=d.genres||[];renderDiscoverGenreOptions(kind)}catch(e){console.warn('Discover genres unavailable',e)}}
function renderDiscoverGenreOptions(kind){const select=$('discoverGenre');if(!select)return;const prior=select.value;select.innerHTML='<option value="">Any genre</option>'+((state.discoverGenres[kind]||[]).map(g=>`<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join(''));if([...select.options].some(o=>o.value===prior))select.value=prior}
function initDiscoverControls(){const year=$('discoverYear');if(year&&year.options.length<=1){const now=new Date().getFullYear();for(let y=now+2;y>=1900;y--){const o=document.createElement('option');o.value=String(y);o.textContent=String(y);year.appendChild(o)}}loadDiscoverGenres(state.discoverTab==='tv'?'tv':'movie')}
function setDiscoverFilterVisibility(){const filtered=['tv','movies'].includes(state.discoverTab);$('discoverFilters')?.classList.toggle('hidden',!filtered);if(filtered){const kind=state.discoverTab==='tv'?'tv':'movie';$('discoverKind').value=kind;$('discoverKind').disabled=true;$('discoverReleaseTypeWrap')?.classList.toggle('hidden',kind!=='movie');loadDiscoverGenres(kind)}else $('discoverKind').disabled=false;document.querySelectorAll('#discoverTabs [data-discover-tab]').forEach(b=>b.classList.toggle('active',b.dataset.discoverTab===state.discoverTab))}
function discoverFilterPayload(kind){const sel=$('discoverGenre');return {kind,year:$('discoverYear')?.value||'',sort:$('discoverSort')?.value||'popularity',genre:sel?.value||'',genre_name:sel?.selectedOptions?.[0]?.textContent==='Any genre'?'':sel?.selectedOptions?.[0]?.textContent||'',min_rating:$('discoverMinRating')?.value||'',language:$('discoverLanguage')?.value||'',release_type:kind==='movie'?($('discoverReleaseType')?.value||''):'',page:Math.max(1,Number(state.discoverPage||1))}}
async function loadDiscover({refresh=false}={}){if(state.activeView!=='discover')return;const token=++state.discoverLoadToken;setDiscoverFilterVisibility();const q=String($('discoverSearch')?.value||'').trim();if(q){discoverLoading(`Searching for “${q}” • page ${Math.max(1,Number(state.discoverPage||1))}…`);try{const kinds=state.discoverTab==='tv'?['tv']:state.discoverTab==='movies'?['movie']:['tv','movie'];const results=await Promise.all(kinds.map(kind=>metadataApi('/api/discover/browse',{...discoverFilterPayload(kind),query:q})));if(token!==state.discoverLoadToken)return;const items=results.flatMap(x=>x.items||[]),errors=results.flatMap(x=>x.errors||[]),total=results.reduce((n,x)=>n+Number(x.total_results||0),0),pages=Math.max(1,...results.map(x=>Number(x.total_pages||1)));renderDiscoverBrowse({items,errors,total_results:total||items.length,page:Math.max(1,Number(state.discoverPage||1)),total_pages:pages,page_size:results.reduce((n,x)=>n+Number(x.page_size||0),0)||items.length},`Search results for “${q}”`)}catch(e){if(token===state.discoverLoadToken)$('discoverContent').innerHTML=discoverEmpty('Search failed',e.message,true)}return}
  if(state.discoverTab==='new'){discoverLoading('Loading new releases…');try{const data=await metadataApi('/api/discover/new',{});if(token!==state.discoverLoadToken)return;state.discover=data;renderDiscoverHome(data,'new')}catch(e){if(token===state.discoverLoadToken)$('discoverContent').innerHTML=discoverEmpty('New Releases could not load',e.message,true)}return}
  if(['home','for_you'].includes(state.discoverTab)){const mode=state.discoverTab,cached=state.discoverPayloadCache?.[mode],cachedAt=Number(state.discoverPayloadCacheTs?.[mode]||0),fresh=!!cached&&(Date.now()-cachedAt)<120000;if(cached){state.discover=cached;renderDiscoverHome(cached,mode);if(fresh&&!refresh)return}else discoverLoading(mode==='for_you'?'Building your recommendations…':'Loading Discover…');try{const data=await metadataApi('/api/discover/home',{mode});if(token!==state.discoverLoadToken)return;state.discover=data;state.discoverPayloadCache[mode]=data;state.discoverPayloadCacheTs[mode]=Date.now();renderDiscoverHome(data,mode)}catch(e){if(token===state.discoverLoadToken&&!cached)$('discoverContent').innerHTML=discoverEmpty('Discover could not load',e.message,true);else if(token===state.discoverLoadToken&&cached)console.warn('Discover refresh failed; keeping cached page',e)}return}
  const kind=state.discoverTab==='tv'?'tv':'movie';discoverLoading(`Loading ${kind==='tv'?'TV shows':'movies'} • page ${Math.max(1,Number(state.discoverPage||1))}…`);try{const data=await metadataApi('/api/discover/browse',discoverFilterPayload(kind));if(token!==state.discoverLoadToken)return;renderDiscoverBrowse(data,kind==='tv'?'Discover TV Shows':'Discover Movies')}catch(e){if(token===state.discoverLoadToken)$('discoverContent').innerHTML=discoverEmpty('Discover could not load',e.message,true)}}
function activateDiscoverTab(tab){state.discoverTab=tab||'home';state.discoverPage=1;$('discoverSearch').value='';setDiscoverFilterVisibility();loadDiscover()}
async function discoverPreference(action,item,button=null){if(!item)return;if(button)button.disabled=true;try{await metadataApi('/api/discover/preference',{action,item});state.discoverPayloadCache.for_you=null;state.discoverPayloadCacheTs.for_you=0;if(action==='hide'){state.discoverPayloadCache.home=null;state.discoverPayloadCacheTs.home=0;toast(`${item.title} hidden from Discover.`);await loadDiscover({refresh:true})}else{item.liked=action==='like';toast(action==='like'?'Recommendations updated.':'Discover preference cleared.','success');if(button)button.classList.toggle('active',action==='like')}}catch(e){toast(e.message,'error')}finally{if(button)button.disabled=false}}
function discoverFacts(item){const facts=[];if(item.year)facts.push(String(item.year));if(item.certification)facts.push(String(item.certification));if(item.runtime)facts.push(`${Math.round(Number(item.runtime))} min`);if(item.status)facts.push(String(item.status));if(item.network)facts.push(String(item.network));if(item.number_of_seasons)facts.push(`${item.number_of_seasons} season${Number(item.number_of_seasons)===1?'':'s'}`);if(item.number_of_episodes)facts.push(`${item.number_of_episodes} episodes`);if(item.language)facts.push(String(item.language).toUpperCase());if(item.rating)facts.push(`${Number(item.rating).toFixed(1)}/10`);return facts}
function discoverPeople(title,rows,role=false){if(!(rows||[]).length)return '';return `<section class="discover-detail-section"><h3>${escapeHtml(title)}</h3><div class="discover-people">${rows.slice(0,16).map(x=>`<${x.tmdb_id?'button type="button"':'div'} class="${x.tmdb_id?'discover-person-link':''}" ${x.tmdb_id?`data-discover-person="${escapeHtml(x.tmdb_id)}"`:''}>${x.image_url?`<img loading="lazy" src="${escapeHtml(x.image_url)}" alt="">`:'<span><i class="ui-icon person" aria-hidden="true"></i></span>'}<strong>${escapeHtml(x.name||'')}</strong>${role&&x.role?`<small>${escapeHtml(x.role)}</small>`:x.character?`<small>${escapeHtml(x.character)}</small>`:''}</${x.tmdb_id?'button':'div'}>`).join('')}</div></section>`}
function discoverAttribution(item){return `<div class="discover-attribution">Metadata and artwork provided by <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</div>`}
function discoverDetailRecommendations(title,rows){if(!(rows||[]).length)return '';return `<section class="discover-detail-section"><h3>${escapeHtml(title)}</h3><div class="discover-row discover-detail-row">${rows.slice(0,12).map(discoverCard).join('')}</div></section>`}
function discoverReleaseDates(item){const rows=[];if(item.digital_release_date)rows.push(`Digital ${autoFmtDate(item.digital_release_date)}`);if(item.physical_release_date)rows.push(`Physical ${autoFmtDate(item.physical_release_date)}`);if(item.theatrical_release_date)rows.push(`Theatrical ${autoFmtDate(item.theatrical_release_date)}`);return rows.length?`<p class="discover-small"><b>Release dates:</b> ${escapeHtml(rows.join(' • '))}</p>`:''}
function renderDiscoverDetailPreview(item){state.discoverCurrentDetail=item;state.discoverPersonReturn=null;$('discoverDetailTitle').textContent=item.title||'Title';$('discoverDetailEyebrow').textContent=item.kind==='tv'?'TV SERIES • TMDB':'MOVIE • TMDB';$('discoverDetailMeta').textContent=[item.year||'',discoverRatingText(item),(item.genres||[]).slice(0,3).join(' • ')].filter(Boolean).join(' • ');const backdrop=$('discoverDetailBackdrop');backdrop.style.backgroundImage=item.backdrop_url?`linear-gradient(180deg,rgba(5,11,18,.12),rgba(5,11,18,.95)),url("${String(item.backdrop_url).replace(/"/g,'')}")`:'';backdrop.classList.toggle('empty',!item.backdrop_url);$('discoverDetailBody').innerHTML=`<div class="discover-detail-main"><div class="discover-detail-poster">${discoverPosterMarkup(item)}${discoverLibraryBadge(item)}</div><div class="discover-detail-copy"><div class="discover-facts">${discoverFacts(item).map(x=>`<span>${escapeHtml(x)}</span>`).join('')}</div><p class="discover-overview">${escapeHtml(item.overview||'Loading the full TMDB overview and title details…')}</p><div class="discover-loading discover-detail-enriching"><span></span><p>Refreshing cast, recommendations, release details, and links in the background…</p></div>${discoverAttribution(item)}</div></div>`}
function renderDiscoverDetail(item,{focusAdd=false}={}){state.discoverCurrentDetail=item;state.discoverPersonReturn=null;$('discoverDetailTitle').textContent=item.title||'Title';$('discoverDetailEyebrow').textContent=item.kind==='tv'?'TV SERIES • TMDB':'MOVIE • TMDB';$('discoverDetailMeta').textContent=[item.year||'',discoverRatingText(item),(item.genres||[]).slice(0,3).join(' • ')].filter(Boolean).join(' • ');const backdrop=$('discoverDetailBackdrop');backdrop.style.backgroundImage=item.backdrop_url?`linear-gradient(180deg,rgba(5,11,18,.12),rgba(5,11,18,.95)),url("${String(item.backdrop_url).replace(/"/g,'')}")`:'';backdrop.classList.toggle('empty',!item.backdrop_url);const status=item.library_status||{};const roots=item.kind==='tv'?(state.automation?.config?.tv_roots||[]):state.automation?.config?.movie_roots||[];const profiles=state.automation?.profiles||[];const facts=discoverFacts(item);let actions='';if(status.in_library){actions=`<button class="primary-btn" id="discoverOpenLibrary">Open in Automation</button><button class="secondary-btn" id="discoverSearchNzb" data-icon="search">Search NZB</button>`}else{actions=`<div class="discover-add-controls"><label>Root folder<select id="discoverAddRoot"><option value="">${roots.length?'Automatic • storage-aware':'Set up root later'}</option>${roots.map(r=>`<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}</select></label><label>Quality<select id="discoverAddProfile">${profiles.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select></label><label>Monitoring<select id="discoverAddMonitor" title="Choose what NewzDeck should automatically monitor">${automationMonitoringOptions(item.kind,item.kind==='movie'?'movie':'all')}</select></label></div><button class="primary-btn" id="discoverAddAutomation" data-icon="plus">Add to Automation</button><button class="secondary-btn" id="discoverSearchNzb" data-icon="search">Search NZB now</button>`}
  const next=item.next_episode?.date?`<p class="discover-small"><b>Next episode:</b> S${String(item.next_episode.season||0).padStart(2,'0')}E${String(item.next_episode.episode||0).padStart(2,'0')} • ${escapeHtml(item.next_episode.name||'')} • ${escapeHtml(autoFmtDate(item.next_episode.date))}</p>`:'';const extraLinks=[item.trailer_url?`<button class="secondary-btn" id="discoverTrailerBtn" data-icon="play">Trailer</button>`:'',item.official_site?`<button class="secondary-btn" id="discoverOfficialBtn" data-icon="external">Official site</button>`:''].join('');$('discoverDetailBody').innerHTML=`<div class="discover-detail-main"><div class="discover-detail-poster">${discoverPosterMarkup(item)}${discoverLibraryBadge(item)}</div><div class="discover-detail-copy"><div class="discover-facts">${facts.map(x=>`<span>${escapeHtml(x)}</span>`).join('')}</div><p class="discover-overview">${escapeHtml(item.overview||'No overview is available from TMDB.')}</p>${next}${discoverReleaseDates(item)}${(item.companies||[]).length?`<p class="discover-small"><b>Production:</b> ${escapeHtml(item.companies.join(', '))}</p>`:''}${(item.countries||[]).length?`<p class="discover-small"><b>Country:</b> ${escapeHtml(item.countries.join(', '))}</p>`:''}<div class="discover-detail-actions">${actions}${extraLinks}<button class="discover-like-action${item.liked?' active':''}" id="discoverLikeBtn" data-icon="heart">More like this</button><button class="discover-hide-action" id="discoverHideBtn" data-icon="block">Not interested</button></div>${discoverAttribution(item)}</div></div>${discoverPeople('Cast',item.cast||[])}${discoverPeople('Creators & Crew',item.crew||[],true)}${discoverDetailRecommendations('Recommended For You',item.recommendations||[])}${discoverDetailRecommendations('Similar Titles',item.similar||[])}`;
  $('discoverOpenLibrary')?.addEventListener('click',()=>{const id=(item.library_status||{}).library_id;if(!id)return;state.automationTab=item.kind==='tv'?'tv':'movies';setMainView('automation');renderAutomation();setTimeout(()=>openAutomationItem(id),80)});$('discoverAddAutomation')?.addEventListener('click',()=>addDiscoverToAutomation(item));$('discoverSearchNzb')?.addEventListener('click',()=>openDiscoverReleaseSearch(item));$('discoverLikeBtn')?.addEventListener('click',async e=>{const btn=e.currentTarget;await discoverPreference('like',item,btn);if(btn&&btn.isConnected)btn.textContent='More like this'});$('discoverHideBtn')?.addEventListener('click',async()=>{const token=state.discoverDetailToken;await discoverPreference('hide',item);if(token===state.discoverDetailToken)closeDiscoverDetail()});$('discoverTrailerBtn')?.addEventListener('click',()=>window.open(item.trailer_url,'_blank','noopener'));$('discoverOfficialBtn')?.addEventListener('click',()=>window.open(item.official_site,'_blank','noopener'));document.querySelectorAll('[data-discover-person]').forEach(el=>el.onclick=()=>openDiscoverPerson(el.dataset.discoverPerson,el));discoverWireCards();if(focusAdd)setTimeout(()=>$('discoverAddRoot')?.focus(),50)}
async function openDiscoverDetail(item,opts={}){if(!item)return;const token=++state.discoverDetailToken;openAppDialog($('discoverDetailModal'));const cached=discoverCachedDetail(item);if(cached&&state.automation)renderDiscoverDetail(cached,opts);else renderDiscoverDetailPreview(cached||item);try{const automationReady=state.automation?Promise.resolve(true):loadAutomation({quiet:true,render:false});const detailReady=cached?api('/api/discover/detail',discoverDetailRequestPayload(item,'open'),{timeoutMs:3500,timeoutMessage:'NewzDeck could not refresh this cached Discover view.'}).then(d=>d.item||cached).catch(()=>cached):fetchDiscoverDetail(item);const [,detail]=await Promise.all([automationReady,detailReady]);if(token!==state.discoverDetailToken||$('discoverDetailModal').classList.contains('hidden'))return;const value=detail||cached||item;storeDiscoverDetail(discoverDetailKey(item),value);renderDiscoverDetail(value,opts)}catch(e){if(token===state.discoverDetailToken)$('discoverDetailBody').innerHTML=discoverEmpty('Could not load title details',e.message)}}
function closeDiscoverDetail(){
  state.discoverDetailToken++;
  state.discoverPersonReturn=null;
  closeAppDialog($('discoverDetailModal'));
}
async function openDiscoverPerson(tmdbId,trigger){const index=[...document.querySelectorAll('[data-discover-person]')].indexOf(trigger);if(!tmdbId)return;const token=++state.discoverDetailToken;state.discoverPersonReturn=state.discoverCurrentDetail;$('discoverDetailEyebrow').textContent='PERSON • TMDB';$('discoverDetailTitle').textContent='Loading…';$('discoverDetailMeta').textContent='';$('discoverDetailBackdrop').style.backgroundImage='';$('discoverDetailBackdrop').classList.add('empty');$('discoverDetailBody').innerHTML='<div class="discover-loading"><span></span><p>Loading person and filmography…</p></div>';try{const d=await metadataApi('/api/discover/person',{tmdb_id:tmdbId}),p=d.person||{};if(token!==state.discoverDetailToken)return;$('discoverDetailTitle').textContent=p.name||'Person';$('discoverDetailMeta').textContent=[p.department,p.birthday,p.place_of_birth].filter(Boolean).join(' • ');$('discoverDetailBody').innerHTML=`<div class="discover-detail-main"><div class="discover-person-profile">${p.profile_url?`<img src="${escapeHtml(p.profile_url)}" alt="">`:`<div class="discover-poster-fallback"><strong>${escapeHtml(p.name||'')}</strong></div>`}</div><div class="discover-detail-copy"><button class="secondary-btn compact" id="discoverPersonBack" data-icon="left">Back to title</button><p class="discover-overview discover-person-bio">${escapeHtml(p.biography||'No biography is available from TMDB.')}</p>${p.homepage?`<button class="secondary-btn" id="discoverPersonSite" data-icon="external">Official site</button>`:''}${discoverAttribution({})}</div></div><section class="discover-detail-section"><h3>Known For / Filmography</h3><div class="discover-grid discover-person-credits">${(p.credits||[]).slice(0,30).map(discoverCard).join('')}</div></section>`;$('discoverPersonBack').focus();$('discoverPersonBack').onclick=()=>{if(token===state.discoverDetailToken&&state.discoverPersonReturn){state.discoverDetailToken++;renderDiscoverDetail(state.discoverPersonReturn);document.querySelectorAll('[data-discover-person]')[index]?.focus()}};$('discoverPersonSite')?.addEventListener('click',()=>window.open(p.homepage,'_blank','noopener'));discoverWireCards()}catch(e){if(token===state.discoverDetailToken)$('discoverDetailBody').innerHTML=discoverEmpty('Could not load person details',e.message)}}
async function addDiscoverToAutomation(item){const token=state.discoverDetailToken,b=$('discoverAddAutomation'),old=b?.textContent;if(b){b.disabled=true;b.textContent='Adding…'}try{const mode=$('discoverAddMonitor')?.value||automationMonitoringMode(item.kind),payload={provider:'tmdb',metadata_id:String(item.metadata_id||item.tmdb_id||''),tmdb_id:item.tmdb_id,kind:item.kind,title:item.title,year:item.year,poster_url:item.poster_url||'',overview:item.overview||'',genres:item.genres||[],rating:item.rating,network:item.network||'',monitored:mode!=='none',monitor_mode:mode,quality_profile_id:$('discoverAddProfile')?.value||'',root_folder:$('discoverAddRoot')?.value||''};const d=await api('/api/automation/media/add',payload);await loadAutomation({quiet:true});item.library_status={in_library:true,library_id:d.item.id,monitored:mode!=='none',wanted:false,has_file:false};toast(`${item.title} added • ${automationMonitoringChoices(item.kind).find(x=>x.value===mode)?.label||'Monitoring configured'}.`,'success');if(token===state.discoverDetailToken)renderDiscoverDetail(item)}catch(e){toast(e.message,'error');if(b){b.disabled=false;b.textContent=old}}}
function renderDiscoverReleaseRows(item,d){const rows=d.releases||[];$('releaseSearchTitle').textContent=item.title;$('releaseSearchSubtitle').textContent=`Discover search • ${Number(d.searched_indexers||0)} enabled indexer${Number(d.searched_indexers||0)===1?'':'s'} • Grab organizes once without adding to Automation`;$('releaseSearchBody').innerHTML=(d.errors||[]).map(x=>`<div class="release-indexer-error">${escapeHtml(x.indexer)}: ${escapeHtml(x.error)}</div>`).join('')+(rows.length?`<div class="release-table"><div class="release-row header"><span>Release</span><span>Quality</span><span>Size</span><span>Age</span><span>Score</span><span></span></div>${rows.map((r,i)=>{const age=r.published?Math.max(0,(Date.now()/1000-r.published)/86400):null;return `<div class="release-row ${r.accepted?'accepted':'rejected'}"><span><strong>${escapeHtml(r.title)}</strong><small>${escapeHtml(r.indexer||'')} • ${escapeHtml((r.reasons||[]).join(' • '))}</small></span><span>${escapeHtml(r.parsed?.quality||'Unknown')}<small>${r.current_quality&&r.current_quality!=='Unknown'?`Current: ${escapeHtml(r.current_quality)} → `:''}${escapeHtml([r.parsed?.codec,r.parsed?.hdr,r.parsed?.audio].filter(Boolean).join(' • '))}${r.automatic_eligible?' • AUTO OK':' • MANUAL ONLY'}</small></span><span>${r.size?formatBytes(r.size):'—'}</span><span>${age==null?'—':age<1?`${Math.max(1,Math.round(age*24))}h`:`${Math.round(age)}d`}</span><span><b class="release-score ${r.score>=0?'positive':'negative'}">${r.score>=0?'+':''}${r.score}</b></span><span><button class="secondary-btn compact" data-grab-discover-release="${i}">${r.accepted?'Grab & Organize':'Grab anyway'}</button></span></div>`}).join('')}</div>`:automationEmpty('⌕','No releases found','Add or configure a Newznab indexer, or try again later.'));document.querySelectorAll('[data-grab-discover-release]').forEach(b=>b.onclick=()=>grabAutomationRelease(rows[Number(b.dataset.grabDiscoverRelease)],b))}
let releaseSearchGeneration=0;
function closeReleaseSearch(){
  releaseSearchGeneration++;
  state.releaseSearchContext=null;
  closeAppDialog($('releaseSearchModal'));
}
async function openDiscoverReleaseSearch(item){const libraryId=(item.library_status||{}).library_id;if(libraryId){closeDiscoverDetail();return openReleaseSearch(libraryId)}const generation=++releaseSearchGeneration;state.releaseSearchContext=null;$('releaseSearchTitle').textContent=item.title;$('releaseSearchSubtitle').textContent='Searching enabled Newznab indexers from Discover…';$('releaseSearchBody').innerHTML='<div class="release-loading">Searching indexers and scoring releases…</div>';openAppDialog($('releaseSearchModal'));try{const d=await metadataApi('/api/discover/releases/search',{kind:item.kind,title:item.title,year:item.year,tmdb_id:item.tmdb_id||item.metadata_id||'',metadata_id:item.metadata_id||item.tmdb_id||'',provider:item.provider||item.metadata_provider||'tmdb',root_folder:$('discoverAddRoot')?.value||'',quality_profile_id:$('discoverAddProfile')?.value||''});if(generation===releaseSearchGeneration)renderDiscoverReleaseRows(item,d)}catch(e){if(generation===releaseSearchGeneration)$('releaseSearchBody').innerHTML=automationEmpty('!','Search failed',e.message)}}


// ---- Media Automation + Smart Import & Library Organization ----------------
function autoFmtDate(v){if(!v)return 'Date unknown';const d=new Date(`${String(v).slice(0,10)}T12:00:00`);return Number.isNaN(d.getTime())?String(v):d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}
function autoProfile(id){return (state.automation?.profiles||[]).find(p=>String(p.id)===String(id))||(state.automation?.profiles||[])[0]||null}
function autoItem(id){return (state.automation?.library||[]).find(x=>String(x.id)===String(id))||null}
function automationViewDataSignature(data,tab=state.automationTab){
  if(!data)return '';
  try{
    if(tab==='tv'||tab==='movies'){const kind=tab==='tv'?'tv':'movie';return JSON.stringify((data.library||[]).filter(x=>x.kind===kind));}
    if(tab==='wanted')return JSON.stringify(data.wanted||{});
    if(tab==='calendar')return JSON.stringify(data.calendar||[]);
    if(tab==='history')return JSON.stringify(data.history||data.activity||[]);
    if(tab==='health')return JSON.stringify(data.health||{});
    if(tab==='profiles')return JSON.stringify(data.profiles||[]);
    if(tab==='indexers')return JSON.stringify(data.indexers||[]);
    return JSON.stringify([data.config||{},data.indexers||[]]);
  }catch(_e){return String(Date.now())}
}
function automationSurfaceBusy(){
  const content=$('automationContent'),active=document.activeElement;
  if(content&&active&&content.contains(active)&&isEditableTarget(active))return true;
  return ['automationAddModal','automationItemModal','manualImportModal','releaseSearchModal','qualityProfileModal','indexerModal'].some(id=>{const el=$(id);return el&&!el.classList.contains('hidden')});
}
function updateAutomationLiveIndicators(){
  renderAutomationBadges();
  if(state.activeView!=='automation')return;
  if(state.automationTab==='setup'){
    const c=state.automation?.config||{},a=state.automation?.automatic||{},q=a.quiet_hours||{},status=$('automaticDownloadStatus');
    if(status){
      const enabled=!!c.automatic_grab_enabled;
      status.className=`setup-status ${enabled?(q.active?'warning':'good'):''}`;
      status.textContent=enabled?(q.active?`Quiet hours • resumes ${q.resume_ts?new Date(Number(q.resume_ts)*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):c.automatic_quiet_end}`:(a.running?`${automationRunDetail(a)}`:'Continuous Automation enabled')):'Continuous Automation is off';
    }
    const runtime=$('automationContent')?.querySelector('.continuous-runtime-strip');
    if(runtime){const cells=runtime.querySelectorAll('b');if(cells[0])cells[0].textContent=c.automatic_feed_enabled?`${Number(a.last_feed_count||0)} recent`:'Off';if(cells[1])cells[1].textContent=String(Number(a.last_feed_matches||0));if(cells[2])cells[2].textContent=String(Number(a.active_targets||0));if(cells[3])cells[3].textContent=autoTimeUntil(a.next_cycle_ts)}
  }
}
async function loadAutomation({quiet=false,render=true,background=false}={}){
  const before=automationViewDataSignature(state.automation,state.automationTab);
  try{
    const next=await api('/api/automation/summary');state.automation=next;state.automationLoadError='';void resumeAutomationScanProgress();renderAutomationBadges();
    if(state.activeView==='automation'){
      if(background){
        updateAutomationLiveIndicators();
        const after=automationViewDataSignature(next,state.automationTab);
        if(state.automationTab!=='setup'&&before!==after&&!automationSurfaceBusy())renderAutomation({animate:false});
      }else if(render)renderAutomation();
    }
    return true;
  }
  catch(e){state.automationLoadError=e.message||'Automation could not be loaded.';if(state.activeView==='automation'&&render&&!background)renderAutomation({animate:false});if(!quiet)toast(state.automationLoadError,'error');return false;}
}
const AUTOMATION_BADGE_CACHE_KEY='newzdeckAutomationSidebarCountsV2';
let automationLastPositiveBadgeCounts=null;
let automationSidebarLastResponse=null;
let automationStartupPrimeGeneration=0;
let automationSidebarStartupUntil=0;
function normalizedAutomationBadgeCounts(c={}){return {tv:Number(c.tv||0),movies:Number(c.movies||0),missing:Number(c.missing||0),upgrades:Number(c.upgrades||0),indexers:c.indexers==null?null:Number(c.indexers||0)}}
function automationBadgeMediaTotal(c={}){const v=normalizedAutomationBadgeCounts(c);return v.tv+v.movies}
function automationBadgeWantedTotal(c={}){const v=normalizedAutomationBadgeCounts(c);return v.missing+v.upgrades}
function rememberAutomationBadgeCounts(c={}){try{const v=normalizedAutomationBadgeCounts(c);localStorage.setItem(AUTOMATION_BADGE_CACHE_KEY,JSON.stringify({...v,ts:Date.now()}))}catch(_e){}}
function restoreAutomationBadgeCounts(){try{const raw=JSON.parse(localStorage.getItem(AUTOMATION_BADGE_CACHE_KEY)||'null');if(raw&&typeof raw==='object'&&automationBadgeMediaTotal(raw)>0){automationLastPositiveBadgeCounts=normalizedAutomationBadgeCounts(raw);applyAutomationBadgeCounts(raw,{remember:false,preservePositive:false});return true}}catch(_e){}return false}
function applyAutomationBadgeCounts(c={},options={}){
  let values=normalizedAutomationBadgeCounts(c);
  const preservePositive=options.preservePositive!==false;
  const positive=automationBadgeMediaTotal(values)>0;
  if(positive)automationLastPositiveBadgeCounts={...values};
  else if(preservePositive&&automationLastPositiveBadgeCounts&&automationBadgeMediaTotal(automationLastPositiveBadgeCounts)>0)values={...automationLastPositiveBadgeCounts};
  const set=(id,n)=>{const e=$(id);if(!e)return;const value=Number(n||0);e.textContent=String(value);if(value>0){e.classList.remove('hidden');e.hidden=false;e.style.setProperty('display','inline-flex','important')}else{e.classList.add('hidden');e.hidden=true;e.style.setProperty('display','none','important')}};
  set('tvNavBadge',values.tv);set('movieNavBadge',values.movies);set('wantedNavBadge',values.missing+values.upgrades);
  if($('autoTvCount'))$('autoTvCount').textContent=values.tv;if($('autoMovieCount'))$('autoMovieCount').textContent=values.movies;if($('autoMissingCount'))$('autoMissingCount').textContent=values.missing;if($('autoUpgradeCount'))$('autoUpgradeCount').textContent=values.upgrades;if($('autoIndexerCount')&&values.indexers!=null)$('autoIndexerCount').textContent=values.indexers;
  if(options.remember!==false&&automationBadgeMediaTotal(values)>0)rememberAutomationBadgeCounts(values);
  return values;
}
function renderAutomationBadges(){applyAutomationBadgeCounts(state.automation?.counts||{},{preservePositive:Date.now()<automationSidebarStartupUntil})}
async function loadAutomationSidebarCounts(){
  try{
    const counts=await api('/api/automation/sidebar-counts',null,{timeoutMs:5000,timeoutMessage:'Automation sidebar counts are still loading.'});
    automationSidebarLastResponse=counts||{};applyAutomationBadgeCounts(counts||{},{preservePositive:true});return counts||{};
  }catch(_e){return null}
}
function primeAutomationSidebarCounts(){
  restoreAutomationBadgeCounts();
  const generation=++automationStartupPrimeGeneration;
  automationSidebarStartupUntil=Date.now()+45000;
  const delays=[0,350,800,1500,2600,4200,6500,9500,14000,21000,30000,42000];
  for(const delay of delays)setTimeout(async()=>{
    if(generation!==automationStartupPrimeGeneration)return;
    const counts=await loadAutomationSidebarCounts();
    if(generation!==automationStartupPrimeGeneration)return;
    // A populated media-library snapshot is authoritative. Cancel the remaining
    // startup probes instead of continuing twelve identical count requests.
    if(counts&&automationBadgeMediaTotal(counts)>0){
      automationLastPositiveBadgeCounts=normalizedAutomationBadgeCounts(counts);
      automationStartupPrimeGeneration++;
    }
  },delay);
  // Warm the full Automation summary, but stop retrying as soon as one coherent
  // summary is loaded. Positive sidebar counts remain protected during startup.
  for(const delay of [500,5000,15000])setTimeout(()=>{if(!state.automation)void loadAutomation({quiet:true,render:false,background:true})},delay);
}
async function activateAutomationTab(tab){const tabChanged=state.automationTab!==(tab||'tv');state.automationTab=tab||'tv';if(state.automationTab==='health')state.healthTab='automation';if(tabChanged&&els.automationView)els.automationView.scrollTop=0;document.querySelectorAll('#automationTabs [data-auto-tab]').forEach(b=>b.classList.toggle('active',b.dataset.autoTab===state.automationTab));updateAutomationNav();if(state.activeView!=='automation')setMainView('automation');if(!state.automation){$('automationContent').innerHTML=automationEmpty('◌','Loading automation…','Reading your media automation configuration.');await loadAutomation({quiet:false});}renderAutomation();if(tabChanged&&els.automationView)els.automationView.scrollTop=0;}
function setAutomationTab(tab){void activateAutomationTab(tab)}
function openAutomationSetup(){void activateAutomationTab('setup')}
function openAutomationIndexers(){void activateAutomationTab('indexers')}
const EMPTY_ICONS={'◌':'loading','▣':'tv','◈':'film','★':'star','✓':'check','▦':'grid','◷':'clock','◇':'folder','⌁':'empty','⌕':'search','!':'alert'};
function automationEmpty(icon,title,text,button=''){return `<div class="automation-empty"><span><i class="ui-icon ${EMPTY_ICONS[icon]||icon}" aria-hidden="true"></i></span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${button}</div>`}
function automationLibraryCard(item){
  let status='';let missing=0,total=0,have=0;
  if(item.kind==='tv'){for(const s of item.seasons||[])for(const ep of s.episodes||[]){total++;if(ep.has_file)have++;else if(ep.monitored!==false&&ep.air_date&&ep.air_date<=new Date().toISOString().slice(0,10))missing++}status=`${have}/${total} episodes${missing?` • ${missing} missing`:''}`}
  else{const available=item.availability_date||item.digital_release_date||item.physical_release_date||item.release_date;status=item.movie_file?`${item.movie_file.quality||'File found'}${item.movie_file.cutoff_met?' • cutoff met':' • upgrade wanted'}`:(available&&available<=new Date().toISOString().slice(0,10)?'Missing':'Waiting for release')}
  if(item.library_root_status==='offline')status='ROOT OFFLINE • last-known file state preserved';
  const poster=item.poster_url?`<img src="${escapeHtml(item.poster_url)}" alt="">`:`<div class="automation-poster-placeholder">${item.kind==='tv'?'TV':'MOVIE'}</div>`;
  const autoOn=!!state.automation?.config?.automatic_grab_enabled&&automationMonitoringMode(item)!=='none';
  return `<article class="automation-media-card ${item.library_root_status==='offline'?'root-offline':''}" data-auto-item="${escapeHtml(item.id)}"><div class="automation-poster">${poster}${item.library_root_status==='offline'?'<em class="root-offline-badge">ROOT OFFLINE</em>':''}</div><div class="automation-card-body"><h3>${escapeHtml(item.title)}</h3><p>${item.year||''}${item.status&&item.status!=='unknown'?` • ${escapeHtml(item.status)}`:''}${item.kind==='tv'&&item.library_title?` • Library: ${escapeHtml(item.library_title)}`:''}</p><div class="automation-card-status">${escapeHtml(status)}</div><div class="automation-monitor-row"><span class="automation-monitor-chip ${automationMonitoringMode(item)==='none'?'off':''}">${escapeHtml(automationMonitoringLabel(item))}</span>${autoOn?'<span class="continuous-monitor-dot" title="Continuous Automation is watching this title">Watching</span>':''}</div><div class="automation-card-footer"><span>${escapeHtml(autoProfile(item.quality_profile_id)?.name||'Quality profile')}</span><button class="secondary-btn compact" data-open-auto="${escapeHtml(item.id)}">Manage</button></div></div></article>`
}
function automationLibrarySortLabel(item){return String(item?.title||item?.library_title||'').trim()}
function automationLibrarySortKey(item){const label=automationLibrarySortLabel(item),withoutArticle=label.replace(/^(?:the|an|a)\s+/i,'').trim();return withoutArticle||label}
function compareAutomationLibraryItems(a,b){const options={sensitivity:'base',numeric:true},keyOrder=automationLibrarySortKey(a).localeCompare(automationLibrarySortKey(b),undefined,options);if(keyOrder)return keyOrder;const titleOrder=automationLibrarySortLabel(a).localeCompare(automationLibrarySortLabel(b),undefined,options);if(titleOrder)return titleOrder;const yearOrder=Number(a?.year||0)-Number(b?.year||0);if(yearOrder)return yearOrder;return String(a?.id||'').localeCompare(String(b?.id||''),undefined,options)}
function renderAutomationLibrary(kind){const items=(state.automation?.library||[]).filter(x=>x.kind===kind).slice().sort(compareAutomationLibraryItems);$('automationTitle').textContent=kind==='tv'?'TV Library':'Movie Library';$('automationSubtitle').textContent=kind==='tv'?'Monitor series, seasons, and individual episodes.':'Monitor movies and identify missing or upgradeable files.';$('automationAddBtn').classList.remove('hidden');$('automationScanBtn').classList.remove('hidden');$('automationContent').innerHTML=items.length?`<div class="automation-library-grid">${items.map(automationLibraryCard).join('')}</div>`:automationEmpty(kind==='tv'?'▣':'◈',kind==='tv'?'No TV series yet':'No movies yet',`Add your first ${kind==='tv'?'series':'movie'} to begin monitoring.`,`<button class="secondary-btn" id="autoEmptyAdd" data-icon="plus">Add ${kind==='tv'?'series':'movie'}</button>`);$('autoEmptyAdd')?.addEventListener('click',openAutomationAdd);document.querySelectorAll('[data-open-auto]').forEach(b=>b.onclick=e=>{e.stopPropagation();openAutomationItem(b.dataset.openAuto)});document.querySelectorAll('[data-auto-item]').forEach(c=>c.onclick=()=>openAutomationItem(c.dataset.autoItem))}
function wantedRow(x,type){const current=type==='upgrade'?`<span class="wanted-current">${escapeHtml(x.upgrade_path||`Current: ${x.current_quality||'Unknown'} → ${x.cutoff||'cutoff'}`)}</span>`:'';const auto=(state.automation?.automatic?.target_states||{})[x.target_key||'']||{},policy=x.automation_policy||{};const labels={queued:'QUEUED',grabbed:'QUEUED',queueing:'QUEUEING',searching:'SEARCHING',waiting:'WAITING',needs_root:'ROOT OFFLINE',error:'RETRYING',retrying:'RETRYING',downloading:'DOWNLOADING',processing:'PROCESSING',cancelling:'CANCELLING',release_detected:'RELEASE FOUND',quiet_hours:'QUIET',imported:'IMPORTED'};const pct=Number(auto.progress||0)>0?` ${Math.round(Number(auto.progress))}%`:'';const ast=labels[auto.status]?`<span class="wanted-pill auto ${escapeHtml(auto.status)}" title="${escapeHtml(auto.message||'')}">${labels[auto.status]}${pct}</span>`:'';const pst=policy.label?`<span class="wanted-pill policy ${escapeHtml(policy.status||'')}" title="${escapeHtml(policy.message||'')}">${escapeHtml(policy.label)}</span>`:'';const availability=x.kind==='movie'&&x.availability?` • ${x.availability==='home'?'Digital/physical release':x.availability==='assumed_home'?'Home-release fallback':'Theatrical release'}`:'';const why=`<span class="wanted-why"><b>${escapeHtml(x.reason_label|| (type==='upgrade'?'Quality upgrade wanted':'Missing file'))}</b><small>${escapeHtml(x.reason_detail||'')}${policy.message?` • ${escapeHtml(policy.message)}`:''}${auto.last_selection_reason?` • Last choice: ${escapeHtml(auto.last_selection_reason)}`:''}</small></span>`;return `<div class="wanted-row ${policy.status&&policy.status!=='eligible'&&policy.status!=='manual'?'policy-paused':''}"><div><strong>${escapeHtml(x.label)}</strong><small>${escapeHtml(x.episode_name||'')}${x.date?` • ${autoFmtDate(x.date)}`:''}${availability}${auto.message?` • ${escapeHtml(auto.message)}`:''}</small></div><div class="wanted-detail">${why}${current}</div><span class="wanted-pills"><span class="wanted-pill ${type}">${type==='upgrade'?'UPGRADE':'MISSING'}</span>${pst}${ast}</span><button class="secondary-btn compact" data-release-search="${escapeHtml(x.item_id)}" data-season="${x.season??''}" data-episode="${x.episode??''}" data-icon="search">Search releases</button></div>`}
function autoTimeUntil(ts){const n=Number(ts||0);if(!n)return '—';const sec=Math.round(n-Date.now()/1000);if(sec<=0)return 'Due now';if(sec<90)return `${sec}s`;const m=Math.round(sec/60);if(m<90)return `${m} min`;const h=Math.round(m/60);return `${h} hr`}
function automationRunDetail(a){
  if(!a?.running)return '';
  const p=a.progress||{},total=Number(p.total||0),processed=Number(p.processed||0),target=String(p.target||'').trim(),phase=String(p.phase||'').trim();
  if(total>0&&target)return `Checking ${Math.min(total,processed+1)}/${total} • ${target}`;
  if(phase==='release-feed')return 'Checking the release feed…';
  if(phase==='wanted')return 'Building current Wanted targets…';
  if(phase==='starting')return 'Starting Continuous Automation…';
  return p.detail||'Checking release sources now…';
}
function renderAutomationWanted(){
  const w=state.automation?.wanted||{missing:[],upgrades:[]},a=state.automation?.automatic||{},c=state.automation?.config||{},q=a.quiet_hours||{};
  $('automationTitle').textContent='Wanted';$('automationSubtitle').textContent=c.automatic_grab_enabled?'Continuous Automation is watching releases and will queue qualifying media automatically.':'Monitored media that is missing or still has a profile-approved upgrade path.';$('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.remove('hidden');
  const mode=!c.automatic_grab_enabled?'MANUAL':q.active?'QUIET HOURS':a.running?'CHECKING':'WATCHING';
  const modeClass=c.automatic_grab_enabled&&!q.active?'good':q.active?'warning':'';
  const banner=`<div class="automation-card continuous-automation-banner"><div class="automation-card-head"><div><b>${c.automatic_grab_enabled?'Continuous Automation':'Automatic Downloads OFF'}</b><small>${!c.automatic_grab_enabled?'Enable Continuous Automation in Setup to search and grab monitored releases automatically.':q.active?`New grabs are deferred until ${new Date(Number(q.resume_ts||0)*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}. RSS monitoring continues in the background.`:(a.running?automationRunDetail(a):a.last_result||'NewzDeck is monitoring the Wanted list in the background.')}</small></div><span class="setup-status ${modeClass}">${mode}</span></div>${c.automatic_grab_enabled?`<div class="continuous-status-grid"><div><span>RELEASE FEED</span><strong>${c.automatic_feed_enabled?`${Number(a.last_feed_count||0)} recent`:'OFF'}</strong><small>${c.automatic_feed_enabled?`next poll ${autoTimeUntil(a.next_feed_poll_ts)}`:'Enable in Setup'}</small></div><div><span>LAST MATCHES</span><strong>${Number(a.last_feed_matches||0)}</strong><small>RSS/new-release candidates</small></div><div><span>ACTIVE TARGETS</span><strong>${Number(a.active_targets||0)}</strong><small>queued / downloading / processing</small></div><div><span>NEXT CYCLE</span><strong>${a.running?'In progress':autoTimeUntil(a.next_cycle_ts)}</strong><small>${a.running&&Number(a.running_seconds||0)>0?`${Math.max(1,Math.round(Number(a.running_seconds)/60))} min elapsed`:a.smart_retry_enabled?'smart retry active':'fixed retry schedule'}</small></div></div>`:''}</div>`;
  const pc=w.policy_counts||{},backlogPaused=Number(pc.backlog_paused||0),upgradesPaused=Number(pc.upgrades_paused||0),pausedTotal=backlogPaused+upgradesPaused;
  const policyCallout=c.automatic_grab_enabled&&pausedTotal?`<div class="wanted-policy-callout"><div><b>${pausedTotal} Wanted item${pausedTotal===1?' is':'s are'} paused by Automation settings</b><small>${backlogPaused?`${backlogPaused} existing backlog item${backlogPaused===1?'':'s'} will stay visible here but will not be searched automatically while <strong>Search existing missing backlog</strong> is off.`:''}${backlogPaused&&upgradesPaused?' ':''}${upgradesPaused?`${upgradesPaused} quality upgrade${upgradesPaused===1?' is':'s are'} waiting because <strong>Automatically grab quality upgrades</strong> is off.`:''} Manual <strong>Search releases</strong> always remains available.</small></div><button class="secondary-btn compact" id="wantedPolicySetupBtn">Review Automation settings</button></div>`:'';
  $('automationContent').innerHTML=banner+policyCallout+`<div class="wanted-section"><div class="automation-section-head"><div><h2>Missing <small>${w.missing.length}</small></h2></div></div>${w.missing.length?w.missing.map(x=>wantedRow(x,'missing')).join(''):automationEmpty('✓','Nothing missing','All released monitored media is present.')}</div><div class="wanted-section"><div class="automation-section-head"><div><h2>Quality upgrades <small>${w.upgrades.length}</small></h2></div></div>${w.upgrades.length?w.upgrades.map(x=>wantedRow(x,'upgrade')).join(''):automationEmpty('★','No upgrades wanted','Everything currently meets its profile cutoff.')}</div>`;$('wantedPolicySetupBtn')?.addEventListener('click',()=>setAutomationTab('setup'));wireReleaseSearchButtons()
}
function calendarLocalDate(d=new Date()){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`}
function calendarDateObj(value){const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12,0,0):new Date(value)}
function calendarDayLabel(value){const d=calendarDateObj(value),today=calendarLocalDate(),tomorrow=calendarLocalDate(new Date(Date.now()+86400000));if(value===today)return 'Today';if(value===tomorrow)return 'Tomorrow';return d.toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'})}
function calendarStatusLabel(e){return e?.status_label||({upcoming:'Upcoming',today:e?.kind==='tv'?'Airs today':'Available today',missing:'Missing',upgrade:'Upgrade wanted',imported:'Imported'}[e?.status]||'Monitoring')}
function calendarStatusClass(e){return ['upcoming','today','missing','upgrade','imported'].includes(e?.status)?e.status:'upcoming'}
function calendarFilteredEvents(){let events=[...(state.automation?.calendar||[])];const kind=state.automationCalendarKind||'all',status=state.automationCalendarStatus||'all';if(kind!=='all')events=events.filter(e=>e.kind===kind);if(status==='upcoming')events=events.filter(e=>e.status==='upcoming'||e.status==='today');else if(status==='action')events=events.filter(e=>e.status==='missing'||e.status==='upgrade');else if(status==='imported')events=events.filter(e=>e.status==='imported');return events}
function calendarEventPoster(e,cls=''){return e.poster_url?`<img class="${cls}" src="${escapeHtml(e.poster_url)}" alt="" loading="lazy">`:`<div class="calendar-poster-placeholder ${cls}">${e.kind==='tv'?'TV':'MOVIE'}</div>`}
function calendarEventTitle(e){return e.kind==='tv'?`${escapeHtml(e.label||'')} <span>${escapeHtml(e.subtitle||'')}</span>`:`${escapeHtml(e.label||'')} <span>${escapeHtml(e.subtitle||'')}</span>`}
function calendarOpenItem(id){if(id)openAutomationItem(id)}
function calendarSetView(view){state.automationCalendarView=view==='month'?'month':'guide';writeBrowserPreference('newzdeckAutomationCalendarView',state.automationCalendarView);renderAutomationCalendar()}
function calendarSetMonth(offset=0){let d;if(state.automationCalendarMonth){const [y,m]=state.automationCalendarMonth.split('-').map(Number);d=new Date(y,m-1,1)}else d=new Date(new Date().getFullYear(),new Date().getMonth(),1);d.setMonth(d.getMonth()+offset);state.automationCalendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;state.automationCalendarSelectedDate=`${state.automationCalendarMonth}-01`;renderAutomationCalendar()}
function calendarJumpToday(){const d=new Date();state.automationCalendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;state.automationCalendarSelectedDate=calendarLocalDate(d);renderAutomationCalendar()}
function calendarWireControls(){document.querySelectorAll('[data-cal-view]').forEach(b=>b.onclick=()=>calendarSetView(b.dataset.calView));$('calendarKindFilter')?.addEventListener('change',e=>{state.automationCalendarKind=e.target.value;writeBrowserPreference('newzdeckAutomationCalendarKind',e.target.value);renderAutomationCalendar()});$('calendarStatusFilter')?.addEventListener('change',e=>{state.automationCalendarStatus=e.target.value;writeBrowserPreference('newzdeckAutomationCalendarStatus',e.target.value);renderAutomationCalendar()});$('calendarRangeFilter')?.addEventListener('change',e=>{state.automationCalendarRange=Number(e.target.value||30);writeBrowserPreference('newzdeckAutomationCalendarRange',String(state.automationCalendarRange));renderAutomationCalendar()});$('calendarPrevMonth')?.addEventListener('click',()=>calendarSetMonth(-1));$('calendarNextMonth')?.addEventListener('click',()=>calendarSetMonth(1));$('calendarTodayBtn')?.addEventListener('click',calendarJumpToday);document.querySelectorAll('[data-cal-date]').forEach(b=>b.onclick=()=>{state.automationCalendarSelectedDate=b.dataset.calDate;renderAutomationCalendar()});document.querySelectorAll('[data-open-calendar-item]').forEach(b=>b.onclick=e=>{e.stopPropagation();calendarOpenItem(b.dataset.openCalendarItem)})}
function calendarSummary(events){const today=calendarLocalDate(),todayObj=calendarDateObj(today),weekEnd=new Date(todayObj);weekEnd.setDate(weekEnd.getDate()+6);const weekEndS=calendarLocalDate(weekEnd),month=today.slice(0,7);const thisWeek=events.filter(e=>e.date>=today&&e.date<=weekEndS).length,needs=events.filter(e=>e.status==='missing'||e.status==='upgrade').length,thisMonth=events.filter(e=>String(e.date||'').slice(0,7)===month).length,imported=events.filter(e=>e.status==='imported').length;return {thisWeek,needs,thisMonth,imported}}
function renderCalendarHero(allEvents){const stats=calendarSummary(allEvents),continuous=!!state.automation?.config?.automatic_grab_enabled,next=allEvents.find(e=>e.date>=calendarLocalDate()&&(e.status==='upcoming'||e.status==='today'))||allEvents.find(e=>e.date>=calendarLocalDate());return `<section class="release-calendar-hero"><div class="calendar-hero-copy"><h2>${next?'Next up':'Your monitored schedule'}</h2>${next?`<div class="calendar-next-up">${calendarEventPoster(next,'calendar-next-poster')}<div><strong>${escapeHtml(next.label||'')}</strong><span>${escapeHtml(next.subtitle||'')}</span><small>${calendarDayLabel(next.date)} • ${escapeHtml(calendarStatusLabel(next))}</small></div></div>`:`<p>Upcoming TV episodes and movie releases will appear here as NewzDeck refreshes metadata.</p>`}</div><div class="calendar-hero-stats"><div><span>THIS WEEK</span><b>${stats.thisWeek}</b><small>monitored releases</small></div><div class="${stats.needs?'attention':''}"><span>NEEDS ACTION</span><b>${stats.needs}</b><small>missing / upgrades</small></div><div><span>THIS MONTH</span><b>${stats.thisMonth}</b><small>calendar events</small></div><div class="${continuous?'live':''}"><span>AUTOMATION</span><b>${continuous?'WATCHING':'MANUAL'}</b><small>${continuous?'Continuous monitoring active':'Enable in Setup'}</small></div></div></section>`}
function renderCalendarToolbar(){const view=narrowCalendar.matches?'guide':state.automationCalendarView||'guide';return `<div class="release-calendar-toolbar"><div class="calendar-view-switch" role="group" aria-label="Calendar view"><button class="${view==='guide'?'active':''}" data-cal-view="guide" data-icon="list">Guide</button><button class="${view==='month'?'active':''}" data-cal-view="month" data-icon="calendar">Calendar</button></div><div class="calendar-filter-strip"><label>Media<select id="calendarKindFilter"><option value="all" ${state.automationCalendarKind==='all'?'selected':''}>All media</option><option value="tv" ${state.automationCalendarKind==='tv'?'selected':''}>TV shows</option><option value="movie" ${state.automationCalendarKind==='movie'?'selected':''}>Movies</option></select></label><label>Status<select id="calendarStatusFilter"><option value="all" ${state.automationCalendarStatus==='all'?'selected':''}>All status</option><option value="upcoming" ${state.automationCalendarStatus==='upcoming'?'selected':''}>Upcoming</option><option value="action" ${state.automationCalendarStatus==='action'?'selected':''}>Needs action</option><option value="imported" ${state.automationCalendarStatus==='imported'?'selected':''}>Imported</option></select></label>${view==='guide'?`<label>Range<select id="calendarRangeFilter"><option value="7" ${state.automationCalendarRange===7?'selected':''}>Next 7 days</option><option value="14" ${state.automationCalendarRange===14?'selected':''}>Next 14 days</option><option value="30" ${state.automationCalendarRange===30?'selected':''}>Next 30 days</option><option value="90" ${state.automationCalendarRange===90?'selected':''}>Next 90 days</option></select></label>`:''}<button class="secondary-btn compact calendar-today-button" id="calendarTodayBtn">Today</button></div></div>`}
function renderCalendarGuide(events){const today=calendarLocalDate(),startObj=calendarDateObj(today);startObj.setDate(startObj.getDate()-7);const start=calendarLocalDate(startObj),endObj=calendarDateObj(today);endObj.setDate(endObj.getDate()+Math.max(7,Number(state.automationCalendarRange||30)));const end=calendarLocalDate(endObj);events=events.filter(e=>e.date>=start&&e.date<=end);const groups=new Map();for(const e of events){if(!groups.has(e.date))groups.set(e.date,[]);groups.get(e.date).push(e)}if(!events.length)return automationEmpty('▦','Nothing in this range','Try a wider date range or different Calendar filters.');return `<div class="calendar-guide">${[...groups].map(([date,rows])=>`<section class="calendar-guide-day ${date===today?'is-today':''}"><header><div><span>${calendarDateObj(date).toLocaleDateString([],{weekday:'short'}).toUpperCase()}</span><b>${calendarDateObj(date).getDate()}</b></div><div><strong>${calendarDayLabel(date)}</strong><small>${rows.length} release${rows.length===1?'':'s'}</small></div></header><div class="calendar-guide-events">${rows.map(e=>`<article class="calendar-guide-event status-${calendarStatusClass(e)}" data-open-calendar-item="${escapeHtml(e.item_id)}">${calendarEventPoster(e,'calendar-guide-poster')}<div class="calendar-guide-time"><b>${e.kind==='tv'?'EPISODE':'MOVIE'}</b><span>${escapeHtml(e.network||e.availability_label||'Release')}</span></div><div class="calendar-guide-main"><div class="calendar-guide-title"><strong>${escapeHtml(e.label||'')}</strong><span>${escapeHtml(e.subtitle||'')}</span></div><div class="calendar-guide-meta"><span class="calendar-kind ${e.kind}">${e.kind==='tv'?'TV':'MOVIE'}</span>${e.quality?`<span>${escapeHtml(e.quality)}</span>`:''}<span>${escapeHtml(e.network||e.availability_label||'')}</span></div></div><span class="calendar-status-badge ${calendarStatusClass(e)}">${escapeHtml(calendarStatusLabel(e))}</span><button class="calendar-open-button" data-open-calendar-item="${escapeHtml(e.item_id)}">Details</button></article>`).join('')}</div></section>`).join('')}</div>`}
function renderCalendarMonth(events){if(!state.automationCalendarMonth){const d=new Date();state.automationCalendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`};const [year,month]=state.automationCalendarMonth.split('-').map(Number),first=new Date(year,month-1,1,12),gridStart=new Date(first);gridStart.setDate(1-first.getDay());const selected=state.automationCalendarSelectedDate||calendarLocalDate();const monthLabel=first.toLocaleDateString([],{month:'long',year:'numeric'}),cells=[];for(let i=0;i<42;i++){const d=new Date(gridStart);d.setDate(gridStart.getDate()+i);const ds=calendarLocalDate(d),rows=events.filter(e=>e.date===ds),inMonth=d.getMonth()===month-1,isToday=ds===calendarLocalDate();cells.push(`<button class="calendar-month-cell ${inMonth?'':'outside'} ${isToday?'today':''} ${selected===ds?'selected':''}" data-cal-date="${ds}"><div class="calendar-month-date"><span>${d.getDate()}</span>${rows.length?`<b>${rows.length}</b>`:''}</div><div class="calendar-month-events">${rows.slice(0,3).map(e=>`<span class="calendar-month-event ${calendarStatusClass(e)} ${e.kind}" data-open-calendar-item="${escapeHtml(e.item_id)}"><i></i><em>${escapeHtml(e.kind==='tv'?(e.subtitle||e.label):(e.label||''))}</em></span>`).join('')}${rows.length>3?`<small>+${rows.length-3} more</small>`:''}</div></button>`)}const selectedRows=events.filter(e=>e.date===selected);return `<div class="calendar-month-layout"><div class="calendar-month-main"><div class="calendar-month-nav"><button class="ghost-btn" id="calendarPrevMonth" aria-label="Previous month" title="Previous month"><i class="ui-icon left" aria-hidden="true"></i></button><div><strong>${monthLabel}</strong><span>${events.filter(e=>String(e.date||'').slice(0,7)===state.automationCalendarMonth).length} monitored release${events.filter(e=>String(e.date||'').slice(0,7)===state.automationCalendarMonth).length===1?'':'s'}</span></div><button class="ghost-btn" id="calendarNextMonth" aria-label="Next month" title="Next month"><i class="ui-icon right" aria-hidden="true"></i></button></div><div class="calendar-weekdays">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<span>${x}</span>`).join('')}</div><div class="calendar-month-grid">${cells.join('')}</div></div><aside class="calendar-day-panel"><div class="eyebrow">DAY DETAILS</div><h3>${calendarDayLabel(selected)}</h3><p>${selectedRows.length?`${selectedRows.length} monitored release${selectedRows.length===1?'':'s'}`:'Nothing scheduled'}</p><div class="calendar-day-panel-list">${selectedRows.length?selectedRows.map(e=>`<button class="calendar-day-panel-event status-${calendarStatusClass(e)}" data-open-calendar-item="${escapeHtml(e.item_id)}">${calendarEventPoster(e,'calendar-day-panel-poster')}<span><b>${escapeHtml(e.label||'')}</b><small>${escapeHtml(e.subtitle||e.availability_label||'')}</small><em>${escapeHtml(calendarStatusLabel(e))}</em></span></button>`).join(''):`<div class="calendar-day-empty"><span><i class="ui-icon check" aria-hidden="true"></i></span><b>Clear day</b><small>Select another date to see its monitored releases.</small></div>`}</div></aside></div>`}
const narrowCalendar=window.matchMedia?.('(max-width:900px)')||{matches:false};
narrowCalendar.addEventListener?.('change',()=>{if(state.activeView==='automation'&&state.automationTab==='calendar'&&state.automation)renderAutomationCalendar()});
function renderAutomationCalendar(){const all=state.automation?.calendar||[],events=calendarFilteredEvents(),continuous=!!state.automation?.config?.automatic_grab_enabled;$('automationTitle').textContent='Release Calendar';$('automationSubtitle').textContent=continuous?'Your monitored release schedule, with Continuous Automation status built in.':'Plan upcoming TV episodes and movie releases in Guide or Calendar view.';$('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');$('automationContent').innerHTML=`<div class="release-calendar-shell">${renderCalendarHero(all)}${renderCalendarToolbar()}<section class="release-calendar-surface">${state.automationCalendarView==='month'&&!narrowCalendar.matches?renderCalendarMonth(events):renderCalendarGuide(events)}</section><div class="calendar-legend"><span><i class="upcoming"></i>Upcoming</span><span><i class="today"></i>Today</span><span><i class="missing"></i>Missing</span><span><i class="upgrade"></i>Upgrade</span><span><i class="imported"></i>Imported</span></div></div>`;calendarWireControls()}

function automationHistoryLabel(r){const kind=String(r.kind||'activity').replace(/[-_]/g,' ');return kind.replace(/\b\w/g,m=>m.toUpperCase())}
function renderAutomationHistory(){const rows=state.automation?.history||state.automation?.activity||[];$('automationTitle').textContent='Automation History';$('automationSubtitle').textContent='A local audit trail of metadata refreshes, library reconciliation, grabs, downloads, imports, and recovery events.';$('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');const failedKind=kind=>/fail|error|blacklist|reject|stalled/i.test(String(kind||''));$('automationContent').innerHTML=rows.length?`<div class="automation-history">${rows.map(r=>{const d=r.details||{},when=new Date(Number(r.ts||0)*1000);const size=Number(d.file_size||d.release_size||0);const detail=[d.quality,d.from_quality&&d.to_quality?`${d.from_quality} → ${d.to_quality}`:'',d.selection_source==='feed'?'RSS/new-release feed':d.selection_source==='scheduled-search'?'Scheduled Wanted search':'',d.indexer||'',size?formatBytes(size):'',d.destination||d.path||'',d.root||''].filter(Boolean).join(' • ');const release=d.release_title?`<small class="history-release" title="${escapeHtml(d.release_title)}">Release: ${escapeHtml(d.release_title)}</small>`:'';return `<article class="history-row history-${escapeHtml(r.kind||'activity')} ${failedKind(r.kind)?'is-failed':''}"><div class="history-dot"></div><div><div class="history-head"><strong>${escapeHtml(automationHistoryLabel(r))}${failedKind(r.kind)?' <em class="history-failed">Failed</em>':''}</strong><time>${Number.isNaN(when.getTime())?'':when.toLocaleString()}</time></div><p>${escapeHtml(r.message||'Automation event')}</p>${release}${detail?`<small class="history-detail">${escapeHtml(detail)}</small>`:''}${d.item_id?`<button class="history-open secondary-btn compact" data-open-auto="${escapeHtml(d.item_id)}">Open title</button>`:''}</div></article>`}).join('')}</div>`:automationEmpty('◷','No Automation history yet','Library scans, metadata updates, automatic grabs, and imports will appear here.');document.querySelectorAll('[data-open-auto]').forEach(b=>b.onclick=()=>openAutomationItem(b.dataset.openAuto))}
async function clearAutomationBlacklist(targetKey,guid=''){
  try{
    const r=await api('/api/automation/blacklist/clear',{target_key:targetKey,guid});
    await loadAutomation({quiet:true});renderAutomation();
    toast(`Removed ${Number(r.removed||0)} release blacklist entr${Number(r.removed||0)===1?'y':'ies'}. Automation can reconsider the release.`,'success');
  }catch(e){toast(e.message,'error')}
}
function renderAutomationHealth(){
  const h=state.automation?.health||{},a=state.automation?.automatic||{},roots=h.roots||[],bl=h.blacklists||[],holds=h.integrity_holds||[],ih=h.indexer_health||[];
  $('automationTitle').textContent='Health';
  $('automationSubtitle').textContent='What automation needs to run, and anything that needs you.';
  $('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');
  const metadataStatus=String(h.metadata?.status||'ready');
  const rootOffline=roots.filter(x=>!x.online).length;
  $('automationContent').innerHTML=`
    <div class="automation-health-grid">
      <article class="automation-health-card ${metadataStatus==='ready'?'good':'warning'}"><span>METADATA</span><strong>${metadataStatus==='ready'?'READY':'CHECK'}</strong><small>${escapeHtml(h.metadata?.url||'Not configured')} • ${Number(h.metadata?.updated||0)}/${Number(h.metadata?.attempted||0)} verified in last sweep${Number(h.metadata?.pending_retry||0)?` • ${Number(h.metadata.pending_retry)} retry pending`:''}</small></article>
      <article class="automation-health-card ${rootOffline?'warning':'good'}"><span>ROOT FOLDERS</span><strong>${Number(h.roots_online||0)}/${Number(h.roots_total||0)}</strong><small>${rootOffline?`${rootOffline} offline`:'All configured roots online'}</small></article>
      <article class="automation-health-card ${Number(h.indexers_enabled||0)?'good':'warning'}"><span>INDEXERS</span><strong>${Number(h.indexers_enabled||0)}/${Number(h.indexers_total||0)}</strong><small>enabled</small></article>
      <article class="automation-health-card"><span>MONITORED</span><strong>${Number(h.monitored_tv||0)+Number(h.monitored_movies||0)}</strong><small>${Number(h.monitored_tv||0)} TV • ${Number(h.monitored_movies||0)} movies</small></article>
      <article class="automation-health-card ${Number(h.wanted_missing||0)+Number(h.wanted_upgrades||0)?'attention':'good'}"><span>WANTED</span><strong>${Number(h.wanted_missing||0)+Number(h.wanted_upgrades||0)}</strong><small>${Number(h.wanted_missing||0)} missing • ${Number(h.wanted_upgrades||0)} upgrade${Number(h.wanted_upgrades||0)===1?'':'s'}</small></article>
      <article class="automation-health-card ${Number(h.blacklist_count||0)?'attention':'good'}"><span>FAILED RELEASES</span><strong>${Number(h.blacklist_count||0)}</strong><small>${Number(h.blacklist_count||0)?'automatically blacklisted':'No bad releases retained'}</small></article>
      <article class="automation-health-card ${Number(h.needs_attention_count||0)?'warning':'good'}"><span>NEEDS ATTENTION</span><strong>${Number(h.needs_attention_count||0)}</strong><small>${Number(h.needs_attention_count||0)?'preserved imports or integrity holds waiting for action':'No blocked imports'}</small></article>
      <article class="automation-health-card ${holds.length?'attention':'good'}"><span>INTEGRITY HOLDS</span><strong>${holds.length}</strong><small>${holds.length?'automatic search paused for manual review':'No repeated duplicate-media targets'}</small></article>
      <article class="automation-health-card ${h.feed_enabled?'good':''}"><span>RELEASE FEED</span><strong>${h.feed_enabled?'ACTIVE':'OFF'}</strong><small>${h.feed_enabled?`${Number(h.last_feed_count||0)} recent releases • last poll ${h.last_feed_poll_ts?new Date(Number(h.last_feed_poll_ts)*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'pending'}`:'Enable Continuous feed polling in Setup'}</small></article>
      <article class="automation-health-card ${h.quiet_hours?.active?'warning':h.quiet_hours?.enabled?'good':''}"><span>QUIET HOURS</span><strong>${h.quiet_hours?.active?'ACTIVE':h.quiet_hours?.enabled?'READY':'OFF'}</strong><small>${h.quiet_hours?.enabled?`${escapeHtml(h.quiet_hours.start||'')} – ${escapeHtml(h.quiet_hours.end||'')}`:'No automatic grab blackout window'}</small></article>
    </div>
    <div class="automation-health-columns">
      <section class="automation-health-panel"><div class="automation-section-head"><div><h2>Root folders</h2></div></div>
        ${roots.length?roots.map(r=>`<div class="automation-health-row"><span class="health-dot ${r.online?'good':'bad'}"></span><div><strong>${escapeHtml(r.kind)}</strong><small>${escapeHtml(r.path)}</small></div><b>${r.online?'ONLINE':'OFFLINE'}</b></div>`).join(''):automationEmpty('◇','No Root Folders','Configure TV and Movie Root Folders in Setup.')}
      </section>
      <section class="automation-health-panel"><div class="automation-section-head"><div><h2>Indexer reliability</h2></div></div>
        ${ih.length?ih.map(x=>`<div class="automation-health-row"><span class="health-dot ${Number(x.penalty||0)>=36?'bad':Number(x.penalty||0)>0?'warn':'good'}"></span><div><strong>${escapeHtml(x.name)}</strong><small>${Number(x.recent_successes||0)} successful • ${Number(x.recent_failures||0)} failed in 24h</small></div><b>${Number(x.penalty||0)?`-${Number(x.penalty)} score`:'HEALTHY'}</b></div>`).join(''):`<div class="automation-health-empty">Indexer reliability starts learning after automatic downloads complete or fail.</div>`}
      </section>
    </div>
    ${holds.length?`<section class="automation-health-panel automation-blacklist-panel"><div class="automation-section-head"><div><h2>Automatic search paused</h2><p>Two or more distinct releases produced the same conflicting media fingerprint. NewzDeck stopped unattended retries to avoid wasting bandwidth. Review the existing episode and use Interactive Search or Retry Import after correcting the source/library state.</p></div></div><div class="automation-blacklist-list">${holds.map(x=>`<div class="automation-blacklist-row"><div><strong>${escapeHtml(x.target_label||x.target_key||'Automation target')}</strong><span>${escapeHtml(x.message||'Repeated duplicate-media conflict')}</span><small>${Number(x.distinct_releases||0)} distinct releases • fingerprint ${escapeHtml(x.fingerprint||'unknown')} • ${x.updated_ts?new Date(Number(x.updated_ts)*1000).toLocaleString():''}</small></div></div>`).join('')}</div></section>`:''}
    ${(h.needs_attention||[]).length?`<section class="automation-health-panel automation-blacklist-panel"><div class="automation-section-head"><div><h2>Imports needing attention</h2><p>Downloaded files are preserved. Fix the Root Folder/storage issue, then retry without downloading the NZB again.</p></div></div><div class="automation-blacklist-list">${(h.needs_attention||[]).map((x,i)=>`<div class="automation-blacklist-row"><div><strong>${escapeHtml(x.name||'Automation package')}</strong><span>${escapeHtml(x.message||'Import needs attention')}</span></div><button class="secondary-btn compact" data-retry-import="${i}">Retry import</button></div>`).join('')}</div></section>`:''}
    <section class="automation-health-panel automation-blacklist-panel"><div class="automation-section-head"><div><h2>Failed release blacklist</h2><p>NewzDeck automatically skips these exact NZBs and tries the next-best qualifying release.</p></div>${bl.length?'<button class="secondary-btn compact" id="clearAllReleaseBlacklist">Clear all</button>':''}</div>
      ${bl.length?`<div class="automation-blacklist-list">${bl.map((x,i)=>`<div class="automation-blacklist-row"><div><strong>${escapeHtml(x.target_label||x.target_key||'Automation target')}</strong><span>${escapeHtml(x.title||'Unknown release')}</span><small>${escapeHtml(x.indexer||'Unknown indexer')} • ${escapeHtml(x.reason||'Download failed')} • ${x.failed_ts?new Date(Number(x.failed_ts)*1000).toLocaleString():''}</small></div><button class="secondary-btn compact" data-clear-blacklist="${i}">Retry release</button></div>`).join('')}</div>`:automationEmpty('✓','No failed releases blacklisted','Automatic failures will appear here. NewzDeck will immediately search for another candidate.')}
    </section>`;
  document.querySelectorAll('[data-retry-import]').forEach(b=>b.onclick=()=>{const x=(h.needs_attention||[])[Number(b.dataset.retryImport)];if(x)retryAutomationImport(x.collection_id,b)});
  document.querySelectorAll('[data-clear-blacklist]').forEach(b=>b.onclick=()=>{const x=bl[Number(b.dataset.clearBlacklist)];if(x)clearAutomationBlacklist(x.target_key,x.guid||'')});
  $('clearAllReleaseBlacklist')?.addEventListener('click',()=>clearAutomationBlacklist('',''));
}
async function retryAutomationImport(collectionId,button){const old=button?.textContent||'';if(button){button.disabled=true;button.textContent='Retrying…'}try{const r=await api('/api/automation/import/retry',{collection_id:collectionId});toast(r.message||'Import retry started.','success');setTimeout(async()=>{await loadAutomation({quiet:true});renderAutomation()},900)}catch(e){toast(e.message,'error')}finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}}

// Automation profile/indexer editor handlers.
const QUALITY_CATALOG=[
  '2160p Remux','2160p BluRay','2160p WEB-DL','2160p WEBRip','2160p HDTV',
  '1080p Remux','1080p BluRay','1080p WEB-DL','1080p WEBRip','1080p HDTV',
  '720p BluRay','720p WEB-DL','720p WEBRip','720p HDTV','576p DVD','480p DVD'
];
const QUALITY_POLICY_OPTIONS=['allow','prefer','require','avoid'];
const QUALITY_POLICY_FIELDS={
  dynamic_range:{hdr:'qualityPolicyHdr',hdr10_plus:'qualityPolicyHdr10Plus',dolby_vision:'qualityPolicyDolbyVision',dv_hdr:'qualityPolicyDvHdr'},
  video_codec:{hevc:'qualityPolicyHevc',avc:'qualityPolicyAvc',av1:'qualityPolicyAv1'},
  audio:{atmos:'qualityPolicyAtmos',truehd:'qualityPolicyTruehd',dts_hd:'qualityPolicyDtsHd',dd_plus:'qualityPolicyDdPlus',aac:'qualityPolicyAac'}
};
const QUALITY_TEMPLATE_FALLBACKS={
  'quality-4k-preferred':{qualities:['2160p Remux','2160p BluRay','2160p WEB-DL','2160p WEBRip','1080p Remux','1080p BluRay','1080p WEB-DL','1080p WEBRip','720p WEB-DL','720p HDTV'],cutoff:'2160p WEB-DL',min_size_mb:0,max_size_gb:0,reject_terms:['cam','telesync','password','encrypted'],preferred_groups:[],custom_formats:[],upgrade_dynamic_range:true,prefer_proper_repack:true,trait_policies:{dynamic_range:{hdr:'prefer',hdr10_plus:'prefer',dolby_vision:'prefer',dv_hdr:'prefer'},video_codec:{hevc:'prefer',avc:'allow',av1:'allow'},audio:{atmos:'prefer',truehd:'allow',dts_hd:'allow',dd_plus:'allow',aac:'allow'}}},
  'quality-1080p':{qualities:['1080p Remux','1080p BluRay','1080p WEB-DL','1080p WEBRip','1080p HDTV','720p WEB-DL','720p HDTV'],cutoff:'1080p WEB-DL',min_size_mb:0,max_size_gb:0,reject_terms:['cam','telesync','password','encrypted'],preferred_groups:[],custom_formats:[],upgrade_dynamic_range:true,prefer_proper_repack:true,trait_policies:{dynamic_range:{hdr:'allow',hdr10_plus:'allow',dolby_vision:'allow',dv_hdr:'allow'},video_codec:{hevc:'prefer',avc:'allow',av1:'allow'},audio:{atmos:'prefer',truehd:'allow',dts_hd:'allow',dd_plus:'allow',aac:'allow'}}}
};
let qualityProfileDraftQualities=[];
function qualityProfileLines(value=''){return String(value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)}
function qualityProfileFormatsText(rows=[]){return (Array.isArray(rows)?rows:[]).map(f=>`${String(f?.name||'Preference').trim()} | ${(f?.contains||[]).join(', ')} | ${Number(f?.score||0)}`).join('\n')}
function parseQualityProfileFormats(value=''){return qualityProfileLines(value).map(line=>{const parts=line.split('|').map(x=>x.trim()),name=parts[0]||'Preference';const contains=String(parts[1]||'').split(',').map(x=>x.trim()).filter(Boolean);const score=Number(parts[2]||0);return {name,contains,score:Number.isFinite(score)?Math.trunc(score):0}}).filter(x=>x.contains.length||x.name)}
function qualityPolicySelectHtml(value='allow'){return QUALITY_POLICY_OPTIONS.map(x=>`<option value="${x}" ${x===value?'selected':''}>${x[0].toUpperCase()+x.slice(1)}</option>`).join('')}
function normalizedTraitPolicies(profile={}){
  const p=profile?.trait_policies||{},id=String(profile?.id||'');
  if(!Object.keys(p?.dynamic_range||{}).length&&QUALITY_TEMPLATE_FALLBACKS[id])return JSON.parse(JSON.stringify(QUALITY_TEMPLATE_FALLBACKS[id].trait_policies));
  const out={dynamic_range:{},video_codec:{},audio:{}};
  Object.entries(QUALITY_POLICY_FIELDS).forEach(([section,fields])=>Object.keys(fields).forEach(k=>out[section][k]=QUALITY_POLICY_OPTIONS.includes(String(p?.[section]?.[k]))?String(p[section][k]):'allow'));
  return out;
}
function setQualityPolicies(profile={}){
  const policies=normalizedTraitPolicies(profile);
  Object.entries(QUALITY_POLICY_FIELDS).forEach(([section,fields])=>Object.entries(fields).forEach(([key,id])=>{const el=$(id);if(el){el.innerHTML=qualityPolicySelectHtml(policies?.[section]?.[key]||'allow');el.value=policies?.[section]?.[key]||'allow'}}));
  $('qualityProfileDynamicUpgrades').checked=profile?.upgrade_dynamic_range!==false;
  $('qualityProfileProperRepack').checked=profile?.prefer_proper_repack!==false;
}
function collectQualityPolicies(){const out={dynamic_range:{},video_codec:{},audio:{}};Object.entries(QUALITY_POLICY_FIELDS).forEach(([section,fields])=>Object.entries(fields).forEach(([key,id])=>out[section][key]=$(id)?.value||'allow'));return out}
function refreshQualityCutoff(selected=''){
  const select=$('qualityProfileCutoff');if(!select)return;
  const current=String(selected||select.value||'');
  select.innerHTML=qualityProfileDraftQualities.map(q=>`<option value="${escapeHtml(q)}">${escapeHtml(q)}</option>`).join('');
  select.value=qualityProfileDraftQualities.includes(current)?current:(qualityProfileDraftQualities[0]||'');
}
function renderQualityLadder(selectedCutoff=''){
  const list=$('qualityProfileQualityList');if(!list)return;
  list.innerHTML=qualityProfileDraftQualities.length?qualityProfileDraftQualities.map((q,i)=>`<div class="quality-ladder-row"><span class="quality-rank">${i+1}</span><strong>${escapeHtml(q)}</strong><div class="quality-ladder-actions"><button class="ghost-btn compact" type="button" data-quality-up="${i}" ${i===0?'disabled':''} aria-label="Move up" title="Move up"><i class="ui-icon up" aria-hidden="true"></i></button><button class="ghost-btn compact" type="button" data-quality-down="${i}" ${i===qualityProfileDraftQualities.length-1?'disabled':''} aria-label="Move down" title="Move down"><i class="ui-icon down" aria-hidden="true"></i></button><button class="ghost-btn compact danger-soft" type="button" data-quality-remove="${i}" aria-label="Remove quality" title="Remove quality"><i class="ui-icon close" aria-hidden="true"></i></button></div></div>`).join(''):'<div class="quality-ladder-empty">Add at least one acceptable quality.</div>';
  const add=$('qualityProfileAddQuality');if(add){const available=QUALITY_CATALOG.filter(q=>!qualityProfileDraftQualities.includes(q));add.innerHTML=available.map(q=>`<option value="${escapeHtml(q)}">${escapeHtml(q)}</option>`).join('');$('qualityProfileAddQualityBtn').disabled=!available.length}
  refreshQualityCutoff(selectedCutoff);
  list.querySelectorAll('[data-quality-up]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.qualityUp),cut=$('qualityProfileCutoff')?.value||'';[qualityProfileDraftQualities[i-1],qualityProfileDraftQualities[i]]=[qualityProfileDraftQualities[i],qualityProfileDraftQualities[i-1]];renderQualityLadder(cut);updateQualityProfileSummary()});
  list.querySelectorAll('[data-quality-down]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.qualityDown),cut=$('qualityProfileCutoff')?.value||'';[qualityProfileDraftQualities[i+1],qualityProfileDraftQualities[i]]=[qualityProfileDraftQualities[i],qualityProfileDraftQualities[i+1]];renderQualityLadder(cut);updateQualityProfileSummary()});
  list.querySelectorAll('[data-quality-remove]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.qualityRemove),cut=$('qualityProfileCutoff')?.value||'';qualityProfileDraftQualities.splice(i,1);renderQualityLadder(cut);updateQualityProfileSummary()});
}
function profileTemplateSource(id){const live=(state.automation?.profiles||[]).find(x=>String(x.id)===String(id));return JSON.parse(JSON.stringify(live||QUALITY_TEMPLATE_FALLBACKS[id]||{}))}
function applyQualityTemplate(id,{keepName=true}={}){
  const t=profileTemplateSource(id);if(!t?.qualities?.length)return;
  qualityProfileDraftQualities=[...t.qualities];
  $('qualityProfileMinSize').value=Number(t.min_size_mb||0);$('qualityProfileMaxSize').value=Number(t.max_size_gb||0);
  $('qualityProfileFormats').value=qualityProfileFormatsText(t.custom_formats||[]);$('qualityProfileGroups').value=(t.preferred_groups||[]).join('\n');$('qualityProfileRejectTerms').value=(t.reject_terms||[]).join('\n');setQualityPolicies(t);renderQualityLadder(t.cutoff||'');
  if(!keepName&&!$('qualityProfileName').value.trim())$('qualityProfileName').value=id==='quality-4k-preferred'?'My 4K Profile':id==='quality-1080p'?'My 1080p Profile':'';
  updateQualityProfileSummary();
}
function updateQualityProfileSummary(){
  const box=$('qualityProfileSummary');if(!box)return;
  const cutoff=$('qualityProfileCutoff')?.value||'—',pol=collectQualityPolicies(),preferred=[];
  Object.entries(pol.dynamic_range).forEach(([k,v])=>{if(v==='prefer'||v==='require')preferred.push(`${v} ${k.replaceAll('_',' ')}`)});Object.entries(pol.video_codec).forEach(([k,v])=>{if(v==='prefer'||v==='require')preferred.push(`${v} ${k.replaceAll('_',' ')}`)});Object.entries(pol.audio).forEach(([k,v])=>{if(v==='prefer'||v==='require')preferred.push(`${v} ${k.replaceAll('_',' ')}`)});
  box.innerHTML=`<strong>Profile behavior</strong><span>${qualityProfileDraftQualities.length?`Accept ${qualityProfileDraftQualities.length} ranked quality tier${qualityProfileDraftQualities.length===1?'':'s'}; base cutoff ${escapeHtml(cutoff)}.`:'No qualities selected.'} ${$('qualityProfileDynamicUpgrades')?.checked?'HDR/Dolby Vision can continue upgrading after the base cutoff.':'Dynamic-range upgrades stop at the base cutoff.'}</span>${preferred.length?`<small>${escapeHtml(preferred.join(' • '))}</small>`:''}`;
}
function openQualityProfile(id=''){
  const p=(state.automation?.profiles||[]).find(x=>String(x.id)===String(id))||null;
  $('qualityProfileId').value=p?.id||'';$('qualityProfileTitle').textContent=p?'Edit Quality Profile':'New Quality Profile';$('qualityProfileName').value=p?.name||'';
  $('qualityProfileTemplate').value='custom';
  if(p){qualityProfileDraftQualities=[...(p.qualities||[])];$('qualityProfileMinSize').value=Number(p.min_size_mb||0);$('qualityProfileMaxSize').value=Number(p.max_size_gb||0);$('qualityProfileFormats').value=qualityProfileFormatsText(p.custom_formats||[]);$('qualityProfileGroups').value=(p.preferred_groups||[]).join('\n');$('qualityProfileRejectTerms').value=(p.reject_terms||[]).join('\n');setQualityPolicies(p);renderQualityLadder(p.cutoff||'')}
  else{$('qualityProfileTemplate').value='quality-4k-preferred';applyQualityTemplate('quality-4k-preferred',{keepName:false})}
  $('qualityProfileDelete').classList.toggle('hidden',!p);openAppDialog($('qualityProfileModal'));updateQualityProfileSummary();setTimeout(()=>$('qualityProfileName')?.focus(),30);
}
async function saveQualityProfile(){
  const button=$('qualityProfileSave'),old=button?.textContent||'Save profile';
  const payload={id:$('qualityProfileId')?.value||'',name:$('qualityProfileName')?.value.trim()||'',qualities:[...qualityProfileDraftQualities],cutoff:$('qualityProfileCutoff')?.value||'',min_size_mb:Number($('qualityProfileMinSize')?.value||0),max_size_gb:Number($('qualityProfileMaxSize')?.value||0),custom_formats:parseQualityProfileFormats($('qualityProfileFormats')?.value||''),preferred_groups:qualityProfileLines($('qualityProfileGroups')?.value||''),reject_terms:qualityProfileLines($('qualityProfileRejectTerms')?.value||''),trait_policies:collectQualityPolicies(),upgrade_dynamic_range:Boolean($('qualityProfileDynamicUpgrades')?.checked),prefer_proper_repack:Boolean($('qualityProfileProperRepack')?.checked)};
  if(!payload.qualities.length){toast('Add at least one allowed quality.','error');return}if(button){button.disabled=true;button.textContent='Saving…'}
  try{await api('/api/automation/profile/save',payload);await loadAutomation({quiet:true,render:false});closeAppDialog($('qualityProfileModal'));if(state.activeView==='automation'&&state.automationTab==='profiles')renderAutomation({animate:false});toast('Quality profile saved.','success')}catch(e){toast(e.message,'error')}finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}
}
async function deleteQualityProfile(){
  const id=$('qualityProfileId')?.value||'';if(!id)return;const name=$('qualityProfileName')?.value.trim()||'this quality profile';if(!await confirmAction({title:`Delete ${name}?`,message:'Titles that use this profile keep it until you choose another one.',confirmLabel:'Delete profile',cancelLabel:'Keep profile',danger:true}))return;
  const button=$('qualityProfileDelete'),old=button?.textContent||'Delete';if(button){button.disabled=true;button.textContent='Deleting…'}
  try{await api('/api/automation/profile/delete',{id});await loadAutomation({quiet:true,render:false});closeAppDialog($('qualityProfileModal'));if(state.activeView==='automation'&&state.automationTab==='profiles')renderAutomation({animate:false});toast('Quality profile deleted.','success')}catch(e){toast(e.message,'error')}finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}
}
function openIndexerModal(id=''){
  const x=(state.automation?.indexers||[]).find(v=>String(v.id)===String(id))||null;
  $('indexerId').value=x?.id||'';
  $('indexerModalTitle').textContent=x?'Edit Indexer':'Add Indexer';
  $('indexerName').value=x?.name||'';
  $('indexerEnabled').value=x?.enabled===false?'false':'true';
  $('indexerUrl').value=x?.url||'';
  $('indexerApiKey').value='';
  $('indexerApiKey').placeholder=x?.api_key_configured?'Saved key • leave blank to keep':'API key';
  $('indexerTvCategories').value=x?.categories_tv||'5000';
  $('indexerMovieCategories').value=x?.categories_movies||'2000';
  $('indexerDelete').classList.toggle('hidden',!x);
  $('indexerTest').classList.toggle('hidden',!x);
  const result=$('indexerTestResult');result.className='test-result hidden';result.textContent='';
  openAppDialog($('indexerModal'));
  setTimeout(()=>$('indexerName')?.focus(),30);
}
function indexerEditorPayload(){
  const id=$('indexerId')?.value||'',saved=(state.automation?.indexers||[]).find(x=>String(x.id)===String(id));
  return {
    id,
    name:$('indexerName')?.value.trim()||'',
    enabled:$('indexerEnabled')?.value!=='false',
    url:$('indexerUrl')?.value.trim()||'',
    api_key:$('indexerApiKey')?.value.trim()||'',
    allow_empty_key:!!saved?.api_key_configured,
    categories_tv:$('indexerTvCategories')?.value.trim()||'5000',
    categories_movies:$('indexerMovieCategories')?.value.trim()||'2000'
  };
}
async function saveIndexer(){
  const button=$('indexerSave'),old=button?.textContent||'Save indexer';
  if(button){button.disabled=true;button.textContent='Saving…'}
  try{
    const d=await api('/api/automation/indexer/save',indexerEditorPayload());
    await loadAutomation({quiet:true,render:false});
    if(d?.indexer?.id)$('indexerId').value=d.indexer.id;
    closeAppDialog($('indexerModal'));
    if(state.activeView==='automation'&&state.automationTab==='indexers')renderAutomation({animate:false});
    toast('Indexer saved.','success');
  }catch(e){toast(e.message,'error')}
  finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}
}
async function testIndexer(){
  const id=$('indexerId')?.value||'',result=$('indexerTestResult'),button=$('indexerTest'),old=button?.textContent||'Test';
  if(!id){result.className='test-result error';result.textContent='Save this indexer before testing the connection.';return}
  if(button){button.disabled=true;button.textContent='Testing…'}
  result.className='test-result';result.textContent='Testing Newznab capabilities…';
  try{
    const d=await api('/api/automation/indexer/test',indexerEditorPayload());
    result.className='test-result success';result.textContent=`Connected${d?.latency_ms?` • ${Math.round(Number(d.latency_ms))} ms`:''}${d?.server?` • ${d.server}`:''}`;
  }catch(e){result.className='test-result error';result.textContent=e.message}
  finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}
}
async function deleteIndexer(){
  const id=$('indexerId')?.value||'';if(!id)return;
  const name=$('indexerName')?.value.trim()||'this indexer';
  if(!await confirmAction({title:`Delete ${name}?`,confirmLabel:'Delete indexer',cancelLabel:'Keep indexer',danger:true}))return;
  const button=$('indexerDelete'),old=button?.textContent||'Delete';
  if(button){button.disabled=true;button.textContent='Deleting…'}
  try{
    await api('/api/automation/indexer/delete',{id});
    await loadAutomation({quiet:true,render:false});
    closeAppDialog($('indexerModal'));
    if(state.activeView==='automation'&&state.automationTab==='indexers')renderAutomation({animate:false});
    toast('Indexer deleted.','success');
  }catch(e){toast(e.message,'error')}
  finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}
}

function renderAutomationProfiles(){const ps=state.automation?.profiles||[];$('automationTitle').textContent='Quality Profiles';$('automationSubtitle').textContent='Define acceptable qualities, upgrade cutoffs, and preferred release terms.';$('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');$('automationContent').innerHTML=`<div class="automation-section-head"><div><h2>${ps.length} quality profile${ps.length===1?'':'s'}</h2></div><button class="primary-btn" id="newQualityProfileBtn" data-icon="plus">New profile</button></div><div class="profile-grid">${ps.map(p=>`<article class="profile-card" data-profile="${escapeHtml(p.id)}"><div><h3>${escapeHtml(p.name)}</h3><p>Cutoff: <b>${escapeHtml(p.cutoff||'—')}</b></p></div><ol>${(p.qualities||[]).slice(0,8).map(q=>`<li class="${q===p.cutoff?'cutoff':''}">${escapeHtml(q)}${q===p.cutoff?' <span>cutoff</span>':''}</li>`).join('')}</ol><div class="profile-formats">${(()=>{const tp=normalizedTraitPolicies(p),tags=[];Object.entries(tp.dynamic_range||{}).forEach(([k,v])=>{if(v==='prefer'||v==='require')tags.push(`${k.replaceAll('_',' ')} • ${v}`)});Object.entries(tp.video_codec||{}).forEach(([k,v])=>{if(v==='prefer'||v==='require')tags.push(`${k.toUpperCase()} • ${v}`)});Object.entries(tp.audio||{}).forEach(([k,v])=>{if(v==='prefer'||v==='require')tags.push(`${k.replaceAll('_',' ')} • ${v}`)});return tags.slice(0,5).map(x=>`<span>${escapeHtml(x)}</span>`).join('')})()}${(p.custom_formats||[]).map(f=>`<span>${escapeHtml(f.name)} ${Number(f.score||0)>=0?'+':''}${Number(f.score||0)}</span>`).join('')}${Number(p.min_size_mb||0)?`<span>Min ${Number(p.min_size_mb)} MB</span>`:''}${Number(p.max_size_gb||0)?`<span>Max ${Number(p.max_size_gb)} GB</span>`:''}${(p.preferred_groups||[]).length?`<span>${(p.preferred_groups||[]).length} preferred group${p.preferred_groups.length===1?'':'s'}</span>`:''}${(p.reject_terms||[]).length?`<span>${(p.reject_terms||[]).length} reject term${p.reject_terms.length===1?'':'s'}</span>`:''}</div><button class="icon-only secondary-btn" data-edit-profile="${escapeHtml(p.id)}" title="Edit profile" data-icon="pencil">Edit profile</button></article>`).join('')}</div>`;$('newQualityProfileBtn').onclick=()=>openQualityProfile();document.querySelectorAll('[data-edit-profile]').forEach(b=>b.onclick=()=>openQualityProfile(b.dataset.editProfile))}
function renderAutomationIndexers(){const idx=state.automation?.indexers||[];$('automationTitle').textContent='Indexers';$('automationSubtitle').textContent='Connect Newznab indexers for interactive and automatic TV/movie release searches.';$('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');$('automationContent').innerHTML=`<div class="automation-section-head"><div><h2>${idx.length} indexer${idx.length===1?'':'s'}</h2></div><button class="primary-btn" id="newIndexerBtn" data-icon="plus">Add indexer</button></div>${idx.length?`<div class="indexer-list">${idx.map(x=>`<div class="indexer-row"><span class="indexer-state ${x.enabled?'on':'off'}">${x.enabled?'On':'Off'}</span><div><strong>${escapeHtml(x.name)}</strong><small>${escapeHtml(x.url)} • TV ${escapeHtml(x.categories_tv||'5000')} • Movies ${escapeHtml(x.categories_movies||'2000')}</small></div><span class="indexer-key">${x.api_key_configured?'API key saved':'No API key'}</span><button class="icon-only secondary-btn compact" data-edit-indexer="${escapeHtml(x.id)}" title="Edit indexer" data-icon="pencil">Edit</button></div>`).join('')}</div>`:automationEmpty('⌁','No indexers configured','Add a Newznab-compatible indexer to search for TV and movie releases.')}`;$('newIndexerBtn').onclick=()=>openIndexerModal();document.querySelectorAll('[data-edit-indexer]').forEach(b=>b.onclick=()=>openIndexerModal(b.dataset.editIndexer))}
function rootRows(kind,roots){const label=kind==='tv'?'TV':'Movie';return `<div class="automation-root-list" data-root-kind="${kind}">${roots.length?roots.map((r,i)=>`<div><strong title="${escapeHtml(r)}">${escapeHtml(r)}</strong><button type="button" class="icon-only danger-lite" data-remove-root="${kind}" data-root-index="${i}" title="Remove root folder" data-icon="trash">Remove</button></div>`).join(''):'<p>No root folders configured.</p>'}</div><div class="automation-root-actions"><button type="button" class="secondary-btn" data-add-root="${kind}" data-icon="folder-plus">Add root folder</button><div class="automation-root-path-row"><input data-root-path="${kind}" aria-label="${label} folder path" placeholder="Or enter a full ${label} folder path…"><button type="button" class="secondary-btn" data-add-root-path="${kind}">Add path</button></div></div><small class="metadata-provider-note">${roots.length} configured root${roots.length===1?'':'s'} • Multiple drives and UNC paths are supported.</small>`}
function automationStorageSetupCard(){
  const storage=state.automation?.storage||{},roots=Array.isArray(storage.roots)?storage.roots:[],lowRoots=Array.isArray(storage.low_roots)?storage.low_roots:[];
  const reserveGb=Number(storage.reserve_gb??state.automation?.config?.automatic_storage_reserve_gb??5),reservePercent=Number(storage.reserve_percent??state.automation?.config?.automatic_storage_reserve_percent??5);
  const summary=lowRoots.length?`${lowRoots.length} media root${lowRoots.length===1?' is':'s are'} below the configured reserve`:roots.length?'All online media roots meet the configured reserve':'No media roots configured';
  const rows=roots.length?roots.map(r=>{const online=!!r.online,reserveOk=!!r.reserve_ok,status=!online?'OFFLINE':reserveOk?'RESERVE OK':'BELOW RESERVE',kind=String(r.kind||'media').toUpperCase(),free=Number(r.free||0),freePercent=Number(r.free_percent||0),reserve=Number(r.reserve||0);return `<div class="automation-health-row"><span class="health-dot ${online&&reserveOk?'good':'bad'}"></span><div><strong>${escapeHtml(kind)} • ${escapeHtml(r.path||'')}</strong><small>${online?`${free>0?formatBytes(free):'0 B'} free • ${freePercent.toFixed(1)}% free • reserve ${reserve>0?formatBytes(reserve):'0 B'}`:'Root folder is offline or unavailable'}</small></div><b>${status}</b></div>`}).join(''):'<p class="metadata-provider-note">Add a TV or Movie Root Folder to monitor free space.</p>';
  return `<article class="automation-setup-card automation-storage-setup-card"><h2>Drive space</h2><p>Continuous Automation uses the larger of the configured GB minimum and percentage reserve before unattended grabs and Smart Import.</p><div class="setup-status ${lowRoots.length?'warning':roots.length?'good':''}" id="automaticStorageHealthStatus">${summary}</div><div class="automation-health-list">${rows}</div><small class="metadata-provider-note">Current policy: ${reserveGb} GB minimum • ${reservePercent?`${reservePercent}% of drive`:'percentage reserve off'}.</small></article>`;
}
const integrityReviewState={audit:null};
function automationIntegritySetupCard(){
  const a=integrityReviewState.audit,count=Number(a?.needs_review_count||0),known=!!a;
  const summary=known?(count?`${count} finding${count===1?' needs':'s need'} review`:`No current integrity findings`):'Run a read-only audit of current library assignments';
  return `<article class="automation-setup-card automation-integrity-setup-card"><h2>Library check</h2><p>Compare stored release provenance and file fingerprints against the monitored title. Nothing is deleted or moved automatically.</p><div class="setup-status ${known?(count?'warning':'good'):''}" id="libraryIntegrityStatus">${summary}</div><div class="setup-card-actions"><button class="secondary-btn" id="libraryIntegrityReviewBtn" type="button">${known?'Review findings':'Run integrity review'}</button></div><small class="metadata-provider-note">Mark Missing clears only NewzDeck's association and excludes that exact reviewed file fingerprint from immediate re-attachment. The media file stays on disk.</small></article>`;
}
function integrityReviewKey(r){return `${String(r?.item_id||'')}|${r?.season??''}|${r?.episode??''}|${String(r?.path||'').toLowerCase()}`}
function integrityReviewEntries(audit){
  const map=new Map();
  const add=(row,reason,type)=>{if(!row?.item_id||!row?.path)return;const key=integrityReviewKey(row),rec=map.get(key)||{...row,reasons:[],types:[]};if(reason&&!rec.reasons.includes(reason))rec.reasons.push(reason);if(type&&!rec.types.includes(type))rec.types.push(type);map.set(key,rec)};
  (audit?.identity_mismatch_examples||[]).forEach(r=>add(r,r.reason||'Stored release identity does not match this series.','identity'));
  (audit?.edition_mismatch_examples||[]).forEach(r=>add(r,`Country/edition mismatch: expected ${r.expected_country||'—'}, observed ${r.observed_country||'—'}.`,'edition'));
  return [...map.values()];
}
function integrityEpisodeLabel(r){return r?.season!=null?`S${String(Number(r.season||0)).padStart(2,'0')}E${String(Number(r.episode||0)).padStart(2,'0')}`:''}
function renderIntegrityReview(audit){
  integrityReviewState.audit=audit||{};const entries=integrityReviewEntries(audit),dupes=Array.isArray(audit?.cross_title_duplicates)?audit.cross_title_duplicates:[],episodeDupes=Array.isArray(audit?.same_title_cross_episode_duplicates)?audit.same_title_cross_episode_duplicates:[];
  const head=`<div class="automation-section-head"><div><div class="eyebrow">READ-ONLY AUDIT</div><h2>${Number(audit?.needs_review_count||0)} finding${Number(audit?.needs_review_count||0)===1?' needs':'s need'} review</h2><p>${Number(audit?.file_records||0).toLocaleString()} library file records checked • ${Number(audit?.identity_mismatches||0)} identity mismatch${Number(audit?.identity_mismatches||0)===1?'':'es'} • ${Number(audit?.cross_title_duplicate_fingerprints||0)} cross-title duplicate fingerprint${Number(audit?.cross_title_duplicate_fingerprints||0)===1?'':'s'} • ${Number(audit?.same_title_cross_episode_duplicate_fingerprints||0)} same-series episode duplicate${Number(audit?.same_title_cross_episode_duplicate_fingerprints||0)===1?'':'s'}</p></div><button class="secondary-btn" id="integrityReviewRefresh" data-icon="refresh" type="button">Refresh audit</button></div>`;
  const rows=entries.length?entries.map(r=>{const ep=integrityEpisodeLabel(r),release=String(r.release_title||r.identity_probe||''),reason=(r.reasons||[]).join(' • ');return `<article class="automation-card"><div class="automation-card-head"><div><b>${escapeHtml(r.title||'Library item')}${ep?` • ${escapeHtml(ep)}`:''}</b><small>${escapeHtml(reason)}</small></div><span class="service-status-badge error">REVIEW</span></div><div class="settings-callout warning"><b>Original release / identity</b><span>${escapeHtml(release||'No retained release provenance; finding is based on current library identity.')}</span></div><div class="settings-callout"><b>Current file</b><span>${escapeHtml(r.path||'')}</span></div><div class="setup-card-actions"><button class="icon-only secondary-btn compact" data-integrity-open="${escapeHtml(integrityReviewKey(r))}" type="button" title="Open folder" data-icon="folder-open">Open folder</button><button class="danger-lite" data-integrity-missing="${escapeHtml(integrityReviewKey(r))}" type="button">Mark Missing (keep file)</button></div></article>`}).join(''):`<div class="automation-empty"><strong>No identity mismatches</strong><span>The strict series audit found no mismatched stored release/file identities.</span></div>`;
  const duplicateRows=dupes.length?`<div class="automation-section-head"><div><div class="eyebrow">CROSS-TITLE DUPLICATES</div><h2>${dupes.length} shared fingerprint group${dupes.length===1?'':'s'}</h2><p>Review which library target legitimately owns the physical file before clearing an association.</p></div></div>${dupes.map(g=>`<article class="automation-card"><div class="automation-card-head"><div><b>Same physical fingerprint assigned to multiple titles</b><small>${escapeHtml(g.fingerprint||'')}</small></div><span class="service-status-badge warning">DUPLICATE</span></div>${(g.targets||[]).map(t=>`<div class="automation-health-row"><span class="health-dot bad"></span><div><strong>${escapeHtml(t.title||'')}${t.season!=null?` • ${escapeHtml(integrityEpisodeLabel(t))}`:''}</strong><small>${escapeHtml(t.path||'')}</small></div><div class="setup-card-actions"><button class="icon-only secondary-btn compact" data-integrity-open="${escapeHtml(integrityReviewKey(t))}" type="button" title="Open folder" data-icon="folder-open">Open</button><button class="danger-lite" data-integrity-missing="${escapeHtml(integrityReviewKey(t))}" type="button">Mark Missing</button></div></div>`).join('')}</article>`).join('')}`:'';
  const episodeDuplicateRows=episodeDupes.length?`<div class="automation-section-head"><div><div class="eyebrow">SAME-SERIES EPISODE DUPLICATES</div><h2>${episodeDupes.length} suspicious fingerprint group${episodeDupes.length===1?'':'s'}</h2><p>Identical media bytes exist as separate physical files assigned to different episodes of the same series. Review the episode associations before clearing one.</p></div></div>${episodeDupes.map(g=>`<article class="automation-card"><div class="automation-card-head"><div><b>Identical media assigned to different episodes</b><small>${escapeHtml(g.fingerprint||'')}</small></div><span class="service-status-badge warning">DUPLICATE</span></div>${(g.targets||[]).map(t=>`<div class="automation-health-row"><span class="health-dot bad"></span><div><strong>${escapeHtml(t.title||'')}${t.season!=null?` • ${escapeHtml(integrityEpisodeLabel(t))}`:''}</strong><small>${escapeHtml(t.path||'')}</small></div><div class="setup-card-actions"><button class="icon-only secondary-btn compact" data-integrity-open="${escapeHtml(integrityReviewKey(t))}" type="button" title="Open folder" data-icon="folder-open">Open</button><button class="danger-lite" data-integrity-missing="${escapeHtml(integrityReviewKey(t))}" type="button">Mark Missing</button></div></div>`).join('')}</article>`).join('')}`:'';
  $('integrityReviewBody').innerHTML=head+rows+duplicateRows+episodeDuplicateRows;
  const allRows=new Map(entries.map(r=>[integrityReviewKey(r),r]));for(const g of [...dupes,...episodeDupes])for(const t of g.targets||[])if(!allRows.has(integrityReviewKey(t)))allRows.set(integrityReviewKey(t),t);
  $('integrityReviewRefresh').onclick=()=>loadIntegrityReview(true);
  document.querySelectorAll('[data-integrity-open]').forEach(b=>b.onclick=async()=>{const r=allRows.get(b.dataset.integrityOpen);if(!r)return;const done=beginButtonActivity(b,'Opening…');try{await api('/api/automation/library/integrity/open-folder',{item_id:r.item_id,season:r.season,episode:r.episode,path:r.path})}catch(e){toast(e.message,'error')}finally{done()}});
  document.querySelectorAll('[data-integrity-missing]').forEach(b=>b.onclick=async()=>{const r=allRows.get(b.dataset.integrityMissing);if(!r)return;const ep=integrityEpisodeLabel(r),label=`${r.title||'this item'}${ep?` ${ep}`:''}`;if(!await confirmAction({title:`Mark ${label} as Missing?`,message:'The media file is NOT deleted, moved, or renamed. NewzDeck only forgets this match and will not re-attach this exact file right away.',confirmLabel:'Mark Missing',cancelLabel:'Keep match',danger:true}))return;const done=beginButtonActivity(b,'Updating…');try{await api('/api/automation/library/integrity/mark-missing',{item_id:r.item_id,season:r.season,episode:r.episode,path:r.path});toast('Association cleared. The media file was left untouched.','success');await loadAutomation({quiet:true,render:false});await loadIntegrityReview(true)}catch(e){toast(e.message,'error')}finally{done()}});
}
async function loadIntegrityReview(refresh=false){
  $('integrityReviewBody').innerHTML='<div class="release-loading">Auditing library identity and fingerprints…</div>';
  try{const audit=await api('/api/automation/library/integrity-audit');renderIntegrityReview(audit);if(state.activeView==='automation'&&state.automationTab==='setup')renderAutomationSetup()}catch(e){$('integrityReviewBody').innerHTML=automationEmpty('!','Integrity audit failed',e.message)}
}
function openLibraryIntegrityReview(){openAppDialog($('integrityReviewModal'));loadIntegrityReview(true)}

function renderAutomationSetup(){
  const c=state.automation?.config||{},idx=state.automation?.indexers||[],enabled=idx.filter(x=>x.enabled!==false),a=state.automation?.automatic||{},q=a.quiet_hours||{};
  $('automationTitle').textContent='Automation Setup';
  $('automationSubtitle').textContent='Four steps. The first two are required.';
  $('automationAddBtn').classList.add('hidden');$('automationScanBtn').classList.add('hidden');
  const roots=(c.tv_roots||[]).length+(c.movie_roots||[]).length,step=state.automationSetupStep||'indexers';
  const steps=[['indexers','Indexers',enabled.length?`${enabled.length} on`:'Required'],['folders','Folders',roots?`${roots} set`:'Required'],['monitoring','Monitoring',c.automatic_grab_enabled?'On':'Off'],['import','Import rules',c.plex_organize_enabled!==false?'On':'Off']];
  $('automationContent').innerHTML=`<div class="setup-steps" role="tablist" aria-label="Setup steps">${steps.map(([id,name,status],i)=>`<button type="button" data-setup-step="${id}" data-label="${i+1}. ${name} (${status})" class="${id===step?'active':''}"><b>${i+1}</b><span>${name}<small>${status}</small></span></button>`).join('')}</div><div class="automation-setup-grid">
    <section class="setup-step" data-setup-panel="indexers"><article class="automation-setup-card automation-indexer-setup-card"><h2>Release search</h2><p>Indexers are the sites NewzDeck searches for TV and movie releases. Add at least one.</p><div class="setup-status ${enabled.length?'good':''}">${enabled.length?`${enabled.length} enabled`:'No indexers configured'}</div><div class="setup-card-actions"><button class="primary-btn" id="setupAddIndexerBtn" data-icon="plus">Add indexer</button><button class="secondary-btn" id="setupManageIndexersBtn">Manage</button></div></article>
    <details class="setup-advanced"><summary>Metadata service (advanced)</summary><article class="automation-setup-card automation-metadata-service-card"><h2>Metadata Service</h2><p>Discover and Automation use NewzDeck's hosted metadata service for TMDB titles, seasons, episodes, artwork, release dates, and availability. Future episodes are discovered automatically during background refreshes.</p><label>Metadata Service URL <small>(advanced)</small><input id="automationMetadataServiceUrl" value="${escapeHtml(c.metadata_service_url||'https://api.newzdeck.com')}" placeholder="https://api.newzdeck.com"></label><div class="setup-status ${c.metadata_service_authenticated?'good':''}" id="automationMetadataServiceStatus">${c.metadata_service_authenticated?'Cloud installation authenticated':'Cloud authentication is established automatically on first metadata request'}</div><small class="metadata-provider-note">Default: https://api.newzdeck.com • No local Metadata Server or TMDB key is required on this PC.</small><div class="setup-card-actions"><button class="secondary-btn" id="saveMetadataServiceBtn">Save metadata service</button><button class="secondary-btn" id="testMetadataServiceBtn">Test connection</button></div></article></details></section>
    <section class="setup-step" data-setup-panel="folders"><article class="automation-setup-card"><h2>TV folders</h2>${rootRows('tv',c.tv_roots||[])}<small class="metadata-provider-note">Example: D:\Media\TV Shows</small></article>
    <article class="automation-setup-card"><h2>Movie folders</h2>${rootRows('movie',c.movie_roots||[])}<small class="metadata-provider-note">Example: D:\Media\Movies</small></article>
    ${automationStorageSetupCard()}
    ${automationIntegritySetupCard()}</section>
    <section class="setup-step" data-setup-panel="monitoring"><article class="automation-setup-card automation-auto-card"><h2>Continuous Automation</h2><p>NewzDeck watches for new releases in the background and queues the ones that match your quality profile.</p>
      <div class="setup-status ${c.automatic_grab_enabled?(q.active?'warning':'good'):''}" id="automaticDownloadStatus">${c.automatic_grab_enabled?(q.active?`Quiet hours • resumes ${q.resume_ts?new Date(Number(q.resume_ts)*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):c.automatic_quiet_end}`:(a.running?`${automationRunDetail(a)}`:'Continuous Automation enabled')):'Continuous Automation is off'}</div>
      <div class="continuous-toggle-list">
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticGrabEnabled" ${c.automatic_grab_enabled?'checked':''}><span><b>Enable Continuous Automation</b><small>Monitor and automatically grab qualifying releases for monitored media.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticFeedEnabled" ${c.automatic_feed_enabled!==false?'checked':''}><span><b>Watch Newznab RSS/new-release feeds</b><small>Fast path for newly posted releases without repeated full searches.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticSmartRetryEnabled" ${c.automatic_smart_retry_enabled!==false?'checked':''}><span><b>Smart retry timing</b><small>Retry fresh releases quickly, then back off while the release feed keeps watching.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticBacklogEnabled" ${c.automatic_backlog_enabled?'checked':''}><span><b>Search existing missing backlog</b><small>Automatically search and grab released media that was already missing when Continuous Automation was enabled. When off, those items stay visible in Wanted as BACKLOG PAUSED and can still be searched manually.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticUpgradesEnabled" ${c.automatic_upgrades_enabled?'checked':''}><span><b>Automatically grab quality upgrades</b><small>Continue upgrading existing media until the configured profile cutoff is met.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticSeasonPacksEnabled" ${c.automatic_season_packs_enabled!==false?'checked':''}><span><b>Allow season packs as fallback</b><small>Search individual episodes first. Only try a complete pack when the entire fully aired monitored season is still missing and every individual search found no acceptable release.</small></span></label>
        <label class="automation-check continuous-toggle"><input type="checkbox" id="automaticNotificationsEnabled" ${c.automatic_notifications_enabled?'checked':''}><span><b>Windows notifications</b><small>Show notifications for automatic grabs, imports, upgrades, and important failures.</small></span></label>
      </div>
      <div class="automation-template-grid continuous-settings-grid">
        <label>Movie search availability<select id="automaticMovieAvailability"><option value="digital_physical" ${String(c.automatic_movie_availability||'digital_physical')==='digital_physical'?'selected':''}>Digital / physical release (recommended)</option><option value="theatrical" ${String(c.automatic_movie_availability||'digital_physical')==='theatrical'?'selected':''}>Theatrical release date</option></select></label>
      </div>
      <details class="setup-advanced"><summary>Advanced timing and limits</summary><div class="automation-template-grid continuous-settings-grid">
        <label>Poll release feed every<select id="automaticFeedInterval">${[2,5,10,15,30,60].map(n=>`<option value="${n}" ${Number(c.automatic_feed_interval_minutes||5)===n?'selected':''}>${n<60?`${n} minutes`:'1 hour'}</option>`).join('')}</select><small>NewzDeck polls each enabled indexer's latest RSS results, then matches them locally against Wanted.</small></label>
        <label>Full Wanted sweep<select id="automaticSearchInterval"><option value="5" ${Number(c.automatic_search_interval_minutes||15)===5?'selected':''}>Every 5 minutes</option><option value="10" ${Number(c.automatic_search_interval_minutes||15)===10?'selected':''}>Every 10 minutes</option><option value="15" ${Number(c.automatic_search_interval_minutes||15)===15?'selected':''}>Every 15 minutes</option><option value="30" ${Number(c.automatic_search_interval_minutes||15)===30?'selected':''}>Every 30 minutes</option><option value="60" ${Number(c.automatic_search_interval_minutes||15)===60?'selected':''}>Every hour</option><option value="180" ${Number(c.automatic_search_interval_minutes||15)===180?'selected':''}>Every 3 hours</option></select><small>Targeted TV/movie searches catch backlog or releases the RSS feed did not expose.</small></label>
        <label>Base retry when nothing matches<select id="automaticRetryMinutes"><option value="15" ${Number(c.automatic_retry_minutes||60)===15?'selected':''}>15 minutes</option><option value="30" ${Number(c.automatic_retry_minutes||60)===30?'selected':''}>30 minutes</option><option value="60" ${Number(c.automatic_retry_minutes||60)===60?'selected':''}>1 hour</option><option value="120" ${Number(c.automatic_retry_minutes||60)===120?'selected':''}>2 hours</option><option value="360" ${Number(c.automatic_retry_minutes||60)===360?'selected':''}>6 hours</option></select><small>Smart Retry may temporarily use a shorter interval right after an episode/movie becomes available.</small></label>
        <label>New release delay<select id="automaticReleaseDelay"><option value="0" ${Number(c.automatic_release_delay_minutes||0)===0?'selected':''}>No delay</option><option value="5" ${Number(c.automatic_release_delay_minutes||5)===5?'selected':''}>5 minutes</option><option value="10" ${Number(c.automatic_release_delay_minutes||5)===10?'selected':''}>10 minutes</option><option value="15" ${Number(c.automatic_release_delay_minutes||5)===15?'selected':''}>15 minutes</option><option value="30" ${Number(c.automatic_release_delay_minutes||5)===30?'selected':''}>30 minutes</option></select></label>
        <label>Automation queue depth<select id="automaticQueueDepth">${[5,10,25,50,100].map(n=>`<option value="${n}" ${Number(c.automatic_queue_depth||25)===n?'selected':''}>${n} items</option>`).join('')}</select><small>Controls how far Continuous Automation can fill the queue.</small></label>
        <label>Refresh episode/release metadata<select id="automaticMetadataHours"><option value="1" ${Number(c.automatic_metadata_refresh_hours||6)===1?'selected':''}>Every hour</option><option value="3" ${Number(c.automatic_metadata_refresh_hours||6)===3?'selected':''}>Every 3 hours</option><option value="6" ${Number(c.automatic_metadata_refresh_hours||6)===6?'selected':''}>Every 6 hours</option><option value="12" ${Number(c.automatic_metadata_refresh_hours||6)===12?'selected':''}>Every 12 hours</option><option value="24" ${Number(c.automatic_metadata_refresh_hours||6)===24?'selected':''}>Daily</option></select></label>
        <label>Reconcile library files<select id="automaticLibraryScanMinutes">${[5,15,30,60,180,360].map(n=>`<option value="${n}" ${Number(c.automatic_library_scan_minutes||30)===n?'selected':''}>${n<60?`Every ${n} minutes`:n===60?'Every hour':`Every ${n/60} hours`}</option>`).join('')}</select><small>Detects files moved, added, replaced, or deleted outside NewzDeck.</small></label>
        <label>Storage safety reserve<select id="automaticStorageReserveGb">${[2,5,10,20,50].map(n=>`<option value="${n}" ${Number(c.automatic_storage_reserve_gb||5)===n?'selected':''}>${n} GB minimum</option>`).join('')}</select><small>Absolute minimum free space kept on the destination drive.</small></label>
        <label>Drive free-space reserve<select id="automaticStorageReservePercent">${[0,1,3,5,10].map(n=>`<option value="${n}" ${Number(c.automatic_storage_reserve_percent??5)===n?'selected':''}>${n?`${n}% of drive`:'Off'}</option>`).join('')}</select><small>NewzDeck uses the larger of this percentage and the GB minimum before unattended grabs/imports.</small></label>
      </div></details>
      <div class="quiet-hours-box"><label class="automation-check quiet-hours-toggle"><input type="checkbox" id="automaticQuietHoursEnabled" ${c.automatic_quiet_hours_enabled?'checked':''}><span><b>Quiet hours</b><small>Keep monitoring, but defer new automatic grabs during this window.</small></span></label><div class="quiet-hours-times"><label>Start<input id="automaticQuietStart" type="time" value="${escapeHtml(c.automatic_quiet_start||'01:00')}"></label><span>to</span><label>End<input id="automaticQuietEnd" type="time" value="${escapeHtml(c.automatic_quiet_end||'07:00')}"></label></div><small>Existing downloads continue. Your global bandwidth schedule can separately cap transfer speed during selected hours.</small><button class="secondary-btn compact" id="openBandwidthScheduleBtn" data-icon="calendar" type="button">Open bandwidth schedule</button></div>
      <div class="continuous-runtime-strip"><div><span>Feed</span><b>${c.automatic_feed_enabled?`${Number(a.last_feed_count||0)} recent`:'Off'}</b></div><div><span>Feed matches</span><b>${Number(a.last_feed_matches||0)}</b></div><div><span>Active targets</span><b>${Number(a.active_targets||0)}</b></div><div><span>Next cycle</span><b>${autoTimeUntil(a.next_cycle_ts)}</b></div></div>
      <small class="metadata-provider-note">${a.last_cycle_ts?`Last cycle: ${new Date(Number(a.last_cycle_ts)*1000).toLocaleString()} • ${escapeHtml(a.last_result||'Completed')}`:'No automatic cycle has run yet.'}${a.last_error?`<br><span class="error-text">Last issue: ${escapeHtml(a.last_error)}</span>`:''}${(a.last_feed_errors||[]).length?`<br><span class="error-text">Feed issue: ${escapeHtml((a.last_feed_errors||[])[0])}</span>`:''}</small>
      <div class="setup-card-actions"><button class="primary-btn" id="saveAutomaticDownloadsBtn">Save Continuous Automation</button><button class="secondary-btn" id="runAutomationNowBtn" data-icon="play" ${c.automatic_grab_enabled?'':'disabled'}>Run Now</button><button class="secondary-btn" id="refreshAutomationMetadataBtn" data-icon="refresh">Refresh metadata</button></div>
    </article></section>
    <section class="setup-step" data-setup-panel="import"><article class="automation-setup-card automation-plex-card"><h2>Import rules</h2><p>Finished downloads are checked, renamed, and moved into your TV and movie folders.</p>
      <label class="automation-check"><input type="checkbox" id="plexOrganizeEnabled" ${c.plex_organize_enabled!==false?'checked':''}> Automatically organize completed media grabs</label>
      <label class="automation-check"><input type="checkbox" id="plexReplaceUpgrades" ${c.plex_replace_upgrades!==false?'checked':''}> Replace an existing library file after a verified upgrade</label>
      <label class="automation-check"><input type="checkbox" id="plexCleanupStaging" ${c.plex_cleanup_staging!==false?'checked':''}> Clean empty staging folders after import</label>
      <label class="automation-check"><input type="checkbox" id="plexIncludeQuality" ${c.plex_include_quality?'checked':''}> Include quality in library filename</label>
      <details class="setup-advanced"><summary>Folder and file names</summary>
      <div class="automation-template-grid"><label>TV show folder<input id="plexTvFolderTemplate" value="${escapeHtml(c.tv_folder_template||'{library_title}')}"></label><label>TV season folder<input id="plexTvSeasonTemplate" value="${escapeHtml(c.tv_season_template||'Season {season}')}"></label><label>TV episode filename<input id="plexTvFileTemplate" value="${escapeHtml(c.tv_file_template||'{library_title} - {episode_token} - {episode_title}')}"></label><label>Movie folder<input id="plexMovieFolderTemplate" value="${escapeHtml(c.movie_folder_template||'{title} ({year})')}"></label><label>Movie filename<input id="plexMovieFileTemplate" value="${escapeHtml(c.movie_file_template||'{title} ({year})')}"></label></div>
      <small class="metadata-provider-note">Available fields: {title}, {year}, {quality}; TV also supports {library_title}, {season}, {episode}, {episode_token}, {episode_title}. {library_title} is the safe series identity NewzDeck uses for country/version collisions. File extensions are preserved automatically.</small>
      </details>
      <div class="setup-card-actions"><button class="primary-btn" id="savePlexOrganizationBtn">Save import settings</button></div>
    </article></section>
  </div>`;
  const showStep=id=>{state.automationSetupStep=id;document.querySelectorAll('[data-setup-step]').forEach(b=>b.classList.toggle('active',b.dataset.setupStep===id));document.querySelectorAll('[data-setup-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.setupPanel!==id))};
  document.querySelectorAll('[data-setup-step]').forEach(b=>b.onclick=()=>showStep(b.dataset.setupStep));showStep(step);setupTabStrip(document.querySelector('.setup-steps'));
  $('setupAddIndexerBtn').onclick=()=>openIndexerModal();$('setupManageIndexersBtn').onclick=openAutomationIndexers;
  $('libraryIntegrityReviewBtn').onclick=openLibraryIntegrityReview;
  $('saveMetadataServiceBtn').onclick=saveMetadataService;$('testMetadataServiceBtn').onclick=testMetadataService;
  $('saveAutomaticDownloadsBtn').onclick=saveAutomaticDownloads;$('runAutomationNowBtn').onclick=runAutomationNow;$('refreshAutomationMetadataBtn').onclick=refreshAutomationMetadata;
  $('automaticGrabEnabled').onchange=()=>{$('runAutomationNowBtn').disabled=!$('automaticGrabEnabled').checked};
  $('openBandwidthScheduleBtn').onclick=()=>openSettingsModal('automation');
  $('savePlexOrganizationBtn').onclick=savePlexOrganization;
  document.querySelectorAll('[data-add-root]').forEach(b=>b.onclick=()=>addAutomationRoot(b.dataset.addRoot));
  document.querySelectorAll('[data-add-root-path]').forEach(b=>b.onclick=()=>addAutomationRootPath(b.dataset.addRootPath));
  document.querySelectorAll('[data-root-path]').forEach(i=>i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addAutomationRootPath(i.dataset.rootPath)}});
  document.querySelectorAll('[data-remove-root]').forEach(b=>b.onclick=()=>removeAutomationRoot(b.dataset.removeRoot,Number(b.dataset.rootIndex)));
}
async function saveMetadataService(){const url=String($('automationMetadataServiceUrl')?.value||'').trim();try{await api('/api/automation/config/save',{metadata_service_url:url});await loadAutomation({quiet:true});renderAutomation();toast('Metadata Service URL saved.','success')}catch(e){toast(e.message,'error')}}
async function testMetadataService(){const b=$('testMetadataServiceBtn'),box=$('automationMetadataServiceStatus'),old=b?.textContent||'';if(b){b.disabled=true;b.textContent='Testing…'}try{const url=String($('automationMetadataServiceUrl')?.value||'').trim();if(url&&url!==String(state.automation?.config?.metadata_service_url||''))await api('/api/automation/config/save',{metadata_service_url:url});const r=await metadataApi('/api/automation/metadata/service-test',{}),upstream=String(r.tmdb_status||'unknown').toLowerCase(),tmdbHealthy=r.tmdb_configured&&!['degraded','offline'].includes(upstream);if(box){box.className=`setup-status ${tmdbHealthy?'good':''}`;box.textContent=`${tmdbHealthy?'':'Problem: '}Connected • ${r.version||'service'} • ${Math.round(Number(r.latency_ms||0))} ms${r.auth_mode==='installation'&&r.authenticated?' • Installation authenticated':''}${r.tmdb_configured?` • TMDB ${upstream==='unknown'?'ready':upstream}`:' • TMDB token missing'}`}if(!tmdbHealthy&&r.tmdb_last_error)toast(`Cloud is reachable, but TMDB is degraded: ${r.tmdb_last_error}`,'error');else toast(tmdbHealthy?(r.auth_mode==='installation'?'NewzDeck Cloud authentication and TMDB are ready.':'Metadata Service and TMDB are ready.'):'Metadata Service connected, but TMDB is not ready.',tmdbHealthy?'success':'error')}catch(e){if(box){box.className='setup-status';box.textContent='Connection failed'}toast(e.message,'error')}finally{if(b?.isConnected){b.disabled=false;b.textContent=old}}}
async function saveAutomaticDownloads(){
  const data={automatic_grab_enabled:$('automaticGrabEnabled').checked,automatic_feed_enabled:$('automaticFeedEnabled').checked,automatic_feed_interval_minutes:Number($('automaticFeedInterval').value||5),automatic_smart_retry_enabled:$('automaticSmartRetryEnabled').checked,automatic_backlog_enabled:$('automaticBacklogEnabled').checked,automatic_upgrades_enabled:$('automaticUpgradesEnabled').checked,automatic_season_packs_enabled:$('automaticSeasonPacksEnabled').checked,automatic_notifications_enabled:$('automaticNotificationsEnabled').checked,automatic_quiet_hours_enabled:$('automaticQuietHoursEnabled').checked,automatic_quiet_start:$('automaticQuietStart').value||'01:00',automatic_quiet_end:$('automaticQuietEnd').value||'07:00',automatic_search_interval_minutes:Number($('automaticSearchInterval').value||15),automatic_retry_minutes:Number($('automaticRetryMinutes').value||60),automatic_release_delay_minutes:Number($('automaticReleaseDelay').value||0),automatic_queue_depth:Number($('automaticQueueDepth').value||25),automatic_metadata_refresh_hours:Number($('automaticMetadataHours').value||6),automatic_library_scan_minutes:Number($('automaticLibraryScanMinutes').value||30),automatic_storage_reserve_gb:Number($('automaticStorageReserveGb').value||5),automatic_storage_reserve_percent:Number($('automaticStorageReservePercent').value??5),automatic_movie_availability:$('automaticMovieAvailability').value||'digital_physical'};
  const done=beginButtonActivity($('saveAutomaticDownloadsBtn'),'Saving Automation…');
  try{await api('/api/automation/config/save',data);await loadAutomation();renderAutomation();toast(data.automatic_grab_enabled?'Continuous Automation enabled. NewzDeck will monitor releases in the background.':'Continuous Automation settings saved.','success')}catch(e){toast(e.message,'error')}finally{done()}
}
async function runAutomationNow(){const b=$('runAutomationNowBtn'),old=b?.textContent||'';if(b){b.disabled=true;b.textContent='Starting…'}try{const r=await api('/api/automation/run-now',{});toast(r.running?'Automation is already running.':'Automation check started in the background.','success');setTimeout(async()=>{await loadAutomation({quiet:true});if(state.automationTab==='setup')renderAutomation()},1800)}catch(e){toast(e.message,'error')}finally{if(b?.isConnected){b.disabled=false;b.textContent=old}}}
async function refreshAutomationMetadata(){const b=$('refreshAutomationMetadataBtn'),old=b?.textContent||'';if(b){b.disabled=true;b.textContent='Refreshing…'}try{const r=await metadataApi('/api/automation/metadata/refresh',{});await loadAutomation({quiet:true});if(state.automationTab==='setup')renderAutomation();toast(`Metadata refreshed for ${Number(r.updated||0)} title${Number(r.updated||0)===1?'':'s'}${Number(r.new_episodes||0)?` • ${Number(r.new_episodes)} new episode${Number(r.new_episodes)===1?'':'s'}`:''}${Number(r.migrated_to_tmdb||0)?` • ${Number(r.migrated_to_tmdb)} migrated to TMDB`:''}.`,'success')}catch(e){toast(e.message,'error')}finally{if(b?.isConnected){b.disabled=false;b.textContent=old}}}
async function savePlexOrganization(){
  const data={plex_organize_enabled:$('plexOrganizeEnabled').checked,plex_replace_upgrades:$('plexReplaceUpgrades').checked,plex_cleanup_staging:$('plexCleanupStaging').checked,plex_include_quality:$('plexIncludeQuality').checked,tv_folder_template:$('plexTvFolderTemplate').value.trim(),tv_season_template:$('plexTvSeasonTemplate').value.trim(),tv_file_template:$('plexTvFileTemplate').value.trim(),movie_folder_template:$('plexMovieFolderTemplate').value.trim(),movie_file_template:$('plexMovieFileTemplate').value.trim()};
  const done=beginButtonActivity($('savePlexOrganizationBtn'),'Saving import settings…');
  try{await api('/api/automation/config/save',data);await loadAutomation();renderAutomation();toast('Smart Import settings saved.','success')}catch(e){toast(e.message,'error')}finally{done()}
}
function updateAutomationChrome(){const tab=state.automationTab,settings=['setup','indexers','profiles'].includes(tab);$('automationTabs')?.classList.toggle('hidden',!settings);$('automationHealthTabs')?.classList.toggle('hidden',tab!=='health');document.querySelector('.automation-overview')?.classList.toggle('hidden',!['tv','movies'].includes(tab));const eyebrow=document.querySelector('.automation-header .eyebrow');if(eyebrow)eyebrow.textContent=tab==='health'?'SYSTEM':settings?'AUTOMATION SETTINGS':'LIBRARY'}
function renderAutomation({animate=true}={}){if(!state.automation){const msg=state.automationLoadError||'Reading automation library.';$('automationContent').innerHTML=state.automationLoadError?automationEmpty('!','Automation setup could not be loaded',msg,'<button class="primary-btn" id="retryAutomationBtn">Retry</button>'):automationEmpty('◌','Loading…',msg);$('retryAutomationBtn')?.addEventListener('click',()=>loadAutomation({quiet:false}));return}renderAutomationBadges();updateAutomationChrome();document.querySelectorAll('#automationTabs [data-auto-tab]').forEach(b=>b.classList.toggle('active',b.dataset.autoTab===state.automationTab));updateAutomationNav();if(state.automationTab==='tv')renderAutomationLibrary('tv');else if(state.automationTab==='movies')renderAutomationLibrary('movie');else if(state.automationTab==='wanted')renderAutomationWanted();else if(state.automationTab==='calendar')renderAutomationCalendar();else if(state.automationTab==='history')renderAutomationHistory();else if(state.automationTab==='health')renderAutomationHealth();else if(state.automationTab==='profiles')renderAutomationProfiles();else if(state.automationTab==='indexers')renderAutomationIndexers();else renderAutomationSetup();if(animate)animateDynamicSurface($('automationContent'))}
function automationRootsForKind(kind){return kind==='movie'?(state.automation?.config?.movie_roots||[]):state.automation?.config?.tv_roots||[]}
function automationMonitoringChoices(kind){return kind==='movie'?[{value:'movie',label:'Missing + quality upgrades',detail:'Keep the movie monitored until it is present, then continue upgrades until the selected quality cutoff is met.'},{value:'missing',label:'Missing movie only',detail:'Monitor until a movie file is present. Do not keep it wanted for later quality upgrades.'},{value:'none',label:'Unmonitored',detail:'Add the movie to the library without automatic searching or downloads.'}]:[{value:'all',label:'All episodes',detail:'Monitor released backlog and future episodes, including quality upgrades. Continuous Automation searches older backlog only when Search existing missing backlog is enabled.'},{value:'future',label:'Future episodes',detail:'Monitor episodes airing today or later. Existing backlog is left alone.'},{value:'missing',label:'Missing episodes',detail:'Monitor released episodes that do not have a file, without seeking quality upgrades once found. Older backlog is automatically searched only when Search existing missing backlog is enabled.'},{value:'selected',label:'Selected episodes',detail:'Monitor only the seasons or individual episodes you explicitly select in Manage, including old aired episodes and quality upgrades. Explicit selections are eligible for Continuous Automation even when Search existing missing backlog is off.'},{value:'none',label:'Unmonitored',detail:'Add the series to the library without automatic episode searching or downloads.'}]}
function automationMonitoringMode(itemOrKind,mode=''){const kind=typeof itemOrKind==='string'?itemOrKind:(itemOrKind?.kind||'tv');const item=typeof itemOrKind==='object'?itemOrKind:null;if(item?.monitored===false)return 'none';const allowed=new Set(automationMonitoringChoices(kind).map(x=>x.value));const candidate=String(mode||item?.monitor_mode||'');return allowed.has(candidate)?candidate:(kind==='movie'?'movie':'all')}
function automationMonitoringLabel(item){const mode=automationMonitoringMode(item);return automationMonitoringChoices(item?.kind||'tv').find(x=>x.value===mode)?.label||'Monitored'}
function automationMonitoringOptions(kind,selected=''){const mode=automationMonitoringMode(kind,selected);return automationMonitoringChoices(kind).map(x=>`<option value="${x.value}" ${x.value===mode?'selected':''}>${escapeHtml(x.label)}</option>`).join('')}
function automationMonitoringHelp(kind,mode){return automationMonitoringChoices(kind).find(x=>x.value===mode)?.detail||''}
function syncSelectedEpisodeSelectionUi(item){if(automationMonitoringMode(item)!=='selected')return;document.querySelectorAll('[data-season-monitor]').forEach(c=>{const sn=String(c.dataset.seasonMonitor||''),boxes=[...document.querySelectorAll('[data-episode-monitor]')].filter(x=>String(x.dataset.episodeMonitor||'').startsWith(sn+':')),checked=boxes.filter(x=>x.checked).length;c.checked=boxes.length>0&&checked===boxes.length;c.indeterminate=checked>0&&checked<boxes.length;const count=document.querySelector(`[data-season-selection-count="${sn}"]`);if(count)count.textContent=`${checked}/${boxes.length} selected`})}
function refreshAutomationAddMonitoringOptions(){const kind=$('automationAddKind')?.value||'tv',select=$('automationAddMonitor');if(!select)return;const previous=select.value;select.innerHTML=automationMonitoringOptions(kind,previous);const help=$('automationAddMonitorHelp');if(help)help.textContent=automationMonitoringHelp(kind,select.value)}
function refreshAutomationAddProfileOptions(){const select=$('automationAddProfile');if(!select)return;const previous=select.value;const profiles=state.automation?.profiles||[];select.innerHTML=profiles.map(p=>`<option value="${escapeHtml(p.id)}" ${p.id===previous?'selected':''}>${escapeHtml(p.name)}</option>`).join('')}
function refreshAutomationAddRootOptions(){const kind=$('automationAddKind').value,roots=automationRootsForKind(kind),select=$('automationAddRoot');if(!select)return;select.innerHTML=`<option value="">${roots.length?'Automatic • first configured root':'No root configured • set up later'}</option>`+roots.map(r=>`<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');select.title=roots.length?'Choose which configured drive/folder should own this title.':'Add root folders in Automation Setup.'}
function openAutomationAdd(){const m=$('automationAddModal');$('automationAddKind').value=state.automationTab==='movies'?'movie':'tv';refreshAutomationAddRootOptions();refreshAutomationAddProfileOptions();refreshAutomationAddMonitoringOptions();$('automationMetadataQuery').value='';$('automationManualTitle').value='';$('automationManualYear').value='';$('automationMetadataResults').innerHTML='<div class="metadata-hint">Search TMDB, choose how NewzDeck should monitor the title, then add it to your library.</div>';openAppDialog(m);$('automationMetadataQuery').focus()}
function closeAutomationAdd(){closeAppDialog($('automationAddModal'))}
async function searchAutomationMetadata(){const q=$('automationMetadataQuery').value.trim();if(!q)return;const b=$('automationMetadataSearchBtn'),old=b.textContent;b.disabled=true;b.textContent='Searching…';$('automationMetadataResults').innerHTML='<div class="metadata-hint">Searching metadata…</div>';try{const d=await metadataApi('/api/automation/metadata/search',{kind:$('automationAddKind').value,query:q});const rows=d.results||[];$('automationMetadataResults').innerHTML=rows.length?rows.map((r,i)=>`<article class="metadata-result"><div class="metadata-thumb">${r.poster_url?`<img src="${escapeHtml(r.poster_url)}" alt="">`:'<i class="ui-icon film" aria-hidden="true"></i>'}</div><div><strong>${escapeHtml(r.title)}</strong><span>${r.year||'Year unknown'} • ${r.provider==='tmdb'?'TMDB':r.provider==='tvmaze'?'TVmaze':r.provider==='wikidata'?'Wikidata':'Metadata'}</span><p>${escapeHtml((r.overview||'').slice(0,220))}</p></div><button class="primary-btn" data-add-metadata="${i}" data-icon="plus">Add</button></article>`).join(''):automationEmpty('⌕','No matches','Try a different title.');document.querySelectorAll('[data-add-metadata]').forEach(btn=>btn.onclick=()=>addAutomationMedia(rows[Number(btn.dataset.addMetadata)],btn))}catch(e){$('automationMetadataResults').innerHTML=`<div class="metadata-error">${escapeHtml(e.message)}</div>`}finally{b.disabled=false;b.textContent=old}}
async function addAutomationMedia(meta={},button=null){const kind=meta.kind||$('automationAddKind').value,mode=$('automationAddMonitor')?.value||automationMonitoringMode(kind),payload={...meta,kind,monitored:mode!=='none',monitor_mode:mode,quality_profile_id:$('automationAddProfile')?.value||'',root_folder:$('automationAddRoot')?.value||''};if(!meta.title){payload.title=$('automationManualTitle').value.trim();payload.year=$('automationManualYear').value;if(!payload.title){toast('Enter a title first.','error');return}}const done=beginButtonActivity(button||$('automationManualAddBtn'),'Adding…');try{await api('/api/automation/media/add',payload);closeAutomationAdd();await loadAutomation();state.automationTab=payload.kind==='movie'?'movies':'tv';renderAutomation();toast(`${payload.title||meta.title} added • ${automationMonitoringChoices(kind).find(x=>x.value===mode)?.label||'Monitoring configured'}.`,'success')}catch(e){toast(e.message,'error')}finally{done()}}
async function openAutomationItem(id){const item=autoItem(id);if(!item)return;$('automationItemTitle').textContent=item.title;$('automationItemEyebrow').textContent=item.kind==='tv'?'TV SERIES':'MOVIE';$('automationItemMeta').textContent=`${item.year||''}${item.status?` • ${item.status}`:''}`;const profiles=state.automation?.profiles||[];const roots=item.kind==='tv'?(state.automation?.config?.tv_roots||[]):state.automation?.config?.movie_roots||[];let body=`<div class="automation-item-hero">${item.poster_url?`<img src="${escapeHtml(item.poster_url)}" alt="">`:'<div class="automation-poster-placeholder large">MEDIA</div>'}<div><p>${escapeHtml(item.overview||'No description available.')}</p><div class="automation-item-facts">${[item.rating?`${Number(item.rating).toFixed(1)}/10`:'',(item.genres||[]).slice(0,3).join(' • '),item.network||'',item.runtime?`${item.runtime} min`:''].filter(Boolean).map(x=>`<span>${escapeHtml(x)}</span>`).join('')}</div><div class="automation-item-settings ${item.kind==='tv'?'tv-settings':'movie-settings'}"><label class="auto-item-monitor-field">Monitoring type<select id="autoItemMonitorMode">${automationMonitoringOptions(item.kind,automationMonitoringMode(item))}</select><small id="autoItemMonitorHelp">${escapeHtml(automationMonitoringHelp(item.kind,automationMonitoringMode(item)))}</small></label><label class="auto-item-profile-field">Quality profile<select id="autoItemProfile">${profiles.map(p=>`<option value="${escapeHtml(p.id)}" ${p.id===item.quality_profile_id?'selected':''}>${escapeHtml(p.name)}</option>`).join('')}</select></label><label class="auto-item-root-field">Root folder<select id="autoItemRoot"><option value="">Automatic root (first configured)</option>${roots.map(r=>`<option value="${escapeHtml(r)}" ${r===item.root_folder?'selected':''}>${escapeHtml(r)}</option>`).join('')}</select></label>${item.kind==='tv'?`<label class="auto-item-library-field">Library name<input id="autoItemLibraryTitle" value="${escapeHtml(String(item.library_title_source||'').toLowerCase()==='manual'?(item.library_title||''):'')}" placeholder="Automatic series name"><small>Automatic uses the show title only (for example Silo). Same-title country editions are disambiguated when needed (for example Big Brother (US)). Enter a value only to override automatic naming.</small></label>`:''}</div><div class="automation-item-actions"><button class="primary-btn" id="autoItemSave">Save</button><button class="secondary-btn" id="autoItemScan" data-icon="sync">Scan files</button><button class="secondary-btn" id="autoItemRefresh" data-icon="refresh">Refresh metadata</button><button class="secondary-btn" id="autoItemOpenFolder" data-icon="folder-open">Open folder</button>${item.kind==='tv'?'<button class="secondary-btn" id="autoItemImport" data-icon="upload">Import Media</button>':''}${item.kind==='movie'?'<button class="secondary-btn" id="autoItemSearch" data-icon="search">Search releases</button>':''}<button class="danger-btn" id="autoItemDelete" data-icon="trash">Remove</button></div><div class="automation-item-activity hidden" id="autoItemActivity" role="status" aria-live="polite"><span class="automation-item-activity-spinner" aria-hidden="true"></span><div style="flex:1;min-width:0"><strong id="autoItemActivityTitle">Working…</strong><small id="autoItemActivityDetail"></small><div class="download-progress-track hidden" id="autoItemScanProgressTrack" style="margin-top:8px"><div class="download-progress-fill" id="autoItemScanProgressFill" style="width:0%"></div></div><small id="autoItemScanProgressMeta"></small></div></div></div></div>`;
 if(item.metadata_refreshed_at||item.metadata_refresh_error){const verified=item.metadata_refreshed_at?new Date(item.metadata_refreshed_at).toLocaleString():'Never';body+=`<div class="media-file-status ${item.metadata_refresh_error?'root-offline':'present'}"><strong>${item.metadata_refresh_error?'Metadata refresh needs retry':'Metadata verified'}</strong><span>${item.metadata_refresh_error?escapeHtml(item.metadata_refresh_error):`Last successful refresh: ${escapeHtml(verified)}`}</span>${item.metadata_refresh_error&&item.metadata_refreshed_at?`<small>Last verified: ${escapeHtml(verified)}</small>`:''}</div>`}
 if(item.library_root_status==='offline')body+=`<div class="media-file-status root-offline"><strong>Root Folder is offline</strong><span>NewzDeck is preserving the last-known library state and will not mark files missing or auto-grab replacements until this root is reachable again.</span><small>${escapeHtml(item.root_folder||'Automatic root')}</small></div>`;
 if(item.kind==='movie'){const f=item.movie_file,home=item.availability_date||item.digital_release_date||item.physical_release_date;const needsHome=String(state.automation?.config?.automatic_movie_availability||'digital_physical')==='digital_physical'&&!home&&!f;if(needsHome)body+=`<div class="media-file-status missing"><strong>Awaiting verified home-release metadata</strong><span>NewzDeck will retry the live metadata lookup automatically. Movies are not eligible for Wanted under the Digital / Physical policy until a verified home date or the existing theatrical fallback applies.</span></div>`;body+=`<div class="media-file-status ${f?'present':'missing'}"><strong>${f?'File found':'No matching movie file found'}</strong><span>${f?`${escapeHtml(f.quality||'Unknown')} • ${formatBytes(f.size||0)}${f.media_info?` • ${escapeHtml([f.media_info.video_codec,f.media_info.hdr,f.media_info.audio_codec].filter(x=>x&&x!=='Unknown').join(' • '))}`:''}${f.cutoff_met?' • Cutoff met':' • Upgrade wanted'}`:`${home?'Home release':'Theatrical release'}: ${autoFmtDate(home||item.release_date)}`}</span>${f?`<small>${escapeHtml(f.path||'')}</small>`:''}</div>`}
 else{body+=`<div class="season-list">${(item.seasons||[]).map(s=>`<details class="season-card"><summary><span><strong>Season ${s.season_number}</strong><small>${(s.episodes||[]).filter(e=>e.has_file).length}/${(s.episodes||[]).length} episodes available</small></span><span class="season-summary-actions"><label title="${automationMonitoringMode(item)==='selected'?'Select every episode in this season':'Monitor every episode in this season'}"><input type="checkbox" data-season-monitor="${s.season_number}" ${(automationMonitoringMode(item)==='selected'?((s.episodes||[]).length>0&&(s.episodes||[]).every(e=>e.monitored!==false)):s.monitored!==false)?'checked':''}> ${automationMonitoringMode(item)==='selected'?'Select season':'Monitor'}</label><em ${automationMonitoringMode(item)==='selected'?`data-season-selection-count="${s.season_number}"`:''}>${automationMonitoringMode(item)==='selected'?`${(s.episodes||[]).filter(e=>e.monitored!==false).length}/${(s.episodes||[]).length} selected`:`${(s.episodes||[]).filter(e=>e.monitored!==false&&!e.has_file&&e.air_date&&e.air_date<=new Date().toISOString().slice(0,10)).length} missing`}</em></span></summary><div class="season-tools"><button class="secondary-btn compact" data-season-pack-search="${escapeHtml(item.id)}" data-season="${s.season_number}">Search Season ${s.season_number} pack</button><small>Season-pack search uses the same release scoring and imports each identified episode independently.</small></div><div class="episode-list">${(s.episodes||[]).map(ep=>`<div class="episode-row ${ep.has_file?'present':'missing'}"><label><input type="checkbox" data-episode-monitor="${s.season_number}:${ep.episode_number}" ${ep.monitored!==false?'checked':''}></label><div><strong>S${String(s.season_number).padStart(2,'0')}E${String(ep.episode_number).padStart(2,'0')} · ${escapeHtml(ep.name||'Episode')}</strong><small>${autoFmtDate(ep.air_date)}${ep.has_file?` • ${escapeHtml(ep.file_quality||'File found')}${ep.media_info?` • ${escapeHtml([ep.media_info.video_codec,ep.media_info.hdr,ep.media_info.audio_codec].filter(x=>x&&x!=='Unknown').join(' • '))}`:''}${ep.cutoff_met?' • cutoff met':' • upgrade wanted'}`:' • no file'}</small></div><button class="icon-only secondary-btn compact" data-release-search="${escapeHtml(item.id)}" data-season="${s.season_number}" data-episode="${ep.episode_number}" title="Search releases" data-icon="search">Search</button></div>`).join('')}</div></details>`).join('')||automationEmpty('▣','No episode metadata','Refresh metadata to retrieve seasons and episodes from the NewzDeck Metadata Service.')}</div>`}
 const allItemEvents=(state.automation?.history||[]).filter(r=>String(r?.details?.item_id||'')===String(item.id)),itemEvents=allItemEvents.slice(0,8),lastInspection=allItemEvents.find(r=>r.kind==='import-inspection'&&Array.isArray(r?.details?.inspections));const itemBlacklists=(state.automation?.health?.blacklists||[]).filter(r=>String(r.target_key||'').includes(String(item.id))).slice(0,8);if(itemEvents.length||itemBlacklists.length){body+=`<section class="automation-intelligence-panel"><div class="automation-section-head"><div><div class="eyebrow">RELEASE INTELLIGENCE</div><h3>Recent decisions</h3></div></div>${lastInspection?`<details class="import-inspector" open><summary><span><b>Import Inspector</b><small>${Number(lastInspection.details.imported||0)} imported • ${Number(lastInspection.details.ignored||0)} ignored • ${Number(lastInspection.details.needs_attention||0)} need${Number(lastInspection.details.needs_attention||0)===1?'s':''} attention</small></span><em>${lastInspection.details.season_pack?'SEASON PACK':'LAST IMPORT'}</em></summary><div class="import-inspector-table">${(lastInspection.details.inspections||[]).slice(0,20).map(x=>`<div class="import-inspector-row action-${String(x.action||'').toLowerCase().replace(/_/g,'-')}"><span><strong>${escapeHtml((x.source||'').split(/[\/]/).pop()||'Media file')}</strong><small>${escapeHtml(x.identified||'Unknown media')}</small></span><span>${escapeHtml(x.quality||'—')}</span><span><b>${escapeHtml(x.action||'REVIEW')}</b><small>${escapeHtml(x.reason||'')}</small></span><span title="${escapeHtml(x.destination||'')}">${escapeHtml(x.destination||'—')}</span></div>`).join('')}</div></details>`:''}${itemBlacklists.length?`<div class="item-blacklist-list">${itemBlacklists.map(x=>`<div><b>BLACKLISTED</b><span>${escapeHtml(x.title||'Release')}</span><small>${escapeHtml(x.reason||'Failed/rejected release')}</small></div>`).join('')}</div>`:''}${itemEvents.length?`<div class="item-event-list">${itemEvents.map(r=>`<div><b>${escapeHtml(automationHistoryLabel(r))}</b><span>${escapeHtml(r.message||'Automation event')}</span></div>`).join('')}</div>`:''}</section>`;}
 $('automationItemBody').innerHTML=body;openAppDialog($('automationItemModal'));$('autoItemSave').onclick=()=>saveAutomationItem(item);$('autoItemScan').onclick=()=>scanAutomationLibrary(item.id);$('autoItemRefresh').onclick=()=>refreshAutomationItem(item.id);$('autoItemOpenFolder').onclick=()=>openAutomationFolder(item.id);$('autoItemDelete').onclick=()=>deleteAutomationItem(item);$('autoItemImport')?.addEventListener('click',()=>openManualMediaImport(item));$('autoItemSearch')?.addEventListener('click',()=>openReleaseSearch(item.id));const monitorSelect=$('autoItemMonitorMode');if(monitorSelect)monitorSelect.onchange=()=>{const help=$('autoItemMonitorHelp'),mode=monitorSelect.value,current=automationMonitoringMode(item);if(help)help.textContent=automationMonitoringHelp(item.kind,mode)+(mode==='selected'&&current!=='selected'?' Click Save first; then choose seasons or episodes below.':'');const waitForSave=mode==='selected'&&current!=='selected';document.querySelectorAll('[data-season-monitor],[data-episode-monitor]').forEach(c=>c.disabled=waitForSave)};document.querySelectorAll('[data-season-monitor]').forEach(c=>c.onchange=async e=>{e.stopPropagation();try{if(automationMonitoringMode(item)==='selected'){const sn=String(c.dataset.seasonMonitor||'');document.querySelectorAll('[data-episode-monitor]').forEach(x=>{if(String(x.dataset.episodeMonitor||'').startsWith(sn+':'))x.checked=c.checked});c.indeterminate=false}await api('/api/automation/media/update',{id:item.id,season_number:Number(c.dataset.seasonMonitor),season_monitored:c.checked});syncSelectedEpisodeSelectionUi(item);void loadAutomation({quiet:true,background:true})}catch(err){toast(err.message,'error')}});document.querySelectorAll('[data-episode-monitor]').forEach(c=>c.onchange=async()=>{const [season,episode]=c.dataset.episodeMonitor.split(':');try{await api('/api/automation/media/update',{id:item.id,season_number:Number(season),episode_number:Number(episode),episode_monitored:c.checked});syncSelectedEpisodeSelectionUi(item);void loadAutomation({quiet:true,background:true})}catch(e){toast(e.message,'error')}});syncSelectedEpisodeSelectionUi(item);wireReleaseSearchButtons();if(libraryScanState.lastJob&&['queued','running'].includes(String(libraryScanState.lastJob.status||'')))renderAutomationScanProgress(libraryScanState.lastJob)}
const manualImportState={itemId:'',revision:0,accepted:null,jobId:'',pollTimer:null,importing:false};
const libraryScanState={jobId:'',itemId:'',pollTimer:null,lastJob:null,resumeChecked:false,buttonDone:null,hideTimer:null};
function manualImportItem(){return autoItem(manualImportState.itemId)}
function manualImportSeasonRows(item){return (item?.seasons||[]).filter(s=>Array.isArray(s.episodes)&&s.episodes.length).slice().sort((a,b)=>Number(a.season_number)-Number(b.season_number))}
function resetManualImportProgress(){if(manualImportState.pollTimer){clearTimeout(manualImportState.pollTimer);manualImportState.pollTimer=null}manualImportState.jobId='';manualImportState.importing=false;const box=$('manualImportProgress');box?.classList.add('hidden');box?.classList.remove('is-complete','is-failed');if($('manualImportProgressFill'))$('manualImportProgressFill').style.width='0%';if($('manualImportProgressPercent'))$('manualImportProgressPercent').textContent='0%';if($('manualImportProgressStatus'))$('manualImportProgressStatus').textContent='Preparing import…';if($('manualImportProgressDetail'))$('manualImportProgressDetail').textContent='NewzDeck will show live Smart Import progress here.';if($('manualImportClose'))$('manualImportClose').disabled=false}
function setManualImportBusy(busy){manualImportState.importing=!!busy;['manualImportMode','manualImportSeason','manualImportEpisode','manualImportSource','manualImportBrowse','manualImportInspect'].forEach(id=>{const el=$(id);if(el)el.disabled=!!busy});if($('manualImportClose'))$('manualImportClose').disabled=!!busy}
function renderManualImportProgress(job){const box=$('manualImportProgress');if(!box)return;box.classList.remove('hidden','is-complete','is-failed');const status=String(job?.status||'running'),pct=Math.max(0,Math.min(100,Number(job?.progress||0)));if(status==='completed')box.classList.add('is-complete');if(status==='failed')box.classList.add('is-failed');$('manualImportProgressFill').style.width=`${pct}%`;$('manualImportProgressPercent').textContent=`${Math.round(pct)}%`;let heading='Importing & organizing media';if(status==='queued')heading='Import queued';else if(status==='completed')heading='Import complete';else if(status==='failed')heading='Import failed';$('manualImportProgressStatus').textContent=heading;$('manualImportProgressDetail').textContent=String(job?.message||job?.error||'Smart Import is organizing the selected media.')}
function refreshManualImportEpisodeOptions(){
  const item=manualImportItem(),season=Number($('manualImportSeason')?.value||0),episodes=(manualImportSeasonRows(item).find(s=>Number(s.season_number)===season)?.episodes||[]).slice().sort((a,b)=>Number(a.episode_number)-Number(b.episode_number));
  const select=$('manualImportEpisode'),prior=Number(select?.value||0);if(!select)return;
  select.innerHTML=episodes.map(ep=>`<option value="${Number(ep.episode_number)}">E${String(Number(ep.episode_number)).padStart(2,'0')} • ${escapeHtml(ep.name||'Episode')}</option>`).join('');if(prior&&episodes.some(ep=>Number(ep.episode_number)===prior))select.value=String(prior)
}
function refreshManualImportMode(){const episodeMode=$('manualImportMode')?.value==='episode';$('manualImportEpisodeField')?.classList.toggle('hidden',!episodeMode);refreshManualImportEpisodeOptions();invalidateManualImportPreview('Choose the external media folder, then preview exactly how NewzDeck will rename, move, and reconcile the files.')}
function openManualMediaImport(item){
  if(!item||item.kind!=='tv')return;manualImportState.itemId=String(item.id||'');setManualImportBusy(false);
  $('manualImportTitle').textContent=`Import Media · ${item.title}`;$('manualImportSubtitle').textContent='Import an externally obtained season or episode through NewzDeck Smart Import. Nothing moves until you review the preview.';
  const seasons=manualImportSeasonRows(item),wanted=[...(state.automation?.wanted?.upgrades||[]),...(state.automation?.wanted?.missing||[])].find(x=>String(x.item_id||'')===String(item.id||''));
  $('manualImportSeason').innerHTML=seasons.map(sr=>`<option value="${Number(sr.season_number)}">Season ${Number(sr.season_number)}</option>`).join('');
  if(wanted?.season!=null&&seasons.some(sr=>Number(sr.season_number)===Number(wanted.season)))$('manualImportSeason').value=String(Number(wanted.season));
  $('manualImportMode').value='season';$('manualImportSource').value=readBrowserPreference('newzdeckManualImportSource')||'';refreshManualImportMode();
  $('manualImportCommit').textContent='Import & Organize';openAppDialog($('manualImportModal'));
}
function closeManualMediaImport(){if(manualImportState.importing){toast('Manual Import is still running. Keep this window open to see its progress.','info');return}closeAppDialog($('manualImportModal'));invalidateManualImportPreview()}
function invalidateManualImportPreview(message='Selection changed. Preview the import again before committing.'){if(manualImportState.importing)return;manualImportState.revision++;manualImportState.accepted=null;$('manualImportInspect').disabled=false;$('manualImportInspect').textContent='Preview Import';resetManualImportProgress();const commit=$('manualImportCommit');if(commit){commit.disabled=true;commit.textContent='Import & Organize'}const preview=$('manualImportPreview');if(preview)preview.innerHTML=`<div class="manual-import-hint">${escapeHtml(message)}</div>`}
async function browseManualImportSource(){const b=$('manualImportBrowse'),old=b.textContent;b.disabled=true;b.textContent='Opening…';try{const r=await api('/api/automation/manual-import/choose-source',{initial:$('manualImportSource').value||readBrowserPreference('newzdeckManualImportSource')||'',title:`Choose folder containing media for ${manualImportItem()?.title||'this TV show'}`});if(r.cancelled)return;$('manualImportSource').value=r.folder||'';if(r.folder)writeBrowserPreference('newzdeckManualImportSource',r.folder);invalidateManualImportPreview('Folder selected. Preview the import before committing any changes.')}catch(e){toast(e.message,'error')}finally{b.disabled=false;b.textContent=old}}
function manualImportPayload(){return {item_id:manualImportState.itemId,source_folder:$('manualImportSource').value.trim(),season:Number($('manualImportSeason').value),episode:$('manualImportMode').value==='episode'?Number($('manualImportEpisode').value):null}}
function renderManualImportPreview(d){
  resetManualImportProgress();const rows=d.inspection||[],c=d.counts||{},cutoff=d.cutoff||'profile cutoff';
  const summary=`<div class="manual-import-summary"><div><span>VIDEO FILES</span><strong>${Number(d.files_found||0)}</strong></div><div><span>IMPORT</span><strong>${Number(c.IMPORT||0)}</strong></div><div><span>UPGRADE</span><strong>${Number(c.UPGRADE||0)}</strong></div><div><span>KEEP EXISTING</span><strong>${Number(c.KEEP_EXISTING||0)+Number(c.DUPLICATE||0)}</strong></div><div><span>NEEDS REVIEW</span><strong>${Number(c.NEEDS_ATTENTION||0)}</strong></div></div>`;
  const table=rows.length?`<div class="manual-import-table">${rows.map(x=>{const action=String(x.action||'REVIEW'),mapped=!['IGNORE','NEEDS_ATTENTION'].includes(action),result=mapped?(x.cutoff_met?`Cutoff met (${escapeHtml(x.result_quality||x.quality||'Unknown')})`:`Still below ${escapeHtml(cutoff)} (${escapeHtml(x.result_quality||x.quality||'Unknown')})`):'';return `<div class="manual-import-row action-${action.toLowerCase().replace(/_/g,'-')}"><div><strong>${escapeHtml(String(x.source||'').split(/[\\/]/).pop()||'Media file')}</strong><small>${escapeHtml(x.identified||'Unknown media')}</small></div><div><b>${escapeHtml(action)}</b><small>${escapeHtml(x.reason||'')}</small></div><div><span>${escapeHtml(x.quality||'—')}</span>${x.current_quality?`<small>Current: ${escapeHtml(x.current_quality)}</small>`:''}</div><div><span title="${escapeHtml(x.destination||'')}">${escapeHtml(x.destination||'—')}</span>${result?`<small class="${x.cutoff_met?'cutoff-ok':'cutoff-wait'}">${result}</small>`:''}</div></div>`}).join('')}</div>`:'<div class="manual-import-hint">No video files were mapped.</div>';
  $('manualImportPreview').innerHTML=(d.ok?'':`<div class="manual-import-warning"><strong>Import needs attention</strong><span>${escapeHtml(d.reason||'NewzDeck could not build a safe import plan.')}</span></div>`)+summary+table;
  $('manualImportCommit').disabled=!d.ok||!d.can_import||Number(c.NEEDS_ATTENTION||0)>0;
}
async function previewManualMediaImport(){
  if(manualImportState.importing)return;
  invalidateManualImportPreview('Inspecting import selection…');
  const revision=manualImportState.revision,payload=manualImportPayload(),button=$('manualImportInspect');
  if(!payload.source_folder){toast('Choose the folder containing the external TV media first.','error');return}
  button.disabled=true;button.textContent='Inspecting…';
  try{
    const result=await api('/api/automation/manual-import/preview',payload);
    if(revision!==manualImportState.revision)return;
    renderManualImportPreview(result);
    if(!$('manualImportCommit').disabled)manualImportState.accepted={revision,payload};
  }catch(e){
    if(revision!==manualImportState.revision)return;
    $('manualImportPreview').innerHTML=`<div class="manual-import-warning"><strong>Preview failed</strong><span>${escapeHtml(e.message)}</span></div>`;
    toast(e.message,'error');
  }finally{
    if(revision===manualImportState.revision){button.disabled=false;button.textContent='Preview Import'}
  }
}
async function finishManualImportJob(job){setManualImportBusy(false);manualImportState.jobId='';const b=$('manualImportCommit');if(job.status==='completed'){manualImportState.accepted=null;const d=job.result||{},moved=Number(d.imported_count||0),kept=Number(d.kept_existing||0),satisfied=Number(d.wanted_satisfied_count||0),remaining=Number(d.wanted_remaining_count||0);renderManualImportProgress({...job,progress:100,message:`${moved} file${moved===1?'':'s'} organized${kept?` • ${kept} existing kept`:''} • ${satisfied} Wanted target${satisfied===1?'':'s'} satisfied${remaining?` • ${remaining} still Wanted`:''}`});b.disabled=true;b.textContent='Import Complete';await loadAutomation({quiet:true});toast(`Manual Import complete • ${moved} file${moved===1?'':'s'} organized${satisfied?` • ${satisfied} Wanted target${satisfied===1?'':'s'} satisfied`:''}.`,'success');return}renderManualImportProgress({...job,status:'failed',message:job.error||job.message||'Manual Media Import could not be completed.'});b.disabled=false;b.textContent='Import & Organize';toast(job.error||'Manual Media Import could not be completed.','error')}
async function pollManualImportProgress(jobId){if(!jobId||manualImportState.jobId!==jobId)return;try{const job=await api(`/api/automation/manual-import/progress?job_id=${encodeURIComponent(jobId)}`,null,{timeoutMs:5000,timeoutMessage:'NewzDeck is still importing media, but the progress check timed out.'});if(manualImportState.jobId!==jobId)return;renderManualImportProgress(job);if(job.status==='completed'||job.status==='failed'){await finishManualImportJob(job);return}}catch(e){if(manualImportState.jobId!==jobId)return;$('manualImportProgressDetail').textContent=`Progress refresh delayed • ${e.message}`}manualImportState.pollTimer=setTimeout(()=>pollManualImportProgress(jobId),350)}
async function commitManualMediaImport(){const accepted=manualImportState.accepted;if(accepted?.revision!==manualImportState.revision||manualImportState.importing)return;const payload=accepted.payload,b=$('manualImportCommit');b.disabled=true;b.textContent='Starting Import…';setManualImportBusy(true);renderManualImportProgress({status:'queued',progress:0,message:'Manual Import • validating the final import plan'});try{const job=await api('/api/automation/manual-import/start',payload,{timeoutMs:30000,timeoutMessage:'NewzDeck could not start Manual Import in time.'});manualImportState.jobId=String(job.job_id||'');if(!manualImportState.jobId)throw new Error('NewzDeck did not return a Manual Import job ID.');renderManualImportProgress(job);b.textContent='Importing…';void pollManualImportProgress(manualImportState.jobId)}catch(e){setManualImportBusy(false);manualImportState.jobId='';renderManualImportProgress({status:'failed',progress:0,message:e.message});b.disabled=false;b.textContent='Import & Organize';toast(e.message,'error')}}

async function refreshAutomationItem(id){const done=beginButtonActivity($('autoItemRefresh'),'Refreshing metadata…');setAutomationItemActivity('Refreshing metadata…','Updating title, season, episode, artwork, and release metadata for this library item.');try{await api('/api/automation/media/refresh',{id});await loadAutomation({quiet:true});await openAutomationItem(id);toast('Metadata refreshed.','success')}catch(e){toast(e.message,'error')}finally{done();setAutomationItemActivity('')}}
async function openAutomationFolder(id){try{await api('/api/automation/media/open-folder',{id})}catch(e){toast(e.message,'error')}}
async function saveAutomationItem(item){
  const previousMode=automationMonitoringMode(item),mode=$('autoItemMonitorMode')?.value||previousMode;
  const b=$('autoItemSave'),old=b?.textContent||'Save';
  if(b){b.disabled=true;b.textContent='Saving…'}
  try{
    const payload={id:item.id,monitored:mode!=='none',monitor_mode:mode,quality_profile_id:$('autoItemProfile').value,root_folder:$('autoItemRoot').value};
    if(item.kind==='tv'){
      const entered=$('autoItemLibraryTitle')?.value.trim()||'',prior=String(item.library_title||'').trim();
      if(entered!==prior)payload.library_title=entered;
    }
    const result=await api('/api/automation/media/update',payload);
    const saved=result?.item;
    if(saved&&state.automation?.library){
      const index=state.automation.library.findIndex(x=>String(x?.id||'')===String(saved.id||''));
      if(index>=0)state.automation.library[index]=saved;
      if(String(item?.id||'')===String(saved.id||''))Object.assign(item,saved);
    }
    toast(`Monitoring & library naming saved • ${automationMonitoringChoices(item.kind).find(x=>x.value===mode)?.label||'Updated'}.`,'success');
    if(item.kind==='tv'&&mode==='selected'&&previousMode!=='selected')await openAutomationItem(item.id);
    // The persisted media update is authoritative. Full Automation summary
    // recalculation (Wanted, Calendar, health, counts) can be relatively expensive
    // after changing All/Future monitoring because many episode targets change at
    // once. Refresh it asynchronously so the Save acknowledgement is immediate.
    void loadAutomation({quiet:true,background:true});
  }catch(e){
    toast(e.message,'error');
  }finally{
    if(b){b.disabled=false;b.textContent=old}
  }
}
async function deleteAutomationItem(item){if(!await confirmAction({title:`Stop monitoring ${item.title}?`,message:'Your media files will not be deleted.',confirmLabel:'Remove title',cancelLabel:'Keep title',danger:true}))return;const done=beginButtonActivity($('autoItemDelete'),'Removing…');try{await api('/api/automation/media/delete',{id:item.id});closeAppDialog($('automationItemModal'));await loadAutomation();toast('Removed from monitoring.')}catch(e){toast(e.message,'error')}finally{done()}}
function automationScanPhaseLabel(job){const p=String(job?.phase||'starting');return ({queued:'Scan queued',waiting:'Waiting for current scan',starting:'Preparing scan',discovering:'Discovering files',matching:'Scanning files',metadata:'Reading media metadata',reconciling:'Reconciling library',saving:'Saving library state',complete:'Scan complete',failed:'Scan failed'})[p]||'Scanning library'}
function automationScanMeta(job){const parts=[],items=Number(job?.items_total||0),done=Number(job?.items_done||0),cf=Number(job?.current_item_file||0),ct=Number(job?.current_item_files||0),found=Number(job?.files_discovered||0),matched=Number(job?.matched||0),root=String(job?.current_root||''),eta=job?.eta_seconds==null?null:Number(job.eta_seconds);if(items)parts.push(`${Math.min(items,done+1)} / ${items} title${items===1?'':'s'}`);if(ct)parts.push(`${Math.min(cf,ct).toLocaleString()} / ${ct.toLocaleString()} files in current title`);else if(found)parts.push(`${found.toLocaleString()} media files discovered`);if(root)parts.push(root);if(matched)parts.push(`${matched.toLocaleString()} matched`);if(Number(job?.changes_found||0))parts.push(`${Number(job.changes_found)} change${Number(job.changes_found)===1?'':'s'} found`);if(eta!=null&&eta>0)parts.push(`ETA ${formatEta(eta)}`);else if(job?.determinate&&String(job?.status)==='running')parts.push('Estimating time remaining…');return parts.join(' • ')}
function syncAutomationScanButtons(job){const active=['queued','running'].includes(String(job?.status||''));const full=$('automationScanBtn');if(full){full.disabled=active;full.classList.toggle('is-busy',active);full.textContent=active?'Scanning library…':'Scan library'}const item=$('autoItemScan');if(item){item.disabled=active;item.classList.toggle('is-busy',active);item.textContent=active?'Scanning files…':'Scan files'}}
function renderAutomationScanProgress(job){if(!job)return;libraryScanState.lastJob=job;const box=$('automationScanProgress'),pct=Math.max(0,Math.min(100,Number(job.progress_percent||0))),determinate=job.determinate!==false,status=String(job.status||'running');if(box){box.classList.remove('hidden');$('automationScanProgressTitle').textContent=automationScanPhaseLabel(job);$('automationScanProgressDetail').textContent=String(job.detail||'Scanning Automation library…');$('automationScanProgressPercent').textContent=determinate?`${Math.round(pct)}%`:'Working…';$('automationScanProgressFill').style.width=`${determinate?pct:Math.max(10,Math.min(28,Number(job.files_discovered||0)?18:12))}%`;$('automationScanProgressMeta').textContent=automationScanMeta(job)||'NewzDeck is measuring real scan progress.';box.classList.toggle('is-complete',status==='completed');box.classList.toggle('is-failed',status==='failed')}syncAutomationScanButtons(job);const itemBox=$('autoItemActivity');if(itemBox&&['queued','running'].includes(status)){setAutomationItemActivity(automationScanPhaseLabel(job),`${String(job.detail||'')}${automationScanMeta(job)?` • ${automationScanMeta(job)}`:''}`);const track=$('autoItemScanProgressTrack'),fill=$('autoItemScanProgressFill'),meta=$('autoItemScanProgressMeta');track?.classList.remove('hidden');if(fill)fill.style.width=`${determinate?pct:15}%`;if(meta)meta.textContent=determinate?`${Math.round(pct)}%${job.eta_seconds?` • ETA ${formatEta(Number(job.eta_seconds))}`:''}`:'Discovering files…'}}
async function finishAutomationScan(job){if(libraryScanState.pollTimer){clearTimeout(libraryScanState.pollTimer);libraryScanState.pollTimer=null}libraryScanState.jobId='';if(libraryScanState.buttonDone){libraryScanState.buttonDone();libraryScanState.buttonDone=null}syncAutomationScanButtons(job);if(job.status==='failed'){toast(job.error||'Library scan failed.','error');return}const d=job.result||{},offline=(d.offline_roots||[]).length,changes=(d.changes||[]).length;await loadAutomation({quiet:true});if(libraryScanState.itemId)await openAutomationItem(libraryScanState.itemId);toast(`Scan complete: ${Number(d.matched||job.matched||0)} media file${Number(d.matched||job.matched||0)===1?'':'s'} matched${changes?` • ${changes} change${changes===1?'':'s'}`:''}${offline?` • ${offline} root${offline===1?'':'s'} offline`:''}.`,offline?'warning':'success');libraryScanState.itemId='';if(libraryScanState.hideTimer)clearTimeout(libraryScanState.hideTimer);libraryScanState.hideTimer=setTimeout(()=>{$('automationScanProgress')?.classList.add('hidden')},8000)}
async function pollAutomationScanProgress(jobId){if(!jobId||libraryScanState.jobId!==jobId)return;try{const job=await api(`/api/automation/library/scan/progress?job_id=${encodeURIComponent(jobId)}`,null,{timeoutMs:5000,timeoutMessage:'Library scan is still running, but this progress refresh timed out.'});if(libraryScanState.jobId!==jobId)return;renderAutomationScanProgress(job);if(['completed','failed'].includes(String(job.status||''))){await finishAutomationScan(job);return}}catch(e){const detail=$('automationScanProgressDetail');if(detail)detail.textContent=`Progress refresh delayed • ${e.message}`}libraryScanState.pollTimer=setTimeout(()=>pollAutomationScanProgress(jobId),500)}
async function resumeAutomationScanProgress(){if(libraryScanState.resumeChecked||libraryScanState.jobId)return;libraryScanState.resumeChecked=true;try{const job=await api('/api/automation/library/scan/progress',null,{timeoutMs:4000});if(['queued','running'].includes(String(job?.status||''))&&job.job_id){libraryScanState.jobId=String(job.job_id);libraryScanState.itemId=String(job.ident||'');renderAutomationScanProgress(job);void pollAutomationScanProgress(libraryScanState.jobId)}}catch(_e){}}
async function scanAutomationLibrary(id=''){if(libraryScanState.jobId){toast('A library scan is already running. Showing its current progress.','info');return}const b=id?$('autoItemScan'):$('automationScanBtn');libraryScanState.buttonDone=beginButtonActivity(b,id?'Starting scan…':'Starting library scan…');libraryScanState.itemId=String(id||'');if(id)setAutomationItemActivity('Preparing scan…','NewzDeck is starting a real-time library scan.');try{const job=await api('/api/automation/library/scan/start',{id},{timeoutMs:10000,timeoutMessage:'NewzDeck could not start the library scan in time.'});if(!job?.job_id)throw new Error('NewzDeck did not return a library scan job ID.');libraryScanState.jobId=String(job.job_id);libraryScanState.itemId=String(job.ident||id||'');renderAutomationScanProgress(job);if(job.already_running)toast('A library scan was already running; attached to its live progress.','info');void pollAutomationScanProgress(libraryScanState.jobId)}catch(e){if(libraryScanState.buttonDone){libraryScanState.buttonDone();libraryScanState.buttonDone=null}libraryScanState.jobId='';libraryScanState.itemId='';setAutomationItemActivity('');toast(e.message,'error')}}
function wireReleaseSearchButtons(){document.querySelectorAll('[data-release-search]').forEach(b=>b.onclick=()=>openReleaseSearch(b.dataset.releaseSearch,b.dataset.season===''?null:Number(b.dataset.season),b.dataset.episode===''?null:Number(b.dataset.episode)));document.querySelectorAll('[data-season-pack-search]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();openReleaseSearch(b.dataset.seasonPackSearch,Number(b.dataset.season),null)})}
async function openReleaseSearch(itemId,season=null,episode=null){
  const item=autoItem(itemId);if(!item)return;
  const generation=++releaseSearchGeneration;
  const seasonPack=item.kind==='tv'&&season!=null&&episode==null;
  state.releaseSearchContext={itemId,season,episode,seasonPack};
  $('releaseSearchTitle').textContent=seasonPack?`${item.title} · Season ${Number(season)} Pack`:season!=null?`${item.title} · S${String(season).padStart(2,'0')}E${String(episode).padStart(2,'0')}`:item.title;
  $('releaseSearchSubtitle').textContent=`Searching enabled Newznab indexers • profile: ${autoProfile(item.quality_profile_id)?.name||'Default'} • ${seasonPack?'season-pack candidates will be mapped to individual episodes during import':'every candidate is explained by the same decision engine used by Automation'}`;
  $('releaseSearchBody').innerHTML='<div class="release-loading">Searching indexers and evaluating title, target, quality, size, preferences, blacklist, and import safety…</div>';
  openAppDialog($('releaseSearchModal'));
  try{
    const searchRequest=()=>api('/api/automation/releases/search',{item_id:itemId,season,episode},{timeoutMs:30000,timeoutMessage:'Indexer search did not return within 30 seconds. NewzDeck stopped waiting; check the per-indexer errors in Automation → Health.'});let d;try{d=await searchRequest()}catch(firstError){if(!/failed to fetch|networkerror|load failed/i.test(String(firstError?.message||'')))throw firstError;await new Promise(r=>setTimeout(r,750));if(generation!==releaseSearchGeneration)return;d=await searchRequest()}if(generation!==releaseSearchGeneration)return;const rows=d.releases||[];
    const summary=rows.length?`<div class="release-decision-summary"><div><span>SEARCHED INDEXERS</span><strong>${Number(d.searched_indexers||0)}</strong></div><div><span>CANDIDATES</span><strong>${rows.length}</strong></div><div><span>ELIGIBLE</span><strong>${rows.filter(x=>x.automatic_eligible).length}</strong></div><div><span>BLACKLISTED</span><strong>${Number(d.blacklist_count||0)}</strong></div><div><span>${seasonPack?'MISSING EPISODES':'CURRENT QUALITY'}</span><strong>${seasonPack?Number((d.pack_episode_numbers||[]).length):escapeHtml(d.current_quality||'Missing')}</strong></div></div>`:'';
    const failedHistory=Array.isArray(d.failed_releases)?d.failed_releases:[];
    const failedBanner=failedHistory.length?`<div class="release-failed-history"><div><strong>${failedHistory.length} previous download${failedHistory.length===1?'':'s'} failed for this target</strong><span>NewzDeck blocked ${failedHistory.length===1?'that release':'those releases'} from being grabbed again. Choose a different post below.</span></div>${failedHistory.slice(0,4).map(x=>`<div class="release-failed-history-row"><b>${escapeHtml(x.title||'Failed release')}</b><span>${escapeHtml(x.indexer||'Unknown indexer')} • ${escapeHtml(x.reason||'Download/post failed')}</span></div>`).join('')}</div>`:'';
    $('releaseSearchBody').innerHTML=(d.errors||[]).map(x=>`<div class="release-indexer-error">${escapeHtml(x.indexer)}: ${escapeHtml(x.error)}</div>`).join('')+failedBanner+summary+(rows.length?`<div class="release-table"><div class="release-row header"><span>Release / decision</span><span>Quality</span><span>Size</span><span>Age</span><span>Score</span><span>Actions</span></div>${rows.map((r,i)=>{const age=r.published?Math.max(0,(Date.now()/1000-r.published)/86400):null;const decision=r.recommended?'RECOMMENDED':r.blacklisted?(r.blacklist_failed?'FAILED':'BLACKLISTED'):r.automatic_eligible?'ELIGIBLE':r.accepted?'MANUAL ONLY':'REJECTED';const profileRank=Number(r.profile_quality_rank||r.quality_rank||0),selectionScore=Number(r.selection_score??r.effective_score??r.score??0),sizeBonus=Number(r.selection_size_bonus||0),indexerPenalty=Number(r.selection_indexer_penalty||0);const components=(r.score_components||[]).map(c=>`<li><span>${escapeHtml(c.label)}</span><b class="${Number(c.score)>=0?'positive':'negative'}">${Number(c.score)>=0?'+':''}${Number(c.score)}</b></li>`).join('');const rejects=(r.rejections||[]).map(x=>`<li class="reject">${escapeHtml(x)}</li>`).join('');const why=`<details class="release-why"><summary>Why this release?</summary><div><ul>${components}</ul>${rejects?`<div class="release-rejections"><b>Rejected because</b><ul>${rejects}</ul></div>`:''}</div></details>`;return `<div class="release-row ${r.accepted?'accepted':'rejected'} ${r.recommended?'recommended':''}"><span><div class="release-title-line"><strong>${escapeHtml(r.title)}</strong><em class="release-decision ${decision.toLowerCase().replace(/\s+/g,'-')}">${decision}</em>${r.season_pack?'<em class="release-pack-badge">SEASON PACK</em>':''}</div><small>#${Number(r.rank||i+1)} • ${escapeHtml(r.indexer||'')} • ${escapeHtml((r.reasons||[]).slice(0,3).join(' • '))}</small>${why}</span><span>${escapeHtml(r.parsed?.quality||'Unknown')}<small>${escapeHtml([r.parsed?.codec,r.parsed?.hdr,r.parsed?.audio,r.parsed?.release_group].filter(Boolean).join(' • '))}</small></span><span>${r.size?formatBytes(r.size):'—'}</span><span>${age==null?'—':age<1?`${Math.max(1,Math.round(age*24))}h`:`${Math.round(age)}d`}</span><span><b class="release-score ${r.score>=0?'positive':'negative'}">${r.score>=0?'+':''}${r.score}</b><small>${profileRank?`profile #${profileRank}`:'outside profile'}${selectionScore!==Number(r.score||0)?` • selection ${selectionScore}`:''}${sizeBonus?` • size +${sizeBonus}`:''}${indexerPenalty?` • indexer -${indexerPenalty}`:''}</small></span><span class="release-actions"><button class="${r.recommended?'primary-btn':'secondary-btn'} compact" data-grab-release="${i}" ${r.accepted&&!r.blacklisted?'':'disabled'}>${r.season_pack?'Grab pack':'Grab'}</button><button class="secondary-btn compact" data-blacklist-release="${i}" ${r.blacklisted?'disabled':''}>${r.blacklisted?(r.blacklist_failed?'Failed':'Blocked'):'Blacklist'}</button></span></div>`}).join('')}</div>`:automationEmpty('⌕','No releases found',seasonPack?'No safe season packs were returned. You can still search individual episodes.':'Check your indexer configuration or try again later.'));
    document.querySelectorAll('[data-grab-release]').forEach(b=>b.onclick=()=>grabAutomationRelease(rows[Number(b.dataset.grabRelease)],b));document.querySelectorAll('[data-blacklist-release]').forEach(b=>b.onclick=()=>blacklistAutomationRelease(rows[Number(b.dataset.blacklistRelease)],b));
  }catch(e){if(generation===releaseSearchGeneration)$('releaseSearchBody').innerHTML=automationEmpty('!','Search failed',e.message)}
}
async function blacklistAutomationRelease(r,b){const generation=releaseSearchGeneration,c=state.releaseSearchContext;if(!await confirmAction({title:'Blacklist this release?',message:`${r.title}\nNewzDeck will skip it for this title.`,confirmLabel:'Blacklist release',cancelLabel:'Keep release',danger:true}))return;const old=b.textContent;b.disabled=true;b.textContent='Blocking…';try{await api('/api/automation/blacklist/add',r);toast('Release blacklisted for this target.','success');await loadAutomation({quiet:true});if(c&&generation===releaseSearchGeneration)await openReleaseSearch(c.itemId,c.season,c.episode)}catch(e){toast(e.message,'error');b.disabled=false;b.textContent=old}}
// v3.7.32: POST acknowledges work; polling observes the SAME operation.
// A lost acknowledgement is never permission to blindly submit a second NZB.
const manualGrabRequests = new Map();
const manualGrabDelay = ms => new Promise(resolve=>setTimeout(resolve,ms));
function grabRequestIdentity(r){
  return [r.item_id||'',r.season??'',r.episode??'',r.media_title||'',r.media_year||'',r.guid||r.download_url||r.title||''].join('\u001f');
}
async function pollManualGrabOperation(id,button,old,title){
  const stages={queued:'Waiting for worker…',retrieving_nzb:'Retrieving NZB…',validating_nzb:'Checking NZB…',saving_pending_handoff:'Saving to queue…'};
  for(let attempt=0;attempt<300;attempt++){
    if(attempt)await manualGrabDelay(attempt<10?1200:2000);
    let d;
    try{d=await api(`/api/automation/releases/grab/status?request_id=${encodeURIComponent(id)}`,null,{timeoutMs:5000});}
    catch(e){
      if(e?.status===404){
        // The original POST may still be waiting for a browser connection.
        // Give it time to arrive instead of assuming that nothing was queued.
        if(attempt<6)continue;
        // A restart can lose the ephemeral operation registry. The persisted
        // SAB/Smart Import ledger is authoritative; never automatically re-POST.
        toast('Grab operation status was lost after a backend restart. Check Downloads before trying again.','warning');
        if(button?.isConnected){button.disabled=false;button.textContent=old;}
        return;
      }
      if(attempt>=298){toast('Grab progress is unavailable. Check Downloads before retrying.','warning');break;}
      continue;
    }
    if(['queued','running'].includes(d.status)){
      if(button?.isConnected)button.textContent=stages[d.phase]||'Preparing…';
      continue;
    }
    if(d.status==='accepted'){
      toast(d.pending_engine_handoff?`${title}: NZB saved; waiting for SABnzbd handoff.`:`${title}: download manager accepted the release.`,'success');
      if(button?.isConnected){button.disabled=true;button.textContent=d.pending_engine_handoff?'Pending SAB':'Queued';}
      void loadDownloads();return;
    }
    if(d.status==='already_queued'||d.status==='reservation_only'||d.status==='suppressed'){
      toast(d.message||'No new download was added.','warning');
      // A distinct attempt may be made after the reservation clears.
      for(const [key,value] of manualGrabRequests)if(value===id)manualGrabRequests.delete(key);
      if(button?.isConnected){button.disabled=false;button.textContent=old;}
      void loadDownloads();return;
    }
    if(d.status==='failed'){
      toast(d.message||'Grab failed. Check the indexer and Automation Health.','error');
      for(const [key,value] of manualGrabRequests)if(value===id)manualGrabRequests.delete(key);
      if(button?.isConnected){button.disabled=false;button.textContent=old;}
      return;
    }
  }
  toast('Grab is still being processed. Check Downloads before starting another attempt.','warning');
  if(button?.isConnected){button.disabled=false;button.textContent=old;}
}
async function grabAutomationRelease(r,b){
  const old=b.textContent,identity=grabRequestIdentity(r),title=String(r.title||'Release');
  let requestId=manualGrabRequests.get(identity);
  if(!requestId){requestId=crypto.randomUUID().replaceAll('-','');manualGrabRequests.set(identity,requestId);}
  b.disabled=true;b.textContent='Submitting…';
  try{
    // Never retry the mutation with a new identity after a network timeout.
    const d=await api('/api/automation/releases/grab',{...r,async_grab:true,client_request_id:requestId},
      {timeoutMs:15000,timeoutMessage:'Grab acknowledgement was delayed. NewzDeck will check the existing operation instead of submitting a duplicate.'});
    if(d?.request_id)manualGrabRequests.set(identity,d.request_id);
    await pollManualGrabOperation(d.request_id||requestId,b,old,title);
  }catch(e){
    // A canceled POST can still have been accepted by the server. The stable
    // request ID lets us query that same operation rather than guessing.
    if(e?.code==='ui-timeout'||!e?.status){
      toast('Grab acknowledgement delayed. Checking the original request…','warning');
      await pollManualGrabOperation(requestId,b,old,title);
    }else{
      toast(e.message||'Grab request failed.','error');
      if(b?.isConnected){b.disabled=false;b.textContent=old;}
    }
  }
}

async function addAutomationRoot(kind){const roots=[...automationRootsForKind(kind)],button=document.querySelector(`[data-add-root="${kind}"]`),old=button?.textContent||'';if(button){button.disabled=true;button.textContent='Opening folder picker…'}try{const r=await api('/api/automation/choose-folder',{kind,initial:roots.at(-1)||'',title:`Choose ${kind==='tv'?'TV':'movie'} library root`});if(r.cancelled)return;const folder=String(r.folder||'').trim();if(!folder)throw new Error('Windows did not return the selected folder.');await loadAutomation();renderAutomation();const count=automationRootsForKind(kind).length;if(r.added===false)toast('That root folder is already configured.');else toast(`Media root added • ${count} configured.`,'success')}catch(e){toast(`${e.message} You can also enter the full folder path below.`,'error')}finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}}
async function addAutomationRootPath(kind){const input=document.querySelector(`[data-root-path="${kind}"]`),path=String(input?.value||'').trim();if(!path){input?.focus();toast('Enter a full folder path first.','error');return}const button=document.querySelector(`[data-add-root-path="${kind}"]`),old=button?.textContent||'';if(button){button.disabled=true;button.textContent='Adding…'}try{const r=await api('/api/automation/root/add',{kind,path});await loadAutomation();renderAutomation();const count=automationRootsForKind(kind).length;if(r.added===false)toast('That root folder is already configured.');else toast(`Media root added • ${count} configured.`,'success')}catch(e){toast(e.message,'error');if(input?.isConnected)input.focus()}finally{if(button?.isConnected){button.disabled=false;button.textContent=old}}}
async function removeAutomationRoot(kind,index){const roots=[...automationRootsForKind(kind)],removed=roots[index];if(!removed)return;const assigned=(state.automation?.library||[]).filter(x=>x.kind===kind&&String(x.root_folder||'').toLocaleLowerCase()===String(removed).toLocaleLowerCase()).length;if(assigned&&!await confirmAction({title:'Remove this root folder?',message:`${assigned} library item${assigned===1?' uses it':'s use it'}. They will use Automatic root until you choose another folder.`,confirmLabel:'Remove folder',cancelLabel:'Keep folder',danger:true}))return;roots.splice(index,1);try{await api('/api/automation/config/save',{[kind==='tv'?'tv_roots':'movie_roots']:roots});await loadAutomation();renderAutomation();toast('Media root removed.','success')}catch(e){toast(e.message,'error')}}


els.providerForm.onsubmit=async(e)=>{e.preventDefault();const done=beginButtonActivity($('saveProviderBtn'),'Saving provider…');try{const payload=providerFormData();if(state.verifyProviderCredentialsOnSave&&state.verifyProviderCredentialsOnSave===payload.id)payload.verify_credentials=true;const d=await api('/api/providers/save',payload);state.verifyProviderCredentialsOnSave='';recordProviderHealth(d.provider.id,true);await loadProviders();editProvider(d.provider.id);toast('Provider saved.','success');if(state.onboardingActive){closeProviderModal();showWelcomeStep('folder')}}catch(err){toast(err.message,'error')}finally{done()}};
els.providerForm.addEventListener('invalid',event=>{
  const input=event.target;
  input.setAttribute('aria-invalid','true');
  input.setAttribute('aria-describedby','providerTestResult');
  els.providerTestResult.className='test-result error';
  els.providerTestResult.textContent=[...els.providerForm.querySelectorAll(':invalid')].map(field=>
    (field.labels?.[0]?.firstChild?.textContent||'Field')+' — '+field.validationMessage).join(' ');
},true);
els.providerForm.addEventListener('input',invalidateProviderTest);
els.providerForm.addEventListener('change',invalidateProviderTest);
$('testProviderBtn').onclick=async()=>{
  const generation=++providerTestGeneration,box=els.providerTestResult,payload=providerFormData();
  if(!els.providerForm.reportValidity())return;
  if(payload.id&&!payload.password)payload.provider_id=payload.id;
  box.className='test-result';box.textContent=`Testing NNTP connection to ${payload.host}…`;
  try{
    const d=await api('/api/providers/test',payload);
    if(generation!==providerTestGeneration)return;
    box.innerHTML=`Connected successfully to ${escapeHtml(payload.host)} • <b>${d.latency_ms} ms</b><br>${escapeHtml(d.capabilities.slice(0,5).join(' • ')||'Server capabilities unavailable')}`;
  }catch(e){
    if(generation!==providerTestGeneration)return;
    box.className='test-result error';box.textContent=`${payload.host} • ${e.message}`;
  }
};
$('deleteProviderBtn').onclick=async()=>{const id=$('providerId').value;if(!id)return;if(!await confirmAction({title:'Delete this provider?',message:'Its saved server and login details are removed.',confirmLabel:'Delete provider',cancelLabel:'Keep provider',danger:true}))return;const done=beginButtonActivity($('deleteProviderBtn'),'Deleting…');try{await api('/api/providers/delete',{id});await loadProviders();newProvider();toast('Provider deleted.')}catch(e){toast(e.message,'error')}finally{done()}};


$('welcomeProviderBtn').onclick=()=>{state.onboardingActive=true;closeWelcome();openProviderModal();newProvider()};
document.querySelector('[data-close="welcomeModal"]').onclick=$('welcomeLaterBtn').onclick=()=>{state.onboardingActive=false;closeWelcome()};
$('welcomeDefaultFolderBtn').onclick=()=>showWelcomeStep('ready');
$('welcomeChooseFolderBtn').onclick=async()=>{try{const r=await api('/api/settings/choose-download-folder',{});if(!r.cancelled){await loadDownloads();toast('Download folder updated.','success')}showWelcomeStep('ready')}catch(e){toast(e.message,'error')}};
$('welcomeStartBtn').onclick=async()=>{state.onboardingActive=false;closeWelcome();if(state.providerId)await loadGroups({refresh:true})};
$('welcomeModal').addEventListener('click',e=>{});
document.querySelectorAll('.sidebar .nav-item').forEach(b=>{if(b.classList.contains('active'))b.setAttribute('aria-current','page')});$('navBrowse').onclick=()=>setMainView('browse');$('navDiscover').onclick=()=>setMainView('discover');$('navDownloads').onclick=()=>setMainView('downloads');document.querySelectorAll('.sidebar [data-auto-tab]').forEach(b=>b.onclick=()=>b.dataset.autoTab==='health'?openHealth():setAutomationTab(b.dataset.autoTab));document.querySelectorAll('[data-health-tab]').forEach(b=>b.onclick=()=>openHealth(b.dataset.healthTab));document.querySelectorAll('.automation-tabs,.discover-tabs,.download-tabs,.health-tabs,.group-mode-tabs').forEach(setupTabStrip);setupPopMenus();setupTooltips();document.querySelectorAll('#automationTabs [data-auto-tab]').forEach(b=>b.onclick=()=>setAutomationTab(b.dataset.autoTab));document.querySelectorAll('#discoverTabs [data-discover-tab]').forEach(b=>b.onclick=()=>activateDiscoverTab(b.dataset.discoverTab));$('discoverSearchBtn').onclick=()=>{state.discoverPage=1;loadDiscover({refresh:true})};$('discoverSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();state.discoverPage=1;loadDiscover({refresh:true})}};$('discoverApplyBtn').onclick=()=>{state.discoverPage=1;loadDiscover({refresh:true})};$('discoverRefreshBtn').onclick=()=>loadDiscover({refresh:true});$('discoverContent').addEventListener('click',event=>{if(event.target.closest('[data-discover-retry]'))loadDiscover({refresh:true})});$('discoverHideLibrary').onchange=()=>loadDiscover({refresh:false});$('discoverDetailClose').onclick=()=>closeDiscoverDetail();$('discoverDetailModal').addEventListener('click',e=>{if(e.target===$('discoverDetailModal'))closeDiscoverDetail()});
document.querySelectorAll('[data-download-filter]').forEach(b=>b.onclick=()=>{state.downloadFilter=b.dataset.downloadFilter;if(['completed','failed'].includes(state.downloadFilter)){state.downloadHistoryLimit=50;state.downloadHistoryOffset=0;state.downloadHistoryLoaded=[];}document.querySelectorAll('[data-download-filter]').forEach(x=>x.classList.toggle('active',x===b));loadDownloads({render:true,quiet:true});});if($('removeAllFailedBtn'))$('removeAllFailedBtn').onclick=()=>removeAllFailedDownloads();if($('removeAllCompletedBtn'))$('removeAllCompletedBtn').onclick=()=>removeAllCompletedDownloads();if($('downloadHistorySearch'))$('downloadHistorySearch').oninput=()=>{state.downloadSearchTerm=$('downloadHistorySearch').value||'';if(['completed','failed'].includes(state.downloadFilter)&&state.downloadSearchTerm.trim()){state.downloadHistoryLimit=500;state.downloadHistoryOffset=0;state.downloadHistoryLoaded=[];loadDownloads({render:true,quiet:true})}else renderDownloads()};
els.pauseDownloadsBtn.onclick=()=>downloadControl(state.downloadSnapshot.paused?'resume_all':'pause_all');if(els.hardStopDownloadsBtn)els.hardStopDownloadsBtn.onclick=async()=>{const d=state.downloadSnapshot||{},c=d.counts||{};const active=Number(c.downloading||0)+Number(c.queued||0)+Number(c.retry_wait||0)+Number(c.cancelling||0)+Number(d.post_processing_active||0);if(!active){toast('There is no active queue work to stop.');return}if(await confirmAction({title:'Stop all downloads?',message:'This stops transfers and post-processing now. Finished parts are kept, so you can retry later.',confirmLabel:'Stop all',cancelLabel:'Keep downloading',danger:true}))downloadControl('hard_stop_all')};els.clearCompletedBtn.onclick=()=>{if(state.downloadFilter==='completed')removeAllCompletedDownloads();else{state.downloadFilter='completed';document.querySelectorAll('[data-download-filter]').forEach(b=>b.classList.toggle('active',b.dataset.downloadFilter==='completed'));state.downloadHistoryOffset=0;state.downloadHistoryLoaded=[];loadDownloads({render:true,quiet:false}).then(()=>removeAllCompletedDownloads())}};els.importNzbBtn.onclick=()=>els.nzbFileInput.click();els.nzbFileInput.onchange=()=>startNzbImport(els.nzbFileInput.files);if(els.downloadOrganization)els.downloadOrganization.onchange=()=>{state.downloadOrganization=els.downloadOrganization.value;saveUiSettings();toast('Download organization will apply to newly queued files.','success')};els.chooseDownloadsFolderBtn.onclick=async()=>{try{const r=await api('/api/settings/choose-download-folder',{});if(!r.cancelled){toast('Download folder updated.','success');await loadDownloads()}}catch(e){toast(e.message,'error')}};els.openDownloadsFolderBtn.onclick=async()=>{try{await api('/api/downloads/open-folder',{});}catch(e){toast(e.message,'error')}};
els.downloadMoveTopBtn.onclick=()=>downloadBatch('move_top');els.downloadMoveBottomBtn.onclick=()=>downloadBatch('move_bottom');els.downloadPauseSelectedBtn.onclick=()=>downloadBatch('pause');els.downloadResumeSelectedBtn.onclick=()=>downloadBatch('resume');els.downloadRetrySelectedBtn.onclick=()=>downloadBatch('retry');els.downloadCancelSelectedBtn.onclick=()=>downloadBatch('cancel');els.downloadRemoveSelectedBtn.onclick=()=>downloadBatch('remove');els.downloadClearSelectionBtn.onclick=()=>{state.selectedDownloads.clear();state.downloadSelectionAnchor='';renderDownloads()};els.downloadPrioritySelect.onchange=()=>downloadBatch('priority',els.downloadPrioritySelect.value);
$('refreshDiagnosticsBtn').onclick=()=>loadDiagnostics({userInitiated:true});$('probeProvidersBtn').onclick=probeProviders;$('copyDiagnosticsBtn').onclick=copyDiagnostics;$('clearDiagnosticsBtn').onclick=async()=>{const done=beginButtonActivity($('clearDiagnosticsBtn'),'Clearing…');try{await api('/api/diagnostics/clear',{});await loadDiagnostics()}catch(e){toast(e.message,'error')}finally{done()}};
els.articlesList.addEventListener('scroll',()=>{if((state.selectedGroup)&&els.selectVisibleBtn)els.selectVisibleBtn.disabled=viewportSelectableArticles().length===0;},{passive:true});
els.nzbImportCloseBtn.onclick=()=>closeNzbPreview(true);els.nzbImportCancelBtn.onclick=()=>closeNzbPreview(true);els.nzbImportQueueBtn.onclick=queueCurrentNzb;els.nzbSelectAllBtn.onclick=()=>{els.nzbImportFiles.querySelectorAll('input[type="checkbox"]:not(:disabled)').forEach(c=>c.checked=true);updateNzbSelectionSummary()};els.nzbSelectNoneBtn.onclick=()=>{els.nzbImportFiles.querySelectorAll('input[type="checkbox"]').forEach(c=>c.checked=false);updateNzbSelectionSummary()};els.nzbSelectRecommendedBtn.onclick=()=>{const preview=state.currentNzbPreview;const recommended=new Set((preview?.files||[]).filter(file=>file.default_selected).map(file=>file.index));els.nzbImportFiles.querySelectorAll('input[type="checkbox"]:not(:disabled)').forEach(c=>{c.checked=Boolean(preview?.archiveReview)||recommended.has(Number(c.dataset.index))});updateNzbSelectionSummary()};els.archivePasswordCloseBtn.onclick=closeArchivePassword;els.archivePasswordCancelBtn.onclick=closeArchivePassword;els.archivePasswordSubmitBtn.onclick=submitArchivePassword;els.archivePasswordInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submitArchivePassword()}};
$('automationScanBtn').onclick=()=>scanAutomationLibrary();$('automationAddBtn').onclick=openAutomationAdd;$('automationAddClose').onclick=closeAutomationAdd;$('automationAddKind').onchange=()=>{refreshAutomationAddRootOptions();refreshAutomationAddMonitoringOptions()};$('automationAddMonitor').onchange=()=>{const help=$('automationAddMonitorHelp');if(help)help.textContent=automationMonitoringHelp($('automationAddKind').value,$('automationAddMonitor').value)};$('automationMetadataSearchBtn').onclick=searchAutomationMetadata;$('automationMetadataQuery').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();searchAutomationMetadata()}};$('automationManualAddBtn').onclick=()=>addAutomationMedia({},$('automationManualAddBtn'));$('automationItemClose').onclick=()=>closeAppDialog($('automationItemModal'));$('manualImportClose').onclick=closeManualMediaImport;$('manualImportMode').onchange=refreshManualImportMode;$('manualImportSeason').onchange=()=>{refreshManualImportEpisodeOptions();invalidateManualImportPreview()};$('manualImportEpisode').onchange=()=>invalidateManualImportPreview();$('manualImportSource').oninput=()=>invalidateManualImportPreview('Source folder changed. Preview the import again before committing.');$('manualImportBrowse').onclick=browseManualImportSource;$('manualImportInspect').onclick=previewManualMediaImport;$('manualImportCommit').onclick=commitManualMediaImport;$('releaseSearchClose').onclick=closeReleaseSearch;$('qualityProfileClose').onclick=()=>closeAppDialog($('qualityProfileModal'));$('qualityProfileSave').onclick=saveQualityProfile;$('qualityProfileDelete').onclick=deleteQualityProfile;$('qualityProfileTemplate').onchange=()=>{const v=$('qualityProfileTemplate').value;if(v!=='custom')applyQualityTemplate(v,{keepName:true})};$('qualityProfileAddQualityBtn').onclick=()=>{const q=$('qualityProfileAddQuality')?.value||'';if(q&&!qualityProfileDraftQualities.includes(q)){const cut=$('qualityProfileCutoff')?.value||'';qualityProfileDraftQualities.push(q);renderQualityLadder(cut);updateQualityProfileSummary()}};$('qualityProfileCutoff').onchange=updateQualityProfileSummary;$('qualityProfileDynamicUpgrades').onchange=updateQualityProfileSummary;Object.values(QUALITY_POLICY_FIELDS).flatMap(x=>Object.values(x)).forEach(id=>{if($(id))$(id).onchange=updateQualityProfileSummary});$('indexerModalClose').onclick=()=>closeAppDialog($('indexerModal'));$('indexerSave').onclick=saveIndexer;$('indexerTest').onclick=testIndexer;$('indexerDelete').onclick=deleteIndexer;$('integrityReviewClose').onclick=()=>closeAppDialog($('integrityReviewModal'));['automationAddModal','automationItemModal','manualImportModal','releaseSearchModal','qualityProfileModal','indexerModal','integrityReviewModal'].forEach(id=>$(id)?.addEventListener('click',e=>{if(e.target===$(id)){if(id==='manualImportModal')closeManualMediaImport();else if(id==='releaseSearchModal')closeReleaseSearch();else $(id).classList.add('hidden')}}));
document.addEventListener('dragover',e=>{const files=[...(e.dataTransfer?.items||[])];if(files.some(x=>x.kind==='file'&&String(x.type||'').toLowerCase().includes('xml'))||[...(e.dataTransfer?.files||[])].some(f=>f.name?.toLowerCase().endsWith('.nzb'))){e.preventDefault();e.dataTransfer.dropEffect='copy'}});document.addEventListener('drop',e=>{const files=[...(e.dataTransfer?.files||[])].filter(f=>f.name?.toLowerCase().endsWith('.nzb'));if(files.length){e.preventDefault();startNzbImport(files)}});
setupAppDialogs();
setupSettingsNavigation();
$('openGroupsPane').addEventListener('click',()=>setCompactGroupsOpen(true));
$('closeGroupsPane').addEventListener('click',()=>setCompactGroupsOpen(false));
$('groupsPane').addEventListener('click',event=>{
  if(event.target.closest('.group-row')&&$('browseView').hasAttribute('data-groups-open'))setCompactGroupsOpen(false);
});
compactGroupsLayout.addEventListener('change',()=>setCompactGroupsOpen(false,{focus:false}));
// Thumbnail metadata may arrive after the virtual row was first painted.
els.articlesList.addEventListener('pointerover',event=>{
  const row=event.target.closest('.media-card[data-index],.article-row[data-index]');
  if(!row||row.contains(event.relatedTarget))return;
  const article=row.matches('.media-card')?stableGalleryCardArticle(row):state.articles[Number(row.dataset.index)];
  if(!article)return;
  row.title=postTooltip(article);
  const caption=row.querySelector('.media-card-info strong[title],.article-subject span[title]');
  if(caption)caption.title=row.title;
});
document.addEventListener('keydown',handleKeyboardShortcuts);

async function ensureBackendVersion(){
  let h;try{const r=await fetch('/api/health',{cache:'no-store'});if(!r.ok)return true;h=await r.json()}catch(_e){return true}
  if(!h?.version||String(h.version)===UI_VERSION)return true;
  if(!h.service_mode){
    const reloadKey=`newzdeck-ui-reload-${String(h.version)}`;
    let reloaded=false;
    try{reloaded=sessionStorage.getItem(reloadKey)==='1'}catch(_e){}
    if(!reloaded){
      try{sessionStorage.setItem(reloadKey,'1')}catch(_e){}
      location.replace(`/?ui=${encodeURIComponent(String(h.version))}&reload=${Date.now()}`);
      return false;
    }
    throw new Error(`NewzDeck UI v${UI_VERSION} is connected to backend v${h.version}. The UI cache could not refresh automatically. Fully close the NewzDeck window and launch this build again.`);
  }
  state.serviceTransition='restart';showServiceTransitionOverlay('stop');const o=$('serviceTransitionOverlay');o.querySelector('h2').textContent='Finishing NewzDeck update…';o.querySelector('p').textContent='Restarting the background service to load the installed backend.';$('serviceReconnectBtn').disabled=true;
  try{await fetch('/api/service/control',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"restart"}',cache:'no-store'})}catch(_e){}
  for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,750));try{const r=await fetch('/api/health?sync='+Date.now(),{cache:'no-store'});if(r.ok&&(await r.json())?.version===UI_VERSION){location.reload();return false}}catch(_e){}}
  return false;
}

async function ensureDesktopTaskbarIdentity(){
  if(PORTABLE_EDITION)return;
  try{
    const h=await fetch('/api/health',{cache:'no-store'}).then(r=>r.json());
    if(h?.platform!=='win32')return;
    await fetch('/api/app/taskbar-identify',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store'});
  }catch(_e){}
}

async function maybeOfferBackgroundService(){
  if(PORTABLE_EDITION)return;
  try{
    const health=await api('/api/health');if(health.platform!=='win32'||health.service_mode)return;
    const service=await api('/api/service/status');
    if(!service.installed&&readBrowserPreference('newzdeckBackgroundOfferV200')!=='shown'){
      writeBrowserPreference('newzdeckBackgroundOfferV200','shown');
      setTimeout(()=>openSettingsModal('background'),700);
    }
  }catch(_e){}
}

function applyDownloadPulse(pulse){
  if(!pulse?.fresh||!Array.isArray(pulse.jobs)||state.activeView!=='downloads'||document.hidden)return false;
  downloadLastFreshPulseAt=Date.now();
  const jobs=new Map((state.downloadSnapshot?.jobs||[]).map(job=>[String(job.id),job]));
  const packages=new Map((state.downloadSnapshot?.collections||[]).map(pkg=>[String(pkg.id),pkg]));
  const rows=new Map(Array.from(els.downloadsList?.querySelectorAll('.download-row[data-id]')||[]).map(r=>[String(r.dataset.id),r]));
  const panels=new Map(Array.from(els.downloadsList?.querySelectorAll('.download-package[data-package-id]')||[]).map(p=>[String(p.dataset.packageId),p]));
  // Avoid replacing authoritative status and row actions with speculative status.
  for(const item of pulse.jobs){
    const job=jobs.get(String(item.id));
    if(!job||!['queued','downloading','retry_wait'].includes(String(job.status||'')))continue;
    const expected=Math.max(0,Number(job.expected_bytes||item.total_bytes||0));
    const pct=Math.max(0,Math.min(100,Number(item.percent||0)));
    const left=Math.max(0,Number(item.remaining_bytes||0));
    let done=expected?Math.max(0,Math.min(expected,expected-left)):0;
    if(expected&&done===0&&pct>0)done=Math.round(expected*pct/100);
    if(expected&&done===0&&pct===0)continue;
    job.downloaded_bytes=Math.max(Number(job.downloaded_bytes||0),done);
    job.speed_bps=Math.max(0,Number(item.speed_bps||0));
    job.eta_seconds=Math.max(0,Number(item.eta_seconds||0));
    const row=rows.get(String(item.id));
    if(row){
      const percent=expected?Math.max(0,Math.min(99,Math.round(100*job.downloaded_bytes/expected))):Math.round(pct);
      const fill=row.querySelector('.download-progress-cell .download-progress-fill');if(fill)fill.style.width=`${percent}%`;
      const chunks=row.querySelectorAll('.download-progress-cell > small > span');
      if(chunks[0])chunks[0].textContent=`${percent}%${job.eta_seconds>0?' • ETA '+formatEta(job.eta_seconds):''}`;
      if(chunks[1])chunks[1].textContent=job.speed_bps>0?formatSpeed(job.speed_bps):`${formatBytes(job.downloaded_bytes)} / ${formatBytes(expected)}`;
      const meta=row.querySelector('.download-meta > b');if(meta)meta.textContent=`${formatBytes(job.downloaded_bytes)} / ${formatBytes(expected)}`;
    }
    const pkg=packages.get(String(job.collection_id||''));
    if(pkg && Array.isArray(pkg.job_ids) && pkg.job_ids.length===1){
      pkg.downloaded_bytes=Math.max(Number(pkg.downloaded_bytes||0),job.downloaded_bytes);
      pkg.speed_bps=job.speed_bps;
      const panel=panels.get(String(pkg.id));
      if(panel){
        const pe=Number(pkg.expected_bytes||expected),pd=Number(pkg.downloaded_bytes||0);
        const percent=pe?Math.max(0,Math.min(99,Math.round(pd/pe*100))):Math.round(pct);
        const fill=panel.querySelector('.package-progress .download-progress-fill');if(fill)fill.style.width=`${percent}%`;
        const text=panel.querySelector('.package-progress small > span');if(text)text.textContent=`${percent}% • ${formatBytes(pd)} / ${formatBytes(pe)}`;
      }
    }
  }
  return true;
}
function scheduleNextDownloadPoll(delay=null){
  if(downloadPollTimer)clearTimeout(downloadPollTimer);
  const visible=state.activeView==='downloads'&&!document.hidden;
  const c=state.downloadSnapshot?.counts||{};
  const busy=Number(c.downloading||0)+Number(c.queued||0)+Number(c.retry_wait||0)+Number(c.cancelling||0)+Number(state.downloadSnapshot?.post_processing_active||0)>0;
  // v3.6.48: the authoritative snapshot is large enough that 4 Hz polling creates
  // avoidable localhost/SAB contention. Keep active progress responsive at 2 Hz,
  // relax an idle Downloads page, and poll hidden/non-Downloads views even less.
  const ms=delay==null?(visible?(busy?500:1250):1500):delay;
  downloadPollTimer=setTimeout(runDownloadLivePoll,ms);
}
async function runDownloadLivePoll(){
  if(state.serviceTransition){scheduleNextDownloadPoll();return;}
  if(downloadPollInFlight){scheduleNextDownloadPoll(100);return;}
  downloadPollInFlight=true;
  try{
    const now=Date.now(),visible=state.activeView==='downloads'&&!document.hidden;
    const nextFullMs=downloadBulkQueueActive?2600:(visible?2000:3500);
    const dueFull=!downloadLastFullAppliedAt||now-downloadLastFullAppliedAt>=nextFullMs||downloadPulseFailures>=3;
    if(dueFull&&now-downloadLastFullAttemptAt>=Math.min(2500,nextFullMs)){
      downloadLastFullAttemptAt=now;
      const full=await loadDownloads({render:true,livePatch:visible,quiet:true});
      if(full)downloadPulseFailures=0;
    }else if(visible){
      try{
        const pulse=await api('/api/downloads/pulse',null,{timeoutMs:1200,timeoutMessage:'Live Downloads pulse delayed'});
        applyDownloadPulse(pulse);
        downloadPulseFailures=0;
      }catch(_e){downloadPulseFailures=Math.min(3,downloadPulseFailures+1);}
    }
  }finally{downloadPollInFlight=false;scheduleNextDownloadPoll();}
}
function startDownloadLivePolling(){
  document.addEventListener('visibilitychange',()=>scheduleNextDownloadPoll(document.hidden?750:0));
  scheduleNextDownloadPoll(250);
}

async function ensureAuthoritativeRuntime(){
  try{
    const d=await api('/api/runtime/authoritative',null,{timeoutMs:3500,timeoutMessage:'NewzDeck could not determine the authoritative background runtime.'});
    const target=String(d?.url||'').replace(/\/$/,'');
    const here=window.location.origin.replace(/\/$/,'');
    if(target && target!==here){
      const next=target+(window.location.pathname||'/');
      window.location.replace(next);
      return false;
    }
  }catch(e){ console.warn('Authoritative runtime check failed',e); }
  return true;
}

(async function initializeApp(){
  if(PORTABLE_EDITION){
    document.title='NewzDeck Portable';
    const brand=document.querySelector('.brand-name');
    if(brand)brand.textContent=document.title;
    document.querySelectorAll('[data-installed-only], [data-settings-tab="background"]').forEach(el=>el.classList.add('hidden'));
    document.querySelectorAll('[data-portable-only]').forEach(el=>el.classList.remove('hidden'));
    for(const id of ['settingsCompletionNotification','settingsCompletionOpenFolder']){
      const checkbox=$(id);
      if(checkbox)checkbox.closest('label')?.classList.add('hidden');
    }
    const password=$('providerPassword');
    password.form?.setAttribute('autocomplete','off');
    password.autocomplete='new-password';
    password.placeholder='Re-enter after restarting NewzDeck';
  }
  if(!(await ensureBackendVersion()))return;
  if(!(await ensureAuthoritativeRuntime()))return;
  ensureDesktopTaskbarIdentity();
  // Prime Automation sidebar state independently of provider/newsgroup startup.
  // The immediate call plus two bounded warm-up refreshes handles a service that
  // is still restoring its media library when the desktop UI first connects.
  primeAutomationSidebarCounts();
  await loadUiSettings();
  const legacyWidth=readBrowserPreference(GROUPS_PANE_WIDTH_KEY);
  if(groupsPanePreferredWidth===null&&legacyWidth&&Number.isFinite(Number(legacyWidth))){
    groupsPanePreferredWidth=Math.max(GROUPS_PANE_MIN_WIDTH,Math.min(GROUPS_PANE_MAX_WIDTH,Math.round(Number(legacyWidth))));
  }
  initGroupsPaneResizer();
  await loadDownloads();
  const desiredTab=state.browserTabs.find(t=>t.id===state.activeBrowserTabId)||state.browserTabs[0]||null;
  if(desiredTab?.provider_id)state.providerId=desiredTab.provider_id;
  await loadProviders();startTrackedGroupRefresh();saveUiSettings();
  setInterval(()=>{if(state.activeView==='automation')loadAutomation({quiet:true,render:false,background:true})},10000);
  renderBrowserTabs();updateMutedPostersButton();updateSelectionBar();
  const tab=state.browserTabs.find(t=>t.id===state.activeBrowserTabId)||state.browserTabs.find(t=>t.provider_id===state.providerId)||null;
  if(tab&&tab.provider_id===state.providerId){try{await loadGroups();await selectGroup(tab.group,{tabId:tab.id,fromTab:true})}catch(e){toast(`Could not restore ${tab.group}: ${e.message}`,'error')}}
  await acknowledgeReplacementWindow();
  const openResultsLink=()=>openLinkedGroupSearch().catch(e=>toast(e.message,'error'));
  window.addEventListener('hashchange',openResultsLink);
  await openResultsLink();
  maybeOfferBackgroundService();
  setTimeout(async()=>{const d=await checkOnlineUpdates(false,{quiet:true});if(d?.update_available&&!readBrowserPreference('newzdeckUpdateNotice'+d.latest_version,'sessionStorage')){writeBrowserPreference('newzdeckUpdateNotice'+d.latest_version,'1','sessionStorage');toast(`NewzDeck v${d.latest_version} is available. Open About & Updates to install it.`,'success')}},4500);
})().catch(e=>toast(e.message,'error'));
startDownloadLivePolling();setInterval(()=>{if(state.activeView==='diagnostics')loadDiagnostics()},3000);

(async function initDesktopHeartbeat(){
  // The desktop backend must not depend on one perfectly-timed startup probe.
  // Keep probing until the local server is ready, then maintain the lease.
  for(let attempt=0;attempt<300;attempt++){
    try{
      const r=await fetch('/api/health?startup=1',{cache:'no-store'});
      if(r.ok){
        const health=await r.json();
        if(!health?.desktop_mode)return;
        const beat=()=>fetch('/api/app/heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store'}).catch(()=>{});
        beat();
        setInterval(beat,3000);
        // Browsers can throttle timers while Windows sleeps or while the app is
        // hidden. Renew the lease immediately when the desktop becomes active.
        window.addEventListener('focus',beat);
        window.addEventListener('pageshow',beat);
        document.addEventListener('visibilitychange',()=>{if(!document.hidden)beat()});
        return;
      }
    }catch(_e){}
    await new Promise(r=>setTimeout(r,1000));
  }
})();
