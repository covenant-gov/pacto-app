export type Locale = 'en' | 'es';

export type LandingPageId = 'home';

export interface MockHero {
  aria: string;
  windowTitle: string;
  encryptedPill: string;
  railMt: string;
  railLa: string;
  railCo: string;
  squadName: string;
  channelsLabel: string;
  chanAnnouncements: string;
  chanGeneral: string;
  chanOps: string;
  chanTreasury: string;
  govLabel: string;
  proposals: string;
  proposalsCount: string;
  treasury: string;
  roles: string;
  msg1Initial: string;
  msg1Name: string;
  msg1Meta: string;
  msg1Body: string;
  msg2Initial: string;
  msg2Name: string;
  msg2Meta: string;
  msg2Body: string;
  attachKind: string;
  attachName: string;
  attachEncrypted: string;
  msg3Initial: string;
  msg3Name: string;
  msg3Meta: string;
  msg3Body: string;
  composer: string;
  keysOnDevice: string;
}

export interface MockOrganize {
  aria: string;
  windowTitle: string;
  pill: string;
  squadsLabel: string;
  squadMetro: string;
  squadLegal: string;
  squadCoalition: string;
  channelsLabel: string;
  chanAnnouncements: string;
  chanOrganizing: string;
  chanTreasury: string;
  rolesLabel: string;
  stewardName: string;
  stewardSub: string;
  treasurerName: string;
  treasurerSub: string;
  memberName: string;
  memberSub: string;
  voted: string;
  active: string;
}

export interface MockCommunicate {
  aria: string;
  windowTitle: string;
  pill: string;
  msg1Initial: string;
  msg1Name: string;
  msg1Meta: string;
  msg1Body: string;
  msg2Initial: string;
  msg2Name: string;
  msg2Meta: string;
  msg2Body: string;
  relays: string;
  rotatedKeys: string;
}

export interface MockFiles {
  aria: string;
  windowTitle: string;
  pill: string;
  file1Kind: string;
  file1Name: string;
  file1Meta: string;
  file1Status: string;
  file2Kind: string;
  file2Name: string;
  file2Meta: string;
  file2Status: string;
}

export interface MockGovern {
  aria: string;
  windowTitle: string;
  pill: string;
  rule: string;
  recountable: string;
  title: string;
  body: string;
  votesFor: string;
  votesAgainst: string;
  votesAbstain: string;
}

export interface MockFinance {
  aria: string;
  windowTitle: string;
  pill: string;
  balanceLabel: string;
  balance: string;
  multiSig: string;
  pendingLabel: string;
  pendingName: string;
  pendingMeta: string;
  ready: string;
  signer1: string;
  signer2: string;
  signer3: string;
}

export interface MockCommons {
  aria: string;
  windowTitle: string;
  pill: string;
  tagHousing: string;
  tagLabor: string;
  tagLegal: string;
  tagMutual: string;
  post1Name: string;
  post1Body: string;
  post1Ttl: string;
  post2Name: string;
  post2Body: string;
  post2Ttl: string;
  footer: string;
  sealed: string;
}

export interface LayerCellCopy {
  id: string;
  icon: string;
  label: string;
  title: string;
  does: string;
  protects: string;
  hidesNot: string;
}

export interface LayerSlabCopy {
  id: 'app' | 'device' | 'nostr' | 'chain';
  num: string;
  label: string;
  bevel: string;
  cells: LayerCellCopy[];
}

export type CompareTone = 'yes' | 'no' | 'part';

export interface CompareCellCopy {
  tone: CompareTone;
  sub?: string;
}

export interface CompareNoteCopy {
  title: string;
  body: string;
  pacto?: boolean;
}

export interface UseCaseCardCopy {
  tag: string;
  h3: string;
  body: string;
  meta: string;
}

export interface VerifyLedgerRowCopy {
  h3: string;
  before: string;
  linkLabel: string;
  after: string;
  status: string;
  open?: boolean;
}

export interface LimitsItemCopy {
  h3: string;
  body: string;
}

export interface LandingMessages {
  locale: Locale;
  langSwitch: {
    label: string;
    ariaLabel: string;
    targetLocale: Locale;
  };
  layout: {
    menu: string;
    skipToContent: string;
    navProblem: string;
    navFeatures: string;
    navGovernance: string;
    navLayers: string;
    navCompare: string;
    navUseCases: string;
    navVerify: string;
    navGithub: string;
    getPacto: string;
    keywords: string;
    ogImageAlt: string;
    footerLine: string;
    footerSource: string;
  };
  theme: {
    switchToDark: string;
    switchToLight: string;
    toLight: string;
    toDark: string;
  };
  platform: {
    comingSoon: string;
    getPactoFor: string;
    downloadFor: string;
    downloadForYourOs: string;
    showAllDownloads: string;
    hideAllDownloads: string;
    platformNote: string;
    platformNoteUnavailable: string;
    noDownloads: string;
    downloadLink: string;
    yourOs: string;
    copyDesktopLink: string;
    copySuccess: string;
    copyFailure: string;
  };
  home: {
    title: string;
    description: string;
    heroH1Line1: string;
    heroH1Line2: string;
    heroSub: string;
    heroSub2: string;
    heroCtaPrimary: string;
    heroCtaSecondary: string;
    heroMeta: string;
    heroMockAria: string;
    problemKicker: string;
    problemH2: string;
    problemThesis: string;
    problemCiteTerm: string;
    problemCiteSource: string;
    problemCiteBody: string;
    problemContrastAria: string;
    problemContrastOldTag: string;
    problemContrastOldH3: string;
    problemContrastOldChain: [string, string, string];
    problemContrastOldNote: string;
    problemContrastNewTag: string;
    problemContrastNewH3: string;
    problemContrastNewChain: [string, string, string];
    problemContrastNewNote: string;
    featuresKicker: string;
    featuresH2: string;
    featuresLede: string;
    featuresOrganizeKicker: string;
    featuresOrganizeH3: string;
    featuresOrganizeBody: string;
    featuresOrganizeFacts: [string, string, string];
    featuresCommunicateKicker: string;
    featuresCommunicateH3: string;
    featuresCommunicateBody: string;
    featuresCommunicateFacts: [string, string, string];
    featuresFilesKicker: string;
    featuresFilesH3: string;
    featuresFilesBody: string;
    featuresFilesFacts: [string, string, string];
    featuresGovernKicker: string;
    featuresGovernH3: string;
    featuresGovernBody: string;
    featuresGovernFacts: [string, string, string];
    featuresFinanceKicker: string;
    featuresFinanceH3: string;
    featuresFinanceBody: string;
    featuresFinanceFacts: [string, string, string];
    featuresCommonsKicker: string;
    featuresCommonsH3: string;
    featuresCommonsBody: string;
    featuresCommonsFacts: [string, string, string];
    govKicker: string;
    govH2: string;
    govLede: string;
    govStep0: string;
    govStep1: string;
    govStep2: string;
    govPlay: string;
    govPause: string;
    govStepsAria: string;
    govBylawsHead: string;
    govClauseTitle: string;
    govClauseBody: string;
    govMotionTitle: string;
    govWireLabel: string;
    govPermHead: string;
    govPermSub: string;
    govColPerm: string;
    govColBefore: string;
    govColAfter: string;
    govRowRole: string;
    govRowChannel: string;
    govRowSigner: string;
    govRowPriv: string;
    govFoot0: string;
    govFoot1: string;
    govFoot2: string;
    govStamp0: string;
    govStamp1: string;
    govStamp2: string;
    govTally0: string;
    govTally1: string;
    govTally2: string;
    govNameAlex: string;
    govChannelMembers: string;
    govAlexUnchanged: string;
    govNoChangeYet: string;
    govWaitingOnVote: string;
    govQueuedMarta: string;
    govGrantedMarta: string;
    layersKicker: string;
    layersH2: string;
    layersSub: string;
    layersDtDoes: string;
    layersDtProtects: string;
    layersDtHidesNot: string;
    layersL1: string;
    layersL2: string;
    layersL3: string;
    layersL4: string;
    layersStackAria: string;
    layerSlabs: LayerSlabCopy[];
    compareKicker: string;
    compareH2: string;
    compareLede: string;
    compareTableAria: string;
    compareCols: [string, string, string, string, string, string, string];
    compareYes: string;
    compareNo: string;
    comparePartial: string;
    compareRow1: string;
    compareRow2: string;
    compareRow3: string;
    compareRow4: string;
    compareRow5: string;
    compareRow6: string;
    compareCells: [
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
      [CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy, CompareCellCopy],
    ];
    compareSignal: string;
    compareDiscord: string;
    compareSelfhosted: string;
    compareMastodon: string;
    comparePacto: string;
    compareNotes: [CompareNoteCopy, CompareNoteCopy, CompareNoteCopy, CompareNoteCopy, CompareNoteCopy];
    useCasesKicker: string;
    useCasesH2: string;
    useCasesLede: string;
    useCasesCards: [UseCaseCardCopy, UseCaseCardCopy, UseCaseCardCopy, UseCaseCardCopy];
    partnersTitle: string;
    partnersRaidGuildName: string;
    partnersSuperBenefitName: string;
    partnersDao: string;
    partnersBuiltBy: string;
    partnersBody: string;
    verifyKicker: string;
    verifyH2: string;
    verifyLede: string;
    verifyLedger: [
      VerifyLedgerRowCopy,
      VerifyLedgerRowCopy,
      VerifyLedgerRowCopy,
      VerifyLedgerRowCopy,
      VerifyLedgerRowCopy,
    ];
    limitsKicker: string;
    limitsH2: string;
    limitsItems: [
      LimitsItemCopy,
      LimitsItemCopy,
      LimitsItemCopy,
      LimitsItemCopy,
      LimitsItemCopy,
      LimitsItemCopy,
    ];
    downloadKicker: string;
    downloadH2: string;
    downloadLede: string;
    downloadCtaPrimary: string;
    downloadCtaSecondary: string;
    problemEyebrow: string;
    problemTitle: string;
    problemBody: string;
    problemCloseLead: string;
    problemCloseRest: string;
    problemBoardYourGroup: string;
    problemBoardTheirPlatform: string;
    problemBoardRows: Array<{ left: string; right: string }>;
    problemBoardStamp: string;
    whatEyebrow: string;
    whatTitle: string;
    whatBody: string;
    whatAnatomy: Array<{ label: string; title: string; body: string }>;
    movesTitle: string;
    movesSub: string;
    movesLink: string;
    movesSteps: Array<{ title: string; body: string }>;
    downloadEyebrow: string;
    downloadTitle: string;
    downloadBody: string;
    downloadNote: string;
    downloadBuildFromSource: string;
    downloadPhoneEyebrow: string;
    downloadPhoneTitle: string;
    downloadMacArch: string;
    downloadWinArch: string;
    downloadLinuxArch: string;
    readDocs: string;
    trustTitle: string;
    trustSub: string;
    trustCards: Array<{ title: string; body: string; linkLabel?: string }>;
    faqTitle: string;
    faqItems: Array<{ question: string; answer: string; gasLink?: string }>;
  };
  mocks: {
    hero: MockHero;
    organize: MockOrganize;
    communicate: MockCommunicate;
    files: MockFiles;
    govern: MockGovern;
    finance: MockFinance;
    commons: MockCommons;
  };
}
