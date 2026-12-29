/**
 * @unseen/engine: the headless sensory runtime of Unseen.
 *
 * Pure logic (expr, analysis, sonify, explorer, challenge, keymap) runs anywhere, including tests
 * and the Blind Persona Simulator. AudioRenderer and Haptics are browser-only adapters.
 */
export { compileExpr, parseExpr, tryCompileExpr, ExprError, type CompiledExpr, type ExprNode, type Scope } from "./expr";
export {
  byPlace,
  curveStrokes,
  curvesOf,
  deriveFunctionLandmarks,
  findExtrema,
  findIntersections,
  findRoots,
  functionOf,
  keyPoints,
  paramScope,
  roundTo,
  sample,
  speakNumber,
  speakOn,
  speakPlace,
  speakPoint,
  type Curve,
  type Fn1,
} from "./analysis";
export {
  DEFAULT_SONIFY,
  frequencyToY,
  gridCrossings,
  normalizedDistance,
  proximityGain,
  xToPan,
  yToFrequency,
  type CueKind,
  type SonifyConfig,
} from "./sonify";
export {
  Explorer,
  createExplorer,
  type Command,
  type CueEvent,
  type ExplorerEvents,
  type ExplorerMode,
  type ExplorerOptions,
  type Speech,
  type StepScale,
  type Timbre,
  type ToneFrame,
} from "./explorer";
export { BlindfoldChallenge, DEFAULT_CHALLENGES, TRAIL_LIMIT, curvePoints, describeTrail, pathTones, ratingFor, scoreFromError, type ChallengeResult, type ChallengeSpec, type PathTone } from "./challenge";
export { KEY_BINDINGS, keyToAction, type KeyAction, type KeyBinding, type KeyInput } from "./keymap";
export { AudioRenderer, loudnessBalance, quantizeToScale, type AudioRendererOptions, type LegendStep, type SoundStyle } from "./audio";
export { HAPTIC_PATTERNS, Haptics, detectHapticDriver, type HapticDriverKind } from "./haptics";
export { SpeechBridge, type SpeechBridgeOptions, type SpeechMode } from "./speech";
export { verifyTactileDoc, type Check, type CheckStatus, type VerificationReport } from "./verify";
export { docFromEquations, niceStep, type EquationInput, type EquationResult } from "./equation";
export {
  circuitComponents,
  circuitNets,
  relationOf,
  reviewQuestions,
  scoreReview,
  shortedComponents,
  type CircuitComponent,
  type Relation,
  type ReviewAnswer,
  type ReviewOutcome,
  type ReviewQuestion,
} from "./questions";
export { SOUND_LIBRARY, renderSound, renderSpec, soundDuration, soundForCue, soundForScore, type Layer, type SoundId, type SoundSpec } from "./sounds";
export { circuitLandmarks, parseValue, solveCircuit, speakQuantity, type CircuitSolution, type ComponentResult } from "./circuit";
export { docFromBarChart, docFromTree, letterName, measurePolygon, polygonLandmarks, type BarChartInput, type PolygonMeasures, type TreeNodeInput } from "./shapes";
export { extractValue, repairTactileDoc, type RepairAction, type RepairOptions, type RepairResult } from "./repair";
export { processTactileDoc } from "./process";
export { PRESET_CATEGORIES, presetById, presets, type Preset, type PresetCategory } from "./presets";
export {
  HOMEWORK_LIMITS,
  HomeworkSession,
  buildReplay,
  gradeHomework,
  validateTask,
  drawBackTask,
  type ConnectTarget,
  type GradeItem,
  type GradeResult,
  type HomeworkAction,
  type HomeworkAnswer,
  type MarkTarget,
  type MoveTarget,
  type ParamsTarget,
  type ReplayStep,
} from "./homework";
export { buildTour, speakable, type TourOptions, type TourStep } from "./tour";
export {
  DEFAULT_VOICE,
  LANGUAGES,
  SPEEDS,
  STYLES,
  findVoice,
  applyVoiceChange,
  languageOfChange,
  languageOf,
  resolveVoice,
  ssmlFor,
  stylesFor,
  type Gender,
  type LanguageEntry,
  type ResolvedVoice,
  type StyleId,
  type VoiceChoice,
  type VoiceEngine,
  type VoiceEntry,
  type VoiceStyle,
} from "./voices";
export { VOICE_CHANGES, VOICE_COMMAND_TYPES, VOICE_HELP, VOICE_ROUTES, VOICE_TOPIC_ID, confirmAction, isVoiceAction, normalizePhrase, parseVoiceCommand, type RouteId, type VoiceAction, type VoiceChange, type VoiceOptions } from "./voicecommands";
export { EMPTY_MEMORY, MEMORY_TOPICS, cleanMemory, memoryIntent, rememberTopic, spokenList, type AssistantMemory, type MemoryIntent } from "./memory";
export { estimateWordMarks, parsePollyMarks, wordAt, type SpeechMark } from "./speechmarks";
export { answerExactly, normalizeQuestion, type AskOptions, type ExactAnswer } from "./askdiagram";
export { ASSISTANT_HELP, ASSISTANT_LINES, ASSISTANT_TOOLS, toolForAction, type AssistantTool, type AssistantToolId } from "./assistant";
export { MIN_FIT_POINTS, fitCurve, type CurveFamily, type CurveFit, type CurveFitOptions } from "./curvefit";
export { BUILD_LIMITS, buildDoc, isBuildSpec, parseBuild, spokenToExpr, type BuildResult, type BuildSpec } from "./build";
export {
  DEFAULT_SOUND_PROFILE,
  SOUND_CHANGES,
  applySoundChange,
  cleanSoundProfile,
  describeSoundProfile,
  sonifyFor,
  soundChange,
  sweepSeconds,
  type PitchLevel,
  type PitchRange,
  type SoundChange,
  type SoundProfile,
  type StereoMode,
  type SweepSpeed,
} from "./soundprofile";
export { SURFACE_LIMITS, SURFACE_PRESETS, Surface, buildSurface, type GridPoint, type SurfaceResult, type SurfaceShape, type SurfaceSpec, type SurfaceTone } from "./surface";
export { LANGUAGE_PACKS, SPEECH_LANGUAGES, SPEECH_LANGUAGE_KEY, isSpeechLanguage, preferredSpeechLanguage, speechFor, speechVoice, toUrdu, translateSpeech, urduVoice, type LanguagePack, type SpeechLanguage } from "./urdu";
export { GraphWalk, canWalk, type WalkLink, type WalkNode } from "./graphwalk";
export { docFromFlowchart, flowStepName, flowchartProblems, type FlowLink, type FlowStep, type FlowStepKind, type FlowchartInput } from "./flowchart";
export { contourLines, docFromContours, docFromLayers, docFromMolecule, hillFormula, moleculeFacts, moleculeProblems, peaksAndPasses, speakFormula, vsepr, type AtomShape, type ContourInput, type ElementSymbol, type LayersInput, type MoleculeInput } from "./science";
export { VOICE_HELP_URDU, fromUrdu, hasUrduScript, normalizeUrdu, urduTeachTopic, URDU_VOICE_TABLES } from "./urduvoice";
export { ASSISTANT_HELP_URDU, URDU_PAGE_NAMES, URDU_REPLIES, urduReply } from "./urdureplies";
