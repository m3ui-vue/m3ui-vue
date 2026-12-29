import { inject, reactive, shallowRef, watchEffect, toValue, type InjectionKey, type MaybeRef } from 'vue'

export interface M3Locale {
  /** BCP-47 language tag (e.g. 'en', 'es', 'pt') — read by locale-aware components (MRelativeTime) that use Intl formatting. */
  lang: string

  // Common
  search: string
  noResults: string
  close: string
  cancel: string
  confirm: string
  loading: string
  menu: string

  // Navigation
  previous: string
  next: string
  today: string
  more: string
  /** A navigation drawer's accessible name (Compose's `Strings.NavigationMenu`) */
  navigationMenu: string

  // Tables
  /** Selected rows with their count, `{count}` (plural block allowed): '{count} selected' */
  selectedCount: string
  /** Total rows with their count, `{count}` (plural block allowed): '{count, plural, one {# record} other {# records}}' */
  recordCount: string
  expand: string
  /** Collapses an expanded item (the opposite of `expand`) */
  collapse: string
  /** Clears a field's value (the × at its end) */
  clear: string
  /** Password field's reveal toggle (MTextField `revealable`) */
  showPassword: string
  hidePassword: string
  increase: string
  decrease: string
  columns: string
  exportCsv: string
  noGroup: string

  // Tour
  finish: string
  tourSkipStep: string
  tourNotNow: string
  tourResume: string
  tourMinimize: string
  tourGotIt: string
  tourPaused: string
  /** `{step}`, `{total}` */
  tourStepOf: string
  /** MTourBeacon's name; `{title}` */
  tourNew: string
  tourChecklistTitle: string
  /** `{done}`, `{total}` */
  tourChecklistProgress: string

  // File upload
  dropText: string
  selectText: string
  maxSizePrefix: string
  remove: string

  // Pickers
  selectDate: string
  ok: string
  dateToggleInput: string
  dateToggleCalendar: string
  /** The date pickers' month/year button: opens the year grid */
  dateSwitchToYear: string
  /** The month button of a date picker with `monthPicker` */
  dateSwitchToMonth: string
  /** The same button while the year grid is open: back to the days */
  dateSwitchToDay: string
  /** Calendar heatmap legend, low end */
  heatmapLess: string
  /** Calendar heatmap legend, high end */
  heatmapMore: string
  /** Meter group: what's left of max */
  meterRemaining: string
  /** Meter group header; {used} and {max} are replaced */
  meterUsedOf: string
  /** Phone input: the country selector */
  phoneCountry: string
  /** Phone input: the country search field */
  phoneSearchCountry: string
  /** Phone input: the number doesn't fit its country's length */
  phoneInvalid: string
  dateInputLabel: string
  selectTime: string
  timeHourSelection: string
  timeMinuteSelection: string
  timePeriodToggle: string
  timeToggleKeyboard: string
  timeToggleDial: string
  timeToggleScroll: string
  enterTime: string
  timeHourValue: string
  timeHour24Value: string
  timeMinuteValue: string
  timeHourLabel: string
  timeMinuteLabel: string
  sheetExpand: string
  sheetCollapse: string
  sheetDismiss: string
  /** MBottomSheet: the sheet's accessible name when it has no title (Compose's BottomSheetPaneTitle) */
  bottomSheet: string
  /** MSideSheet: the sheet's accessible name when it has no title */
  sideSheet: string
  seekBar: string
  seekBarValue: string
  seekBarShowRemaining: string
  seekBarShowDuration: string
  selectRange: string
  pickStart: string
  pickEnd: string
  /** Announced on a range picker's start day, before its date (Compose's DateRangePickerStartHeadline) */
  dateRangeStart: string
  /** Announced on a range picker's end day */
  dateRangeEnd: string
  /** The range dialog's confirm button (DateRangePickerSample's "Save", over the picker) */
  dateRangeSave: string
  /** Announced on the days between a range's start and end */
  dateInRange: string
  /** Headline of a date picker with no date picked yet (Compose's DatePickerHeadline) */
  datePickerHeadline: string
  /** Headline of a date picker in input mode with no date typed yet (DateInputHeadline) */
  dateInputHeadline: string
  /** Title of a range picker in input mode (DateRangeInputTitle); in picker mode it's selectRange */
  dateRangeInputTitle: string
  /** Date input error: not a date in the pattern; {pattern} is DD/MM/YYYY in the locale's order */
  dateInputInvalidPattern: string
  /** Date input error: {start} and {end} are the years of the picker's yearRange */
  dateInputInvalidYearRange: string
  /** Date input error: outside min/max or left out by selectableDates; {date} is the typed date */
  dateInputNotAllowed: string
  /** Range input error: a start after the end, or an end before the start */
  dateRangeInputInvalid: string
  previousMonth: string
  nextMonth: string
  previousYear: string
  nextYear: string

  // Color picker
  selectColor: string
  colorHue: string
  colorSaturation: string
  colorBrightness: string
  colorAlpha: string
  colorEyedropper: string
  colorOriginal: string
  colorFormat: string
  colorRecent: string
  colorPresets: string

  // Scheduler
  dayView: string
  weekView: string
  allDay: string
  monthView: string
  agendaView: string
  calendarNoEvents: string
  calendarEventCount: string
  calendarViewLabel: string
  emojiSearch: string
  emojiNoResults: string
  emojiRecent: string
  emojiSkinTone: string
  emojiSkinTones: string
  emojiCategorySmileys: string
  emojiCategoryGestures: string
  emojiCategoryPeople: string
  emojiCategoryAnimals: string
  emojiCategoryNature: string
  emojiCategoryFood: string
  emojiCategoryActivities: string
  emojiCategoryTravel: string
  emojiCategoryObjects: string
  emojiCategorySymbols: string
  emojiCategoryFlags: string
  /** MEmojiButton's accessible name without a `label`: `{emoji}` */
  emojiName: string

  // Transfer list
  available: string
  selected: string
  noItems: string
  moveAllRight: string
  moveRight: string
  moveLeft: string
  moveAllLeft: string

  // Command palette / Spotlight
  searchCommand: string
  navigateHint: string
  selectHint: string
  openHint: string
  closeHint: string

  // Infinite scroll
  loadingMore: string
  noMoreItems: string

  // Rich text editor
  bold: string
  italic: string
  underline: string
  strikethrough: string
  highlight: string
  bulletList: string
  orderedList: string
  blockquote: string
  code: string
  alignLeft: string
  alignCenter: string
  alignRight: string
  undo: string
  redo: string
  link: string
  image: string
  paragraph: string
  heading1: string
  heading2: string
  heading3: string
  insertLink: string
  insertImage: string
  imageUrlLabel: string
  insert: string

  // JSON editor
  jsonValid: string
  jsonInvalid: string
  jsonFormat: string
  jsonMinify: string

  // JSON viewer
  /** A collapsed JSON array's size, `{count}` (plural block allowed) */
  jsonElements: string
  /** A collapsed JSON object's size, `{count}` (plural block allowed) */
  jsonFields: string

  // Result
  resultSuccessTitle: string
  resultSuccessDesc: string
  resultErrorTitle: string
  resultErrorDesc: string
  resultWarningTitle: string
  resultWarningDesc: string
  resultInfoTitle: string
  resultInfoDesc: string
  result404Title: string
  result404Desc: string
  result403Title: string
  result403Desc: string
  result500Title: string
  result500Desc: string

  // Chat bubble
  chatTyping: string
  chatRecordingAudio: string
  aiPromptPlaceholder: string
  aiSend: string
  aiStop: string
  aiAttach: string
  aiRemoveAttachment: string
  aiDropFiles: string
  aiModel: string
  aiCharCount: string
  aiCommands: string
  aiAssistant: string
  aiYou: string
  aiRegenerate: string
  aiGoodResponse: string
  aiBadResponse: string
  aiThinking: string
  aiThoughtFor: string
  aiToolRunning: string
  aiToolDone: string
  aiToolError: string
  aiArguments: string
  aiResult: string
  aiJumpToLatest: string
  aiSuggestions: string
  aiSearchModels: string
  aiNoModels: string
  aiContextWindow: string
  aiCapVision: string
  aiCapTools: string
  aiCapReasoning: string
  aiCapAudio: string
  aiCapCode: string
  aiCapWeb: string
  aiSpeedLevel: string
  aiCostLevel: string
  aiTokensUsed: string
  aiTokensLeft: string
  aiTokensOver: string
  aiTokenSystem: string
  aiTokenHistory: string
  aiTokenAttachments: string
  aiTokenOutput: string
  aiContextNearLimit: string
  aiSources: string
  aiSourceN: string
  aiOpenLink: string
  aiApprovalTitle: string
  aiApprove: string
  aiDeny: string
  aiAlwaysAllow: string
  aiEditArgs: string
  aiInvalidJson: string
  aiApproved: string
  aiDenied: string
  aiAlwaysAllowed: string
  aiRiskLow: string
  aiRiskMedium: string
  aiRiskHigh: string
  aiResponseN: string
  aiPreferThis: string
  aiPreferred: string
  aiRateResponse: string
  aiBranch: string
  aiPrevBranch: string
  aiNextBranch: string
  aiConversationTree: string
  aiStatusIdle: string
  aiStatusPending: string
  aiStatusRunning: string
  aiStatusDone: string
  aiStatusError: string
  aiStatusSkipped: string
  aiStepsProgress: string
  aiLogs: string
  aiRetry: string
  aiSkip: string
  aiMarkDone: string
  aiAgentGraph: string

  // Drag & drop list ({pos}/{total} are replaced at runtime)
  reorderHandle: string
  reorderGrabbed: string
  reorderMoved: string
  reorderDropped: string
  reorderCancelled: string
  /** MTabs `reorderable`: how to move a tab with the keyboard (screen readers) */
  reorderTabsHint: string

  // Transfer list (panes)
  selectAll: string
  clearSearch: string

  // Kanban ({column}/{pos}/{total} are replaced at runtime)
  kanbanMoved: string
  // MWindow title bar buttons
  windowMinimize: string
  windowMaximize: string
  windowRestore: string
  /** MMenuBar's accessible name */
  menuBarLabel: string
  /** Accessible name of a single button that holds an app's menus (MTitleBar's compact menus) */
  appMenuLabel: string
  // MPagination ({from}/{to}/{total} and {page}/{pages} are replaced at runtime)
  paginationRange: string
  paginationPage: string
  previousPage: string
  nextPage: string
  firstPage: string
  lastPage: string
  goToPage: string
  pagination: string
  opensInNewTab: string
  carousel: string
  carouselItem: string
  /** MSparkline's summary for screen readers: {first}, {last}, {min}, {max} */
  sparklineSummary: string
  /** MSlider range: its two thumbs */
  sliderRangeStart: string
  sliderRangeEnd: string
  // MMap (maplibre controls)
  mapTitle: string
  mapMarker: string
  mapZoomIn: string
  mapZoomOut: string
  mapResetBearing: string
  mapFindMyLocation: string
  mapLocationNotAvailable: string
  mapEnterFullscreen: string
  mapExitFullscreen: string
  mapToggleAttribution: string
  mapFeedback: string
  mapCtrlScroll: string
  mapCmdScroll: string
  mapTwoFingers: string
  mapLayers: string
  mapSearchLayers: string
  mapNoLayers: string
  mapShowLayer: string
  mapHideLayer: string
  mapOpacity: string
  /** MMapCluster's bubble: `{count}` points under it; a click zooms in */
  mapClusterZoom: string
  mapDownload: string
  mapNoBaseLayer: string
  mapHoverInfo: string
  mapNoValue: string
  mapMeasureDistance: string
  mapMeasureArea: string
  mapClearMeasurements: string
  mapDeleteMeasurement: string
  mapDrawPoint: string
  mapDrawLine: string
  mapDrawPolygon: string
  mapDeleteFeature: string
  mapTotal: string
  mapSearchPlaces: string
  mapAddress: string
  mapPressEnterToSearch: string
  mapSearching: string
  mapNoPlaces: string
  /** MMapRoute: a stop's name when it has no label (followed by its number) */
  mapRouteStop: string
  /** MMapRoute: the vehicle marker's accessible name */
  mapRouteVehicle: string
  /** MSpreadsheet: the grid's accessible name */
  spreadsheet: string
  /** MSpreadsheet: the formula bar's input */
  spreadsheetFormula: string
  /** MSpreadsheet: the box showing the selected cell's name (B3, A1:C4) */
  spreadsheetName: string
  /** MFormRenderer: the submit button */
  formSubmit: string
  /** MFormBuilder: the editing view */
  formBuilderEdit: string
  /** MFormBuilder: the form as it will look */
  formBuilderPreview: string
  /** MFormBuilder: the schema as JSON */
  formBuilderJson: string
  /** MFormBuilder: the field palette */
  formBuilderAddField: string
  /** MFormBuilder: an empty form */
  formBuilderEmpty: string
  /** MFormBuilder: the form settings */
  formBuilderForm: string
  /** MFormBuilder */
  formBuilderTitle: string
  /** MFormBuilder */
  formBuilderDescription: string
  /** MFormBuilder */
  formBuilderSubmitLabel: string
  /** MFormBuilder */
  formBuilderLabel: string
  /** MFormBuilder: the value key */
  formBuilderName: string
  /** MFormBuilder */
  formBuilderPlaceholder: string
  /** MFormBuilder */
  formBuilderHint: string
  /** MFormBuilder */
  formBuilderRequired: string
  /** MFormBuilder */
  formBuilderWidth: string
  /** MFormBuilder */
  formBuilderWidthFull: string
  /** MFormBuilder */
  formBuilderWidthHalf: string
  /** MFormBuilder */
  formBuilderWidthThird: string
  /** MFormBuilder */
  formBuilderWidthTwoThirds: string
  /** MFormBuilder */
  formBuilderOptions: string
  /** MFormBuilder */
  formBuilderMin: string
  /** MFormBuilder */
  formBuilderMax: string
  /** MFormBuilder */
  formBuilderStep: string
  /** MFormBuilder */
  formBuilderMinLength: string
  /** MFormBuilder */
  formBuilderMaxLength: string
  /** MFormBuilder */
  formBuilderPattern: string
  /** MFormBuilder */
  formBuilderPatternMessage: string
  /** MFormBuilder: textarea lines */
  formBuilderRows: string
  /** MFormBuilder: conditional field */
  formBuilderShowWhen: string
  /** MFormBuilder: no condition */
  formBuilderAlways: string
  /** MFormBuilder: the condition value */
  formBuilderEquals: string
  /** MFormBuilder */
  formBuilderDuplicate: string
  /** MFormBuilder */
  formBuilderDelete: string
  /** MFormBuilder: copy the JSON */
  formBuilderCopy: string
  /** MFormBuilder */
  formBuilderCopied: string
  /** MCodeEditor: copy button's tooltip and label */
  codeCopy: string
  /** MCodeEditor: shown once the code is copied */
  codeCopied: string
  /** MCodeEditor's expressive cursor pill: `{line}` and `{col}` */
  codeCursor: string
  /** MCodeEditor: fold arrow tooltip on an open block */
  codeFoldLine: string
  /** MCodeEditor: fold arrow tooltip on a folded block, and the folded-code chip's tooltip */
  codeUnfoldLine: string
  /** MCodeEditor: the folded-code chip, for screen readers */
  codeFoldedCode: string
  /** MCodeEditor: announced when lines fold (followed by the line range) */
  codeFoldedLines: string
  /** MTerminal's title without a `title` */
  terminalTitle: string
  /** MCodeEditor: announced when lines unfold (followed by the line range) */
  codeUnfoldedLines: string
  /** MCodeEditor: joins the two line numbers of a folded range ("3 to 9") */
  codeLineRangeTo: string
  /** Pane resize handle of MListDetail / MSupportingPane */
  paneResize: string
  /** Pane resize handle: its state, the anchor it settled to, `{anchor}` (Compose's default drag handle semantics) */
  paneSplitState: string
  /** Pane resize handle: its click action, the next anchor, `{anchor}` */
  paneSplitAction: string
  /** A pane resize anchor at a proportion of the layout, `{n}` percent */
  paneAnchorPercent: string
  /** A pane resize anchor `{n}` px from the start of the layout */
  paneAnchorFromStart: string
  /** A pane resize anchor `{n}` px from the end of the layout */
  paneAnchorFromEnd: string
  /** Resizable levitated pane of MListDetail / MSupportingPane: the handle's action toward its preferred size (with `expand`, `collapse`) */
  panePartiallyExpand: string
  /** Resizable levitated pane: its state at its largest size (DragToResizeState) */
  paneExpanded: string
  /** Resizable levitated pane: its state at its smallest size */
  paneCollapsed: string
  /** Resizable levitated pane: its state in between */
  panePartiallyExpanded: string
  /** Accessible name of a levitated pane by role (Compose's default pane titles): MListDetail's detail, MSupportingPane's main pane */
  panePrimary: string
  /** The list / supporting pane */
  paneSecondary: string
  /** The extra pane */
  paneTertiary: string
  /** Composer placeholder of MCommentThread */
  commentPlaceholder: string
  /** Reply composer label of MCommentThread ({name}) */
  commentReplyTo: string
  commentReply: string
  commentEdit: string
  commentDelete: string
  commentSave: string
  commentSend: string
  commentEdited: string
  commentActions: string
  commentShowReply: string
  /** MCommentThread collapsed replies ({count}) */
  commentShowReplies: string
  commentHideReplies: string
  reactionAdd: string
  /** Accessible label of an MReactions chip ({emoji}, {count}) */
  reactionCount: string
  /** MAvatarGroup overflow chip label ({count}) */
  avatarGroupMore: string
  /** MFormBuilder: what the preview submitted */
  formBuilderSubmitted: string
  /** MFormBuilder: the inspector with nothing selected */
  formBuilderSelectField: string
  /** The options a new select or radio field starts with: `{n}` */
  formBuilderOption: string
  /** MFormBuilder: field type */
  formFieldText: string
  /** MFormBuilder: field type */
  formFieldEmail: string
  /** MFormBuilder: field type */
  formFieldPassword: string
  /** MFormBuilder: field type */
  formFieldTel: string
  /** MFormBuilder: field type */
  formFieldUrl: string
  /** MFormBuilder: field type */
  formFieldTextarea: string
  /** MFormBuilder: field type */
  formFieldNumber: string
  /** MFormBuilder: field type */
  formFieldSelect: string
  /** MFormBuilder: field type */
  formFieldAutocomplete: string
  /** MFormBuilder: field type */
  formFieldRadio: string
  /** MFormBuilder: field type */
  formFieldCheckbox: string
  /** MFormBuilder: field type */
  formFieldSwitch: string
  /** MFormBuilder: field type */
  formFieldDate: string
  /** MFormBuilder: field type */
  formFieldTime: string
  /** MFormBuilder: field type */
  formFieldSlider: string
  /** MFormBuilder: field type */
  formFieldRating: string
  /** MFormBuilder: field type */
  formFieldPhone: string
  /** MFormBuilder: field type */
  formFieldHeading: string
  /** MFormBuilder: field type */
  formFieldDivider: string
  /** MPdfSigner: field type */
  pdfSignSignature: string
  /** MPdfSigner: field type */
  pdfSignInitials: string
  /** MPdfSigner: field type */
  pdfSignName: string
  /** MPdfSigner: field type */
  pdfSignDate: string
  /** MPdfSigner: field type */
  pdfSignText: string
  /** MPdfSigner: field type */
  pdfSignCheckbox: string
  /** MPdfSigner: an empty signature field */
  pdfSignHere: string
  /** MPdfSigner: go to the next empty field */
  pdfSignNext: string
  /** MPdfSigner: done signing */
  pdfSignFinish: string
  /** MPdfSigner: {done} and {total} are replaced */
  pdfSignProgress: string
  /** MPdfSigner: draw a signature */
  pdfSignDraw: string
  /** MPdfSigner: type a signature */
  pdfSignTypeIt: string
  /** MPdfSigner: use this signature */
  pdfSignAdopt: string
  /** MPdfSigner: the field palette */
  pdfSignAddField: string
  /** MPdfSigner */
  pdfSignRequired: string
  /** MPdfSigner */
  pdfSignDelete: string
  /** MPdfSigner: every field is filled */
  pdfSignComplete: string
  // MTrackingTimeline ({time} is a clock time)
  trackingArrives: string
  trackingArrivingNow: string
  trackingDelivered: string
  trackingDelayed: string
  trackingCanceled: string
  trackingShowDetails: string
  trackingHideDetails: string
  filterMatchAll: string
  filterMatchAny: string
  filterAddCondition: string
  filterAddGroup: string
  filterRemoveCondition: string
  filterRemoveGroup: string
  filterField: string
  filterOperator: string
  filterValue: string
  filterFrom: string
  filterTo: string
  filterNoConditions: string
  filterOpContains: string
  filterOpNotContains: string
  filterOpEquals: string
  filterOpNotEquals: string
  filterOpStartsWith: string
  filterOpEndsWith: string
  filterOpGt: string
  filterOpGte: string
  filterOpLt: string
  filterOpLte: string
  filterOpBetween: string
  filterOpIn: string
  filterOpNotIn: string
  filterOpIsTrue: string
  filterOpIsFalse: string
  filterOpIsEmpty: string
  filterOpIsNotEmpty: string
  filterOpAfter: string
  filterOpBefore: string
  cronExpression: string
  cronInvalid: string
  cronNextRuns: string
  cronFreqMinutes: string
  cronFreqHourly: string
  cronFreqDaily: string
  cronFreqWeekly: string
  cronFreqMonthly: string
  cronFreqCustom: string
  cronEvery: string
  cronMinute: string
  cronTime: string
  cronDayOfMonth: string
  cronEveryMinute: string
  cronEveryNMinutes: string
  cronHourlyAt: string
  cronAt: string
  /** `cronAt` for a single time whose hour reads 1 (1:00, 1:00 PM), for languages where it's singular: "A la 1:00" */
  cronAtOne: string
  cronEveryNHoursAt: string
  cronMinutesOfHours: string
  cronOnDaysOfMonth: string
  cronInMonths: string
  cronRange: string
  country: string
  timeZone: string
  cameraStart: string
  cameraStarting: string
  cameraCapture: string
  cameraRetake: string
  cameraUsePhoto: string
  cameraSwitch: string
  cameraDenied: string
  cameraUnavailable: string
  cameraUnsupported: string
  cameraFailed: string
  qrHint: string
  qrUnsupported: string
  recorderStart: string
  recorderStop: string
  recorderPause: string
  recorderResume: string
  recorderDiscard: string
  recorderUse: string
  recorderPlay: string
  recorderPausePlayback: string
  recorderRecording: string
  micDenied: string
  micUnavailable: string
  micUnsupported: string
  dashGrabbed: string
  dashPlaced: string
  dashDropped: string
  dashCancelled: string
  dashResize: string
  diffUnchanged: string
  diffSplit: string
  diffUnified: string
  diffNoChanges: string
  notifTitle: string
  notifMarkAllRead: string
  notifAll: string
  notifUnread: string
  notifEmpty: string
  notifToday: string
  notifYesterday: string
  slotPickDay: string
  slotNoTimes: string
  /** MSlotPicker: the label of the time grid ({date}: the chosen day, written out) */
  slotTimesFor: string
  /** MSlotPicker: the time zone line ({zone}: its name and offset) */
  slotTimezone: string
  slotLoading: string
  slotBooked: string
  slotPrevDays: string
  slotNextDays: string
  transactionsEmpty: string
  transactionPending: string
  /** MTransactionList: names a day header's total for assistive tech */
  transactionDayTotal: string
  /** MBudgetBar: the header's summary ({spent}, {budget}: formatted amounts) */
  budgetSpentOf: string
  /** MBudgetBar: what is left of the budget ({amount}) */
  budgetLeft: string
  /** MBudgetBar: how far spending went past the budget ({amount}) */
  budgetOver: string
  cardWalletLabel: string
  /** MCardWallet: a card's accessible name ({brand}, {last4}) */
  cardWalletCard: string
  /** MCardWallet: the expiry date read out ({date}) */
  cardWalletExpires: string
  cardWalletFlip: string
  /** MCardWallet: a page dot's label ({index}: 1-based) */
  cardWalletGoTo: string
  notifDismiss: string
  notifMarkRead: string
  notifMarkUnread: string
  /** MTimeline's button past `limit`; `{count}` is how many entries are hidden */
  timelineShowMore: string
  timelineShowLess: string
  // Media players (MVideoPlayer, MAudioPlayer); `{seconds}` is the skip length
  mediaPlayer: string
  mediaPlay: string
  mediaPause: string
  mediaReplay: string
  mediaSeekBack: string
  mediaSeekForward: string
  mediaSeconds: string
  mediaMute: string
  mediaUnmute: string
  mediaVolume: string
  mediaFullscreen: string
  mediaExitFullscreen: string
  mediaPictureInPicture: string
  mediaSettings: string
  mediaSpeed: string
  mediaSpeedNormal: string
  mediaSubtitles: string
  mediaSubtitlesOff: string
  mediaQuality: string
  mediaQualityAuto: string
  mediaLive: string
  mediaError: string
  mediaRepeat: string
  mediaRepeatOne: string
  mediaShuffle: string
  // MPdfViewer; `{current}`/`{total}` count search matches
  pdfViewer: string
  pdfThumbnails: string
  pdfOutline: string
  pdfPage: string
  pdfZoom: string
  pdfZoomIn: string
  pdfZoomOut: string
  pdfFitWidth: string
  pdfFitPage: string
  pdfSearch: string
  pdfSearchPrevious: string
  pdfSearchNext: string
  pdfMatchCount: string
  pdfNoMatches: string
  pdfMore: string
  /** The overflow ⋮ button of MAppBarRow / MAppBarColumn (Compose's FloatingToolbarMoreOptions) */
  moreOptions: string
  pdfRotate: string
  pdfDownload: string
  pdfPrint: string
  pdfFullscreen: string
  pdfExitFullscreen: string
  pdfPassword: string
  pdfPasswordLabel: string
  pdfWrongPassword: string
  pdfOpen: string
  pdfError: string
  pdfLoading: string
  pdfAnnotate: string
  pdfSelect: string
  pdfHighlight: string
  pdfNote: string
  pdfDraw: string
  pdfEraser: string
  pdfInkWidth: string
  pdfColor: string
  pdfUndo: string
  pdfCopy: string
  pdfDelete: string
  pdfNotePlaceholder: string
  pdfAddComment: string
  flowCanvas: string
  flowNode: string
  flowEdge: string
  flowZoomIn: string
  flowZoomOut: string
  flowFitView: string
  flowLock: string
  flowUnlock: string
  flowUndo: string
  flowRedo: string
  flowMinimap: string
  flowMoved: string
  flowConnected: string
  flowDeleted: string
  flowDeleteEdge: string
  flowDelete: string
  connectionPicked: string
  connectionInvalid: string
  connectionCancelled: string
  connectionRemoved: string
  ganttChart: string
  ganttTask: string
  ganttStart: string
  ganttEnd: string
  ganttDuration: string
  ganttProgress: string
  ganttDays: string
  ganttHours: string
  ganttMilestone: string
  ganttQuarter: string
  ganttToday: string
  ganttZoomIn: string
  ganttZoomOut: string
  ganttExpandAll: string
  ganttCollapseAll: string
  ganttExpand: string
  ganttCollapse: string
  ganttUndo: string
  ganttRedo: string
  ganttScaleHour: string
  ganttScaleDay: string
  ganttScaleWeek: string
  ganttScaleMonth: string
  ganttScaleQuarter: string
  ganttScaleYear: string
  ganttMoved: string
  ganttProgressSet: string
  ganttLinked: string
  ganttUnlink: string
  ganttDeleted: string
  ganttDelete: string
  ganttReordered: string
  ganttSlack: string
  ganttCritical: string
  ganttBaseline: string
  ganttEmpty: string
  ganttResize: string
  ganttFit: string
  ganttShowList: string
  ganttHideList: string
  timelineResource: string
  timelineConflict: string
  timelineMoved: string
  timelineEmpty: string
  cropArea: string
  cropRotateLeft: string
  cropRotateRight: string
  cropFlip: string
  cropReset: string
  cropFree: string
  drawCanvas: string
  drawTools: string
  drawMore: string
  drawSelect: string
  drawPan: string
  drawPen: string
  drawBrush: string
  drawMarker: string
  drawHighlighter: string
  drawEraser: string
  drawStrokeEraser: string
  drawLine: string
  drawArrow: string
  drawRect: string
  drawEllipse: string
  drawText: string
  drawFill: string
  drawColor: string
  floorPlan: string
  /** What a screen reader calls an MDashboardGrid tile that can be moved (its role description) */
  dashboardDraggable: string
  floorSeats: string
  floorRotate: string
  floorTools: string
  floorMove: string
  floorDrawWall: string
  floorDrawZone: string
  floorAddTable: string
  floorAddDecor: string
  floorDuplicate: string
  floorDelete: string
  floorUndo: string
  floorRedo: string
  floorLabel: string
  floorSeatsField: string
  floorShape: string
  floorRound: string
  floorSquare: string
  floorLong: string
  floorAngle: string
  /** A door's button: hinge it on the other side */
  floorFlip: string
  floorZoomIn: string
  floorZoomOut: string
  floorZoomFit: string
  floorZoomControls: string
  /** Fullscreen button of the floor plan */
  floorFullscreen: string
  /** Fullscreen button, on */
  floorExitFullscreen: string
  floorOverlaps: string
  floorSeatN: string
  floorDrawShape: string
  floorShapeHint: string
  floorColor: string
  floorThickness: string
  floorWidth: string
  floorHeight: string
  floorMerge: string
  floorSplit: string
  floorNothingPicked: string
  /** MFloorPlanInspector with nothing picked, on a plan without tables */
  floorNothingPickedNoTables: string
  floorLocked: string
  floorArrange: string
  floorAlignLeft: string
  floorAlignCenter: string
  floorAlignRight: string
  floorAlignTop: string
  floorAlignMiddle: string
  floorAlignBottom: string
  floorDistributeH: string
  floorDistributeV: string
  floorLegend: string
  floorSeatsTaken: string
  floorTablesPicked: string
  floorTableN: string
  floorZone: string
  floorWall: string
  floorDeleteCorner: string
  floorLock: string
  floorUnlock: string
  floorLockedHint: string
  floorUnnamed: string
  floorTurnLeft: string
  floorTurnRight: string
  floorWallHint: string
  floorFinishWall: string
  floorCancel: string
  floorDecorDoor: string
  floorDecorWindow: string
  floorDecorPlant: string
  floorDecorColumn: string
  floorDecorRestroom: string
  floorDecorKitchen: string
  floorDecorRegister: string
  floorDecorStairs: string
  floorDecorLabel: string
  drawCustomColor: string
  drawSize: string
  drawUndo: string
  drawRedo: string
  drawDelete: string
  drawLayers: string
  drawLayer: string
  drawLayerName: string
  drawAddLayer: string
  drawDeleteLayer: string
  drawShowLayer: string
  drawHideLayer: string
  drawLockLayer: string
  drawUnlockLayer: string
  drawLayerUp: string
  drawLayerDown: string
  // MBeforeAfter
  compareBefore: string
  compareAfter: string
  compareSlider: string
  // MCreditCardInput
  cardNumber: string
  cardExpiry: string
  cardCvc: string
  cardName: string
  cardInvalidNumber: string
  cardInvalidExpiry: string
  cardInvalidCvc: string
  // Form validation (MForm, field `rules`)
  validationRequired: string
  validationInvalid: string
  validationEmail: string
  validationUrl: string
  validationMinLength: string
  validationMaxLength: string
  validationMinItems: string
  validationMaxItems: string
  validationMin: string
  validationMax: string
  validationPattern: string
  validationSameAs: string
  // MPosKeypad
  keypadDelete: string
  keypadClear: string
  keypadChange: string
  keypadRemaining: string
  // MSeatMap ({seat} is replaced at runtime)
  seatStage: string
  seatAvailable: string
  seatSelected: string
  seatOccupied: string
  seatLabel: string
  // MReceipt
  receiptSubtotal: string
  receiptTotal: string
  receiptPaid: string
  receiptChange: string
  // Commerce: MPrice, MQuantityStepper, MProductCard, MCartItem, MOrderSummary
  /** An amount of 0 (MPrice `free`) */
  commerceFree: string
  /** Read before a struck-through previous price */
  commercePreviousPrice: string
  /** A discount, `{n}` the percentage or amount: '{n} off' */
  commerceOff: string
  /** The quantity a stepper holds */
  commerceQuantity: string
  /** Stepper + button */
  commerceIncrease: string
  /** Stepper − button */
  commerceDecrease: string
  /** Product card add button */
  commerceAddToCart: string
  /** A product out of stock */
  commerceSoldOut: string
  /** Favorite toggle, off */
  commerceFavorite: string
  /** Favorite toggle, on */
  commerceUnfavorite: string
  /** Review count, `{count}` (plural block allowed) */
  commerceReviews: string
  /** Cart line action */
  commerceSaveForLater: string
  /** Unit price of a cart line, `{price}`: '{price} each' */
  commerceEach: string
  /** Order summary discount line */
  commerceDiscount: string
  /** Order summary shipping line */
  commerceShipping: string
  /** Order summary taxes line */
  commerceTax: string
  /** Coupon field label */
  commerceCoupon: string
  /** Coupon apply button */
  commerceApply: string
  /** Coupon chip remove, `{code}` */
  commerceRemoveCoupon: string
  /** Item count, `{count}` (plural block allowed) */
  commerceItems: string
  /** Order summary main button */
  commerceCheckout: string
  // MProductConfigurator ({n} is replaced at runtime)
  configRequired: string
  configOptional: string
  configChooseUpTo: string
  configChooseAtLeast: string
  configChooseExactly: string
  configUnavailable: string
  configQuantity: string
  configIncrease: string
  configDecrease: string
  // MAvailabilityCalendar ({n} is replaced at runtime)
  availNight: string
  availNights: string
  availMinNights: string
  availCheckIn: string
  availCheckOut: string
  availSelectCheckIn: string
  availSelectCheckOut: string
  availUnavailable: string
  // MCandlestickChart
  chartOpen: string
  chartHigh: string
  chartLow: string
  chartClose: string
  /** Accessible name of MFabMenu's toggle FAB (when it has no label) */
  fabMenuToggle: string
  /** MFabMenu's screen-reader button after the last item */
  fabMenuClose: string
  chartVolume: string
  // MOrderBook
  bookPrice: string
  bookSize: string
  bookTotal: string
  bookSpread: string
  // MMortgageCalculator ({n} is replaced at runtime)
  mortgagePrice: string
  mortgageDown: string
  mortgageRate: string
  mortgageTerm: string
  mortgageYears: string
  mortgageLoan: string
  mortgageMonthly: string
  mortgageFirstPayment: string
  mortgageLastPayment: string
  mortgagePrincipal: string
  mortgageInterest: string
  mortgageTotal: string
  mortgageSchedule: string
  mortgageYear: string
  mortgageBalance: string
  // MBodyMap ({part} is replaced at runtime)
  bodyFront: string
  bodyBack: string
  bodyRight: string
  bodyLeft: string
  bodyRear: string
  bodyHead: string
  bodyNeck: string
  bodyChest: string
  bodyAbdomen: string
  bodyPelvis: string
  bodyShoulder: string
  bodyUpperArm: string
  bodyForearm: string
  bodyHand: string
  bodyThigh: string
  bodyKnee: string
  bodyLeg: string
  bodyFoot: string
  bodyUpperBack: string
  bodyLowerBack: string
  bodyGlute: string
  bodyCalf: string
  // MOdontogram ({n} is replaced at runtime)
  odontoTooth: string
  odontoUpper: string
  odontoLower: string
  odontoMesial: string
  odontoDistal: string
  odontoBuccal: string
  odontoLingual: string
  odontoOcclusal: string
  odontoCaries: string
  odontoFilling: string
  odontoSealant: string
  odontoCrown: string
  odontoRootCanal: string
  odontoImplant: string
  odontoMissing: string
  odontoExtraction: string
  odontoEraser: string
  // MVitalsChart
  vitalsNormal: string
  vitalsHigh: string
  vitalsLow: string
  vitalsNoData: string
  // MQuiz ({n}, {total}, {score}, {answer} are replaced at runtime)
  quizCheck: string
  quizNext: string
  quizFinish: string
  quizCorrect: string
  quizIncorrect: string
  quizCorrectAnswer: string
  quizQuestionOf: string
  quizScore: string
  quizPassed: string
  quizFailed: string
  quizRetry: string
  quizTrue: string
  quizFalse: string
  quizSelectAll: string
  quizOrderHint: string
  quizMoveUp: string
  quizMoveDown: string
  quizTypeAnswer: string
  quizTimeLeft: string
  quizReview: string
  // MCertificate
  certTitle: string
  certPresentedTo: string
  certDate: string
  certId: string
  // Games
  /** Spin button of the game components (MSpinWheel, MSlotMachine) */
  gameSpin: string
  gameSpinning: string
  /** Announced when a game stops, `{result}` */
  gameResult: string
  spinWheelLabel: string
  rouletteLabel: string
  /** Announced when the ball rests: `{number}`, `{color}` */
  rouletteResult: string
  rouletteRed: string
  rouletteBlack: string
  rouletteGreen: string
  rouletteTableLabel: string
  /** Column bet box */
  rouletteColumn: string
  rouletteDozen1: string
  rouletteDozen2: string
  rouletteDozen3: string
  /** Low (1–18) box */
  rouletteLow: string
  /** High (19–36) box */
  rouletteHigh: string
  rouletteEven: string
  rouletteOdd: string
  /** A betting spot's chips, `{amount}` */
  rouletteOnSpot: string
  slotMachineLabel: string
  diceRoll: string
  diceRolling: string
  /** Announced after a roll: `{values}`, `{total}` */
  diceResult: string
  /** Dice's accessible name, `{values}` */
  diceShowing: string
  /** Health bar's default accessible name */
  healthBarLabel: string
  /** Health bar value: `{value}`, `{max}` */
  healthBarValue: string
  /** Health bar value with a shield: `{value}`, `{max}`, `{shield}` */
  healthBarValueShield: string
  /** Experience bar's accessible name */
  xpBarLabel: string
  /** Experience bar level: `{level}` */
  xpBarLevel: string
  /** Experience bar progress: `{xp}`, `{max}` */
  xpBarProgress: string
  /** Announced on a level up: `{level}` */
  xpBarLevelUp: string
  coinFlip: string
  coinFlipping: string
  coinHeads: string
  coinTails: string
  scratchHint: string
  scratchReveal: string
  playingCardAce: string
  playingCardJack: string
  playingCardQueen: string
  playingCardKing: string
  playingCardJoker: string
  playingCardSpades: string
  playingCardHearts: string
  playingCardDiamonds: string
  playingCardClubs: string
  /** A card's accessible name: `{rank}`, `{suit}` */
  playingCardName: string
  playingCardFaceDown: string
  cooldownReady: string
  cooldownRemaining: string
  cooldownMinutes: string
  cooldownCharges: string
  cooldownReadyAnnounce: string
  cooldownRefused: string
  inventoryLabel: string
  inventoryEmpty: string
  inventorySlot: string
  inventoryQuantity: string
  inventoryGrabbed: string
  inventoryTargetMove: string
  inventoryTargetSwap: string
  inventoryTargetStack: string
  inventoryTargetBlocked: string
  inventoryDropped: string
  inventoryCancelled: string
  equipmentLabel: string
  equipmentSlot: string
  equipmentEquipped: string
  equipmentUnequipped: string
  characterStatsLabel: string
  characterStatsPoints: string
  characterStatsIncrease: string
  characterStatsDecrease: string
  characterStatsEquipment: string
  gamepadLabel: string
  gamepadLeftStick: string
  gamepadRightStick: string
  gamepadUp: string
  gamepadDown: string
  gamepadLeft: string
  gamepadRight: string
  gamepadStart: string
  gamepadSelect: string
  achievementLocked: string
  achievementUnlocked: string
  achievementUnlockedMsg: string
  achievementUnlockedOn: string
  achievementPoints: string
  achievementPercent: string
  achievementSecret: string
  achievementSecretHint: string
  achievementCommon: string
  achievementUncommon: string
  achievementRare: string
  achievementEpic: string
  achievementLegendary: string
  dialogueLabel: string
  dialogueHistory: string
  dialogueChoices: string
  dialogueYouChose: string
  questTrackerLabel: string
  questProgress: string
  questComplete: string
  questCompletedMsg: string
  questRewards: string
  questOptional: string
  questIncrease: string
  questDecrease: string
  leaderboardLabel: string
  leaderboardRow: string
  leaderboardYou: string
  leaderboardUp: string
  leaderboardDown: string
  leaderboardEmpty: string
  skillTreeLabel: string
  skillTreeLocked: string
  skillTreeAvailable: string
  skillTreeUnlocked: string
  skillTreeMaxed: string
  skillTreeRank: string
  skillTreeCost: string
  skillTreeRequires: string
  skillTreeNotEnough: string
  skillTreeUnlockedMsg: string
  skillTreeRefunded: string
  chessBoard: string
  chessWhite: string
  chessBlack: string
  chessPiece: string
  chessPawn: string
  chessKnight: string
  chessBishop: string
  chessRook: string
  chessQueen: string
  chessKing: string
  chessEmpty: string
  chessTarget: string
  chessPicked: string
  chessTurn: string
  chessCheck: string
  chessCheckmate: string
  chessStalemate: string
  chessDraw: string
  chessPromote: string
  inventoryTransferred: string

  // Assorted component strings (1.13.1)
  /** Marks an optional step or field */
  optional: string
  /** Copies something to the clipboard (MCopyButton) */
  copy: string
  /** Shown once copied (MCopyButton) */
  copied: string
  /** Exports data (MExportButton) */
  export: string
  /** MBreadcrumbs' navigation landmark */
  breadcrumb: string
  /** MSignaturePad's drawing area */
  signaturePad: string
  /** MCodeEditor's label for text with no language */
  plainText: string
  /** MShader's fallback when the browser can't run it */
  shaderUnsupported: string
  /** The rows on screen in MVirtualTable's footer, `{start}` and `{end}` */
  showingRange: string
  /** MFlow's role for screen readers (aria-roledescription) */
  flowRoleDescription: string

  // Assorted component strings (1.13.2)
  /** Each MPinInput box's accessible name: `{index}`, `{total}` */
  pinDigit: string
  /** MRichTextEditor's placeholder when none is given */
  editorPlaceholder: string
  /** MPasswordMeter's default labels, weakest to strongest */
  passwordVeryWeak: string
  passwordWeak: string
  passwordFair: string
  passwordGood: string
  passwordStrong: string
  /** MFloorPlan's default table statuses */
  floorFree: string
  floorOccupied: string
  floorBillRequested: string
  floorReserved: string
  /** MRating's value for screen readers: `{value}`, `{max}` */
  ratingValue: string
  /** Shares something to another app (@m3ui-vue/capacitor's MShareButton) */
  share: string
  /** The device lost its connection, and got it back (@m3ui-vue/capacitor's MOfflineBanner) */
  offline: string
  backOnline: string
  /** MPermissionPrompt's buttons */
  permissionAllow: string
  permissionNotNow: string
  openSettings: string
  /** MMath / MMathField: an expression that does not parse */
  mathInvalid: string
  /** MMathField's symbol keyboard (and its toggle) */
  mathKeyboard: string
  mathCaretLeft: string
  mathCaretRight: string
  mathBackspace: string
  /** MFunctionPlot: what the figure is */
  plotLabel: string
  plotZoomIn: string
  plotZoomOut: string
  plotReset: string
  /** MPlot3D, MVectorField, MComplexPlane: what the figure is; MVectorField's play/pause */
  plot3dLabel: string
  vectorFieldLabel: string
  plotPlay: string
  plotPause: string
  complexPlaneLabel: string
  /** MGeometryBoard: the figure, its tools and the hint for each ({label}, {x}, {y} in geometryPointAt) */
  geometryLabel: string
  geometryTools: string
  geometryMove: string
  geometryPoint: string
  geometrySegment: string
  geometryLine: string
  geometryRay: string
  geometryCircle: string
  geometryPolygon: string
  geometryIntersect: string
  geometryMidpoint: string
  geometryPerpendicular: string
  geometryParallel: string
  geometryDelete: string
  geometryPointAt: string
  geometryHintMove: string
  geometryHintPoint: string
  geometryHintTwoPoints: string
  geometryHintCircle: string
  geometryHintPolygon: string
  geometryHintIntersect: string
  geometryHintThrough: string
  geometryHintDelete: string
  /** MGraph ({label}, {degree} in graphNodeAt) */
  graphLabel: string
  graphNodeAt: string
  /** MAutomaton ({label}, {from}, {to}, {symbols}, {symbol}, {states}, {n}, {total}) */
  automatonLabel: string
  automatonState: string
  automatonStart: string
  automatonAccepting: string
  automatonActive: string
  automatonEdge: string
  automatonInput: string
  automatonAccepted: string
  automatonRejected: string
  automatonStepOf: string
  automatonRead: string
  automatonActiveStates: string
  automatonNoStates: string
  automatonReset: string
  automatonBack: string
  automatonForward: string
  automatonPlay: string
  automatonPause: string
  automatonRunAll: string
  automatonTools: string
  automatonToolMove: string
  automatonToolState: string
  automatonToolTransition: string
  automatonDelete: string
  automatonSetAccept: string
  automatonSetStart: string
  automatonName: string
  automatonSymbols: string
  automatonDfa: string
  automatonNfa: string
  automatonHintState: string
  automatonHintTransition: string
  /** MFlashcard, MFlashcardDeck ({n}, {total}) */
  flashcardLabel: string
  flashcardFront: string
  flashcardBack: string
  flashcardKnown: string
  flashcardUnknown: string
  deckShowAnswer: string
  deckAgain: string
  deckHard: string
  deckGood: string
  deckEasy: string
  deckProgress: string
  deckShuffle: string
  deckUndo: string
  deckDone: string
  deckDoneText: string
  deckRestart: string
  /** MPeriodicTable */
  periodicLabel: string
  periodicSearch: string
  periodicColorBy: string
  periodicCategory: string
  periodicAlkaliMetal: string
  periodicAlkalineEarthMetal: string
  periodicTransitionMetal: string
  periodicPostTransitionMetal: string
  periodicMetalloid: string
  periodicNonmetal: string
  periodicHalogen: string
  periodicNobleGas: string
  periodicLanthanide: string
  periodicActinide: string
  periodicMass: string
  periodicElectronegativity: string
  periodicRadius: string
  periodicIonization: string
  periodicAffinity: string
  periodicMelting: string
  periodicBoiling: string
  periodicDensity: string
  periodicYear: string
  periodicAtomicNumber: string
  periodicGroupPeriod: string
  periodicConfiguration: string
  periodicOxidation: string
  periodicState: string
  periodicSolid: string
  periodicLiquid: string
  periodicGas: string
  periodicAncient: string
  periodicNoData: string
  periodicSelectHint: string
  /** MProofSteps ({n} from 1 in proofStep) */
  proofNext: string
  proofShowAll: string
  proofRestart: string
  proofStep: string
  proofShowSubsteps: string
  proofHideSubsteps: string
  matrixDeterminant: string
  matrixInverse: string
  matrixTranspose: string
  matrixRank: string
  matrixRref: string
  matrixSingular: string
  matrixNotSquare: string
  matrixSteps: string
  matrixAddRow: string
  matrixRemoveRow: string
  matrixAddColumn: string
  matrixRemoveColumn: string
  /** MMatrix: a cell's accessible name ({row}, {col} from 1) */
  matrixCell: string
  /** MStatsSummary / MHistogram / MBoxPlot: statistic names, tooltips and accessible names ({n}, {from}, {to}, {count}) */
  statsCount: string
  statsSum: string
  statsMean: string
  statsMedian: string
  statsMode: string
  statsVariance: string
  statsSd: string
  statsMin: string
  statsMax: string
  statsRange: string
  statsQ1: string
  statsQ3: string
  statsIqr: string
  statsNoMode: string
  statsNoData: string
  statsPercent: string
  statsDensity: string
  statsNormalCurve: string
  statsOutlier: string
  histogramLabel: string
  histogramBin: string
  boxPlotLabel: string
  boxPlotLowerWhisker: string
  boxPlotUpperWhisker: string
  /** MNumberLine: what the figure is, and a point without a label (`{n}`: its position) */
  numberLine: string
  numberLinePoint: string
  /** MUnitCircle: what the figure is, and its draggable angle */
  unitCircle: string
  unitCircleAngle: string
  /** MFractionBar: the fraction for screen readers (`{n}` of `{d}` parts) and one of its parts (`{i}`) */
  fractionValue: string
  fractionPart: string
  /** MCalculator */
  calculator: string
  calcClear: string
  calcAllClear: string
  calcEquals: string
  calcAnswer: string
  calcHistory: string
  calcClearHistory: string
  calcNoHistory: string
  calcMemoryClear: string
  calcMemoryRecall: string
  calcMemoryAdd: string
  calcMemorySubtract: string
  calcDegrees: string
  calcRadians: string
  calcSecond: string
  calcError: string
  /** MTruthTable: its name, how true and false read, the output column, and a checked answer */
  truthTable: string
  truthTrue: string
  truthFalse: string
  truthOutput: string
  truthCorrect: string
  truthWrong: string
  /** MResizable: the name of a handle on a side edge (a separator whose value is the width) */
  resizeWidth: string
  /** MResizable: the name of a handle on the top or bottom edge (a separator whose value is the height) */
  resizeHeight: string
  /** MResizable: the name of a corner handle (resizes both ways) */
  resizeCorner: string
  /** MResizable: the size announced after a keyboard resize from a corner, `{width}` and `{height}` in pixels */
  resizeSize: string
  /** MZoomable: the view's accessible name when no `label` is given */
  zoomableLabel: string
  /** MInfiniteCanvas's default accessible name */
  infiniteCanvasLabel: string
  /** What a screen reader calls MInfiniteCanvas (its role description) */
  infiniteCanvasRole: string
  /** MInfiniteCanvas's minimap */
  infiniteCanvasMinimap: string
  zoomIn: string
  zoomOut: string
  zoomReset: string
  /** MZoomable: the zoom level announced after a change ({pct}: a percentage, no sign) */
  zoomLevel: string
  /** MScrollSpy: the navigation's accessible name */
  scrollSpyLabel: string
  propertySearch: string
  propertyReset: string
  propertyAddItem: string
  propertyMoveUp: string
  propertyMoveDown: string
  /** MPropertyGrid (several objects): a value that differs across them */
  propertyMixed: string
  /** MPropertyGrid (drillable): the button that shows only a nested object or array. `{name}`: its label */
  propertyOpen: string
  /** MPropertyGrid (drillable): the breadcrumbs' name */
  propertyPath: string
  /** MPropertyGrid (drillable): the root's breadcrumb */
  propertyRoot: string
  /** MContextualToolbar's accessible name */
  contextualToolbar: string
  /** MLogViewer: the list's accessible name */
  logViewerLabel: string
  logLevels: string
  logLevelTrace: string
  logLevelDebug: string
  logLevelInfo: string
  logLevelWarn: string
  logLevelError: string
  logLevelFatal: string
  logSearch: string
  logRegex: string
  logInvalidRegex: string
  /** MLogViewer: which search match is shown ({current}, 0 before moving to one) of how many ({total}) */
  logMatchCount: string
  logPrevMatch: string
  logNextMatch: string
  logWrap: string
  logFollow: string
  logCopyAll: string
  /** MLogViewer: the pill counting lines that arrived while not following ({count}) */
  logNewLines: string
  logEmpty: string
  logFilteredEmpty: string
  /** MThermostatDial: accessible name of the dial */
  thermostatLabel: string
  /** MThermostatDial: mode label while heating */
  thermostatHeating: string
  /** MThermostatDial: mode label while cooling */
  thermostatCooling: string
  /** MThermostatDial: mode label in auto */
  thermostatAuto: string
  /** MThermostatDial: mode label when off */
  thermostatOff: string
  /** MThermostatDial: the current temperature ({value}, formatted with its unit) */
  thermostatCurrent: string
  /** MDeviceTile: default status of a device that is on */
  deviceOn: string
  /** MDeviceTile: default status of a device that is off */
  deviceOff: string
  /** MDeviceTile: status of a lock that is on (locked) */
  deviceLocked: string
  /** MDeviceTile: status of a lock that is off (unlocked) */
  deviceUnlocked: string
  /** MDeviceTile: accessible name of the level slider ({label} = the device) */
  deviceLevel: string
  /** MWeatherStrip: label of the first hour */
  weatherNow: string
  /** MWeatherStrip: accessible name of the hourly strip */
  weatherHourly: string
  /** MWeatherStrip: accessible name of the daily list */
  weatherDaily: string
  /** MWeatherStrip: chance of precipitation read out ({value} = the percentage) */
  weatherPrecip: string
  /** MWeatherStrip: a day's range read out ({min}, {max}) */
  weatherRange: string,
  /** MMarquee: the region's accessible name */
  marqueeLabel: string
  marqueePause: string
  marqueePlay: string
  /** MShortcutEditor: the group's accessible name */
  shortcutLabel: string
  shortcutSearch: string
  /** MShortcutEditor: shown while waiting for the new keys */
  shortcutRecord: string
  /** MShortcutEditor: a binding button's name ({name}) */
  shortcutChange: string
  shortcutReset: string
  shortcutResetAll: string
  shortcutRemove: string
  shortcutNone: string
  /** MShortcutEditor: the same keys are bound to other commands ({name}) */
  shortcutConflict: string
  shortcutEmpty: string
  /** MShortcutEditor: between the steps of a sequence (g then i) */
  shortcutThen: string
  shortcutModified: string
  /** Run status words shared by MPipelineViewer, MTestRunner */
  runPassed: string
  runFailed: string
  runRunning: string
  runPending: string
  runSkipped: string
  runCanceled: string
  runManual: string
  runTodo: string
  runWarning: string
  /** MPipelineViewer: the group's accessible name ({status}) */
  pipelineLabel: string
  pipelineRetry: string
  pipelineRetryStage: string
  pipelineRun: string
  /** MTestRunner: the filter chip for every test */
  testAll: string
  /** MTestRunner: finished tests ({done}, {total}) */
  testProgress: string
  testRunAll: string
  testRerunFailed: string
  testStop: string
  testFilter: string
  testSearch: string
  testExpandAll: string
  testCollapseAll: string
  testExpand: string
  testCollapse: string
  testTree: string
  testRun: string
  testEmpty: string
  testExpected: string
  testReceived: string
  testStack: string
  /** MTestRunner: a group's details ({passed}, {total}) */
  testGroupSummary: string
  testSelectHint: string
  /** MNetworkWaterfall: the table's accessible name */
  networkLabel: string
  networkAll: string
  networkMedia: string
  networkFont: string
  networkOther: string
  networkFilter: string
  networkTypes: string
  networkName: string
  networkStatus: string
  networkType: string
  networkSize: string
  networkTime: string
  networkWaterfall: string
  networkEmpty: string
  /** MNetworkWaterfall footer ({count}) */
  networkCount: string
  /** MNetworkWaterfall footer while filtered ({count}, {total}) */
  networkCountFiltered: string
  networkTransferred: string
  networkFinish: string
  networkFailed: string
  networkPending: string
  networkQueued: string
  networkDns: string
  networkConnect: string
  networkTls: string
  networkSend: string
  networkWait: string
  networkReceive: string
  networkTotal: string
  networkStartedAt: string
  networkInitiator: string
  /** MApiResponse: the header's title */
  apiResponse: string
  apiPretty: string
  apiRaw: string
  apiPreview: string
  apiNetworkError: string
  apiBody: string
  apiHeaders: string
  apiCookies: string
  apiCopyBody: string
  apiDownload: string
  apiSending: string
  apiEmpty: string
  /** MApiResponse: a binary body ({size}) */
  apiBinary: string
  apiEmptyBody: string
  apiNoHeaders: string
  apiCookieName: string
  apiCookieValue: string
  apiCookieExpires: string
  apiSession: string
  apiNoCookies: string
  /** MApiRequest: the group's accessible name */
  apiRequestLabel: string
  apiMethod: string
  apiUrl: string
  apiUrlPlaceholder: string
  apiSend: string
  apiCopyCurl: string
  apiParams: string
  apiAuth: string
  apiQueryParams: string
  apiPathVariables: string
  apiKey: string
  apiValue: string
  /** MApiRequest: a value input's name ({name}) */
  apiValueOf: string
  apiInclude: string
  apiIncludeRow: string
  apiRemoveRow: string
  apiBodyNone: string
  apiBodyText: string
  apiBodyUrlencoded: string
  apiBodyForm: string
  apiBodyNoneHint: string
  apiBodyIgnored: string
  /** MApiRequest: the JSON body doesn't parse ({message}) */
  apiInvalidJson: string
  apiBeautify: string
  apiAuthNone: string
  apiAuthBearer: string
  apiAuthBasic: string
  apiAuthApiKey: string
  apiAuthNoneHint: string
  apiToken: string
  apiUsername: string
  apiPassword: string
  apiAddTo: string,
  /** MGitGraph: the commit list's accessible name */
  gitGraphLabel: string
  /** MGitGraph: shown without commits */
  gitGraphEmpty: string
  /** MHexEditor: the byte grid's accessible name */
  hexEditorLabel: string
  /** MHexEditor: the go-to-offset field */
  hexGoto: string
  /** MHexEditor: the typed offset isn't a number or is past the end */
  hexInvalidOffset: string
  /** MHexEditor: the data inspector panel and its toggle */
  hexInspector: string
  hexLittleEndian: string
  hexBigEndian: string
  /** MHexEditor: the offset column's header and the cursor's position in the status */
  hexOffset: string
  /** MHexEditor: the data's size in the status ({count}) */
  hexBytes: string
  /** MHexEditor: how many bytes are selected ({count}) */
  hexSelected: string
  /** MEditorTabs: a tab's close button ({name}: its label) */
  editorTabsCloseTab: string
  editorTabsCloseOthers: string
  editorTabsCloseRight: string
  editorTabsCloseSaved: string
  editorTabsCloseAll: string
  editorTabsPin: string
  editorTabsUnpin: string
  /** MEditorTabs: a pinned tab's marker */
  editorTabsPinned: string
  /** MEditorTabs: the add button */
  editorTabsAdd: string
  /** MEditorTabs: the menu listing every tab */
  editorTabsAll: string
  /** MDockLayout: maximizes a panel group */
  dockMaximize: string
  /** MDockLayout: restores a maximized group */
  dockRestore: string
  /** MDockLayout: a tab's menu, moves it into a new group on the right */
  dockSplitRight: string
  /** MDockLayout: a tab's menu, moves it into a new group below */
  dockSplitDown: string
  /** MDockLayout: shown when no panel is open */
  dockEmpty: string
  /** MFileExplorer: the top level's name in the breadcrumbs and the tree */
  fileExplorerRoot: string
  /** MFileExplorer: the folder tree's accessible name */
  fileExplorerFolders: string
  fileExplorerName: string
  fileExplorerModified: string
  fileExplorerSize: string
  fileExplorerKind: string
  /** MFileExplorer: the kind of a folder */
  fileExplorerFolder: string
  fileExplorerEmpty: string
  /** MFileExplorer: a count of entries ({count}) */
  fileExplorerItems: string
  /** MFileExplorer: how many entries are selected ({count}) */
  fileExplorerSelected: string
  /** MFileExplorer: goes to the parent folder */
  fileExplorerUp: string
  fileExplorerNewFolder: string
  fileExplorerOpen: string
  fileExplorerRename: string
  fileExplorerDelete: string
  fileExplorerListView: string
  fileExplorerGridView: string
  // MQueryField
  queryFieldFilters: string
  queryFieldValues: string
  queryFieldOperators: string
  queryFieldRecent: string
  queryFieldSaved: string
  queryFieldClearRecent: string
  queryFieldOnOrAfter: string
  queryFieldOnOrBefore: string
  queryFieldYes: string
  queryFieldNo: string
  queryFieldYesterday: string
  queryFieldLastDays: string
  queryFieldUnknown: string
  queryFieldBadValue: string
  queryFieldBadOperator: string
  queryFieldNoValue: string
  queryFieldOneValue: string
  queryFieldNoExclude: string
  queryFieldEdit: string
  queryFieldRemove: string
  // MTextAnnotator
  textAnnotatorText: string
  textAnnotatorLabels: string
  textAnnotatorHelp: string
  textAnnotatorPick: string
  textAnnotatorNote: string
  textAnnotatorDelete: string
  textAnnotatorSuggested: string
  textAnnotatorAccept: string
  textAnnotatorReject: string
  textAnnotatorAdded: string
  textAnnotatorRemoved: string
  textAnnotatorOverlap: string
  /** MCurveEditor: its accessible name */
  curveEditorLabel: string
  /** MCurveEditor: a bezier handle's name; `{n}` */
  curveEditorHandle: string
  /** MCurveEditor: a point's name; `{n}` */
  curveEditorPoint: string
  /** MCurveEditor: a curve through points' axes */
  curveEditorInput: string
  curveEditorOutput: string
  curveEditorAddPoint: string
  curveEditorRemovePoint: string
  curveEditorDamping: string
  curveEditorStiffness: string
  /** MCurveEditor: what a spring does; `{ms}`, `{overshoot}` (a percent) */
  curveEditorSpringInfo: string
  curveEditorPlay: string
  curveEditorStop: string
  curveEditorInvalidCss: string
  curveEditorPresets: string
  /** MCurveEditor: the built-in presets */
  curveEditorLinear: string
  curveEditorStandard: string
  curveEditorStandardDecelerate: string
  curveEditorStandardAccelerate: string
  curveEditorEmphasizedDecelerate: string
  curveEditorEmphasizedAccelerate: string
  curveEditorOvershoot: string
  curveEditorFastSpatial: string
  curveEditorDefaultSpatial: string
  curveEditorSlowSpatial: string
  curveEditorExpressiveFast: string
  curveEditorExpressiveDefault: string
  curveEditorExpressiveSlow: string
  curveEditorFastEffects: string
  curveEditorDefaultEffects: string
  curveEditorSCurve: string
  curveEditorRaise: string
  curveEditorLower: string
  curveEditorInvert: string
  /** MGradientEditor: its accessible name */
  gradientEditorLabel: string
  /** MGradientEditor: a stop's name; `{n}` */
  gradientEditorStop: string
  /** MGradientEditor: where a stop is, for screen readers; `{color}`, `{position}` (a percent) */
  gradientEditorStopValue: string
  gradientEditorColor: string
  gradientEditorPosition: string
  gradientEditorType: string
  gradientEditorLinear: string
  gradientEditorRadial: string
  gradientEditorConic: string
  gradientEditorAngle: string
  gradientEditorCenter: string
  gradientEditorShape: string
  gradientEditorEllipse: string
  gradientEditorCircle: string
  gradientEditorReverse: string
  gradientEditorDistribute: string
  gradientEditorAddStop: string
  gradientEditorRemoveStop: string
  gradientEditorPresets: string
  /** MGradientEditor: a preset without a label; `{n}` */
  gradientEditorPreset: string
  gradientEditorInvalidCss: string
  /** MSankey: the diagram's accessible name ({nodes}, {links}: how many) */
  sankeyLabel: string
  /** MSankey: what enters a node ({value}) */
  sankeyIn: string
  /** MSankey: what leaves a node ({value}) */
  sankeyOut: string
  /** MSankey: a link, for screen readers ({source}, {target}, {value}) */
  sankeyLink: string
  /** MSankey: how to move a node with the keyboard */
  sankeyMoveHint: string
  /** MFunnel: the chart's accessible name ({n} stages) */
  funnelLabel: string
  /** MFunnel: conversion from the stage before ({percent}) */
  funnelFromPrevious: string
  /** MFunnel: conversion from the first stage ({percent}) */
  funnelFromFirst: string
  /** MFunnel: how many were lost since the stage before ({value}) */
  funnelDropOff: string
  /** MFunnel: how many were gained since the stage before ({value}) */
  funnelGain: string
  /** MFunnel: legend, the period shown */
  funnelCurrent: string
  /** MFunnel: legend, the period it's compared with */
  funnelPrevious: string
  /** MActivityRings: the rings' accessible name */
  activityRingsLabel: string
  /** MActivityRings: a ring's value ({value}, {goal}, {percent}) */
  activityRingsValue: string
  /** MTransformBox: its accessible name without a `label` */
  transformBoxLabel: string
  /** MTransformBox: what kind of thing it is, for screen readers (aria-roledescription) */
  transformBoxRole: string
  /** MTransformBox: how to start editing it, read with its name */
  transformBoxActivate: string
  /** MTransformBox: its keys, read with its name while active */
  transformBoxHelp: string
  /** MTransformBox: the rotation handle */
  transformBoxRotate: string
  /** MTransformBox: announced after a move ({x}, {y}) */
  transformBoxPosition: string
  /** MTransformBox: announced after a rotation ({deg}) */
  transformBoxAngle: string
  /** MTransformBox and MImageAnnotator: the eight resize handles */
  transformBoxTop: string
  transformBoxRight: string
  transformBoxBottom: string
  transformBoxLeft: string
  transformBoxTopLeft: string
  transformBoxTopRight: string
  transformBoxBottomRight: string
  transformBoxBottomLeft: string
  /** MImageAnnotator: its accessible name without a `label` */
  imageAnnotatorLabel: string
  /** MImageAnnotator: how it is used from the keyboard, read with its name */
  imageAnnotatorHelp: string
  /** MImageAnnotator: the toolbar */
  imageAnnotatorTools: string
  /** MImageAnnotator: the group of labels (classes) */
  imageAnnotatorLabels: string
  /** MImageAnnotator: the annotations, as a list */
  imageAnnotatorList: string
  /** MImageAnnotator: the list without annotations */
  imageAnnotatorEmpty: string
  /** MImageAnnotator: the tool that selects and edits */
  imageAnnotatorSelect: string
  /** MImageAnnotator: the tool that pans */
  imageAnnotatorPan: string
  /** MImageAnnotator: a box, and the tool that draws it */
  imageAnnotatorBox: string
  /** MImageAnnotator: a polygon, and its tool */
  imageAnnotatorPolygon: string
  /** MImageAnnotator: a single point, and its tool */
  imageAnnotatorPoint: string
  /** MImageAnnotator: a hand-drawn line, and its tool */
  imageAnnotatorFreehand: string
  /** MImageAnnotator: deletes the annotation */
  imageAnnotatorDelete: string
  /** MImageAnnotator: hides an annotation */
  imageAnnotatorHide: string
  /** MImageAnnotator: shows a hidden one */
  imageAnnotatorShow: string
  /** MImageAnnotator: a polygon's corner ({n}) */
  imageAnnotatorCorner: string
  /** MImageAnnotator: adds a corner after corner {n} */
  imageAnnotatorAddCorner: string
  /** MImageAnnotator: announced while drawing a polygon ({count}) */
  imageAnnotatorCorners: string
  /** MImageAnnotator: announced after drawing one ({name}) */
  imageAnnotatorCreated: string
  /** MImageAnnotator: announced after deleting one ({name}) */
  imageAnnotatorDeleted: string
  /** MImageAnnotator: closes the polygon being drawn */
  imageAnnotatorFinish: string
  /** MImageAnnotator: the image didn't load */
  imageAnnotatorError: string
  /** MDurationField: the text isn't a duration */
  durationFieldInvalid: string
  /** MDurationField: the accessible name of the quick options */
  durationFieldOptions: string
  /** MInlineEdit: the edit button and what a screen reader hears after the text */
  inlineEditEdit: string
  /** MInlineEdit: the same, with its `label` ({label}) */
  inlineEditEditLabel: string
  /** MInlineEdit: shown when there is no text */
  inlineEditPlaceholder: string
  inlineEditSave: string
  /** MInlineEdit: announced while an async save runs */
  inlineEditSaving: string
  /** MInlineEdit: the save failed without a message of its own */
  inlineEditSaveFailed: string
  /** MTextClamp: shows the rest of the text */
  textClampMore: string
  /** MTextClamp: cuts the text again */
  textClampLess: string
  /** MEqualizer: the accessible name without a title */
  equalizerLabel: string
  equalizerPreset: string
  equalizerCustom: string
  equalizerReset: string
  equalizerPreamp: string
  /** MEqualizer: the text under the preamp slider, short */
  equalizerPreampShort: string
  /** MEqualizer: how the keys work, for screen readers */
  equalizerHint: string
  /** MEqualizer: the built-in presets */
  equalizerFlat: string
  equalizerBassBoost: string
  equalizerTrebleBoost: string
  equalizerVocal: string
  equalizerRock: string
  equalizerPop: string
  equalizerJazz: string
  equalizerClassical: string
  equalizerElectronic: string
  equalizerAcoustic: string
  equalizerSpoken: string
  /** MTreemap: accessible name when no `label` is given */
  treemapLabel: string
  /** MTreemap / MSunburst: the whole, when the data has no root node with a name */
  treemapAll: string
  /** MTreemap / MSunburst: the small nodes grouped together */
  treemapOther: string
  /** MTreemap / MSunburst: the part of a parent's value its children don't add up to */
  treemapRest: string
  /** MTreemap / MSunburst: a node for screen readers ({label}, {value}, {share} a percentage, {parent}) */
  treemapItem: string
  /** MTreemap / MSunburst: announced after zooming ({label}, {value}, {count} children) */
  treemapView: string
  /** MSunburst: accessible name when no `label` is given */
  sunburstLabel: string
  /** MSunburst: the button in the middle ({label}, the level it goes back to) */
  sunburstBack: string
  /** MHeatmap: accessible name when no `label` is given */
  heatmapLabel: string
  /** MHeatmap: a cell without a value */
  heatmapNoData: string
  /** MHeatmap: header of the row and column totals */
  heatmapTotal: string
  /** MHeatmap: header of the row and column averages */
  heatmapAverage: string
  /** MHeatmap: a cell for screen readers and the tooltip ({y} row, {x} column, {value}) */
  heatmapCell: string
  /** MWaveform: accessible name */
  waveformLabel: string
  waveformLoading: string
  waveformError: string
  waveformRetry: string
  /** MWaveform: a region without a label */
  waveformRegion: string
  /** MWaveform: a region's or the trim's times */
  waveformRange: string
  /** MWaveform: a region's edges ({name}: its label) */
  waveformStart: string
  waveformEnd: string
  waveformTrimStart: string
  waveformTrimEnd: string
  /** MWaveform: read after the times of a region that repeats */
  waveformLoop: string
  /** MKeyframeTimeline: accessible name */
  keyframesLabel: string
  keyframesPlayhead: string
  keyframesPlay: string
  keyframesPause: string
  keyframesToStart: string
  keyframesToEnd: string
  keyframesPrevious: string
  keyframesNext: string
  keyframesLoop: string
  /** MKeyframeTimeline: the toggle for snapping to frames and keys */
  keyframesSnap: string
  keyframesAdd: string
  keyframesDelete: string
  keyframesEasing: string
  keyframesFit: string
  keyframesExpand: string
  keyframesCollapse: string
  keyframesLock: string
  keyframesUnlock: string
  keyframesMute: string
  keyframesUnmute: string
  keyframesHide: string
  keyframesShow: string
  /** MKeyframeTimeline: a keyframe, read out */
  keyframesKey: string
  keyframesKeyValue: string
  keyframesClip: string
  keyframesLoopStart: string
  keyframesLoopEnd: string
  /** MKeyframeTimeline: the easing menu */
  keyframesLinear: string
  keyframesEase: string
  keyframesEaseIn: string
  keyframesEaseOut: string
  keyframesEaseInOut: string
  /** MKeyframeTimeline: the easing that keeps the value until the next key */
  keyframesHold: string
  keyframesCustom: string
  /** MKeyframeTimeline: announced after moving keys with the keyboard */
  keyframesMoved: string
  keyframesDeleted: string
  keyframesEmpty: string
}

export const defaultLocale: M3Locale = {
  lang: 'en',

  search: 'Search...',
  noResults: 'No results',
  close: 'Close',
  menu: 'Menu',
  cancel: 'Cancel',
  confirm: 'Confirm',
  loading: 'Loading',

  previous: 'Previous',
  next: 'Next',
  today: 'Today',
  more: 'more',
  navigationMenu: 'Navigation menu',

  selectedCount: '{count} selected',
  recordCount: '{count, plural, one {# record} other {# records}}',
  expand: 'Expand',
  collapse: 'Collapse',
  clear: 'Clear',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  increase: 'Increase',
  decrease: 'Decrease',
  columns: 'Columns',
  exportCsv: 'Export CSV',
  noGroup: 'No group',

  finish: 'Finish',
  tourSkipStep: 'Skip step',
  tourNotNow: 'Not now',
  tourResume: 'Resume',
  tourMinimize: 'Minimize',
  tourGotIt: 'Got it',
  tourPaused: 'Tour paused',
  tourStepOf: 'Step {step} of {total}',
  tourNew: 'New: {title}',
  tourChecklistTitle: 'Getting started',
  tourChecklistProgress: '{done} of {total} done',

  dropText: 'Drop files here or',
  selectText: 'browse',
  maxSizePrefix: 'Max.',
  remove: 'Remove',

  selectDate: 'Select date',
  ok: 'OK',
  dateToggleInput: 'Switch to text input',
  dateToggleCalendar: 'Switch to calendar',
  dateSwitchToYear: 'Switch to selecting a year',
  dateSwitchToMonth: 'Switch to selecting a month',
  dateSwitchToDay: 'Switch to selecting a day',
  heatmapLess: 'Less',
  heatmapMore: 'More',
  meterRemaining: 'Remaining',
  meterUsedOf: '{used} of {max}',
  phoneCountry: 'Country',
  phoneSearchCountry: 'Search country',
  phoneInvalid: 'Incomplete phone number',
  dateInputLabel: 'Date',
  selectTime: 'Select time',
  timeHourSelection: 'Select hour',
  timeMinuteSelection: 'Select minutes',
  timePeriodToggle: 'Select AM or PM',
  timeToggleKeyboard: 'Switch to text input mode',
  timeToggleDial: 'Switch to clock mode',
  timeToggleScroll: 'Switch to scroll mode',
  enterTime: 'Enter time',
  timeHourValue: "{n} o'clock",
  timeHour24Value: '{n} hours',
  timeMinuteValue: '{n} minutes',
  timeHourLabel: 'Hour',
  timeMinuteLabel: 'Minute',
  sheetExpand: 'Expand bottom sheet',
  sheetCollapse: 'Collapse bottom sheet',
  sheetDismiss: 'Dismiss bottom sheet',
  bottomSheet: 'Bottom sheet',
  sideSheet: 'Side sheet',
  seekBar: 'Seek',
  seekBarValue: '{position} of {duration}',
  seekBarShowRemaining: 'Show remaining time',
  seekBarShowDuration: 'Show total time',
  selectRange: 'Select range',
  pickStart: 'Select start',
  pickEnd: 'Select end',
  dateRangeStart: 'Start date',
  dateRangeEnd: 'End date',
  dateRangeSave: 'Save',
  dateInRange: 'In range',
  datePickerHeadline: 'Selected date',
  dateInputHeadline: 'Entered date',
  dateRangeInputTitle: 'Enter dates',
  dateInputInvalidPattern: 'Date does not match expected pattern: {pattern}',
  dateInputInvalidYearRange: 'Date out of expected year range {start} - {end}',
  dateInputNotAllowed: 'Date not allowed: {date}',
  dateRangeInputInvalid: 'Invalid date range input',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  previousYear: 'Previous year',
  nextYear: 'Next year',
  selectColor: 'Select color',
  colorHue: 'Hue',
  colorSaturation: 'Saturation',
  colorBrightness: 'Brightness',
  colorAlpha: 'Opacity',
  colorEyedropper: 'Pick a color from the screen',
  colorOriginal: 'Original color',
  colorFormat: 'Color format',
  colorRecent: 'Recent',
  colorPresets: 'Presets',

  dayView: 'Day',
  weekView: 'Week',
  allDay: 'All day',
  monthView: 'Month',
  agendaView: 'Agenda',
  calendarNoEvents: 'No events',
  calendarEventCount: '{count} events',
  calendarViewLabel: 'Calendar view',
  emojiSearch: 'Search emoji',
  emojiNoResults: 'No emoji found',
  emojiRecent: 'Recently used',
  emojiSkinTone: 'Skin tone',
  emojiSkinTones: 'No skin tone|Light|Medium-light|Medium|Medium-dark|Dark',
  emojiCategorySmileys: 'Smileys',
  emojiCategoryGestures: 'Gestures',
  emojiCategoryPeople: 'People',
  emojiCategoryAnimals: 'Animals',
  emojiCategoryNature: 'Nature',
  emojiCategoryFood: 'Food & drink',
  emojiCategoryActivities: 'Activities',
  emojiCategoryTravel: 'Travel & places',
  emojiCategoryObjects: 'Objects',
  emojiCategorySymbols: 'Symbols',
  emojiCategoryFlags: 'Flags',
  emojiName: 'Emoji {emoji}',

  available: 'Available',
  selected: 'Selected',
  noItems: 'No items',
  moveAllRight: 'Move all right',
  moveRight: 'Move selected right',
  moveLeft: 'Move selected left',
  moveAllLeft: 'Move all left',

  searchCommand: 'Search command...',
  navigateHint: 'navigate',
  selectHint: 'select',
  openHint: 'open',
  closeHint: 'close',

  loadingMore: 'Loading...',
  noMoreItems: 'No more items',

  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  highlight: 'Highlight',
  bulletList: 'Bullet list',
  orderedList: 'Ordered list',
  blockquote: 'Blockquote',
  code: 'Code',
  alignLeft: 'Align left',
  alignCenter: 'Align center',
  alignRight: 'Align right',
  undo: 'Undo',
  redo: 'Redo',
  link: 'Link',
  image: 'Image',
  paragraph: 'Paragraph',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  insertLink: 'Insert link',
  insertImage: 'Insert image',
  imageUrlLabel: 'Image URL',
  insert: 'Insert',

  jsonValid: 'Valid',
  jsonInvalid: 'Invalid',
  jsonFormat: 'Format',
  jsonMinify: 'Minify',

  jsonElements: '{count, plural, one {# element} other {# elements}}',
  jsonFields: '{count, plural, one {# field} other {# fields}}',

  // Result
  resultSuccessTitle: 'Success',
  resultSuccessDesc: 'The action was completed successfully.',
  resultErrorTitle: 'Something went wrong',
  resultErrorDesc: 'An unexpected error occurred. Please try again.',
  resultWarningTitle: 'Warning',
  resultWarningDesc: 'Something needs your attention.',
  resultInfoTitle: 'Information',
  resultInfoDesc: 'Here is something you should know.',
  result404Title: 'Page not found',
  result404Desc: 'The page you are looking for does not exist or has been moved.',
  result403Title: 'Access denied',
  result403Desc: 'You don\'t have permission to view this resource.',
  result500Title: 'Server error',
  result500Desc: 'The server could not process the request.',

  // Chat bubble
  chatTyping: 'Typing…',
  chatRecordingAudio: 'Recording audio…',
  aiPromptPlaceholder: 'Ask anything',
  aiSend: 'Send',
  aiStop: 'Stop generating',
  aiAttach: 'Attach files',
  aiRemoveAttachment: 'Remove {name}',
  aiDropFiles: 'Drop files to attach',
  aiModel: 'Model',
  aiCharCount: '{count} of {max} characters',
  aiCommands: 'Commands',
  aiAssistant: 'Assistant',
  aiYou: 'You',
  aiRegenerate: 'Regenerate',
  aiGoodResponse: 'Good response',
  aiBadResponse: 'Bad response',
  aiThinking: 'Thinking…',
  aiThoughtFor: 'Thought for {duration}',
  aiToolRunning: 'Running {name}',
  aiToolDone: 'Ran {name}',
  aiToolError: '{name} failed',
  aiArguments: 'Arguments',
  aiResult: 'Result',
  aiJumpToLatest: 'Jump to latest',
  aiSuggestions: 'Suggestions',
  aiSearchModels: 'Search models',
  aiNoModels: 'No models match',
  aiContextWindow: '{size} context',
  aiCapVision: 'Vision',
  aiCapTools: 'Tools',
  aiCapReasoning: 'Reasoning',
  aiCapAudio: 'Audio',
  aiCapCode: 'Code',
  aiCapWeb: 'Web search',
  aiSpeedLevel: 'Speed {level} of 3',
  aiCostLevel: 'Cost {level} of 3',
  aiTokensUsed: '{used} of {limit} tokens',
  aiTokensLeft: '{count} left',
  aiTokensOver: '{count} over the limit',
  aiTokenSystem: 'System',
  aiTokenHistory: 'History',
  aiTokenAttachments: 'Attachments',
  aiTokenOutput: 'Output',
  aiContextNearLimit: 'Near the context limit',
  aiSources: 'Sources',
  aiSourceN: 'Source {n}: {title}',
  aiOpenLink: 'Open link',
  aiApprovalTitle: 'Allow {name}?',
  aiApprove: 'Approve',
  aiDeny: 'Deny',
  aiAlwaysAllow: 'Always allow',
  aiEditArgs: 'Edit arguments',
  aiInvalidJson: 'Not valid JSON',
  aiApproved: 'Approved',
  aiDenied: 'Denied',
  aiAlwaysAllowed: 'Always allowed',
  aiRiskLow: 'Low risk',
  aiRiskMedium: 'Medium risk',
  aiRiskHigh: 'High risk',
  aiResponseN: 'Response {n}',
  aiPreferThis: 'This one is better',
  aiPreferred: 'Preferred',
  aiRateResponse: 'Rate {label}',
  aiBranch: 'Branch {index} of {count}',
  aiPrevBranch: 'Previous branch',
  aiNextBranch: 'Next branch',
  aiConversationTree: 'Conversation branches',
  aiStatusIdle: 'Idle',
  aiStatusPending: 'Pending',
  aiStatusRunning: 'Running',
  aiStatusDone: 'Done',
  aiStatusError: 'Failed',
  aiStatusSkipped: 'Skipped',
  aiStepsProgress: '{done} of {total} steps',
  aiLogs: 'Logs',
  aiRetry: 'Retry',
  aiSkip: 'Skip',
  aiMarkDone: 'Mark as done',
  aiAgentGraph: 'Agent run',

  // Drag & drop list ({pos}/{total} are replaced at runtime)
  reorderHandle: 'Reorder',
  reorderGrabbed: 'Item grabbed, position {pos} of {total}. Use the arrow keys to move it, Space to drop it, Escape to cancel.',
  reorderMoved: 'Moved to position {pos} of {total}.',
  reorderDropped: 'Item dropped at position {pos} of {total}.',
  reorderCancelled: 'Reorder cancelled.',
  reorderTabsHint: 'Press Control+Shift with the arrow keys, Home or End to move this tab.',

  // Transfer list (panes)
  selectAll: 'Select all',
  clearSearch: 'Clear search',

  // Kanban ({column}/{pos}/{total} are replaced at runtime)
  kanbanMoved: 'Moved to {column}, position {pos} of {total}.',
  windowMinimize: 'Minimize',
  windowMaximize: 'Maximize',
  windowRestore: 'Restore',
  menuBarLabel: 'Menu bar',
  appMenuLabel: 'Application menu',
  // MPagination ({from}/{to}/{total} and {page}/{pages} are replaced at runtime)
  paginationRange: '{from}–{to} of {total}',
  paginationPage: 'Page {page} of {pages}',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  firstPage: 'First page',
  lastPage: 'Last page',
  goToPage: 'Page {page}',
  pagination: 'Pagination',
  opensInNewTab: 'opens in a new tab',
  carousel: 'Carousel',
  carouselItem: '{index} of {count}',
  sparklineSummary: 'From {first} to {last}, low {min}, high {max}',
  sliderRangeStart: 'Range start',
  sliderRangeEnd: 'Range end',
  // MMap (maplibre controls)
  mapTitle: 'Map',
  mapMarker: 'Map marker',
  mapZoomIn: 'Zoom in',
  mapZoomOut: 'Zoom out',
  mapResetBearing: 'Reset bearing to north',
  mapFindMyLocation: 'Find my location',
  mapLocationNotAvailable: 'Location not available',
  mapEnterFullscreen: 'Enter fullscreen',
  mapExitFullscreen: 'Exit fullscreen',
  mapToggleAttribution: 'Toggle attribution',
  mapFeedback: 'Map feedback',
  mapCtrlScroll: 'Use Ctrl + scroll to zoom the map',
  mapCmdScroll: 'Use ⌘ + scroll to zoom the map',
  mapTwoFingers: 'Use two fingers to move the map',
  mapLayers: 'Layers',
  mapSearchLayers: 'Search layers',
  mapNoLayers: 'No layers',
  mapShowLayer: 'Show layer',
  mapHideLayer: 'Hide layer',
  mapOpacity: 'Opacity',
  mapClusterZoom: '{count} places, zoom in',
  mapDownload: 'Download',
  mapNoBaseLayer: 'No base layer',
  mapHoverInfo: 'Info on hover',
  mapNoValue: 'Not available',
  mapMeasureDistance: 'Measure distance',
  mapMeasureArea: 'Measure area',
  mapClearMeasurements: 'Clear measurements',
  mapDeleteMeasurement: 'Delete measurement',
  mapDrawPoint: 'Draw a point',
  mapDrawLine: 'Draw a line',
  mapDrawPolygon: 'Draw a polygon',
  mapDeleteFeature: 'Delete the selected shape',
  mapTotal: 'Total',
  mapSearchPlaces: 'Search places',
  mapAddress: 'Address',
  mapPressEnterToSearch: 'Press Enter to search',
  mapSearching: 'Searching…',
  mapNoPlaces: 'No places found',
  mapRouteStop: 'Stop',
  mapRouteVehicle: 'Vehicle',
  spreadsheet: 'Spreadsheet',
  spreadsheetFormula: 'Formula',
  spreadsheetName: 'Name box',
  formSubmit: 'Submit',
  formBuilderEdit: 'Edit',
  formBuilderPreview: 'Preview',
  formBuilderJson: 'JSON',
  formBuilderAddField: 'Add a field',
  formBuilderEmpty: 'No fields yet: add one from the list',
  formBuilderForm: 'Form',
  formBuilderTitle: 'Title',
  formBuilderDescription: 'Description',
  formBuilderSubmitLabel: 'Submit button text',
  formBuilderLabel: 'Label',
  formBuilderName: 'Name (key)',
  formBuilderPlaceholder: 'Placeholder',
  formBuilderHint: 'Help text',
  formBuilderRequired: 'Required',
  formBuilderWidth: 'Width',
  formBuilderWidthFull: 'Full',
  formBuilderWidthHalf: 'Half',
  formBuilderWidthThird: 'Third',
  formBuilderWidthTwoThirds: 'Two thirds',
  formBuilderOptions: 'Options, one per line (label or label=value)',
  formBuilderMin: 'Minimum',
  formBuilderMax: 'Maximum',
  formBuilderStep: 'Step',
  formBuilderMinLength: 'Minimum length',
  formBuilderMaxLength: 'Maximum length',
  formBuilderPattern: 'Pattern (regular expression)',
  formBuilderPatternMessage: 'Message when it doesn’t match',
  formBuilderRows: 'Lines',
  formBuilderShowWhen: 'Show only when',
  formBuilderAlways: 'Always',
  formBuilderEquals: 'is',
  formBuilderDuplicate: 'Duplicate',
  formBuilderDelete: 'Delete',
  formBuilderCopy: 'Copy',
  formBuilderCopied: 'Copied',
  codeCopy: 'Copy code',
  codeCopied: 'Copied',
  codeCursor: 'Ln {line}, Col {col}',
  codeFoldLine: 'Fold line',
  codeUnfoldLine: 'Unfold line',
  codeFoldedCode: 'Folded code',
  codeFoldedLines: 'Folded lines',
  terminalTitle: 'Terminal',
  codeUnfoldedLines: 'Unfolded lines',
  codeLineRangeTo: 'to',
  paneResize: 'Pane expansion drag handle',
  paneSplitState: 'Current pane split, {anchor}',
  paneSplitAction: 'Change pane split to {anchor}',
  paneAnchorPercent: '{n} percent',
  paneAnchorFromStart: '{n} pixels from start',
  paneAnchorFromEnd: '{n} pixels from end',
  panePartiallyExpand: 'Partially expand',
  paneExpanded: 'Expanded',
  paneCollapsed: 'Collapsed',
  panePartiallyExpanded: 'Partially expanded',
  panePrimary: 'Primary pane',
  paneSecondary: 'Secondary pane',
  paneTertiary: 'Tertiary pane',
  commentPlaceholder: 'Add a comment…',
  commentReplyTo: 'Reply to {name}…',
  commentReply: 'Reply',
  commentEdit: 'Edit',
  commentDelete: 'Delete',
  commentSave: 'Save',
  commentSend: 'Send',
  commentEdited: 'edited',
  commentActions: 'Comment actions',
  commentShowReply: 'View 1 reply',
  commentShowReplies: 'View {count} replies',
  commentHideReplies: 'Hide replies',
  reactionAdd: 'Add reaction',
  reactionCount: '{emoji}: {count}',
  avatarGroupMore: '{count} more',
  formBuilderSubmitted: 'Submitted values',
  formBuilderSelectField: 'Select a field to edit it',
  formBuilderOption: 'Option {n}',
  formFieldText: 'Text',
  formFieldEmail: 'Email',
  formFieldPassword: 'Password',
  formFieldTel: 'Phone (plain)',
  formFieldUrl: 'Link',
  formFieldTextarea: 'Long text',
  formFieldNumber: 'Number',
  formFieldSelect: 'Dropdown',
  formFieldAutocomplete: 'Searchable list',
  formFieldRadio: 'Single choice',
  formFieldCheckbox: 'Checkbox',
  formFieldSwitch: 'Switch',
  formFieldDate: 'Date',
  formFieldTime: 'Time',
  formFieldSlider: 'Slider',
  formFieldRating: 'Rating',
  formFieldPhone: 'Phone with country',
  formFieldHeading: 'Heading',
  formFieldDivider: 'Divider',
  pdfSignSignature: 'Signature',
  pdfSignInitials: 'Initials',
  pdfSignName: 'Name',
  pdfSignDate: 'Date',
  pdfSignText: 'Text',
  pdfSignCheckbox: 'Checkbox',
  pdfSignHere: 'Sign here',
  pdfSignNext: 'Next field',
  pdfSignFinish: 'Finish',
  pdfSignProgress: '{done} of {total} fields',
  pdfSignDraw: 'Draw',
  pdfSignTypeIt: 'Type',
  pdfSignAdopt: 'Sign',
  pdfSignAddField: 'Add a field',
  pdfSignRequired: 'Required',
  pdfSignDelete: 'Delete field',
  pdfSignComplete: 'Every field is filled',
  trackingArrives: 'Arrives {time}',
  trackingArrivingNow: 'Arriving now',
  trackingDelivered: 'Delivered',
  trackingDelayed: 'Delayed',
  trackingCanceled: 'Canceled',
  trackingShowDetails: 'Show details',
  trackingHideDetails: 'Hide details',
  filterMatchAll: 'All',
  filterMatchAny: 'Any',
  filterAddCondition: 'Add condition',
  filterAddGroup: 'Add group',
  filterRemoveCondition: 'Remove condition',
  filterRemoveGroup: 'Remove group',
  filterField: 'Field',
  filterOperator: 'Operator',
  filterValue: 'Value',
  filterFrom: 'From',
  filterTo: 'To',
  filterNoConditions: 'No conditions: every row matches',
  filterOpContains: 'contains',
  filterOpNotContains: "doesn't contain",
  filterOpEquals: 'is',
  filterOpNotEquals: 'is not',
  filterOpStartsWith: 'starts with',
  filterOpEndsWith: 'ends with',
  filterOpGt: 'greater than',
  filterOpGte: 'at least',
  filterOpLt: 'less than',
  filterOpLte: 'at most',
  filterOpBetween: 'between',
  filterOpIn: 'is any of',
  filterOpNotIn: 'is none of',
  filterOpIsTrue: 'is yes',
  filterOpIsFalse: 'is no',
  filterOpIsEmpty: 'is empty',
  filterOpIsNotEmpty: 'is not empty',
  filterOpAfter: 'is after',
  filterOpBefore: 'is before',
  cronExpression: 'Cron expression',
  cronInvalid: 'Not a valid cron expression',
  cronNextRuns: 'Next runs',
  cronFreqMinutes: 'Every few minutes',
  cronFreqHourly: 'Hourly',
  cronFreqDaily: 'Daily',
  cronFreqWeekly: 'Weekly',
  cronFreqMonthly: 'Monthly',
  cronFreqCustom: 'Custom',
  cronEvery: 'Every (minutes)',
  cronMinute: 'Minute',
  cronTime: 'Time',
  cronDayOfMonth: 'Day of the month',
  cronEveryMinute: 'Every minute',
  cronEveryNMinutes: 'Every {n} minutes',
  cronHourlyAt: 'At minute {m} of every hour',
  cronAt: 'At {time}',
  cronAtOne: 'At {time}',
  cronEveryNHoursAt: 'Every {n} hours, at minute {m}',
  cronMinutesOfHours: 'At minutes {minutes} of hours {hours}',
  cronOnDaysOfMonth: 'on day {days} of the month',
  cronInMonths: 'in {months}',
  cronRange: '{from} to {to}',
  country: 'Country',
  timeZone: 'Time zone',
  cameraStart: 'Turn on camera',
  cameraStarting: 'Starting camera…',
  cameraCapture: 'Take photo',
  cameraRetake: 'Retake',
  cameraUsePhoto: 'Use photo',
  cameraSwitch: 'Switch camera',
  cameraDenied: 'Camera access was denied. Allow it in the browser to continue.',
  cameraUnavailable: 'No camera available',
  cameraUnsupported: "This browser can't use the camera",
  cameraFailed: "The camera couldn't start",
  qrHint: 'Point the camera at a code',
  qrUnsupported: "This browser can't read codes",
  recorderStart: 'Record',
  recorderStop: 'Stop',
  recorderPause: 'Pause',
  recorderResume: 'Resume',
  recorderDiscard: 'Discard',
  recorderUse: 'Use recording',
  recorderPlay: 'Play',
  recorderPausePlayback: 'Pause',
  recorderRecording: 'Recording',
  micDenied: 'Microphone access was denied. Allow it in the browser to continue.',
  micUnavailable: 'No microphone available',
  micUnsupported: "This browser can't record audio",
  dashGrabbed: 'Picked up {name}. Arrows move it, Shift and arrows resize it, Space drops it, Escape cancels.',
  dashPlaced: '{name}: column {x}, row {y}, {w} by {h}',
  dashDropped: '{name} dropped',
  dashCancelled: 'Move cancelled',
  dashResize: 'Resize',
  diffUnchanged: 'Show {n} unchanged lines',
  diffSplit: 'Side by side',
  diffUnified: 'Unified',
  diffNoChanges: 'No changes',
  notifTitle: 'Notifications',
  notifMarkAllRead: 'Mark all as read',
  notifAll: 'All',
  notifUnread: 'Unread',
  notifEmpty: "You're all caught up",
  notifToday: 'Today',
  notifYesterday: 'Yesterday',
  slotPickDay: 'Pick a day to see the available times',
  slotNoTimes: 'No times available on this day',
  slotTimesFor: 'Available times for {date}',
  slotTimezone: 'Times shown in {zone}',
  slotLoading: 'Loading available times',
  slotBooked: 'Booked',
  slotPrevDays: 'Previous days',
  slotNextDays: 'Next days',
  transactionsEmpty: 'No transactions yet',
  transactionPending: 'Pending',
  transactionDayTotal: 'Total for the day',
  budgetSpentOf: '{spent} of {budget}',
  budgetLeft: '{amount} left',
  budgetOver: '{amount} over budget',
  cardWalletLabel: 'Payment cards',
  cardWalletCard: '{brand} ending in {last4}',
  cardWalletExpires: 'Expires {date}',
  cardWalletFlip: 'Turn the card over',
  cardWalletGoTo: 'Go to card {index}',
  notifDismiss: 'Dismiss',
  notifMarkRead: 'Mark as read',
  notifMarkUnread: 'Mark as unread',
  timelineShowMore: 'Show {count} more',
  timelineShowLess: 'Show less',
  mediaPlayer: 'Media player',
  mediaPlay: 'Play',
  mediaPause: 'Pause',
  mediaReplay: 'Replay',
  mediaSeekBack: 'Back {seconds} seconds',
  mediaSeekForward: 'Forward {seconds} seconds',
  mediaSeconds: '{seconds} seconds',
  mediaMute: 'Mute',
  mediaUnmute: 'Unmute',
  mediaVolume: 'Volume',
  mediaFullscreen: 'Full screen',
  mediaExitFullscreen: 'Exit full screen',
  mediaPictureInPicture: 'Picture-in-picture',
  mediaSettings: 'Settings',
  mediaSpeed: 'Playback speed',
  mediaSpeedNormal: 'Normal',
  mediaSubtitles: 'Subtitles',
  mediaSubtitlesOff: 'Off',
  mediaQuality: 'Quality',
  mediaQualityAuto: 'Auto',
  mediaLive: 'Live',
  mediaError: 'This media can\'t be played',
  mediaRepeat: 'Repeat',
  mediaRepeatOne: 'Repeat one',
  mediaShuffle: 'Shuffle',
  pdfViewer: 'PDF viewer',
  pdfThumbnails: 'Pages',
  pdfOutline: 'Contents',
  pdfPage: 'Page',
  pdfZoom: 'Zoom',
  pdfZoomIn: 'Zoom in',
  pdfZoomOut: 'Zoom out',
  pdfFitWidth: 'Fit to width',
  pdfFitPage: 'Fit page',
  pdfSearch: 'Find in document',
  pdfSearchPrevious: 'Previous match',
  pdfSearchNext: 'Next match',
  pdfMatchCount: '{current} of {total}',
  pdfNoMatches: 'No matches',
  pdfMore: 'More options',
  moreOptions: 'More options',
  pdfRotate: 'Rotate',
  pdfDownload: 'Download',
  pdfPrint: 'Print',
  pdfFullscreen: 'Full screen',
  pdfExitFullscreen: 'Exit full screen',
  pdfPassword: 'This document is password protected',
  pdfPasswordLabel: 'Password',
  pdfWrongPassword: 'Wrong password',
  pdfOpen: 'Open',
  pdfError: 'This PDF can\'t be opened',
  pdfLoading: 'Loading document',
  pdfAnnotate: 'Annotate',
  pdfSelect: 'Select',
  pdfHighlight: 'Highlight',
  pdfNote: 'Note',
  pdfDraw: 'Draw',
  pdfEraser: 'Eraser',
  pdfInkWidth: 'Line width {n} pt',
  pdfColor: 'Color',
  pdfUndo: 'Undo',
  pdfCopy: 'Copy',
  pdfDelete: 'Delete',
  pdfNotePlaceholder: 'Write a note',
  pdfAddComment: 'Add a comment',
  flowCanvas: 'Diagram',
  flowNode: 'node',
  flowEdge: 'Connection from {source} to {target}',
  flowZoomIn: 'Zoom in',
  flowZoomOut: 'Zoom out',
  flowFitView: 'Fit view',
  flowLock: 'Lock',
  flowUnlock: 'Unlock',
  flowUndo: 'Undo',
  flowRedo: 'Redo',
  flowMinimap: 'Mini map',
  flowMoved: '{label} moved',
  flowConnected: 'Connected {source} to {target}',
  flowDeleted: '{count} deleted',
  flowDeleteEdge: 'Delete connection',
  flowDelete: 'Delete',
  connectionPicked: '{port} picked. Choose a port to connect it to, or press Escape to cancel',
  connectionInvalid: "{source} can't connect to {target}",
  connectionCancelled: 'Connection cancelled',
  connectionRemoved: 'Disconnected {source} from {target}',
  ganttChart: 'Gantt chart',
  ganttTask: 'Task',
  ganttStart: 'Start',
  ganttEnd: 'End',
  ganttDuration: 'Duration',
  ganttProgress: 'Progress',
  ganttDays: '{n} d',
  ganttHours: '{n} h',
  ganttMilestone: 'Milestone',
  ganttQuarter: 'Q{n}',
  ganttToday: 'Today',
  ganttZoomIn: 'Zoom in',
  ganttZoomOut: 'Zoom out',
  ganttExpandAll: 'Expand all',
  ganttCollapseAll: 'Collapse all',
  ganttExpand: 'Expand',
  ganttCollapse: 'Collapse',
  ganttUndo: 'Undo',
  ganttRedo: 'Redo',
  ganttScaleHour: 'Hours',
  ganttScaleDay: 'Days',
  ganttScaleWeek: 'Weeks',
  ganttScaleMonth: 'Months',
  ganttScaleQuarter: 'Quarters',
  ganttScaleYear: 'Years',
  ganttMoved: '{name}: {start} to {end}',
  ganttProgressSet: '{name}: {progress}% done',
  ganttLinked: '{from} linked to {to}',
  ganttUnlink: 'Remove dependency',
  ganttDeleted: '{count} deleted',
  ganttDelete: 'Delete',
  ganttReordered: '{name} moved to row {pos}',
  ganttSlack: 'Slack: {n} d',
  ganttCritical: 'Critical',
  ganttBaseline: 'Baseline',
  ganttEmpty: 'No tasks yet',
  ganttResize: 'Resize the task list',
  ganttFit: 'Fit everything',
  ganttShowList: 'Show task list',
  ganttHideList: 'Hide task list',
  timelineResource: 'Resource',
  timelineConflict: 'Overlaps another booking',
  timelineMoved: '{title}: {resource}, {start} to {end}',
  timelineEmpty: 'No resources',
  cropArea: 'Crop area',
  cropRotateLeft: 'Rotate left',
  cropRotateRight: 'Rotate right',
  cropFlip: 'Flip horizontally',
  cropReset: 'Reset',
  cropFree: 'Free',
  drawCanvas: 'Drawing canvas',
  drawTools: 'Drawing tools',
  drawMore: 'More tools',
  drawSelect: 'Select',
  drawPan: 'Pan',
  drawPen: 'Pen',
  drawBrush: 'Brush',
  drawMarker: 'Marker',
  drawHighlighter: 'Highlighter',
  drawEraser: 'Eraser',
  drawStrokeEraser: 'Stroke eraser',
  drawLine: 'Line',
  drawArrow: 'Arrow',
  drawRect: 'Rectangle',
  drawEllipse: 'Ellipse',
  drawText: 'Text',
  drawFill: 'Fill',
  drawColor: 'Color',
  floorPlan: 'Floor plan',
  dashboardDraggable: 'draggable',
  floorSeats: '{n} seats',
  floorRotate: 'Rotate',
  floorTools: 'Floor plan tools',
  floorMove: 'Move',
  floorDrawWall: 'Wall',
  floorDrawZone: 'Zone',
  floorAddTable: 'Add a table',
  floorAddDecor: 'Add decor',
  floorDuplicate: 'Duplicate',
  floorDelete: 'Delete',
  floorUndo: 'Undo',
  floorRedo: 'Redo',
  floorLabel: 'Label',
  floorSeatsField: 'Seats',
  floorShape: 'Shape',
  floorRound: 'Round',
  floorSquare: 'Square',
  floorLong: 'Long',
  floorAngle: 'Angle',
  floorFlip: 'Flip',
  floorZoomIn: 'Zoom in',
  floorZoomOut: 'Zoom out',
  floorZoomFit: 'Whole plan',
  floorZoomControls: 'Zoom',
  floorFullscreen: 'Full screen',
  floorExitFullscreen: 'Exit full screen',
  floorOverlaps: 'Overlaps another table',
  floorSeatN: 'Seat {n}',
  floorDrawShape: 'Zone of any shape',
  floorShapeHint: 'Drag its corners; double-click an edge for a new corner, Delete removes the picked one',
  floorColor: 'Color',
  floorThickness: 'Thickness',
  floorWidth: 'Width',
  floorHeight: 'Height',
  floorMerge: 'Merge tables',
  floorSplit: 'Split',
  floorNothingPicked: 'Pick a table, a zone, a wall or decor to change it',
  floorNothingPickedNoTables: 'Pick a zone, a wall or decor to change it',
  floorLocked: 'Locked',
  floorArrange: 'Arrange',
  floorAlignLeft: 'Align left edges',
  floorAlignCenter: 'Align centers (horizontal)',
  floorAlignRight: 'Align right edges',
  floorAlignTop: 'Align top edges',
  floorAlignMiddle: 'Align centers (vertical)',
  floorAlignBottom: 'Align bottom edges',
  floorDistributeH: 'Distribute horizontally',
  floorDistributeV: 'Distribute vertically',
  floorLegend: 'Table statuses',
  floorSeatsTaken: '{taken} of {total} seats taken',
  floorTablesPicked: '{n} tables picked',
  floorTableN: 'Table {label}',
  floorZone: 'Zone',
  floorWall: 'Wall',
  floorDeleteCorner: 'Delete the corner',
  floorLock: 'Lock',
  floorUnlock: 'Unlock',
  floorLockedHint: 'Locked: it doesn\'t move or resize on the plan',
  floorUnnamed: 'No name',
  floorTurnLeft: 'Turn {n}° left',
  floorTurnRight: 'Turn {n}° right',
  floorWallHint: 'Tap a corner to pick it; double-click a segment for a new corner',
  floorFinishWall: 'Finish the wall',
  floorCancel: 'Cancel',
  floorDecorDoor: 'Door',
  floorDecorWindow: 'Window',
  floorDecorPlant: 'Plant',
  floorDecorColumn: 'Column',
  floorDecorRestroom: 'Restroom',
  floorDecorKitchen: 'Kitchen',
  floorDecorRegister: 'Register',
  floorDecorStairs: 'Stairs',
  floorDecorLabel: 'Text',
  drawCustomColor: 'Custom color',
  drawSize: 'Size',
  drawUndo: 'Undo',
  drawRedo: 'Redo',
  drawDelete: 'Delete selection',
  drawLayers: 'Layers',
  drawLayer: 'Layer {n}',
  drawLayerName: 'Layer name',
  drawAddLayer: 'Add layer',
  drawDeleteLayer: 'Delete layer',
  drawShowLayer: 'Show layer',
  drawHideLayer: 'Hide layer',
  drawLockLayer: 'Lock layer',
  drawUnlockLayer: 'Unlock layer',
  drawLayerUp: 'Move layer up',
  drawLayerDown: 'Move layer down',
  compareBefore: 'Before',
  compareAfter: 'After',
  compareSlider: 'Comparison position',
  cardNumber: 'Card number',
  cardExpiry: 'Expiry (MM/YY)',
  cardCvc: 'CVC',
  cardName: 'Name on card',
  cardInvalidNumber: 'Invalid card number',
  cardInvalidExpiry: 'Invalid or expired date',
  cardInvalidCvc: 'Invalid security code',
  validationRequired: 'This field is required',
  validationInvalid: 'Invalid value',
  validationEmail: 'Enter a valid email address',
  validationUrl: 'Enter a valid URL',
  validationMinLength: 'Enter at least {min} characters',
  validationMaxLength: 'Enter at most {max} characters',
  validationMinItems: 'Choose at least {min}',
  validationMaxItems: 'Choose at most {max}',
  validationMin: 'Must be at least {min}',
  validationMax: 'Must be at most {max}',
  validationPattern: 'Invalid format',
  validationSameAs: 'Values don\'t match',
  keypadDelete: 'Delete',
  keypadClear: 'Clear',
  keypadChange: 'Change',
  keypadRemaining: 'Remaining',
  seatStage: 'Screen',
  seatAvailable: 'Available',
  seatSelected: 'Selected',
  seatOccupied: 'Occupied',
  seatLabel: 'Seat {seat}',
  receiptSubtotal: 'Subtotal',
  receiptTotal: 'Total',
  receiptPaid: 'Paid',
  receiptChange: 'Change',
  commerceFree: 'Free',
  commercePreviousPrice: 'Previous price',
  commerceOff: '{n} off',
  commerceQuantity: 'Quantity',
  commerceIncrease: 'Increase quantity',
  commerceDecrease: 'Decrease quantity',
  commerceAddToCart: 'Add to cart',
  commerceSoldOut: 'Sold out',
  commerceFavorite: 'Add to favorites',
  commerceUnfavorite: 'Remove from favorites',
  commerceReviews: '{count, plural, one {# review} other {# reviews}}',
  commerceSaveForLater: 'Save for later',
  commerceEach: '{price} each',
  commerceDiscount: 'Discount',
  commerceShipping: 'Shipping',
  commerceTax: 'Taxes',
  commerceCoupon: 'Coupon code',
  commerceApply: 'Apply',
  commerceRemoveCoupon: 'Remove coupon {code}',
  commerceItems: '{count, plural, one {# item} other {# items}}',
  commerceCheckout: 'Check out',
  configRequired: 'Required',
  configOptional: 'Optional',
  configChooseUpTo: 'Choose up to {n}',
  configChooseAtLeast: 'Choose at least {n}',
  configChooseExactly: 'Choose {n}',
  configUnavailable: 'Unavailable',
  configQuantity: 'Quantity',
  configIncrease: 'Add one',
  configDecrease: 'Remove one',
  availNight: '1 night',
  availNights: '{n} nights',
  availMinNights: 'Minimum stay: {n} nights',
  availCheckIn: 'Check-in',
  availCheckOut: 'Check-out',
  availSelectCheckIn: 'Select the check-in date',
  availSelectCheckOut: 'Select the check-out date',
  availUnavailable: 'Unavailable',
  chartOpen: 'Open',
  chartHigh: 'High',
  chartLow: 'Low',
  chartClose: 'Close',
  fabMenuToggle: 'Toggle menu',
  fabMenuClose: 'Close menu',
  chartVolume: 'Volume',
  bookPrice: 'Price',
  bookSize: 'Size',
  bookTotal: 'Total',
  bookSpread: 'Spread',
  mortgagePrice: 'Property price',
  mortgageDown: 'Down payment',
  mortgageRate: 'Interest rate (yearly %)',
  mortgageTerm: 'Term',
  mortgageYears: '{n} years',
  mortgageLoan: 'Loan amount',
  mortgageMonthly: 'Monthly payment',
  mortgageFirstPayment: 'First payment',
  mortgageLastPayment: 'Last payment',
  mortgagePrincipal: 'Principal',
  mortgageInterest: 'Interest',
  mortgageTotal: 'Total paid',
  mortgageSchedule: 'Amortization schedule',
  mortgageYear: 'Year',
  mortgageBalance: 'Balance',
  bodyFront: 'Front',
  bodyBack: 'Back',
  bodyRight: '{part}, right',
  bodyLeft: '{part}, left',
  bodyRear: '{part} (back)',
  bodyHead: 'Head',
  bodyNeck: 'Neck',
  bodyChest: 'Chest',
  bodyAbdomen: 'Abdomen',
  bodyPelvis: 'Pelvis',
  bodyShoulder: 'Shoulder',
  bodyUpperArm: 'Upper arm',
  bodyForearm: 'Forearm',
  bodyHand: 'Hand',
  bodyThigh: 'Thigh',
  bodyKnee: 'Knee',
  bodyLeg: 'Lower leg',
  bodyFoot: 'Foot',
  bodyUpperBack: 'Upper back',
  bodyLowerBack: 'Lower back',
  bodyGlute: 'Buttock',
  bodyCalf: 'Calf',
  odontoTooth: 'Tooth {n}',
  odontoUpper: 'Upper',
  odontoLower: 'Lower',
  odontoMesial: 'Mesial',
  odontoDistal: 'Distal',
  odontoBuccal: 'Buccal',
  odontoLingual: 'Lingual',
  odontoOcclusal: 'Occlusal',
  odontoCaries: 'Caries',
  odontoFilling: 'Filling',
  odontoSealant: 'Sealant',
  odontoCrown: 'Crown',
  odontoRootCanal: 'Root canal',
  odontoImplant: 'Implant',
  odontoMissing: 'Missing',
  odontoExtraction: 'To extract',
  odontoEraser: 'Eraser',
  vitalsNormal: 'Normal range',
  vitalsHigh: 'High',
  vitalsLow: 'Low',
  vitalsNoData: 'No readings',
  quizCheck: 'Check',
  quizNext: 'Next',
  quizFinish: 'Finish',
  quizCorrect: 'Correct!',
  quizIncorrect: 'Not quite',
  quizCorrectAnswer: 'Correct answer: {answer}',
  quizQuestionOf: 'Question {n} of {total}',
  quizScore: '{score} of {total} points',
  quizPassed: 'Passed',
  quizFailed: 'Not passed',
  quizRetry: 'Try again',
  quizTrue: 'True',
  quizFalse: 'False',
  quizSelectAll: 'Select all that apply',
  quizOrderHint: 'Put these in the right order',
  quizMoveUp: 'Move up',
  quizMoveDown: 'Move down',
  quizTypeAnswer: 'Your answer',
  quizTimeLeft: 'Time left',
  quizReview: 'Review answers',
  certTitle: 'Certificate of completion',
  certPresentedTo: 'This certifies that',
  certDate: 'Date',
  certId: 'Certificate ID',
  // Games (MSpinWheel, MRoulette, MRouletteTable, MSlotMachine, MDice, MCoinFlip, MScratchCard, MPlayingCard)
  gameSpin: 'Spin',
  gameSpinning: 'Spinning…',
  gameResult: 'Result: {result}',
  spinWheelLabel: 'Prize wheel',
  rouletteLabel: 'Roulette wheel',
  rouletteResult: '{number} {color}',
  rouletteRed: 'Red',
  rouletteBlack: 'Black',
  rouletteGreen: 'Green',
  rouletteTableLabel: 'Roulette table',
  rouletteColumn: '2 to 1',
  rouletteDozen1: '1st 12',
  rouletteDozen2: '2nd 12',
  rouletteDozen3: '3rd 12',
  rouletteLow: '1–18',
  rouletteHigh: '19–36',
  rouletteEven: 'Even',
  rouletteOdd: 'Odd',
  rouletteOnSpot: '{amount} on it',
  slotMachineLabel: 'Slot machine',
  diceRoll: 'Roll the dice',
  diceRolling: 'Rolling…',
  diceResult: 'Rolled {values} (total {total})',
  diceShowing: 'Dice showing {values}',
  healthBarLabel: 'Health',
  healthBarValue: '{value} of {max}',
  healthBarValueShield: '{value} of {max}, shield {shield}',
  xpBarLabel: 'Experience',
  xpBarLevel: 'Level {level}',
  xpBarProgress: '{xp} / {max} XP',
  xpBarLevelUp: 'Level up! Level {level}',
  coinFlip: 'Flip the coin',
  coinFlipping: 'Flipping…',
  coinHeads: 'Heads',
  coinTails: 'Tails',
  scratchHint: 'Scratch here',
  scratchReveal: 'Reveal',
  playingCardAce: 'Ace',
  playingCardJack: 'Jack',
  playingCardQueen: 'Queen',
  playingCardKing: 'King',
  playingCardJoker: 'Joker',
  playingCardSpades: 'spades',
  playingCardHearts: 'hearts',
  playingCardDiamonds: 'diamonds',
  playingCardClubs: 'clubs',
  playingCardName: '{rank} of {suit}',
  playingCardFaceDown: 'Face-down card',
  cooldownReady: 'Ready',
  cooldownRemaining: '{seconds, plural, one {# second} other {# seconds}} left',
  cooldownMinutes: '{minutes}m',
  cooldownCharges: '{count} of {max} charges',
  cooldownReadyAnnounce: '{label} ready',
  cooldownRefused: "{label} can't be used right now",
  inventoryLabel: 'Inventory',
  inventoryEmpty: 'Empty',
  inventorySlot: 'Row {row}, column {col}: {content}',
  inventoryQuantity: '{name}, {count}',
  inventoryGrabbed: '{name} picked up. Use the arrow keys to choose a slot, Space to drop it, Escape to cancel.',
  inventoryTargetMove: 'Row {row}, column {col}.',
  inventoryTargetSwap: 'Row {row}, column {col}: swap with {name}.',
  inventoryTargetStack: 'Row {row}, column {col}: stack onto {name}.',
  inventoryTargetBlocked: "Row {row}, column {col}: can't go here.",
  inventoryDropped: '{name} placed in row {row}, column {col}.',
  inventoryCancelled: 'Move cancelled.',
  equipmentLabel: 'Equipment',
  equipmentSlot: '{slot}: {content}',
  equipmentEquipped: '{name} equipped on {slot}.',
  equipmentUnequipped: '{name} removed from {slot}.',
  characterStatsLabel: 'Character',
  characterStatsPoints: '{count, plural, one {# point to spend} other {# points to spend}}',
  characterStatsIncrease: 'Raise {name}',
  characterStatsDecrease: 'Lower {name}',
  characterStatsEquipment: 'Equipment',
  gamepadLabel: 'Gamepad',
  gamepadLeftStick: 'Left stick',
  gamepadRightStick: 'Right stick',
  gamepadUp: 'Up',
  gamepadDown: 'Down',
  gamepadLeft: 'Left',
  gamepadRight: 'Right',
  gamepadStart: 'Start',
  gamepadSelect: 'Select',
  achievementLocked: 'Locked',
  achievementUnlocked: 'Unlocked',
  achievementUnlockedMsg: 'Achievement unlocked: {name}',
  achievementUnlockedOn: 'Unlocked {date}',
  achievementPoints: '{count, plural, one {# point} other {# points}}',
  achievementPercent: '{percent}% of players',
  achievementSecret: 'Secret achievement',
  achievementSecretHint: 'Keep playing to discover it.',
  achievementCommon: 'Common',
  achievementUncommon: 'Uncommon',
  achievementRare: 'Rare',
  achievementEpic: 'Epic',
  achievementLegendary: 'Legendary',
  dialogueLabel: 'Dialogue',
  dialogueHistory: 'History',
  dialogueChoices: 'Choices',
  dialogueYouChose: 'You chose: {choice}',
  questTrackerLabel: 'Quests',
  questProgress: '{done} of {total} objectives',
  questComplete: 'Quest complete',
  questCompletedMsg: '{name} complete!',
  questRewards: 'Rewards',
  questOptional: 'Optional',
  questIncrease: 'Add one: {name}',
  questDecrease: 'Remove one: {name}',
  leaderboardLabel: 'Leaderboard',
  leaderboardRow: '{rank}. {name}, {score}',
  leaderboardYou: 'You',
  leaderboardUp: 'up {count, plural, one {# place} other {# places}}',
  leaderboardDown: 'down {count, plural, one {# place} other {# places}}',
  leaderboardEmpty: 'No scores yet',
  skillTreeLabel: 'Skill tree',
  skillTreeLocked: 'Locked',
  skillTreeAvailable: 'Available',
  skillTreeUnlocked: 'Unlocked',
  skillTreeMaxed: 'Maxed out',
  skillTreeRank: 'Rank {rank} / {max}',
  skillTreeCost: '{count, plural, one {# point} other {# points}}',
  skillTreeRequires: 'Requires {names}',
  skillTreeNotEnough: 'Not enough points',
  skillTreeUnlockedMsg: '{name} unlocked, rank {rank} of {max}',
  skillTreeRefunded: '{name}: point refunded',
  chessBoard: 'Chessboard',
  chessWhite: 'White',
  chessBlack: 'Black',
  chessPiece: '{color} {piece}',
  chessPawn: 'pawn',
  chessKnight: 'knight',
  chessBishop: 'bishop',
  chessRook: 'rook',
  chessQueen: 'queen',
  chessKing: 'king',
  chessEmpty: 'empty',
  chessTarget: 'can move here',
  chessPicked: '{piece} on {square} picked up, {count, plural, one {# move} other {# moves}}. Choose a square and press Enter, or Escape to cancel.',
  chessTurn: '{color} to move',
  chessCheck: 'Check',
  chessCheckmate: 'Checkmate',
  chessStalemate: 'Stalemate',
  chessDraw: 'Draw',
  chessPromote: 'Promote to',
  inventoryTransferred: '{name} moved.',
  optional: 'Optional',
  copy: 'Copy',
  copied: 'Copied',
  export: 'Export',
  breadcrumb: 'Breadcrumb',
  signaturePad: 'Signature pad',
  plainText: 'Plain text',
  shaderUnsupported: 'Shaders are not supported in this browser.',
  showingRange: 'showing {start}–{end}',
  flowRoleDescription: 'flow diagram',
  pinDigit: 'Digit {index} of {total}',
  editorPlaceholder: 'Start writing...',
  passwordVeryWeak: 'Very weak',
  passwordWeak: 'Weak',
  passwordFair: 'Fair',
  passwordGood: 'Good',
  passwordStrong: 'Strong',
  floorFree: 'Free',
  floorOccupied: 'Occupied',
  floorBillRequested: 'Bill requested',
  floorReserved: 'Reserved',
  ratingValue: '{value} of {max}',
  share: 'Share',
  offline: "You're offline",
  backOnline: 'Back online',
  permissionAllow: 'Continue',
  permissionNotNow: 'Not now',
  openSettings: 'Open settings',
  mathInvalid: 'Invalid expression',
  mathKeyboard: 'Math keyboard',
  mathCaretLeft: 'Move left',
  mathCaretRight: 'Move right',
  mathBackspace: 'Delete',
  plotLabel: 'Plot',
  plotZoomIn: 'Zoom in',
  plotZoomOut: 'Zoom out',
  plotReset: 'Reset view',
  plot3dLabel: '3D surface plot',
  vectorFieldLabel: 'Vector field',
  plotPlay: 'Play',
  plotPause: 'Pause',
  complexPlaneLabel: 'Complex plane',
  geometryLabel: 'Geometry board',
  geometryTools: 'Tools',
  geometryMove: 'Move',
  geometryPoint: 'Point',
  geometrySegment: 'Segment',
  geometryLine: 'Line',
  geometryRay: 'Ray',
  geometryCircle: 'Circle',
  geometryPolygon: 'Polygon',
  geometryIntersect: 'Intersection',
  geometryMidpoint: 'Midpoint',
  geometryPerpendicular: 'Perpendicular line',
  geometryParallel: 'Parallel line',
  geometryDelete: 'Delete',
  geometryPointAt: 'Point {label} at ({x}, {y})',
  geometryHintMove: 'Drag points; drag the background to pan',
  geometryHintPoint: 'Tap to place a point',
  geometryHintTwoPoints: 'Select two points',
  geometryHintCircle: 'Select the center, then a point on the circle',
  geometryHintPolygon: 'Select the vertices, then the first one again',
  geometryHintIntersect: 'Select two lines or circles',
  geometryHintThrough: 'Select a line, then a point',
  geometryHintDelete: 'Tap an object to delete it',
  graphLabel: 'Graph',
  graphNodeAt: 'Node {label}, {degree} connections',
  automatonLabel: 'Finite automaton',
  automatonState: 'State {label}',
  automatonStart: 'start',
  automatonAccepting: 'accepting',
  automatonActive: 'active',
  automatonEdge: '{from} to {to} on {symbols}',
  automatonInput: 'Input',
  automatonAccepted: 'Accepted',
  automatonRejected: 'Rejected',
  automatonStepOf: 'Step {n} of {total}',
  automatonRead: 'Read {symbol}',
  automatonActiveStates: 'Active: {states}',
  automatonNoStates: 'No active states',
  automatonReset: 'Start over',
  automatonBack: 'Step back',
  automatonForward: 'Next symbol',
  automatonPlay: 'Play',
  automatonPause: 'Pause',
  automatonRunAll: 'Run to the end',
  automatonTools: 'Automaton tools',
  automatonToolMove: 'Select and move',
  automatonToolState: 'Add state',
  automatonToolTransition: 'Add transition',
  automatonDelete: 'Delete',
  automatonSetAccept: 'Accepting state',
  automatonSetStart: 'Start state',
  automatonName: 'Name',
  automatonSymbols: 'Symbols, separated by commas (ε for none)',
  automatonDfa: 'DFA',
  automatonNfa: 'NFA',
  automatonHintState: 'Tap an empty spot to add a state',
  automatonHintTransition: 'Drag from one state to another, or back onto itself',
  flashcardLabel: 'Flashcard',
  flashcardFront: 'Front side, press Space to flip',
  flashcardBack: 'Back side, press Space to flip',
  flashcardKnown: 'Got it',
  flashcardUnknown: 'Learning',
  deckShowAnswer: 'Show answer',
  deckAgain: 'Again',
  deckHard: 'Hard',
  deckGood: 'Good',
  deckEasy: 'Easy',
  deckProgress: '{n} of {total}',
  deckShuffle: 'Shuffle',
  deckUndo: 'Undo',
  deckDone: 'Deck complete',
  deckDoneText: '{n} cards reviewed',
  deckRestart: 'Study again',
  periodicLabel: 'Periodic table of the elements',
  periodicSearch: 'Search by name, symbol or number',
  periodicColorBy: 'Color by',
  periodicCategory: 'Category',
  periodicAlkaliMetal: 'Alkali metal',
  periodicAlkalineEarthMetal: 'Alkaline earth metal',
  periodicTransitionMetal: 'Transition metal',
  periodicPostTransitionMetal: 'Post-transition metal',
  periodicMetalloid: 'Metalloid',
  periodicNonmetal: 'Nonmetal',
  periodicHalogen: 'Halogen',
  periodicNobleGas: 'Noble gas',
  periodicLanthanide: 'Lanthanides',
  periodicActinide: 'Actinides',
  periodicMass: 'Atomic mass',
  periodicElectronegativity: 'Electronegativity',
  periodicRadius: 'Atomic radius',
  periodicIonization: 'Ionization energy',
  periodicAffinity: 'Electron affinity',
  periodicMelting: 'Melting point',
  periodicBoiling: 'Boiling point',
  periodicDensity: 'Density',
  periodicYear: 'Year discovered',
  periodicAtomicNumber: 'Atomic number',
  periodicGroupPeriod: 'Group · period · block',
  periodicConfiguration: 'Electron configuration',
  periodicOxidation: 'Oxidation states',
  periodicState: 'State at room temperature',
  periodicSolid: 'Solid',
  periodicLiquid: 'Liquid',
  periodicGas: 'Gas',
  periodicAncient: 'Antiquity',
  periodicNoData: 'Unknown',
  periodicSelectHint: 'Select an element to see its details',
  proofNext: 'Next step',
  proofShowAll: 'Show all steps',
  proofRestart: 'Start over',
  proofStep: 'Step {n}',
  proofShowSubsteps: 'Show details',
  proofHideSubsteps: 'Hide details',
  matrixDeterminant: 'Determinant',
  matrixInverse: 'Inverse',
  matrixTranspose: 'Transpose',
  matrixRank: 'Rank',
  matrixRref: 'Reduced row echelon form',
  matrixSingular: 'Not invertible: its determinant is 0',
  matrixNotSquare: 'Needs a square matrix',
  matrixSteps: 'Steps',
  matrixAddRow: 'Add row',
  matrixRemoveRow: 'Remove row',
  matrixAddColumn: 'Add column',
  matrixRemoveColumn: 'Remove column',
  matrixCell: 'Row {row}, column {col}',
  statsCount: 'Count',
  statsSum: 'Sum',
  statsMean: 'Mean',
  statsMedian: 'Median',
  statsMode: 'Mode',
  statsVariance: 'Variance',
  statsSd: 'Std. deviation',
  statsMin: 'Minimum',
  statsMax: 'Maximum',
  statsRange: 'Range',
  statsQ1: 'Q1',
  statsQ3: 'Q3',
  statsIqr: 'IQR',
  statsNoMode: 'None',
  statsNoData: 'No data',
  statsPercent: 'Percent',
  statsDensity: 'Density',
  statsNormalCurve: 'Normal curve',
  statsOutlier: 'Outlier',
  histogramLabel: 'Histogram of {n} values',
  histogramBin: '{from} to {to}: {count}',
  boxPlotLabel: 'Box plot',
  boxPlotLowerWhisker: 'Lower whisker',
  boxPlotUpperWhisker: 'Upper whisker',
  numberLine: 'Number line',
  numberLinePoint: 'Point {n}',
  unitCircle: 'Unit circle',
  unitCircleAngle: 'Angle',
  fractionValue: '{n} of {d}',
  fractionPart: 'Part {i} of {d}',
  calculator: 'Calculator',
  calcClear: 'Clear',
  calcAllClear: 'All clear',
  calcEquals: 'Equals',
  calcAnswer: 'Last answer',
  calcHistory: 'History',
  calcClearHistory: 'Clear history',
  calcNoHistory: 'No calculations yet',
  calcMemoryClear: 'Memory clear',
  calcMemoryRecall: 'Memory recall',
  calcMemoryAdd: 'Add to memory',
  calcMemorySubtract: 'Subtract from memory',
  calcDegrees: 'Degrees',
  calcRadians: 'Radians',
  calcSecond: 'Inverse functions',
  calcError: 'Error',
  truthTable: 'Truth table',
  truthTrue: 'T',
  truthFalse: 'F',
  truthOutput: 'Output',
  truthCorrect: 'Correct',
  truthWrong: 'Wrong',
  resizeWidth: 'Resize width',
  resizeHeight: 'Resize height',
  resizeCorner: 'Resize',
  resizeSize: '{width} by {height} pixels',
  zoomableLabel: 'Zoomable view',
  infiniteCanvasLabel: 'Infinite canvas',
  infiniteCanvasRole: 'canvas',
  infiniteCanvasMinimap: 'Canvas overview',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomReset: 'Reset zoom',
  zoomLevel: 'Zoom {pct}%',
  scrollSpyLabel: 'On this page',
  propertySearch: 'Search properties',
  propertyReset: 'Reset to default',
  propertyAddItem: 'Add item',
  propertyMoveUp: 'Move up',
  propertyMoveDown: 'Move down',
  propertyMixed: 'Mixed',
  propertyOpen: 'Open {name}',
  propertyPath: 'Property path',
  propertyRoot: 'Properties',
  contextualToolbar: 'Contextual actions',
  logViewerLabel: 'Log',
  logLevels: 'Levels',
  logLevelTrace: 'Trace',
  logLevelDebug: 'Debug',
  logLevelInfo: 'Info',
  logLevelWarn: 'Warning',
  logLevelError: 'Error',
  logLevelFatal: 'Fatal',
  logSearch: 'Search logs',
  logRegex: 'Regular expression',
  logInvalidRegex: 'Invalid regular expression',
  logMatchCount: '{current} of {total}',
  logPrevMatch: 'Previous match',
  logNextMatch: 'Next match',
  logWrap: 'Wrap lines',
  logFollow: 'Follow new lines',
  logCopyAll: 'Copy all',
  logNewLines: '{count, plural, one {# new line} other {# new lines}}',
  logEmpty: 'No log lines yet',
  logFilteredEmpty: 'No lines match the filters',
  thermostatLabel: 'Target temperature',
  thermostatHeating: 'Heating',
  thermostatCooling: 'Cooling',
  thermostatAuto: 'Auto',
  thermostatOff: 'Off',
  thermostatCurrent: 'Indoor {value}',
  deviceOn: 'On',
  deviceOff: 'Off',
  deviceLocked: 'Locked',
  deviceUnlocked: 'Unlocked',
  deviceLevel: '{label} level',
  weatherNow: 'Now',
  weatherHourly: 'Hourly forecast',
  weatherDaily: 'Daily forecast',
  weatherPrecip: '{value} chance of precipitation',
  weatherRange: 'Low {min}, high {max}',
  marqueeLabel: 'Scrolling content',
  marqueePause: 'Pause',
  marqueePlay: 'Play',
  shortcutLabel: 'Keyboard shortcuts',
  shortcutSearch: 'Search commands or keys',
  shortcutRecord: 'Press the keys…',
  shortcutChange: 'Change shortcut for {name}',
  shortcutReset: 'Reset to default',
  shortcutResetAll: 'Reset all',
  shortcutRemove: 'Remove shortcut',
  shortcutNone: 'Not set',
  shortcutConflict: 'Also used by {name}',
  shortcutEmpty: 'No commands match',
  shortcutThen: 'then',
  shortcutModified: 'Changed from the default',
  runPassed: 'Passed',
  runFailed: 'Failed',
  runRunning: 'Running',
  runPending: 'Pending',
  runSkipped: 'Skipped',
  runCanceled: 'Canceled',
  runManual: 'Waiting for a manual start',
  runTodo: 'To do',
  runWarning: 'Passed with warnings',
  pipelineLabel: 'Pipeline: {status}',
  pipelineRetry: 'Retry {name}',
  pipelineRetryStage: 'Retry the failed jobs of {name}',
  pipelineRun: 'Run {name}',
  testAll: 'All',
  testProgress: '{done} of {total} done',
  testRunAll: 'Run all',
  testRerunFailed: 'Rerun failed',
  testStop: 'Stop',
  testFilter: 'Filter by status',
  testSearch: 'Search tests',
  testExpandAll: 'Expand all',
  testCollapseAll: 'Collapse all',
  testExpand: 'Expand',
  testCollapse: 'Collapse',
  testTree: 'Tests',
  testRun: 'Run {name}',
  testEmpty: 'No tests match',
  testExpected: 'Expected',
  testReceived: 'Received',
  testStack: 'Stack trace',
  testGroupSummary: '{passed} of {total} passed',
  testSelectHint: 'Select a test to see its details',
  networkLabel: 'Network requests',
  networkAll: 'All',
  networkMedia: 'Media',
  networkFont: 'Font',
  networkOther: 'Other',
  networkFilter: 'Filter URLs',
  networkTypes: 'Resource types',
  networkName: 'Name',
  networkStatus: 'Status',
  networkType: 'Type',
  networkSize: 'Size',
  networkTime: 'Time',
  networkWaterfall: 'Waterfall',
  networkEmpty: 'No requests',
  networkCount: '{count, plural, one {# request} other {# requests}}',
  networkCountFiltered: '{count} / {total} requests',
  networkTransferred: '{size} transferred',
  networkFinish: 'Finish: {time}',
  networkFailed: '(failed)',
  networkPending: '(pending)',
  networkQueued: 'Queued',
  networkDns: 'DNS lookup',
  networkConnect: 'Initial connection',
  networkTls: 'SSL/TLS',
  networkSend: 'Request sent',
  networkWait: 'Waiting for server response',
  networkReceive: 'Content download',
  networkTotal: 'Total',
  networkStartedAt: 'Started at {time}',
  networkInitiator: 'Initiator: {name}',
  apiResponse: 'Response',
  apiPretty: 'Pretty',
  apiRaw: 'Raw',
  apiPreview: 'Preview',
  apiNetworkError: 'Could not get a response',
  apiBody: 'Body',
  apiHeaders: 'Headers',
  apiCookies: 'Cookies',
  apiCopyBody: 'Copy body',
  apiDownload: 'Download',
  apiSending: 'Sending request…',
  apiEmpty: 'Send a request to see the response here',
  apiBinary: 'Binary content ({size})',
  apiEmptyBody: '(empty body)',
  apiNoHeaders: 'No headers',
  apiCookieName: 'Name',
  apiCookieValue: 'Value',
  apiCookieExpires: 'Expires',
  apiSession: 'Session',
  apiNoCookies: 'No cookies',
  apiRequestLabel: 'Request',
  apiMethod: 'Method',
  apiUrl: 'Request URL',
  apiUrlPlaceholder: 'Enter the request URL',
  apiSend: 'Send',
  apiCopyCurl: 'Copy as cURL',
  apiParams: 'Params',
  apiAuth: 'Authorization',
  apiQueryParams: 'Query parameters',
  apiPathVariables: 'Path variables',
  apiKey: 'Key',
  apiValue: 'Value',
  apiValueOf: 'Value of {name}',
  apiInclude: 'Include',
  apiIncludeRow: 'Send {name}',
  apiRemoveRow: 'Remove',
  apiBodyNone: 'None',
  apiBodyText: 'Text',
  apiBodyUrlencoded: 'URL-encoded',
  apiBodyForm: 'Form data',
  apiBodyNoneHint: 'This request has no body',
  apiBodyIgnored: 'GET and HEAD requests are sent without a body',
  apiInvalidJson: 'Invalid JSON: {message}',
  apiBeautify: 'Format',
  apiAuthNone: 'No auth',
  apiAuthBearer: 'Bearer token',
  apiAuthBasic: 'Basic',
  apiAuthApiKey: 'API key',
  apiAuthNoneHint: 'This request doesn\'t send credentials',
  apiToken: 'Token',
  apiUsername: 'Username',
  apiPassword: 'Password',
  apiAddTo: 'Add to',
  gitGraphLabel: 'Commit history',
  gitGraphEmpty: 'No commits yet',
  hexEditorLabel: 'Hex editor',
  hexGoto: 'Go to offset',
  hexInvalidOffset: 'Offset out of range',
  hexInspector: 'Data inspector',
  hexLittleEndian: 'Little endian',
  hexBigEndian: 'Big endian',
  hexOffset: 'Offset',
  hexBytes: '{count, plural, one {# byte} other {# bytes}}',
  hexSelected: '{count, plural, one {# byte selected} other {# bytes selected}}',
  editorTabsCloseTab: 'Close {name}',
  editorTabsCloseOthers: 'Close others',
  editorTabsCloseRight: 'Close to the right',
  editorTabsCloseSaved: 'Close saved',
  editorTabsCloseAll: 'Close all',
  editorTabsPin: 'Pin',
  editorTabsUnpin: 'Unpin',
  editorTabsPinned: 'Pinned',
  editorTabsAdd: 'New tab',
  editorTabsAll: 'All tabs',
  dockMaximize: 'Maximize',
  dockRestore: 'Restore',
  dockSplitRight: 'Split right',
  dockSplitDown: 'Split down',
  dockEmpty: 'No panels open',
  fileExplorerRoot: 'Files',
  fileExplorerFolders: 'Folders',
  fileExplorerName: 'Name',
  fileExplorerModified: 'Modified',
  fileExplorerSize: 'Size',
  fileExplorerKind: 'Kind',
  fileExplorerFolder: 'Folder',
  fileExplorerEmpty: 'This folder is empty',
  fileExplorerItems: '{count, plural, one {# item} other {# items}}',
  fileExplorerSelected: '{count} selected',
  fileExplorerUp: 'Up one level',
  fileExplorerNewFolder: 'New folder',
  fileExplorerOpen: 'Open',
  fileExplorerRename: 'Rename',
  fileExplorerDelete: 'Delete',
  fileExplorerListView: 'List view',
  fileExplorerGridView: 'Grid view',
  // MQueryField
  queryFieldFilters: 'Filters',
  queryFieldValues: 'Values',
  queryFieldOperators: 'Conditions',
  queryFieldRecent: 'Recent searches',
  queryFieldSaved: 'Saved searches',
  queryFieldClearRecent: 'Clear recent searches',
  queryFieldOnOrAfter: 'is on or after',
  queryFieldOnOrBefore: 'is on or before',
  queryFieldYes: 'Yes',
  queryFieldNo: 'No',
  queryFieldYesterday: 'Yesterday',
  queryFieldLastDays: 'Last {n} days',
  queryFieldUnknown: 'There is no filter called “{field}”',
  queryFieldBadValue: '{field}: “{value}” isn’t a valid value',
  queryFieldBadOperator: '{field} can’t be compared with “{operator}”',
  queryFieldNoValue: '{field}: the value is missing',
  queryFieldOneValue: '{field} takes only one value',
  queryFieldNoExclude: '{field} can’t be excluded',
  queryFieldEdit: 'Edit filter {filter}',
  queryFieldRemove: 'Remove filter {filter}',
  // MTextAnnotator
  textAnnotatorText: 'Text to annotate',
  textAnnotatorLabels: 'Labels',
  textAnnotatorHelp: 'Arrow keys move the caret and Shift selects. With text selected, a label’s key annotates it. Alt with the up and down arrows goes from one annotation to another; Enter opens it, Delete removes it.',
  textAnnotatorPick: 'Label the selection',
  textAnnotatorNote: 'Note',
  textAnnotatorDelete: 'Delete annotation',
  textAnnotatorSuggested: 'Suggested',
  textAnnotatorAccept: 'Accept',
  textAnnotatorReject: 'Reject',
  textAnnotatorAdded: 'Annotated as {label}: {text}',
  textAnnotatorRemoved: 'Annotation deleted: {text}',
  textAnnotatorOverlap: 'It overlaps another annotation',
  curveEditorLabel: 'Curve editor',
  curveEditorHandle: 'Handle {n}',
  curveEditorPoint: 'Point {n}',
  curveEditorInput: 'Input',
  curveEditorOutput: 'Output',
  curveEditorAddPoint: 'Add point',
  curveEditorRemovePoint: 'Remove point',
  curveEditorDamping: 'Damping ratio',
  curveEditorStiffness: 'Stiffness',
  curveEditorSpringInfo: 'Settles in {ms} ms, {overshoot} overshoot',
  curveEditorPlay: 'Play preview',
  curveEditorStop: 'Stop preview',
  curveEditorInvalidCss: 'Not a cubic-bezier() or an easing keyword',
  curveEditorPresets: 'Presets',
  curveEditorLinear: 'Linear',
  curveEditorStandard: 'Standard',
  curveEditorStandardDecelerate: 'Standard decelerate',
  curveEditorStandardAccelerate: 'Standard accelerate',
  curveEditorEmphasizedDecelerate: 'Emphasized decelerate',
  curveEditorEmphasizedAccelerate: 'Emphasized accelerate',
  curveEditorOvershoot: 'Overshoot',
  curveEditorFastSpatial: 'Fast spatial',
  curveEditorDefaultSpatial: 'Default spatial',
  curveEditorSlowSpatial: 'Slow spatial',
  curveEditorExpressiveFast: 'Expressive fast',
  curveEditorExpressiveDefault: 'Expressive default',
  curveEditorExpressiveSlow: 'Expressive slow',
  curveEditorFastEffects: 'Fast effects',
  curveEditorDefaultEffects: 'Default effects',
  curveEditorSCurve: 'S-curve',
  curveEditorRaise: 'Raise',
  curveEditorLower: 'Lower',
  curveEditorInvert: 'Invert',
  gradientEditorLabel: 'Gradient editor',
  gradientEditorStop: 'Color stop {n}',
  gradientEditorStopValue: '{color} at {position}',
  gradientEditorColor: 'Color',
  gradientEditorPosition: 'Position',
  gradientEditorType: 'Gradient type',
  gradientEditorLinear: 'Linear',
  gradientEditorRadial: 'Radial',
  gradientEditorConic: 'Conic',
  gradientEditorAngle: 'Angle',
  gradientEditorCenter: 'Center',
  gradientEditorShape: 'Shape',
  gradientEditorEllipse: 'Ellipse',
  gradientEditorCircle: 'Circle',
  gradientEditorReverse: 'Reverse',
  gradientEditorDistribute: 'Distribute evenly',
  gradientEditorAddStop: 'Add color stop',
  gradientEditorRemoveStop: 'Remove color stop',
  gradientEditorPresets: 'Presets',
  gradientEditorPreset: 'Gradient {n}',
  gradientEditorInvalidCss: 'Not a CSS gradient this editor can read',
  sankeyLabel: 'Flow diagram. Nodes: {nodes}, links: {links}',
  sankeyIn: 'In: {value}',
  sankeyOut: 'Out: {value}',
  sankeyLink: '{source} to {target}: {value}',
  sankeyMoveHint: 'Shift and the arrow keys move it',
  funnelLabel: 'Funnel. Stages: {n}',
  funnelFromPrevious: '{percent} of the previous stage',
  funnelFromFirst: '{percent} of the first stage',
  funnelDropOff: 'Drop-off: {value}',
  funnelGain: 'Gain: {value}',
  funnelCurrent: 'This period',
  funnelPrevious: 'Previous period',
  activityRingsLabel: 'Progress rings',
  activityRingsValue: '{value} of {goal}, {percent}',
  transformBoxLabel: 'Movable box',
  transformBoxRole: 'transform box',
  transformBoxActivate: 'Press Enter to edit',
  transformBoxHelp: 'Arrow keys move, Control and arrows resize, brackets rotate, Escape finishes',
  transformBoxRotate: 'Rotation',
  transformBoxPosition: 'Position {x}, {y}',
  transformBoxAngle: 'Rotated {deg} degrees',
  transformBoxTop: 'Resize top side',
  transformBoxRight: 'Resize right side',
  transformBoxBottom: 'Resize bottom side',
  transformBoxLeft: 'Resize left side',
  transformBoxTopLeft: 'Resize top left corner',
  transformBoxTopRight: 'Resize top right corner',
  transformBoxBottomRight: 'Resize bottom right corner',
  transformBoxBottomLeft: 'Resize bottom left corner',
  imageAnnotatorLabel: 'Image annotator',
  imageAnnotatorHelp: 'Pick a tool with B, P, K or F, move the crosshair with the arrow keys and press Enter to mark. Tab goes through the annotations',
  imageAnnotatorTools: 'Annotation tools',
  imageAnnotatorLabels: 'Labels',
  imageAnnotatorList: 'Annotations',
  imageAnnotatorEmpty: 'No annotations yet',
  imageAnnotatorSelect: 'Select',
  imageAnnotatorPan: 'Pan',
  imageAnnotatorBox: 'Box',
  imageAnnotatorPolygon: 'Polygon',
  imageAnnotatorPoint: 'Point',
  imageAnnotatorFreehand: 'Freehand',
  imageAnnotatorDelete: 'Delete',
  imageAnnotatorHide: 'Hide',
  imageAnnotatorShow: 'Show',
  imageAnnotatorCorner: 'Corner {n}',
  imageAnnotatorAddCorner: 'Add a corner after corner {n}',
  imageAnnotatorCorners: '{count, plural, one {# corner} other {# corners}}',
  imageAnnotatorCreated: '{name} added',
  imageAnnotatorDeleted: '{name} deleted',
  imageAnnotatorFinish: 'Finish',
  imageAnnotatorError: 'The image couldn\'t be loaded',
  durationFieldInvalid: 'Enter a duration, like 1h 30m',
  durationFieldOptions: 'Quick options',
  inlineEditEdit: 'Edit',
  inlineEditEditLabel: 'Edit {label}',
  inlineEditPlaceholder: 'Add text',
  inlineEditSave: 'Save',
  inlineEditSaving: 'Saving',
  inlineEditSaveFailed: 'Couldn\'t save. Try again.',
  textClampMore: 'Show more',
  textClampLess: 'Show less',
  equalizerLabel: 'Equalizer',
  equalizerPreset: 'Preset',
  equalizerCustom: 'Custom',
  equalizerReset: 'Reset to 0 dB',
  equalizerPreamp: 'Preamp',
  equalizerPreampShort: 'Pre',
  equalizerHint: 'Left and Right move between bands, Up and Down change the gain, Delete sets it to 0 dB',
  equalizerFlat: 'Flat',
  equalizerBassBoost: 'Bass boost',
  equalizerTrebleBoost: 'Treble boost',
  equalizerVocal: 'Vocal',
  equalizerRock: 'Rock',
  equalizerPop: 'Pop',
  equalizerJazz: 'Jazz',
  equalizerClassical: 'Classical',
  equalizerElectronic: 'Electronic',
  equalizerAcoustic: 'Acoustic',
  equalizerSpoken: 'Spoken word',
  treemapLabel: 'Treemap',
  treemapAll: 'All',
  treemapOther: 'Other',
  treemapRest: 'Unlisted',
  treemapItem: '{label}: {value}, {share} of {parent}',
  treemapView: '{label}, {value}: {count, plural, one {# item} other {# items}}',
  sunburstLabel: 'Sunburst chart',
  sunburstBack: 'Back to {label}',
  heatmapLabel: 'Heatmap',
  heatmapNoData: 'No data',
  heatmapTotal: 'Total',
  heatmapAverage: 'Average',
  heatmapCell: '{y}, {x}: {value}',
  waveformLabel: 'Audio waveform',
  waveformLoading: 'Loading audio',
  waveformError: 'The audio couldn\'t be loaded',
  waveformRetry: 'Try again',
  waveformRegion: 'Region',
  waveformRange: '{start} to {end}',
  waveformStart: 'Start of {name}',
  waveformEnd: 'End of {name}',
  waveformTrimStart: 'Trim start',
  waveformTrimEnd: 'Trim end',
  waveformLoop: 'loops',
  keyframesLabel: 'Animation timeline',
  keyframesPlayhead: 'Playhead',
  keyframesPlay: 'Play',
  keyframesPause: 'Pause',
  keyframesToStart: 'Go to the start',
  keyframesToEnd: 'Go to the end',
  keyframesPrevious: 'Previous keyframe',
  keyframesNext: 'Next keyframe',
  keyframesLoop: 'Loop',
  keyframesSnap: 'Snapping',
  keyframesAdd: 'Add keyframe',
  keyframesDelete: 'Delete selection',
  keyframesEasing: 'Easing',
  keyframesFit: 'Fit to width',
  keyframesExpand: 'Expand {name}',
  keyframesCollapse: 'Collapse {name}',
  keyframesLock: 'Lock {name}',
  keyframesUnlock: 'Unlock {name}',
  keyframesMute: 'Mute {name}',
  keyframesUnmute: 'Unmute {name}',
  keyframesHide: 'Hide {name}',
  keyframesShow: 'Show {name}',
  keyframesKey: '{track}, keyframe at {time}',
  keyframesKeyValue: '{track}, keyframe at {time}, value {value}',
  keyframesClip: '{name}, clip from {start} to {end}',
  keyframesLoopStart: 'Start of the loop',
  keyframesLoopEnd: 'End of the loop',
  keyframesLinear: 'Linear',
  keyframesEase: 'Ease',
  keyframesEaseIn: 'Ease in',
  keyframesEaseOut: 'Ease out',
  keyframesEaseInOut: 'Ease in and out',
  keyframesHold: 'Hold',
  keyframesCustom: 'Custom',
  keyframesMoved: 'Moved to {time}',
  keyframesDeleted: '{count, plural, one {# item deleted} other {# items deleted}}',
  keyframesEmpty: 'No tracks',
}

export const M3_LOCALE_KEY: InjectionKey<MaybeRef<Partial<M3Locale>>> = Symbol('m3-locale')

/**
 * The locale given to `createM3UI()`, for components rendered outside the app that installed it:
 * `useToast()` and `useNotification()` mount their hosts with an app of their own, where the
 * plugin's `provide` doesn't reach. Inside the user's app the provided locale still wins.
 */
// Wrapped in an object: a shallowRef holding a ref directly gets that ref unwrapped in its type.
const appLocale = shallowRef<{ locale: MaybeRef<Partial<M3Locale>> } | null>(null)

/** @internal Called by `createM3UI()`; not exported from the package. */
/**
 * Fills a locale string's placeholders: `{name}` takes `vars.name`, and a plural block
 * `{count, plural, one {# file} few {# files} other {# files}}` picks the form `Intl.PluralRules` gives for `lang`
 * (`zero`, `one`, `two`, `few`, `many`, `other`, or an exact `=0`), with `#` standing for the number. Strings without
 * a plural block work as before, so a locale only needs them where its grammar does (Polish, Arabic…).
 */
export function formatMessage(template: string, vars: Record<string, string | number> = {}, lang = 'en'): string {
  let out = ''
  let i = 0
  while (i < template.length) {
    const open = template.indexOf('{', i)
    if (open < 0) { out += template.slice(i); break }
    out += template.slice(i, open)
    const close = matchingBrace(template, open)
    if (close < 0) { out += template.slice(open); break }
    const inner = template.slice(open + 1, close)
    const plural = /^\s*(\w+)\s*,\s*plural\s*,(.*)$/s.exec(inner)
    if (plural) out += pluralForm(plural[1]!, plural[2]!, vars, lang)
    else {
      const name = inner.trim()
      out += name in vars ? String(vars[name]) : template.slice(open, close + 1)
    }
    i = close + 1
  }
  return out
}

function matchingBrace(s: string, open: number) {
  let depth = 0
  for (let k = open; k < s.length; k++) {
    if (s[k] === '{') depth++
    else if (s[k] === '}' && --depth === 0) return k
  }
  return -1
}

const pluralRules = new Map<string, Intl.PluralRules>()
function pluralForm(name: string, body: string, vars: Record<string, string | number>, lang: string) {
  const raw = vars[name]
  const n = typeof raw === 'number' ? raw : Number(raw)
  const forms = new Map<string, string>()
  const re = /\s*(=\d+|\w+)\s*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const start = m.index + m[0].length - 1
    const end = matchingBrace(body, start)
    if (end < 0) break
    forms.set(m[1]!, body.slice(start + 1, end))
    re.lastIndex = end + 1
  }
  let rules = pluralRules.get(lang)
  if (!rules) {
    try { rules = new Intl.PluralRules(lang) } catch { rules = new Intl.PluralRules('en') }
    pluralRules.set(lang, rules)
  }
  const text = forms.get(`=${n}`) ?? forms.get(Number.isNaN(n) ? 'other' : rules.select(n)) ?? forms.get('other') ?? ''
  // Inner placeholders ({name} inside a form) are filled too; # is the number, grouped as the language writes it
  // ("1,200", "1.200") when given as a number, as given otherwise
  const shown = typeof raw === 'number' ? formatNumber(raw, lang) : String(raw ?? '')
  return formatMessage(text.replace(/#/g, shown), vars, lang)
}

function formatNumber(n: number, lang: string) {
  try { return n.toLocaleString(lang) } catch { return n.toLocaleString('en') }
}

export function __setAppLocale(locale: MaybeRef<Partial<M3Locale>> | null) {
  appLocale.value = locale ? { locale } : null
}

export function useLocale(): M3Locale {
  const provided = inject(M3_LOCALE_KEY, null)
  const locale = reactive({ ...defaultLocale }) as M3Locale

  watchEffect(() => {
    Object.assign(locale, defaultLocale, toValue(provided ?? appLocale.value?.locale ?? {}))
  })

  return locale
}
