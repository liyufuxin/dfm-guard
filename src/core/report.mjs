/**
 * 报告组装：CLI、MCP、后续的网页/CI 都走这一处，保证输出结构唯一。
 */
import { loadBoard } from '../reader/project.mjs';
import { runRules, DEFAULT_PROFILE, makeProfile, maskBridgeMin } from '../rules/index.mjs';

export const SCHEMA_VERSION = '1.1';

export function buildReport({ project, copperOz = 1, solderMask = 'green' }) {
  const loaded = loadBoard(project);
  const isDefault = Number(copperOz) === 1 && (!solderMask || solderMask === 'green');
  const profile = isDefault ? DEFAULT_PROFILE : makeProfile({ copperOz, solderMask });
  const result = runRules(loaded.model, profile);
  return {
    schemaVersion: SCHEMA_VERSION,
    tool: { name: 'dfm-guard', version: '0.2.0' },
    project: loaded.project,
    process: {
      profile: profile.name,
      copperOz: profile.copperOz,
      solderMask: profile.solderMask,
      maskBridgeMin: maskBridgeMin(profile),
      minTrackWidth: profile.minTrackWidth,
    },
    summary: result.summary,
    findings: result.findings,
  };
}
