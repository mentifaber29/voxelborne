/**
 * Settings whose names read like a secret's and are none (ct11).
 *
 * Two places keep secrets out of a child's environment by the variable's name: the build
 * pipeline's services (`src/build/pipelinePaths.ts`: any name with KEY, TOKEN, SECRET or PASSWORD
 * in it) and the box (`src/container/box.ts`: any that ends so). The town's run of 2026-12-01:
 * `PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY=16` in the shell never reached the `/v1` service that
 * `npm run up` started. It is a number of jobs per API key and was left out as a key; the service
 * told the planner 6 and the planner capped its drafts at 6. The drafter's token ceilings and the
 * names of its prompt cache keys went the same way.
 *
 * So these are named, one by one. A new setting of pipeline/ with such a name belongs here or is a
 * secret: `pipelinePaths.test.ts` reads `pipeline/.env.example` and fails for one that is neither.
 */
export const PLAIN_SETTINGS: ReadonlySet<string> = new Set([
  "PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY",
  "PIPELINE_DRAFT_MAX_TOKENS",
  "PIPELINE_DRAFT_MIN_TOKENS",
  "PIPELINE_DRAFT_TOKENS_BASE",
  "PIPELINE_DRAFT_TOKENS_PER_EDGE",
  "PIPELINE_DRAFT_CACHE_KEY_NAMESPACE",
  "PIPELINE_DRAFT_CACHE_KEY_SHARDS",
  "PIPELINE_PLANNER_DEFAULT_TOKEN_BUDGET",
  "PIPELINE_PLANNER_LLM_MAX_TOKENS"
]);

/** The pipeline's settings that are secrets: keys and tokens of its services. Never passed on by name. */
export const PIPELINE_SECRETS: ReadonlySet<string> = new Set([
  "PIPELINE_API_KEYS",
  "PIPELINE_DRAFT_API_KEY",
  "PIPELINE_PLANNER_LLM_API_KEY",
  "PIPELINE_PLANNER_INFERENCE_TOKEN",
  "PIPELINE_PLANNER_WORLD_API_TOKEN",
  "PIPELINE_V1_TOKEN"
]);
