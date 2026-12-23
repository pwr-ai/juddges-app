/**
 * Type definitions for internationalization (i18n)
 *
 * This file contains all type definitions for the i18n system.
 * Keep types separate to avoid circular dependencies.
 */

/**
 * Supported locale codes
 * - 'en' - English (LTR)
 * - 'pl' - Polish (LTR)
 * - 'ar' - Arabic (RTL) - for RTL support
 * - 'he' - Hebrew (RTL) - for RTL support
 */
export type LocaleCode = 'en' | 'pl';

/**
 * Text direction
 */
export type TextDirection = 'ltr' | 'rtl';

/**
 * Locale configuration
 */
export interface LocaleConfig {
  /** Locale code */
  code: LocaleCode;
  /** Display name in native language */
  nativeName: string;
  /** Display name in English */
  englishName: string;
  /** Text direction */
  direction: TextDirection;
  /** Date format pattern */
  dateFormat: string;
  /** Number decimal separator */
  decimalSeparator: string;
  /** Number thousands separator */
  thousandsSeparator: string;
  /** Currency code (ISO 4217) */
  defaultCurrency: string;
  /** Flag emoji for visual representation */
  flag: string;
}

/**
 * Translation namespace for common UI elements
 */
export interface CommonTranslations {
  // Actions
  save: string;
  cancel: string;
  delete: string;
  edit: string;
  create: string;
  search: string;
  filter: string;
  reset: string;
  submit: string;
  confirm: string;
  close: string;
  back: string;
  next: string;
  previous: string;
  loading: string;
  retry: string;
  refresh: string;
  download: string;
  upload: string;
  copy: string;
  share: string;

  // Status
  success: string;
  error: string;
  warning: string;
  info: string;
  pending: string;
  processing: string;
  completed: string;
  failed: string;

  // Common labels
  yes: string;
  no: string;
  all: string;
  none: string;
  select: string;
  selectAll: string;
  clear: string;
  clearAll: string;
  showMore: string;
  showLess: string;
  viewDetails: string;
  learnMore: string;

  // Time-related
  today: string;
  yesterday: string;
  tomorrow: string;
  now: string;
  lastUpdated: string;
  createdAt: string;
  modifiedAt: string;
}

/**
 * Translation namespace for navigation
 */
export interface NavigationTranslations {
  // Main navigation
  home: string;
  dashboard: string;
  search: string;
  chat: string;
  aiAssistant: string;
  documents: string;
  collections: string;
  researchCollections: string;

  // Analysis section
  analysis: string;
  documentRelationships: string;
  compare: string;

  // Advanced tools
  advancedTools: string;
  extract: string;
  extractStructureData: string;
  dataSchemas: string;
  aiSchemaBuilder: string;
  extractions: string;

  // Resources
  resources: string;
  publications: string;
  researchBlog: string;
  useCases: string;
  settings: string;

  // Support
  support: string;
  helpCenter: string;
  contact: string;

  // Chat specific
  newChat: string;
  quickSearch: string;

  // Public navigation
  navigation: string;
  about: string;
  privacy: string;
  termsOfService: string;
  features: string;
  account: string;
  signIn: string;
  signUp: string;
  signOut: string;

  // Legal domain navigation
  searchJudgments: string;
  searchExtractedData: string;
  statistics: string;
  topicTrends: string;
  topicModeling: string;
  dataExtraction: string;
  extractionResults: string;
  schemas: string;
  precedentSearch: string;
  argumentationAnalysis: string;
  judgeFingerprint: string;
  reasoningLines: string;

  // Administration (admin-only surfaces)
  administration: string;
  adminPanel: string;

  // Accessible names
  homeLinkLabel: string;


  // Persona flows (#690) — group labels and stepper copy
  flowAsk: string;
  flowExplore: string;
  flowCode: string;
  flowCase: string;
  /** Stepper: "Step {{n}} of {{m}}" */
  flowStep: string;
  /** aria-label of the sidebar <nav> landmark */
  mainLabel: string;
  publicLabel: string;
  blog: string;
  gettingStarted: string;
  developers: string;
  team: string;
  datasets: string;
  help: string;
  changelog: string;
  status: string;
  terms: string;
  /** aria-label of the stepper <nav> */
  flowLabel: string;
  language: string;
  searchHistory: string;
  runExtraction: string;
  extractionJobs: string;
}

/**
 * Translation namespace for chat/AI assistant
 */
export interface ChatTranslations {
  // Loading states
  thinking: string;
  analyzingQuestion: string;
  searchingDocuments: string;
  formulatingResponse: string;
  understandingQuestion: string;
  retrievingDocuments: string;
  analyzingPrecedents: string;
  preparingAnswer: string;

  // Context-specific messages
  readingContractClauses: string;
  searchingContractLaw: string;
  analyzingProvisions: string;
  draftingInterpretation: string;
  understandingLegalIssue: string;
  searchingCaseLaw: string;
  analyzingPrecedentsCase: string;
  synthesizingFindings: string;
  identifyingRegulations: string;
  crossReferencingRequirements: string;
  evaluatingCompliance: string;
  preparingGuidance: string;
  consultingKnowledgeBase: string;
  formulatingAnalysis: string;
  craftingResponse: string;

  // Chat UI
  askQuestion: string;
  typeMessage: string;
  sendMessage: string;
  clearConversation: string;
  exportChat: string;
  regenerateResponse: string;
  stopGenerating: string;

  // Error states
  errorGenerating: string;
  errorNetwork: string;
  errorTimeout: string;
  tryAgain: string;
}

/**
 * Translation namespace for search
 */
export interface SearchTranslations {
  // Search UI
  pageTitle: string;
  pageDescription: string;
  back: string;
  filterLanguages: string;
  filterSearchMode: string;
  filterDecisionDate: string;
  filterExtractedFields: string;
  filterActive: string;
  modeText: string;
  modeHybrid: string;
  modeVector: string;
  modeTextHint: string;
  modeHybridHint: string;
  modeVectorHint: string;
  limitedResultsNotice: string;
  searchPlaceholder: string;
  searchDocuments: string;
  searchResults: string;
  noResults: string;
  noResultsDescription: string;

  // Filters
  filters: string;
  filterByType: string;
  filterByDate: string;
  filterByLanguage: string;
  dateRange: string;
  from: string;
  to: string;

  // Results
  resultsFound: string;
  showingResults: string;
  sortBy: string;
  relevance: string;
  dateNewest: string;
  dateOldest: string;

  // Document types
  allDocuments: string;
  contracts: string;
  caseLaw: string;
  regulations: string;
  taxInterpretations: string;

  // Search engines (#867): `?engine=full` and `?engine=curated`
  engineSwitchLabel: string;
  engineFullLabel: string;
  engineFullDescription: string;
  engineFullUnavailable: string;
  engineCuratedLabel: string;
  engineCuratedDescription: string;
  engineFullResults: string;
  engineCuratedResults: string;
  engineAutoCurated: string;
  engineSuggestCurated: string;
  engineSwitchToFull: string;
  engineSwitchToCurated: string;
  engineReasonEnglish: string;
  engineReasonJurisdiction: string;
  engineReasonExtractions: string;
  engineReasonMetadata: string;
}

/**
 * Translation namespace for documents
 */
export interface DocumentTranslations {
  // Document details
  document: string;
  documents: string;
  documentDetails: string;
  documentNotFound: string;

  // Metadata
  title: string;
  type: string;
  date: string;
  language: string;
  source: string;
  summary: string;
  content: string;

  // Actions
  openDocument: string;
  downloadDocument: string;
  shareDocument: string;
  addToCollection: string;
  removeFromCollection: string;

  // Collections
  collection: string;
  collections: string;
  createCollection: string;
  deleteCollection: string;
  renameCollection: string;
  emptyCollection: string;
}

/**
 * Translation namespace for extraction/schemas
 */
export interface ExtractionTranslations {
  // Extraction UI
  extraction: string;
  extractions: string;
  extractData: string;
  selectDocuments: string;
  selectSchema: string;
  startExtraction: string;

  // Schema management
  schema: string;
  schemas: string;
  createSchema: string;
  schemaChooserTitle: string;
  schemaChooserDescription: string;
  schemaChooserVisual: string;
  schemaChooserVisualDescription: string;
  schemaChooserAssistant: string;
  schemaChooserAssistantDescription: string;
  schemaChooserBase: string;
  editSchema: string;
  deleteSchema: string;
  schemaName: string;
  schemaDescription: string;
  fields: string;
  addField: string;

  // Status
  extractionInProgress: string;
  extractionComplete: string;
  extractionFailed: string;

  // Results
  extractedData: string;
  exportToExcel: string;
  exportToJson: string;

  // Statistics view (#708)
  statsView: string;
  listView: string;
  statsCohortLine: string;
  statsSampleLine: string;
  statsShowJudgments: string;
  statsScale: string;
  statsAll: string;
  statsReshuffle: string;
  statsYAxisCount: string;
  statsYAxisPercent: string;
  statsOther: string;
  statsMissing: string;
  statsMultiNote: string;
  statsModelScore: string;
  statsAddField: string;
  statsRemoveField: string;
  statsPickValue: string;
  statsExportCsv: string;
  statsExportCohort: string;
  statsEmpty: string;
  statsError: string;
  statsCohortLineNoCorpus: string;
  statsYAxis: string;
  statsUpdating: string;
  statsSeed: string;
}

/**
 * Translation namespace for authentication
 */
export interface AuthTranslations {
  email: string;
  emailAddress: string;
  password: string;
  confirmPassword: string;
  newPassword: string;
  inviteCode: string;
  forgotPassword: string;
  resetPassword: string;
  rememberMe: string;
  enterPassword: string;

  login: string;
  register: string;
  signIn: string;
  signingIn: string;
  creatingAccount: string;
  createNewAccount: string;
  sendResetEmail: string;
  sending: string;
  saveNewPassword: string;
  saving: string;

  welcomeBack: string;
  signInToContinue: string;
  noAccount: string;
  haveAccount: string;
  agreeToTerms: string;
  and: string;
  termsOfService: string;
  privacyPolicy: string;
  checkYourEmail: string;
  passwordResetSent: string;
  passwordResetNotice: string;
  resetPrompt: string;
  enterNewPassword: string;

  emailRequired: string;
  emailInvalid: string;
  passwordRequired: string;
  passwordMinLength: string;
  repeatPasswordRequired: string;
  passwordsDoNotMatch: string;
  invalidCredentials: string;
  tooManyAttempts: string;
  registrationFailed: string;
  genericError: string;

  heroTitle: string;
  heroDescription: string;
  useCasesTitle: string;
  useCasesOpen: string;
  useCasesDescription: string;
  featureSearchTitle: string;
  featureSearchDescription: string;
  featureAiTitle: string;
  featureAiDescription: string;
  featureSecureTitle: string;
  featureSecureDescription: string;
  featureFastTitle: string;
  featureFastDescription: string;
  gdprCompliant: string;
  secureLogin: string;
}

/**
 * Translation namespace for errors
 */
export interface ErrorTranslations {
  // Common errors
  somethingWentWrong: string;
  pageNotFound: string;
  unauthorized: string;
  forbidden: string;
  serverError: string;
  networkError: string;
  timeout: string;

  // Validation errors
  required: string;
  invalidEmail: string;
  invalidFormat: string;
  tooShort: string;
  tooLong: string;

  // Action errors
  failedToLoad: string;
  failedToSave: string;
  failedToDelete: string;
  failedToFetch: string;
}

/**
 * Translation namespace for dashboard
 */
export interface DashboardTranslations {
  title: string;
  databaseOverview: string;
  judgments: string;
  popularLegalTopics: string;
  researchCollections: string;
  viewAll: string;
  noTrending: string;
  failedToLoadStats: string;
}

/**
 * Translation namespace for the Judge Fingerprint page
 */
export interface JudgeFingerprintTranslations {
  // Header
  pageTitle: string;
  pageSubtitle: string;

  // Search section
  searchLabel: string;
  searchPlaceholder: string;
  searchMaxReached: string;
  searchHint: string;
  searching: string;
  noResults: string;
  caseCount: string;
  removeJudge: string;

  // Profile card
  dominantStyle: string;
  statCases: string;
  statAnalyzed: string;
  periodTo: string;
  sampleCases: string;

  // Loading / error states
  loadingProfile: string;
  loadingSubtitle: string;
  errorLoadingTitle: string;
  errorToastTitle: string;

  // Comparison
  comparisonHeading: string;
  comparisonDescription: string;

  // Profiles section
  profilesHeading: string;

  // Empty state
  emptyTitle: string;
  emptyDescription: string;

  // How it works
  howItWorks: string;
  reasoningTextual: string;
  reasoningTextualDescription: string;
  reasoningDeductive: string;
  reasoningDeductiveDescription: string;
  reasoningAnalogical: string;
  reasoningAnalogicalDescription: string;
  reasoningPurposive: string;
  reasoningPurposiveDescription: string;
  reasoningTeleological: string;
  reasoningTeleologicalDescription: string;
}

/**
 * Translation namespace for the Reasoning Lines pages
 * (`/reasoning-lines` and `/reasoning-lines/[id]`)
 */
export interface ReasoningLinesTranslations {
  // Page header
  pageTitle: string;
  pageSubtitle: string;

  // Tabs
  tabDiscover: string;
  tabSaved: string;
  tabDag: string;

  // Discovery controls
  paramsHeading: string;
  paramSampleSize: string;
  paramNumClusters: string;
  paramLegalDomain: string;
  paramLegalDomainPlaceholder: string;
  discoverButton: string;
  discoverButtonPending: string;

  // Discovery states
  discoverLoadingTitle: string;
  discoverLoadingSubtitle: string;
  discoverErrorTitle: string;
  discoverErrorMessage: string;
  discoverEmptyTitle: string;
  discoverEmptyDescription: string;
  discoveredHeading: string;

  // Discovery statistics
  statDocuments: string;
  statClusters: string;
  statCoherence: string;
  statTime: string;

  // How discovery works
  howItWorks: string;
  howSemanticTitle: string;
  howSemanticDescription: string;
  howSharedBasesTitle: string;
  howSharedBasesDescription: string;
  howCoherenceTitle: string;
  howCoherenceDescription: string;
  howKeywordsTitle: string;
  howKeywordsDescription: string;

  // Cluster / line cards
  clusterCaseCount: string;
  coherenceLabel: string;
  coherenceValue: string;
  legalBasesLabel: string;
  showCases: string;
  hideCases: string;
  saveCluster: string;
  saveClusterPending: string;
  saveClusterDone: string;
  caseCount: string;
  similarityMatch: string;

  // Status labels
  statusActive: string;
  statusArchived: string;
  statusDeleted: string;

  // Saved lines tab
  searchPlaceholder: string;
  searchAriaLabel: string;
  searchErrorTitle: string;
  searchErrorMessage: string;
  searchEmptyTitle: string;
  searchEmptyDescription: string;
  searchResultsHeading: string;
  savedLoading: string;
  savedErrorTitle: string;
  savedErrorMessage: string;
  savedEmptyTitle: string;
  savedEmptyDescription: string;
  savedHeading: string;

  // Automated pipeline card
  pipelineHeading: string;
  pipelineWeekly: string;
  pipelineAssignTitle: string;
  pipelineAssignDescription: string;
  pipelineDiscoverTitle: string;
  pipelineDiscoverDescription: string;
  pipelineEventsTitle: string;
  pipelineEventsDescription: string;

  // DAG tab
  dagHeading: string;
  detectEvents: string;
  detectEventsPending: string;
  detectEventsError: string;
  eventBranches: string;
  eventMerges: string;
  eventInfluences: string;
  eventLinesAnalyzed: string;
  eventProcessingTime: string;
  dagLegendNodes: string;
  dagLegendEdges: string;
  dagNodeActive: string;
  dagNodeMerged: string;
  dagNodeSuperseded: string;
  dagNodeDormant: string;
  dagEdgeBranch: string;
  dagEdgeMerge: string;
  dagEdgeInfluence: string;
  dagEdgeDrift: string;
  dagCenter: string;
  dagLoading: string;
  dagErrorTitle: string;
  dagErrorMessage: string;
  dagEmptyTitle: string;
  dagEmptyDescriptionAdmin: string;
  dagEmptyDescription: string;
  statNodes: string;
  statEdges: string;
  statBranches: string;
  statMerges: string;

  // Detail page — shell states
  backToList: string;
  detailLoading: string;
  detailErrorTitle: string;
  detailErrorMessage: string;
  detailNotFoundTitle: string;
  detailNotFoundDescription: string;
  createdLabel: string;

  // Detail page — delete flow
  deleteLine: string;
  deleteConfirmQuestion: string;
  deleteConfirm: string;
  deletePending: string;
  deleteError: string;

  // Detail page — member judgments
  membersHeading: string;
  membersShowing: string;
  membersShowMore: string;
  membersExpand: string;
  membersCollapse: string;
  membersLoading: string;
  membersError: string;
  membersEmptyTitle: string;
  membersEmptyDescription: string;

  // Detail page — outcome timeline
  outcomeHeading: string;
  classify: string;
  classifyPending: string;
  classifyError: string;
  classifyClassified: string;
  classifySkipped: string;
  classifyErrors: string;
  timelineLoading: string;
  timelineErrorAdmin: string;
  timelineError: string;
  timelineEmptyAdmin: string;
  timelineEmpty: string;
  timelineTotalClassified: string;
  timelineTotalUnclassified: string;

  // Detail page — language drift
  driftHeading: string;
  driftAnalyze: string;
  driftPending: string;
  driftError: string;
  driftLoading: string;
  driftIdleAdmin: string;
  driftIdle: string;

  // Detail page — related lines
  relatedHeading: string;
  relatedLoading: string;
  relatedError: string;
  relatedEmpty: string;
}

/**
 * Translation namespace for the cohort block on /precedents
 * (spec §7.2 - “In similar cases…”)
 */
export interface PrecedentsTranslations {
  /** Heading of the grouped cohort block (spec §7.2). */
  cohortTitle: string;
  cohortHeadline: string;
  cohortGroupBy: string;
  cohortFilterActive: string;
  cohortClearFilter: string;
  cohortNoRanked: string;
  cohortEmpty: string;
  resolvedCase: string;
}

/**
 * Translation namespace for legal terminology
 */
export interface LegalTranslations {
  // Legal terms
  termsOfService: string;
  privacyPolicy: string;
  cookiePolicy: string;
  dataProcessing: string;
  consent: string;

  // Document types
  judgment: string;
  ruling: string;
  interpretation: string;
  regulation: string;
  statute: string;
  amendment: string;

  // Legal concepts
  precedent: string;
  jurisdiction: string;
  compliance: string;
  liability: string;

  // Version control
  lastUpdated: string;
  version: string;
  effectiveDate: string;
}

/**
 * Translation namespace for the PL/UK comparison page (`/compare`)
 */
export interface CompareTranslations {
  pageTitle: string;
  pageSubtitle: string;
  emptyTitle: string;
  emptyBody: string;
  askQuestion: string;
  matching: string;
  matchingPl: string;
  matchingUk: string;
  shareAxis: string;
  coverageBadge: string;
  sectionPrimary: string;
  sectionPartial: string;
  sectionUnavailable: string;
  unavailableOne: string;
  unavailableBoth: string;
  noMatchesTitle: string;
  noMatchesBody: string;
  noSideMatches: string;
  jurisdictionIgnored: string;
  filterKeysIgnored: string;
  savePair: string;
  savePairTitle: string;
  savePairName: string;
  savePairHint: string;
  savePairTooLarge: string;
  savePairSaving: string;
  savePairGenericError: string;
  baseSchemaEyebrow: string;
  extendedSchemaEyebrow: string;
  saved: string;
  openCollections: string;
  exportCsv: string;
  copyLink: string;
  linkCopied: string;
  pairEyebrow: string;
  pairSchemaSection: string;
  pairNoSchema: string;
  pairSchemaEmpty: string;
  pairExtensionNoJobPl: string;
  pairExtensionNoJobUk: string;
  pairExtensionSchemaMismatch: string;
  pairExtensionSchemaNotFound: string;
  pairExtensionFailed: string;
  pairNotFound: string;
  backToCompare: string;
  extractOnBoth: string;
  dataNote: string;
  loadError: string;
  filtersToggle: string;
  textPlaceholder: string;
  loading: string;
}

/**
 * Translation namespace for the GDPR data-deletion surfaces (#506)
 */
export interface DataDeletionTranslations {
  title: string;
  description: string;
  typeLegend: string;
  typeFullLabel: string;
  typeFullBody: string;
  typeAnonymizeLabel: string;
  typeAnonymizeBody: string;
  typePartialLabel: string;
  typePartialBody: string;
  dataTypesLegend: string;
  dataTypeAuditLogs: string;
  dataTypeAnalytics: string;
  dataTypeFeedback: string;
  dataTypeSearchQueries: string;
  dataTypeUserConsent: string;
  reviewButton: string;
  confirmTitle: string;
  confirmBody: string;
  confirmCheckbox: string;
  submitButton: string;
  submitFailed: string;
  loadFailed: string;
  yourRequests: string;
  noRequests: string;
  statusPending: string;
  statusInProgress: string;
  statusCompleted: string;
  statusFailed: string;
  requestedOn: string;
  completedOn: string;
  failedHint: string;
  adminTitle: string;
  adminDescription: string;
  adminFilterLabel: string;
  adminFilterAll: string;
  adminEmpty: string;
  adminEmptyFiltered: string;
  adminLoadFailed: string;
  adminColUser: string;
  adminColType: string;
  adminColData: string;
  adminColRequested: string;
  adminColStatus: string;
  adminProcess: string;
  adminConfirmTitle: string;
  adminConfirmBody: string;
  adminConfirmButton: string;
  adminProcessFailed: string;
}

/**
 * Complete translations structure
 */
/** Precedents "Continue" actions (#728) */
export interface ContinueActionsTranslations {
  selectPrecedent: string;
  selectedCount: string;
  selectAllVisible: string;
  clearSelection: string;
  addToCollection: string;
  openReasoningLines: string;
  selectHint: string;
  pickerTitle: string;
  pickerLoading: string;
  pickerLoadError: string;
  pickerEmpty: string;
  pickerNewLabel: string;
  pickerNewPlaceholder: string;
  pickerAdd: string;
  pickerAdding: string;
  pickerError: string;
  pickerAdded: string;
  pickerFailedSome: string;
  pickerViewCollection: string;
  reasoningFilterBanner: string;
  reasoningFilterClear: string;
  reasoningFilterEmpty: string;
}

export interface Translations {
  common: CommonTranslations;
  navigation: NavigationTranslations;
  chat: ChatTranslations;
  search: SearchTranslations;
  documents: DocumentTranslations;
  extraction: ExtractionTranslations;
  auth: AuthTranslations;
  errors: ErrorTranslations;
  legal: LegalTranslations;
  dashboard: DashboardTranslations;
  judgeFingerprint: JudgeFingerprintTranslations;
  reasoningLines: ReasoningLinesTranslations;
  compare: CompareTranslations;
  precedents: PrecedentsTranslations;
  dataDeletion: DataDeletionTranslations;
  continueActions: ContinueActionsTranslations;
}

/**
 * Translation key path type
 * Generates union type of all possible translation key paths
 */
export type TranslationKey =
  | `common.${keyof CommonTranslations}`
  | `navigation.${keyof NavigationTranslations}`
  | `chat.${keyof ChatTranslations}`
  | `search.${keyof SearchTranslations}`
  | `documents.${keyof DocumentTranslations}`
  | `extraction.${keyof ExtractionTranslations}`
  | `auth.${keyof AuthTranslations}`
  | `errors.${keyof ErrorTranslations}`
  | `legal.${keyof LegalTranslations}`
  | `dashboard.${keyof DashboardTranslations}`
  | `judgeFingerprint.${keyof JudgeFingerprintTranslations}`
  | `reasoningLines.${keyof ReasoningLinesTranslations}`
  | `compare.${keyof CompareTranslations}`
  | `precedents.${keyof PrecedentsTranslations}`
  | `dataDeletion.${keyof DataDeletionTranslations}`
  | `continueActions.${keyof ContinueActionsTranslations}`;

/**
 * Interpolation values for dynamic translations
 */
export type InterpolationValues = Record<string, string | number>;
