/** Defaults aligned with server/ai-server/app/core/config.py (.env). */
export const AI_SETTINGS_DEFAULTS = {
  enrollmentMinImages: 5,
  enrollmentMinEmbeddings: 3,
  numInferenceWorkers: 4,
  bodyTrackFps: 10,
  faceRecogFps: 3,
  reidTimeoutSeconds: 30,
  reidSimilarityThreshold: 0.75,
  faceMatchThreshold: 0.65,
  faceConfirmThreshold: 0.72,
  faceConfirmMinVotes: 3,
} as const;
