import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('execution snapshot reads native lifecycle only for the requested conversation',()=>{
  let snapshot={conversationId:'current',status:2,turns:[{startStepIndex:7}],executorMetadata:{terminationReason:0}};
  const value={cascadeContext:{state:{agentStateProvider:{getState:()=>snapshot}}}};
  const element={'__reactFiber$fixture':{tag:10,type:{},memoizedProps:{value},return:null}};
  const context=vm.createContext({document:{querySelector:()=>element}});
  vm.runInContext(readFileSync(new URL('../lib/native-client.js',import.meta.url),'utf8'),context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.__agyNativeAdapter.executionState('current'))),{conversationId:'current',status:2,turnStartStepIndex:7,terminationReason:0});
  assert.equal(context.__agyNativeAdapter.executionState('other'),null);
  snapshot={...snapshot,turns:[]};assert.equal(context.__agyNativeAdapter.executionState('current'),null);
});

test('language server is busy for background work, and denies restart while summaries load', () => {
  let trajectorySummaries = { summaries: {}, hasLoadedInitialSummaries: false };
  const reduxStore = { getState: () => ({ trajectorySummaries }), dispatch() {} };
  const agentStates = new Map();
  const storeFiber = { tag: 10, memoizedProps: { value: { store: reduxStore } } };
  const registryFiber = { tag: 10, memoizedProps: { value: { getAgentStates: () => agentStates } }, return: storeFiber };
  const element = { '__reactFiber$fixture': registryFiber };
  const context = vm.createContext({ document: { querySelector: () => element } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const { languageServerBusy } = context.__agyNativeAdapter;
  assert.equal(languageServerBusy(), null);
  trajectorySummaries = { summaries: { foreground: { status: 1 } }, hasLoadedInitialSummaries: true };
  assert.equal(languageServerBusy(), false);

  for (const background of [{ status: 3 }, { backgroundTaskCount: 1 }, { waitingSteps: [{}] }, { hasRunningSubagents: true }]) {
    trajectorySummaries.summaries = { foreground: { status: 1 }, background: { annotations: { archived: true }, ...background } };
    assert.equal(languageServerBusy(), true);
  }
  trajectorySummaries.summaries = { foreground: { status: 1 } };
  trajectorySummaries.externalSummaries = { sideQuestion: { notFullyIdle: true } };
  assert.equal(languageServerBusy(), true);
  trajectorySummaries.externalSummaries = {};
  agentStates.set('fresh', { provider: { getState: () => ({ status: 2 }) } });
  assert.equal(languageServerBusy(), true);
  agentStates.clear();
  assert.equal(languageServerBusy(), false);
});

test('executionState surfaces SYSTEM_MESSAGE wakeup origin, notFullyIdle, and active subagents',()=>{
  const summaries={
    main:{notFullyIdle:true,trajectoryMetadata:{rootConversationId:'main'}},
    'sub-1':{parentConversationId:'main',status:2,trajectoryMetadata:{rootConversationId:'main',subagentSpec:{role:'UI Verification'}}},
    'sub-nested':{parentConversationId:'sub-1',status:1,nestingDepth:2,trajectoryMetadata:{rootConversationId:'main',subagentSpec:{role:'Nested Worker'}}},
    'sub-done':{parentConversationId:'main',status:1,trajectoryMetadata:{subagentSpec:{role:'Finished Check'}}},
    'btw-running':{trajectoryType:22,status:2,summary:'Side question',trajectoryMetadata:{rootConversationId:'main'}},
    'fork-like':{status:1,summary:'Cloned metadata without subagent markers',trajectoryMetadata:{rootConversationId:'main'}}
  };
  const reduxStore={getState:()=>({trajectorySummaries:{summaries}}),dispatch(){}};
  const snapshot={
    conversationId:'main',status:1,
    turns:[{startStepIndex:10},{startStepIndex:12}],
    executorMetadata:{terminationReason:4},
    trajectorySlice:{
      stepsSlice:{startIndex:10},
      stepsInSlice:[
        {step:{case:'userInput',value:{}}},
        {step:{case:'plannerResponse',value:{response:'Working'}}},
        {step:{case:'systemMessage',value:{}}},
        {step:{case:'plannerResponse',value:{response:'Dispatched'}}}
      ]
    }
  };
  const element={
    '__reactFiber$fixture':{
      tag:10,type:{},memoizedProps:{value:{store:reduxStore}},
      return:{tag:10,type:{},memoizedProps:{value:{cascadeContext:{state:{agentStateProvider:{getState:()=>snapshot}}}}},return:null}
    }
  };
  const context=vm.createContext({document:{querySelector:()=>element,querySelectorAll:()=>[element]}});
  vm.runInContext(readFileSync(new URL('../lib/native-client.js',import.meta.url),'utf8'),context);
  const ex=JSON.parse(JSON.stringify(context.__agyNativeAdapter.executionState('main')));
  assert.equal(ex.status,1);
  assert.equal(ex.turnStartStepIndex,12);
  assert.equal(ex.userTurnStartStepIndex,10);
  assert.equal(ex.isSystemTurn,true);
  assert.equal(ex.notFullyIdle,true);
  assert.deepEqual(ex.activeSubagents,[{title:'UI Verification',status:'running'}]);
  assert.deepEqual(Array.from(context.__agyNativeAdapter.subagents('main'), s => s.id).sort(), ['sub-1', 'sub-done', 'sub-nested']);
});

test('native fork inherits history via ForkConversation without sending a model prompt', async () => {
  const calls = [];
  const service = { async getCascadeTrajectory() { return { trajectory: { steps: [{metadata:{index:42},step:{case:'plannerResponse'}},{metadata:{index:43},step:{case:'systemMessage'}},{metadata:{index:44},step:{case:'userInput'}}] } }; }, async forkConversation(request) { calls.push(request); return { newCascadeId: 'new-id', newProjectId: 'project-id', forkedAtStepIndex: 183, warnings: [] }; } };
  const element = { '__reactFiber$fixture': { tag: 5, return: { tag: 10, type: {}, memoizedProps: { value: service }, return: null } } };
  const context = vm.createContext({ document: { querySelector: () => element }, HU: metadata => metadata.index });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const result = await context.__agyNativeAdapter.fork('source-id');
  assert.equal(result.conversationId, 'new-id');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ sourceCascadeId: 'source-id', forkAtStepIndex: -1, targetForkWorkspace: 1 }]);
  await context.__agyNativeAdapter.fork('source-id', 42);
  assert.equal(calls[1].forkAtStepIndex, 43);
  assert.equal(await context.__agyNativeAdapter.forkPoint('source-id', 44), -1);
  await assert.rejects(context.__agyNativeAdapter.fork('../source', 4), /Invalid/);
  await assert.rejects(context.__agyNativeAdapter.fork('source', -2), /Invalid/);
  assert.equal(calls.length, 2);
  await context.__agyNativeAdapter.fork('source-id', 42, { exact: true });
  assert.equal(calls[2].forkAtStepIndex, 42);
});

test('fork automatically promotes via Side Question and cleans up temp trajectory when direct fork rejects subagents', async () => {
  const events = [];
  const service = {
    async getCascadeTrajectory() { return { trajectory: { steps: [{ metadata: { index: 10 }, step: { case: 'plannerResponse' } }, { metadata: { index: 11 }, step: { case: 'userInput' } }] } }; },
    async startCascade(req) { events.push({ op: 'startCascade', trajectoryType: req.trajectoryType, parent: req.baseTrajectoryIdentifier?.identifier?.value, cascadeId: req.cascadeId }); },
    async forkConversation(req) {
      events.push({ op: 'forkConversation', sourceCascadeId: req.sourceCascadeId, forkAtStepIndex: req.forkAtStepIndex });
      if (req.sourceCascadeId === 'sub-chat') throw new Error('failed to create forked conversation: forking is not supported for conversations that have invoked subagents');
      return { newCascadeId: 'promoted-id', newProjectId: 'proj-1', forkedAtStepIndex: req.forkAtStepIndex, warnings: [] };
    },
    async deleteCascadeTrajectory(id) { events.push({ op: 'delete', id }); }
  };
  const element = { '__reactFiber$fixture': { tag: 5, return: { tag: 10, type: {}, memoizedProps: { value: service }, return: null } } };
  const context = vm.createContext({ document: { querySelector: () => element }, HU: m => m.index, crypto: { randomUUID: () => 'sq-temp-1' } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);

  const resEnd = await context.__agyNativeAdapter.fork('sub-chat', -1);
  assert.equal(resEnd.conversationId, 'promoted-id');
  assert.equal(resEnd.promotedViaSideQuestion, true);
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [
    { op: 'forkConversation', sourceCascadeId: 'sub-chat', forkAtStepIndex: -1 },
    { op: 'startCascade', trajectoryType: 22, parent: 'sub-chat', cascadeId: 'sq-temp-1' },
    { op: 'forkConversation', sourceCascadeId: 'sq-temp-1', forkAtStepIndex: -1 },
    { op: 'delete', id: 'sq-temp-1' }
  ]);

  events.length = 0;
  const resHist = await context.__agyNativeAdapter.fork('sub-chat', 10, { exact: true });
  assert.equal(resHist.conversationId, 'promoted-id');
  assert.equal(events[2].forkAtStepIndex, 10);
  assert.deepEqual(JSON.parse(JSON.stringify(events[3])), { op: 'delete', id: 'sq-temp-1' });
});

test('unreadCount tracks idle completed background chats and unfocused active chat while excluding subagents and archived chats', () => {
  const summaries = {
    'active-chat': { lastModifiedTime: { seconds: 200 }, annotations: { lastUserViewTime: { seconds: 150 } }, notFullyIdle: false },
    'bg-done': { lastModifiedTime: { seconds: 300 }, annotations: { lastUserViewTime: { seconds: 100 } }, notFullyIdle: false },
    'bg-running': { lastModifiedTime: { seconds: 400 }, annotations: { lastUserViewTime: { seconds: 100 } }, notFullyIdle: true },
    'subagent-1': { lastModifiedTime: { seconds: 400 }, annotations: { lastUserViewTime: { seconds: 100 } }, parentConversationId: 'active-chat', nestingDepth: 1 },
    'archived-1': { lastModifiedTime: { seconds: 400 }, annotations: { lastUserViewTime: { seconds: 100 }, archived: true } },
    'old-unviewed': { lastModifiedTime: { seconds: 400 }, annotations: {} },
    'manual-unread': { lastModifiedTime: { seconds: 50 }, annotations: { markedAsUnread: true } }
  };
  const reduxStore = { getState: () => ({ trajectorySummaries: { summaries }, conversation: { localLastViewedTimes: { 'bg-done': 120 } } }), dispatch() {} };
  const element = { '__reactFiber$fixture': { tag: 10, type: {}, memoizedProps: { value: { store: reduxStore } }, return: null } };
  const context = vm.createContext({ document: { querySelector: () => element } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  assert.equal(context.__agyNativeAdapter.unreadCount('active-chat', true), 2); // bg-done + manual-unread
  assert.equal(context.__agyNativeAdapter.unreadCount('active-chat', false), 3); // + active-chat when unfocused
});

test('composerCascadeId resolves nearest conversationId or effectiveCascadeId for side-question and split-pane composers',()=>{
  const context=vm.createContext({document:{querySelector:()=>null}});
  vm.runInContext(readFileSync(new URL('../lib/native-client.js',import.meta.url),'utf8'),context);
  const adapter=context.__agyNativeAdapter;
  const sideQuestionEl={
    '__reactFiber$sq':{
      memoizedProps:{},
      return:{
        memoizedProps:{conversationId:'sq-123',parentCascadeId:'main-1',isSideQuestion:true},
        return:{memoizedProps:{cascadeId:'main-1'},return:null}
      }
    }
  };
  const effectiveEl={
    '__reactFiber$eff':{
      memoizedProps:{effectiveCascadeId:'sq-456',parentCascadeId:'main-1'},
      return:{memoizedProps:{cascadeId:'main-1'},return:null}
    }
  };
  assert.equal(adapter.composerCascadeId(sideQuestionEl),'sq-123');
  assert.equal(adapter.composerCascadeId(effectiveEl),'sq-456');
});

test('fileTreeEntry extracts file and folder URIs and attachFileToComposer routes media via attachFiles and files/dirs via native mention helpers', async () => {
  const attached = [];
  const fileMentions = [];
  const scopeMentions = [];
  const nodes = [];
  const mention = data => ({ type: 'contextScopeItemMention', data: { data: JSON.stringify(data) } });
  let focused = 0;
  const editor = {
    focus() { focused++; },
    getEditorState: () => ({ toJSON: () => ({ root: { children: nodes } }) })
  };
  const box = {
    lexicalRef: { current: editor },
    async attachFiles(files) { attached.push(...files); },
    getInputCardElement: () => ({ scrollIntoView() {} })
  };
  const inputBoxEl = {
    '__reactFiber$ib': {
      tag: 10,
      memoizedProps: { value: { inputBoxRef: { current: box }, getLexicalEditor: () => editor } },
      return: null
    }
  };
  const treeRowEl = {
    '__reactFiber$row': {
      memoizedProps: {},
      return: {
        memoizedProps: { entry: { uri: 'file:///workspace/assets/logo.png', fileType: 1 } },
        return: null
      }
    }
  };
  const dirRowEl = {
    '__reactFiber$dir': {
      memoizedProps: { entry: { uri: 'file:///workspace/docs', fileType: 2 } },
      return: null
    }
  };
  const context = vm.createContext({
    atob,
    Uint8Array,
    File,
    document: {
      activeElement: null,
      querySelector: sel => sel.includes('agent-input-box') ? inputBoxEl : null
    },
    MUa: (ed, uri) => {
      fileMentions.push({ ed, uri });
      nodes.push(mention({ file: { absoluteUri: uri } }));
    },
    Shd: (kind, uri) => ({ kind, uri }),
    Gy: (ed, item) => {
      scopeMentions.push({ ed, item });
      nodes.push(mention({ [item.kind]: { absoluteUri: item.uri } }));
    }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;

  const childInFileRow = { closest: sel => sel === '[role="treeitem"]' ? treeRowEl : null };
  const childInDirRow = { closest: sel => sel === '[role="treeitem"]' ? dirRowEl : null };
  assert.deepEqual({ ...adapter.fileTreeEntry(childInFileRow) }, { uri: 'file:///workspace/assets/logo.png', isDirectory: false });
  assert.deepEqual({ ...adapter.fileTreeEntry(childInDirRow) }, { uri: 'file:///workspace/docs', isDirectory: true });

  const mediaRes = await adapter.attachFileToComposer({
    mode: 'media',
    name: 'logo.png',
    mimeType: 'image/png',
    base64: Buffer.from('PNGDATA').toString('base64')
  });
  assert.equal(mediaRes.mode, 'media');
  assert.equal(attached.length, 1);
  assert.equal(attached[0].name, 'logo.png');
  assert.equal(attached[0].type, 'image/png');
  assert.equal(attached[0].size, 7);

  const fileRes = await adapter.attachFileToComposer({
    mode: 'mention',
    kind: 'file',
    uri: 'file:///workspace/src/app.js',
    name: 'app.js'
  });
  assert.equal(fileRes.mode, 'mention');
  assert.deepEqual(fileMentions, [{ ed: editor, uri: 'file:///workspace/src/app.js' }]);

  const dirRes = await adapter.attachFileToComposer({
    mode: 'mention',
    kind: 'directory',
    isDirectory: true,
    uri: 'file:///workspace/docs',
    name: 'docs'
  });
  assert.equal(dirRes.kind, 'directory');
  assert.deepEqual(scopeMentions, [{ ed: editor, item: { kind: 'directory', uri: 'file:///workspace/docs' } }]);
  assert.equal(focused, 3);
});

test('conversationDirectory and workspaceUri classify running, unread, projects, and exclude subagents', () => {
  const summaries = {
    'run-new': {
      status: 2,
      notFullyIdle: true,
      summary: 'Training baseline',
      lastModifiedTime: { seconds: 500 },
      trajectoryMetadata: {
        projectId: 'proj-a',
        workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/dev/FlowIE' }]
      }
    },
    'run-old': {
      status: 2,
      summary: 'Fix auth scan',
      lastModifiedTime: { seconds: 300 },
      trajectoryMetadata: {
        projectId: 'proj-b',
        workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/dev/somebug' }]
      }
    },
    'unread-1': {
      status: 1,
      summary: 'Completed check',
      lastModifiedTime: { seconds: 400 },
      annotations: { lastUserViewTime: { seconds: 200 } },
      trajectoryMetadata: {
        projectId: 'proj-a',
        workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/dev/FlowIE' }]
      }
    },
    'sub-child': {
      status: 2,
      parentConversationId: 'run-new',
      lastModifiedTime: { seconds: 600 }
    }
  };
  const reduxStore = { getState: () => ({ trajectorySummaries: { summaries }, conversation: { localLastViewedTimes: {} } }), dispatch() {} };
  const element = { '__reactFiber$f': { tag: 10, type: {}, memoizedProps: { value: { store: reduxStore } }, return: null } };
  const context = vm.createContext({ document: { querySelector: () => element } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  assert.equal(adapter.workspaceUri('run-new'), 'file:///Users/dev/FlowIE');
  const dir = JSON.parse(JSON.stringify(adapter.conversationDirectory('other', true)));
  assert.deepEqual(dir.running.map(r => r.id), ['run-new', 'run-old']);
  assert.equal(dir.running[0].projectName, 'FlowIE');
  assert.deepEqual(dir.unread.map(u => u.id), ['unread-1']);
  assert.deepEqual(dir.subagentIds, ['sub-child']);
  assert.equal(dir.projects.length, 2);
});

test('recent workspaces deduplicate Windows drive letter case and retain the latest raw URI', () => {
  const summaries = Object.fromEntries([
    ['older', 'file:///C:/repo', 10],
    ['latest', 'file:///c:/repo', 20],
    ['other', 'file:///C:/other', 15]
  ].map(([id, uri, seconds]) => [id, { workspaceFolderAbsoluteUri: uri, lastModifiedTime: { seconds } }]));
  const store = { getState: () => ({ trajectorySummaries: { summaries } }), dispatch() {} };
  const node = { '__reactFiber$fixture': { tag: 10, memoizedProps: { value: { store } } } };
  const context = vm.createContext({ document: { querySelector: () => node } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  assert.deepEqual(Array.from(adapter.recentWorkspaces(), workspace => workspace.uri), ['file:///c:/repo', 'file:///C:/other']);
  assert.equal(adapter.workspaceUri('older'), 'file:///C:/repo');
});

test('composer text helpers read/write plain Lexical state and distinguish nested side composers', () => {
  let mainState = null;
  const mainRoot = { textContent: 'hello draft' };
  const mainEditor = { _rootElement: mainRoot, setEditorState: st => { mainState = st; mainRoot.textContent = st.text; }, focus() {} };
  const mainBox = { lexicalRef: { current: mainEditor } };
  const mainCard = {
    contains: el => el === mainCard,
    closest: sel => sel === '.surface-composer-card' ? mainCard : null,
    querySelector: () => mainRoot,
    '__reactFiber$main': {
      tag: 0,
      memoizedProps: { conversationId: 'conv-live' },
      return: {
        tag: 10, type: {}, memoizedProps: { value: { isNested: true, isSubagent: false } },
        return: {
          tag: 10, type: {}, memoizedProps: { value: { isNested: false, inputBoxRef: { current: mainBox }, getLexicalEditor: () => mainEditor } },
          return: null
        }
      }
    }
  };
  const sideCard = {
    contains: el => el === sideCard,
    closest: () => null,
    querySelector: () => null,
    '__reactFiber$side': {
      tag: 0,
      memoizedProps: {},
      return: {
        tag: 10, type: {}, memoizedProps: { value: { draftSideQuestionParentId: 'conv-live', isNested: true } },
        return: null
      }
    }
  };
  const context = vm.createContext({
    document: { querySelector: () => mainCard, querySelectorAll: () => [mainCard, sideCard] },
    IJ: (_, rawJson) => {
      const parsed = JSON.parse(rawJson);
      return { text: parsed?.root?.children?.[0]?.children?.[0]?.text || '' };
    }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;

  assert.equal(adapter.getComposerText(mainCard), 'hello draft');
  assert.equal(adapter.isNestedComposer(mainCard), false);
  assert.equal(adapter.isNestedComposer(sideCard), true);
  assert.equal(adapter.setComposerText(mainCard, '/btw check logs'), true);
  assert.equal(mainState.text, '/btw check logs');
  assert.equal(adapter.openSideChat, undefined);
  assert.equal(adapter.setSideChatCommand, undefined);
});

test('installPage defers routeTree rebuild during initial router transition and reloads idle empty matches', () => {
  const parent = {
    children: [],
    addChildren(next) { this.children = next; return this; }
  };
  let loadCalls = 0;
  let updateCalls = 0;
  const mockRouter = {
    options: { routeTree: { id: '__root__' } },
    routeTree: { id: '__root__' },
    routesById: { '/manager-layout/manager-landing-layout': parent },
    state: { isLoading: true, status: 'pending', matches: [], pendingMatches: [{ id: '__root__/' }] },
    navigate() {},
    buildRouteTree() { return {}; },
    update() { updateCalls++; },
    load() { loadCalls++; }
  };
  const rootChild = { '__reactFiber$r': { tag: 10, type: {}, memoizedProps: { value: mockRouter }, return: null } };
  const injectedOverlay = { id: '', hasAttribute: name => name === 'data-agy-powertools-root' };
  const locationObj = { pathname: '/' };
  const context = vm.createContext({
    B: { createElement: () => ({}) },
    VD: opts => ({ options: opts }),
    location: locationObj,
    document: {
      querySelector: sel => sel === '#root' ? { firstElementChild: rootChild } : null,
      body: { children: [injectedOverlay, { id: 'root', firstElementChild: rootChild }], firstElementChild: injectedOverlay }
    }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  const DummyPage = () => null;

  // 1. Mid-load on '/': must defer without mutating routeTree
  assert.equal(adapter.installPage(DummyPage), false);
  assert.equal(updateCalls, 0);
  assert.equal(parent.children.length, 0);

  // 2. Idle with empty matches (stuck white screen state): installs route AND triggers r.load() recovery
  mockRouter.state = { isLoading: false, status: 'idle', matches: [], pendingMatches: [] };
  assert.equal(adapter.installPage(DummyPage), true);
  assert.equal(updateCalls, 1);
  assert.equal(parent.children.length, 1);
  assert.equal(loadCalls, 1);
});

test('canToggleAuxPane, toggleAuxPane, and project-scoped draft workspaceUri work on new conversation routes', () => {
  const executed = [];
  const commandsService = {
    hasHandler: id => id === 'toggleAuxPane',
    executeCommand: id => executed.push(id)
  };
  const storeObj = {
    getState: () => ({
      trajectorySummaries: {
        summaries: {
          'c-old': {
            lastModifiedTime: { seconds: 100 },
            trajectoryMetadata: {
              projectId: 'proj-1',
              workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/test/proj-1-old' }]
            }
          },
          'c-latest': {
            lastModifiedTime: { seconds: 250 },
            trajectoryMetadata: {
              projectId: 'proj-1',
              workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/test/proj-1-latest' }]
            }
          }
        }
      }
    }),
    dispatch() {}
  };
  const rootEl = {
    '__reactFiber$aux': {
      tag: 10,
      memoizedProps: { value: { store: storeObj, core: { commandsService } } },
      return: null
    }
  };
  const context = vm.createContext({
    URLSearchParams,
    location: { pathname: '/', search: '?project=proj-1' },
    document: { querySelector: sel => sel === '#root' ? { firstElementChild: rootEl } : null }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;

  assert.equal(adapter.canToggleAuxPane(), true);
  assert.equal(adapter.toggleAuxPane(), true);
  assert.deepEqual(executed, ['toggleAuxPane']);
  assert.equal(adapter.workspaceUri(''), 'file:///Users/test/proj-1-latest');
});

test('loginUrl only surfaces an https sign-in link and cancelAccountLogin calls the native cancel', async () => {
  let snap = { active: true, authUrl: ' https://accounts.google.com/o/oauth2/auth?x=1 ', mode: 'redirect' }; let cancels = 0;
  const auth = { getLoginSessionSnapshot: () => snap, onDidChangeLoginSession: cb => { auth.cb = cb; return { dispose() { auth.cb = null; } }; }, async cancelLogin() { cancels++; } };
  const root = { '__reactFiber$x': { tag: 10, type: {}, memoizedProps: { value: { core: { authService: auth } } }, return: null } };
  const context = vm.createContext({ document: { querySelector: sel => sel === '#root' ? { firstElementChild: root } : null }, I: { CascadeConfigSchema: {} }, tc: (_, v) => v, Wb: (_, v) => v });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const a = context.__agyNativeAdapter;
  assert.equal(a.loginUrl(), 'https://accounts.google.com/o/oauth2/auth?x=1');
  snap = { authUrl: 'javascript:alert(1)' };
  assert.equal(a.loginUrl(), '');
  const seen = []; const off = a.onLoginUrlChange(u => seen.push(u));
  auth.cb({ authUrl: 'http://insecure.example' }); auth.cb({ authUrl: 'https://ok.example/a' });
  assert.deepEqual(seen, ['', 'https://ok.example/a']);
  off(); assert.equal(auth.cb, null);
  assert.equal(await a.cancelAccountLogin(), true);
  assert.equal(cancels, 1);
});

test('attachConversationToComposer resolves commonSchemas and preserves existing @file mention pills on link fallback', async () => {
  const makeComposerContext = ({ withConversationField }) => {
    let docState = {
      root: {
        type: 'root',
        version: 1,
        children: [{
          type: 'paragraph',
          version: 1,
          children: [
            { type: 'contextScopeItemMention', data: { uri: 'file:///workspace/README.md' }, version: 1 },
            { type: 'text', text: ' Existing draft', version: 1 }
          ]
        }]
      }
    };
    const plainFromDoc = doc => (doc?.root?.children || [])
      .flatMap(p => p?.children || [])
      .filter(n => n?.type === 'text')
      .map(n => n.text)
      .join('');
    const editor = {
      _rootElement: { textContent: plainFromDoc(docState), focus() {}, contains: () => true, dispatchEvent() {} },
      focus() {},
      getEditorState: () => ({ toJSON: () => JSON.parse(JSON.stringify(docState)) }),
      setEditorState(next) {
        if (next?.root) {
          docState = next;
          editor._rootElement.textContent = plainFromDoc(docState);
        }
      }
    };
    const box = { lexicalRef: { current: editor }, getInputCardElement: () => ({ scrollIntoView() {} }) };
    const ctxValue = {
      inputBoxRef: { current: box },
      getLexicalEditor: () => editor,
      store: {
        dispatch() {},
        getState: () => ({
          trajectorySummaries: {
            summaries: {
              'conv-1': {
                annotations: { title: 'Debug Voice Button' },
                trajectoryMetadata: { workspaceFolderAbsoluteUri: 'file:///workspace/demo' }
              },
              'conv-2': { annotations: { title: 'My [Special] Chat' } }
            }
          },
          conversation: {},
          projects: {}
        })
      }
    };
    const inputBoxEl = { '__reactFiber$x': { tag: 10, type: {}, memoizedProps: { value: ctxValue }, return: null }, querySelector: () => null, getAttribute: () => null };
    const cardEl = { querySelector: sel => (sel.includes('agent-input-box') ? inputBoxEl : null) };
    const fields = withConversationField
      ? [
          { name: 'file', localName: 'file', fieldKind: 'message', message: { $typeName: 'FileRef', fields: [] } },
          {
            name: 'conversation',
            localName: 'conversation',
            fieldKind: 'message',
            message: {
              $typeName: 'ConversationRef',
              fields: [
                { name: 'cascade_id', localName: 'cascadeId', fieldKind: 'scalar' },
                { name: 'title', localName: 'title', fieldKind: 'scalar' },
                { name: 'workspace_uri', localName: 'workspaceUri', fieldKind: 'scalar' }
              ]
            }
          }
        ]
      : [{ name: 'file', localName: 'file', fieldKind: 'message', message: { $typeName: 'FileRef', fields: [] } }];
    const ctxSchema = { $typeName: 'ContextScopeItem', oneofs: [{ name: 'scopeItem', localName: 'scopeItem', fields }], fields };
    const gyCalls = [];
    const context = vm.createContext({
      document: { querySelector: sel => (sel.includes('agent-input-box') || sel.includes('Message input') ? inputBoxEl : null) },
      __agyNativeBindings: { commonSchemas: { ContextScopeItemSchema: ctxSchema }, names: { resolve: 'sjc', segment: 'Yyc', menu: 'lHc' } },
      I: { CascadeConfigSchema: {} },
      Wb: (schema, data) => ({ $typeName: schema.$typeName, ...data }),
      IJ: (_, json) => JSON.parse(json),
      Gy: (_, item) => {
        gyCalls.push(item);
        docState.root.children[0].children.push({ type: 'contextScopeItemMention', item, version: 1 });
      },
      tc: (_, v) => v
    });
    vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
    return { adapter: context.__agyNativeAdapter, cardEl, gyCalls, getDoc: () => docState, getText: () => plainFromDoc(docState) };
  };

  const nativeEnv = makeComposerContext({ withConversationField: true });
  const mentionRes = await nativeEnv.adapter.attachConversationToComposer({ id: 'conv-1' }, nativeEnv.cardEl);
  assert.deepEqual(JSON.parse(JSON.stringify(mentionRes)), { ok: true, mode: 'mention', kind: 'conversation', id: 'conv-1', title: 'Debug Voice Button' });
  assert.equal(nativeEnv.gyCalls.length, 1);
  assert.equal(nativeEnv.gyCalls[0].scopeItem.case, 'conversation');
  assert.equal(nativeEnv.gyCalls[0].scopeItem.value.cascadeId, 'conv-1');
  assert.equal(nativeEnv.gyCalls[0].scopeItem.value.title, 'Debug Voice Button');
  assert.equal(nativeEnv.gyCalls[0].scopeItem.value.workspaceUri, 'file:///workspace/demo');
  nativeEnv.adapter.dispose();

  const fallbackEnv = makeComposerContext({ withConversationField: false });
  const linkRes = await fallbackEnv.adapter.attachConversationToComposer({ id: 'conv-2' }, fallbackEnv.cardEl);
  assert.deepEqual(JSON.parse(JSON.stringify(linkRes)), { ok: true, mode: 'link', kind: 'conversation', id: 'conv-2', title: 'My [Special] Chat' });
  assert.equal(fallbackEnv.gyCalls.length, 0);
  assert.equal(fallbackEnv.getText(), ' Existing draft [My Special Chat](conversation://conv-2) ');
  const children = fallbackEnv.getDoc().root.children[0].children;
  assert.equal(children[0].type, 'contextScopeItemMention', 'Existing @file mention pill must not be wiped on link fallback');
  assert.equal(children[0].data.uri, 'file:///workspace/README.md');
  fallbackEnv.adapter.dispose();
});

test('retrieveUserQuotaSummary keeps legacy service signature and falls back to core.cloudCodeService in Antigravity 2.39+', async () => {
  const sampleReply = {
    response: {
      groups: [{
        displayName: 'Gemini Models',
        buckets: [{ bucketId: 'gemini-5h', window: '5h', remaining: { case: 'remainingFraction', value: 0.85 }, resetTime: null }]
      }]
    }
  };
  const makeAdapter = providersList => {
    const chain = providersList.reduceRight(
      (parent, value) => ({ tag: 10, type: {}, memoizedProps: { value }, return: parent }),
      null
    );
    const root = { '__reactFiber$x': chain };
    const context = vm.createContext({
      document: { querySelector: sel => sel === '#root' ? { firstElementChild: root } : null },
      I: { CascadeConfigSchema: {} },
      tc: (_, v) => v,
      Wb: (_, v) => v
    });
    vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
    return context.__agyNativeAdapter;
  };

  // Legacy Antigravity (2.35-2.38): conversation service owns retrieveUserQuotaSummary({ forceRefresh })
  const legacyCalls = [];
  const legacyCloudCalls = [];
  const legacyService = {
    forkConversation() {},
    async retrieveUserQuotaSummary(req) {
      assert.equal(this, legacyService);
      legacyCalls.push(req);
      return sampleReply;
    }
  };
  const legacyCloud = {
    async retrieveUserQuotaSummary(forceRefresh) {
      legacyCloudCalls.push(forceRefresh);
      return sampleReply;
    }
  };
  const legacyAdapter = makeAdapter([legacyService, { core: { cloudCodeService: legacyCloud } }]);
  assert.equal(legacyAdapter.cloudCodeService(), legacyCloud);
  assert.equal(await legacyAdapter.retrieveUserQuotaSummary(), sampleReply);
  assert.equal(await legacyAdapter.retrieveUserQuotaSummary(true), sampleReply);
  assert.deepEqual(JSON.parse(JSON.stringify(legacyCalls)), [{}, { forceRefresh: true }]);
  assert.equal(legacyCloudCalls.length, 0);
  legacyAdapter.dispose();

  // Antigravity 2.39.0+: service() lacks retrieveUserQuotaSummary -> fallback to core.cloudCodeService(boolean)
  const modernCloudCalls = [];
  const modernCloud = {
    async retrieveUserQuotaSummary(forceRefresh) {
      assert.equal(this, modernCloud);
      modernCloudCalls.push(forceRefresh);
      return sampleReply;
    }
  };
  const modernAdapter = makeAdapter([{ forkConversation() {} }, { core: { cloudCodeService: modernCloud } }]);
  assert.equal(modernAdapter.cloudCodeService(), modernCloud);
  assert.equal(await modernAdapter.retrieveUserQuotaSummary(), sampleReply);
  assert.equal(await modernAdapter.retrieveUserQuotaSummary(false), sampleReply);
  assert.equal(await modernAdapter.retrieveUserQuotaSummary(true), sampleReply);
  assert.deepEqual(modernCloudCalls, [false, false, true]);
  modernAdapter.dispose();

  // Conversation service missing/unmounted: still falls back cleanly to core.cloudCodeService
  const cloudOnlyCalls = [];
  const cloudOnly = {
    async retrieveUserQuotaSummary(forceRefresh) {
      cloudOnlyCalls.push(forceRefresh);
      return sampleReply;
    }
  };
  const cloudOnlyAdapter = makeAdapter([{ core: { cloudCodeService: cloudOnly } }]);
  assert.equal(await cloudOnlyAdapter.retrieveUserQuotaSummary(true), sampleReply);
  assert.deepEqual(cloudOnlyCalls, [true]);
  cloudOnlyAdapter.dispose();

  // Neither service provides retrieveUserQuotaSummary
  const emptyAdapter = makeAdapter([{ forkConversation() {} }]);
  assert.equal(emptyAdapter.cloudCodeService(), null);
  assert.throws(() => emptyAdapter.retrieveUserQuotaSummary(false), /quota service is unavailable/i);
  emptyAdapter.dispose();
});

test('Antigravity 2.39 compatibility: cloudCodeService quota boolean signature and buildHash hot-swap', async () => {
  const cloudCalls = [];
  const sentMessages = [];
  const reduxState = {
    trajectorySummaries: {
      summaries: {
        'main-1': { lastModifiedTime: { seconds: 10 }, annotations: { lastUserViewTime: { seconds: 10 } } },
        'sq-open': { trajectoryType: 22, lastModifiedTime: { seconds: 20 }, annotations: { lastUserViewTime: { seconds: 5 } } }
      }
    },
    sidePanel: {
      conversationPanes: { 'main-1': { isPaneOpen: true } }
    },
    sidePanelV2: {
      conversationPanes: {
        'main-1': {
          activeTabId: 'side_question__sq-open',
          tabs: [{
            id: 'side_question__sq-open',
            content: { type: 'sideQuestionView', sideQuestionView: { cascadeId: 'sq-open', parentCascadeId: 'main-1' } }
          }]
        }
      }
    }
  };
  const convService = {
    forkConversation: async () => ({ newCascadeId: 'fork-1' }),
    getCascadeTrajectory: async () => ({
      trajectory: {
        steps: [
          { step: { case: 'userInput', value: {} } },
          { step: { case: 'plannerResponse', value: {} } }
        ]
      }
    }),
    getSlashCommands: async () => [{ info: { name: 'compact', type: 1, icon: 'collapse_all' } }],
    sendUserCascadeMessage: async req => { sentMessages.push(req); }
  };
  const cloudCodeService = {
    retrieveUserQuotaSummary: async force => {
      cloudCalls.push(force);
      return { response: { groups: [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'gemini-weekly', window: 'weekly', remaining: { case: 'remainingFraction', value: 0.75 } }] }] } };
    }
  };
  const storeObj = { getState: () => reduxState, dispatch() {}, subscribe: () => () => {} };
  const root = {
    '__reactFiber$x': {
      tag: 10,
      type: {},
      memoizedProps: { value: { store: storeObj, core: { cloudCodeService } } },
      return: { tag: 10, type: {}, memoizedProps: { value: convService }, return: null }
    }
  };
  const clientSrc = readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8');
  const itemSchema = { fields: [] };
  const csiSchema = { fields: [{ name: 'scopeItem', oneof: 'scope_item' }, { name: 'slashCommand', message: { fields: [{ name: 'info', message: { fields: [] } }] } }] };
  const context = vm.createContext({
    __agyNativeBuildHash: 'hash-old',
    document: { querySelector: sel => sel === '#root' ? { firstElementChild: root } : null, querySelectorAll: () => [] },
    I: { CascadeConfigSchema: {}, TextOrScopeItemSchema: {}, ContextScopeItemSchema: {}, SlashCommandScopeItemSchema: {}, SlashCommandInfoSchema: {} },
    tc: (_, v) => v,
    Wb: (_, v) => v
  });
  vm.runInContext(clientSrc, context);
  const firstAdapter = context.__agyNativeAdapter;
  assert.equal(firstAdapter.buildHash, 'hash-old');

  // Changing __agyNativeBuildHash hot-swaps native-client in place even when version is identical
  context.__agyNativeBuildHash = 'hash-new';
  vm.runInContext(clientSrc, context);
  const adapter = context.__agyNativeAdapter;
  assert.notEqual(adapter, firstAdapter);
  assert.equal(firstAdapter.active, false);
  assert.equal(adapter.buildHash, 'hash-new');

  // 1. Quota uses core.cloudCodeService with strict boolean arguments
  const q1 = await adapter.retrieveUserQuotaSummary();
  const q2 = await adapter.retrieveUserQuotaSummary({ forceRefresh: true });
  assert.deepEqual(cloudCalls, [false, true]);
  assert.equal(q1.response.groups[0].displayName, 'Gemini Models');
  assert.equal(q2.response.groups[0].buckets[0].remaining.value, 0.75);

  adapter.dispose();
});

test('syncMcpServers optionally invokes refreshMcpServers and normalizes numeric and string server states', async () => {
  const refreshArgs = [];
  const svc = {
    forkConversation() {},
    async refreshMcpServers(arg) { refreshArgs.push(JSON.parse(JSON.stringify(arg))); },
    async getMcpServerStates() {
      return {
        states: [
          { spec: { serverName: 'fetch', disabled: false }, status: 2, tools: [{}, {}], error: '' },
          { spec: { serverName: 'agy-fast_fast', disabled: true }, status: 0, tools: [], error: '' },
          { spec: { serverName: 'broken', disabled: false }, status: 'MCP_SERVER_STATUS_ERROR', tools: [], error: ' spawn ENOENT ' }
        ]
      };
    }
  };
  const rootEl = { '__reactFiber$1': { tag: 10, memoizedProps: { value: svc }, return: null } };
  const context = vm.createContext({
    document: { querySelector: () => rootEl },
    I: { CascadeConfigSchema: {} },
    tc: (_, v) => v,
    Wb: (_, v) => v
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;

  const readOnly = JSON.parse(JSON.stringify(await adapter.syncMcpServers(false)));
  assert.equal(refreshArgs.length, 0);
  assert.deepEqual(readOnly, [
    { serverName: 'fetch', disabled: false, ready: true, failed: false, error: '', toolCount: 2 },
    { serverName: 'agy-fast_fast', disabled: true, ready: false, failed: false, error: '', toolCount: 0 },
    { serverName: 'broken', disabled: false, ready: false, failed: true, error: 'spawn ENOENT', toolCount: 0 }
  ]);

  const reloaded = await adapter.syncMcpServers(true);
  assert.equal(reloaded.length, 3);
  // Naming a server restarts only that one, the way the client's own MCP page does; no name keeps the full refresh.
  await adapter.syncMcpServers(true, 'gemini-api_gemini-api-docs');
  assert.deepEqual(refreshArgs, [{}, { serverName: 'gemini-api_gemini-api-docs', shallow: false }]);
  adapter.dispose();
});

test('without a plugin the adapter exposes primitives only', () => {
  const context = vm.createContext({ document: { querySelector: () => null } });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  for (const name of ['beginEdit','setSidebarProjectLimit','setCacheKeepAlive','setImageCompact','btwTreeSnapshot','reorderQueuedMessages','sendKeepAlivePing','applySingleProjectMove','unarchiveConversations']) {
    assert.equal(adapter[name], undefined, `${name} must be absent without its plugin`);
  }
  assert.equal(adapter.stageUpdates, false);
  assert.equal(adapter.pendingEdit, null);
  assert.equal(adapter.keepAliveInFlight, '');
  assert.equal(typeof adapter.executionState, 'function');
  adapter.dispose();
});

test('adapter.extend installs plugin methods and the request pipeline runs ordered handlers, skipping failures', async () => {
  const sent = [];
  const service = { forkConversation() {}, async sendUserCascadeMessage(payload) { sent.push(payload); return payload; } };
  const element = { '__reactFiber$fixture': { tag: 10, type: {}, memoizedProps: { value: service }, return: null } };
  const installed = [];
  const bus = { track(id, fn) { installed.push({ id, fn }); return () => {}; } };
  const context = vm.createContext({ document: { querySelector: () => element }, __agyModuleBus: bus });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  const uninstall = adapter.extend('fixture-plugin', { probe() { return 42; } });
  assert.equal(adapter.probe(), 42);
  assert.equal(installed[0].id, 'fixture-plugin');
  const offA = adapter.kit.onRequest(ctx => { ctx.payload = { ...ctx.payload, order: [...(ctx.payload.order || []), 'a'] }; }, { order: 20, id: 'a' });
  const offBoom = adapter.kit.onRequest(() => { throw new Error('boom'); }, { order: 30, id: 'boom' });
  const offB = adapter.kit.onRequest(ctx => { ctx.payload = { ...ctx.payload, order: [...(ctx.payload.order || []), 'b'] }; }, { order: 40, id: 'b' });
  await service.sendUserCascadeMessage({ cascadeId: 'c1', items: [] });
  assert.deepEqual(Array.from(sent.at(-1).order), ['a', 'b']);
  offA(); offBoom(); offB();
  await service.sendUserCascadeMessage({ cascadeId: 'c1', items: [] });
  assert.equal(sent.at(-1).order, undefined);
  uninstall();
  assert.equal(adapter.probe, undefined);
  installed[0].fn();
  adapter.dispose();
  assert.equal(adapter.active, false);
});

test('conversations.create binds projectEnvConfig cleanly without sweeping globalThis, and kit locks/internal requests are concurrency-safe', async () => {
  const startCalls = [];
  const annCalls = [];
  let nextError = null;
  let globalTrapTouched = false;
  const svc = {
    forkConversation: async () => ({}),
    startCascade: async req => {
      startCalls.push(req);
      if (nextError) {
        const err = nextError;
        nextError = null;
        throw err;
      }
      return { cascadeId: req.cascadeId, projectEnvInfo: { workspaceUris: ['file:///tmp/alpha'] } };
    },
    updateConversationAnnotations: async req => {
      annCalls.push(req);
      return {};
    }
  };
  const fakeStore = {
    getState: () => ({
      sidebarProjects: {
        projects: [{ id: 'proj-alpha', name: 'alpha', folderUris: ['file:///tmp/alpha'] }]
      }
    }),
    dispatch: () => {}
  };
  const rootEl = {
    '__reactFiber$1': {
      tag: 10,
      memoizedProps: { value: svc },
      return: { tag: 10, memoizedProps: { value: { store: fakeStore } }, return: null }
    }
  };
  const pecSchema = { typeName: 'exa.language_server_pb.ProjectEnvironmentConfig', fields: [] };
  const context = vm.createContext({
    document: { querySelector: () => rootEl, querySelectorAll: () => [] },
    __agyNativeBindings: { I: { CascadeConfigSchema: {}, ProjectEnvironmentConfigSchema: pecSchema } },
    I: { CascadeConfigSchema: {}, ProjectEnvironmentConfigSchema: pecSchema },
    tc: (_, v) => v,
    Wb: (schema, v) => ({ ...v, __schema: schema?.typeName || '' })
  });
  Object.defineProperty(context, '__unrelatedTrap', {
    enumerable: false,
    configurable: true,
    get() { globalTrapTouched = true; return {}; }
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;

  // 1. folderUri reverse-maps to project UUID and sends projectEnvConfig without scanning globalThis
  const created = await adapter.conversations.create({ folderUri: 'file:///tmp/alpha', title: 'Hello' });
  assert.equal(created.ok, true);
  assert.equal(created.projectId, 'proj-alpha');
  assert.equal(startCalls[0].projectEnvConfig?.projectId, 'proj-alpha');
  assert.equal(startCalls[0].projectEnvConfig?.__schema, 'exa.language_server_pb.ProjectEnvironmentConfig');
  assert.equal(annCalls.length, 1);
  assert.equal(globalTrapTouched, false, 'resolveProjectEnvConfigSchema must not sweep globalThis');

  // 2. Sentinel projectIds strip cleanly
  const loose = await adapter.conversations.create({ projectId: 'outside-of-project' });
  assert.equal(loose.projectId, '');
  assert.equal(startCalls[1].projectEnvConfig, undefined);

  // 3. Legacy server error falls back to workspaceUris with a fresh cascadeId
  nextError = new Error('legacy server rejects projectEnvConfig');
  const fallback = await adapter.conversations.create({ projectId: 'proj-alpha' });
  assert.equal(fallback.ok, true);
  const failedCall = startCalls[startCalls.length - 2];
  const retryCall = startCalls[startCalls.length - 1];
  assert.notEqual(retryCall.cascadeId, failedCall.cascadeId, 'fallback retry must use a fresh cascadeId');
  assert.deepEqual(JSON.parse(JSON.stringify(retryCall.workspaceUris)), ['file:///tmp/alpha']);

  // 4. Auth/network errors must NOT blindly retry startCascade
  const countBeforeAuthErr = startCalls.length;
  nextError = new Error('401 unauthorized');
  await assert.rejects(() => adapter.conversations.create({ projectId: 'proj-alpha' }), /401 unauthorized/);
  assert.equal(startCalls.length, countBeforeAuthErr + 1);

  // 5. Concurrent withInternalRequest calls for distinct cascadeIds never clobber each other
  let releaseA;
  const gateA = new Promise(r => { releaseA = r; });
  const pA = adapter.kit.withInternalRequest('cid-a', async () => {
    assert.equal(adapter.kit.isInternalRequest('cid-a'), true);
    await gateA;
    assert.equal(adapter.kit.isInternalRequest('cid-a'), true, 'cid-a stays active after cid-b finishes');
    return 'A';
  });
  const resB = await adapter.kit.withInternalRequest('cid-b', async () => {
    assert.equal(adapter.kit.isInternalRequest('cid-a'), true);
    assert.equal(adapter.kit.isInternalRequest('cid-b'), true);
    return 'B';
  });
  assert.equal(resB, 'B');
  assert.equal(adapter.kit.isInternalRequest('cid-b'), false);
  assert.equal(adapter.kit.isInternalRequest('cid-a'), true);
  releaseA();
  assert.equal(await pA, 'A');
  assert.equal(adapter.kit.isInternalRequest('cid-a'), false);
  await assert.rejects(() => adapter.kit.withInternalRequest('cid-err', async () => { throw new Error('boom'); }), /boom/);
  assert.equal(adapter.kit.isInternalRequest('cid-err'), false);

  // 6. acquireConversationLock is atomic, one-shot, and exposes no mutable Set
  assert.equal(adapter.pluginPrimitives, undefined, 'no raw pluginPrimitives bag on adapter');
  const unlock = adapter.kit.acquireConversationLock('cid-lock');
  assert.equal(typeof unlock, 'function');
  assert.equal(adapter.kit.acquireConversationLock('cid-lock'), null, 'second concurrent acquire fails cleanly');
  assert.equal(adapter.kit.isConversationBusy('cid-lock'), true);
  unlock();
  unlock(); // idempotent
  assert.equal(adapter.kit.isConversationBusy('cid-lock'), false);
  const unlock2 = adapter.kit.acquireConversationLock('cid-lock');
  assert.equal(typeof unlock2, 'function');
  unlock2();

  adapter.dispose();
});

test('retrieveUserQuotaSummary prefers newest Redux snapshot and auxiliary/internal dispatches stay isolated from session anchors', async () => {
  const olderGroups = [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'g-5h', remainingFraction: 0.4 }] }];
  const newerGroups = [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'g-5h', remainingFraction: 0.9 }] }];
  const sent = [];
  const fakeStore = {
    getState: () => ({
      modelQuotaApi: {
        queries: {
          oldQ: { fulfilledTimeStamp: 1000, data: { groups: olderGroups } },
          newQ: { fulfilledTimeStamp: 5000, data: { groups: newerGroups } }
        }
      }
    }),
    dispatch() {}
  };
  const fakeService = {
    forkConversation() {},
    async sendUserCascadeMessage(payload) { sent.push(payload); return { ok: true }; }
  };
  const chain = [fakeService, { store: fakeStore }].reduceRight(
    (parent, value) => ({ tag: 10, type: {}, memoizedProps: { value }, return: parent }),
    null
  );
  const root = { '__reactFiber$x': chain };
  const resolvedInternalFlags = [];
  const sentContexts = [];
  const context = vm.createContext({
    document: { querySelector: sel => sel === '#root' ? { firstElementChild: root } : null },
    location: { pathname: '/c/cid-main' },
    I: { CascadeConfigSchema: {} },
    tc: (_, v) => v,
    Wb: (_, v) => v,
    sjc: () => ({ base: true })
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const adapter = context.__agyNativeAdapter;
  adapter.setEnabled(true);

  const fallbackQuota = await adapter.retrieveUserQuotaSummary(false);
  assert.deepEqual(JSON.parse(JSON.stringify(fallbackQuota.response.groups)), newerGroups);
  assert.equal(fallbackQuota.fetchedAtMs, 5000);

  adapter.kit.onRequest(ctx => {
    if (ctx.type === 'resolve') resolvedInternalFlags.push(ctx.internal);
    if (ctx.type === 'send') sentContexts.push({ internal: ctx.internal, auxiliary: ctx.auxiliary, cid: ctx.cascadeId });
  });

  // Main turn populates template anchor
  await fakeService.sendUserCascadeMessage({ cascadeId: 'cid-main', metadata: { tag: 'main-anchor' }, items: [] });
  assert.equal(adapter.kit.lastRequestTemplate('cid-main')?.metadata?.tag, 'main-anchor');

  // Side/title auxiliary dispatch must be flagged internal+auxiliary and must NOT overwrite the main template anchor
  await fakeService.sendUserCascadeMessage({ cascadeId: 'cid-main', agent: 'title', metadata: { tag: 'title-side' }, items: [] });
  assert.equal(adapter.kit.lastRequestTemplate('cid-main')?.metadata?.tag, 'main-anchor');
  assert.equal(sentContexts.at(-1).internal, true);
  assert.equal(sentContexts.at(-1).auxiliary, true);

  // resolveWrapped propagates internal=true while beginInternalRequest is active
  context.sjc();
  await adapter.kit.withInternalRequest('cid-main', async () => { context.sjc(); });
  assert.deepEqual(resolvedInternalFlags, [false, true]);

  adapter.dispose();
});
