export type Mode = 'script' | 'topic' | 'qa'
export type Band = 'good' | 'okay' | 'try'
export type PaceBand = 'slow' | 'on_target' | 'fast' | 'rushing'

export interface Topic { title: string; prompt: string }
export interface SampleScript { title: string; text: string }
export interface InterviewTrack {
  label: string; blurb: string; rubric: string[]
  questions: string[]; topics: Topic[]
}
export interface Pack {
  label: string; who: string; blurb: string
  accent: { dark: string; light: string }
  framework?: 'BLUF' | 'FEYNMAN' | 'INTERVIEW' | 'PHRASING' | 'STAGE'
  audiences?: string[]
  prep_checklist?: string[]
  default_target_s?: number
  default_track?: string
  tracks?: Record<string, InterviewTrack>
  mode_cards?: Record<Mode, { label: string; blurb: string }>
  scripts?: SampleScript[]
  target_band?: { low: number; high: number }
  recommended_lessons?: string[]
  rubric: string[]; questions: string[]; topics: Topic[]
}
export interface AppConfig {
  packs: Record<string, Pack>
  modes: Record<Mode, { label: string; blurb: string }>
  sample_script: string
  ai_enabled: boolean
  user_email?: string | null
  ai_available: boolean
  ai_source?: 'server' | 'vertex' | null
  daily_ai_limit: number
  max_seconds: number
  defaults: { target_low: number; target_high: number }
}

export interface Tok { raw: string; norm: string; s: number; e: number; es: boolean; ec: boolean; q: number | null }
export interface Chunk { first: number; last: number; start_ms: number; end_ms: number; pause_before_ms: number; wpm: number; band: PaceBand; ends_clause: boolean }
export interface Flag { type: 'filler' | 'hedge' | 'weak_opener' | 'repeat' | 'long_sentence' | 'signpost'; phrase: string; i: number; n: number }
export interface Reading { metric: string; label: string; value: string; reference: string; band: Band; guide?: boolean }
export interface Note { metric: string | null; title: string; body: string }
export interface AiCoaching {
  headline: string
  strengths: { point: string; quote: string }[]
  conscious_of: { habit: string; quote: string; why: string }[]
  develop_next: { skill: string; before_quote: string; after_example: string; next_run_drill: string }
  structure_check: { label: string; status: 'met' | 'partial' | 'missed' }[]
  growth_note: string | null
  followup_probes: string[]
  model: string; tone: string; generated_at_ms: number
}
export interface AiScript {
  title: string
  changes: string[]
  script: string
  model: string; tone: string; generated_at_ms: number
}
export interface Alignment {
  script_tokens: { raw: string; said: boolean }[]
  sentences: { from: number; to: number; text: string; status: 'read' | 'partial' | 'skipped'; matched: number; wpm: number | null; band: PaceBand | null }[]
  coverage: number; skipped_sentences: number; script_wpm: number | null; words_read: number; script_words: number
}
export interface SessionMeta {
  mode: Mode; mode_label: string; pack: string; title: string
  script: string | null; topic: string | null; questions: string[]; question_times_ms: number[]; target_seconds: number | null
  subtrack?: string | null; audience?: string | null
}
export interface Report {
  id: string; created_at_ms: number; meta: SessionMeta
  typed: boolean; source: 'gemini' | 'browser' | 'typed'; duration_ms: number; target_low: number; target_high: number
  transcript: string; tokens: Tok[]; chunks: Chunk[]; flags: Flag[]
  metrics: {
    wpm: number; word_count: number; fillers_per_minute: number; filler_counts: Record<string, number>; filler_total: number
    hedge_counts: Record<string, number>; hedge_total: number; weak_opener_total: number; repeat_total: number
    signpost_total: number; signpost_counts: Record<string, number>; mean_sentence_length: number; long_sentences: number
    mattr: number; elf_mean: number; mean_length_of_run: number; phonation_time_ratio: number; pause_count: number
    pauses_per_minute: number; mid_clause_pause_ratio: number | null; long_pauses: number; pace_variation: number | null
    loudness_sd: number | null; speech_ms: number | null; pauses_approximate: boolean
  }
  score: { overall: number; ease: number; sub: { pace: number; pauses: number; fillers: number; wording: number; density: number; signposting: number }; tips: string[]; pace_low_confidence: boolean; fillers_low_confidence: boolean }
  coaching: { win: Note; try_next: Note; also_try?: Note[]; readings: Reading[]; confidence_note: string | null }
  voice?: { endings: { ends: { chunk: number; kind: 'sentence' | 'clause' | 'mid'; dir: 'rising' | 'level' | 'falling' | null; trail: boolean | null }[]; comma_falls: number; comma_total: number; sentence_falls: number; sentence_total: number; trail: number; trail_total: number }; notes_used: number | null } | null
  pitch: { median_hz: number; range_st: number; sd_st: number; label: string; liveliness: number } | null
  coverage: number | null
  alignment: Alignment | null
  pace_series: [number, number][]
  pitch_hz: number[]; rms_db: number[]; frame_ms: number
  pauses: [number, number][]; spectro: number[][]; spectro_step_ms: number
  ai: AiCoaching | null; ai_script?: AiScript | null; has_audio: boolean; models: Record<string, string>
}
export interface Summary {
  id: string; created_at_ms: number; mode: Mode; pack: string; title: string; duration_ms: number
  wpm: number; overall: number; ease: number; fillers_per_minute: number; liveliness: number | null
  sub: Report['score']['sub']; typed: boolean; has_ai: boolean; focus: string
}

/** What the user chose on the setup screen; carried into the recorder. */
export interface SessionSetup {
  mode: Mode; pack: string; title: string
  script?: string; topic?: string; questions?: string[]
  targetSeconds: number; prepSeconds: number; readQuestionsAloud: boolean
  subtrack?: string; audience?: string
}
