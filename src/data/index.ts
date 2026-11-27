/**
 * Data layer entry point for non-React code. React hooks live in `@/data/hooks` (client only).
 * See src/data/README.md.
 */
export { getDb, canUseDb, getMeta, setMeta, getDeviceId, META_KEYS, DB_NAME } from "./db";
export type { CredoDB, DirtyRow, MetaRow } from "./db";
export {
  create,
  update,
  put,
  upsert,
  remove,
  get,
  list,
  now,
  newId,
  defaultPreferences,
  defaultProgramState,
  getProfile,
  saveProfile,
  updateProfile,
  getPreferences,
  getPreferencesOrDefault,
  updatePreferences,
  getProgramState,
  updateProgramState,
} from "./repo";
export type {
  RecordOf,
  NewRecord,
  RecordPatch,
  RecordData,
  ReadOptions,
  ProfileData,
  PreferencesData,
  ProgramStateData,
} from "./repo";
export { exportAll, exportAllAsJson, importAll, wipeAll, ImportError, EXPORT_FORMAT, EXPORT_VERSION } from "./transfer";
export type { ExportEnvelope, ImportResult } from "./transfer";
