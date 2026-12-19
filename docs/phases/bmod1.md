# bmod1: the build services' models chosen on the dashboard

## 1. The case

The owner, 2026-12-15, after asking whether the dashboard can set the model that designs the buildings: "build that
into the dashboard", and, asked where, "at the start": the choice holds from a service's start, empty is
`pipeline/.env`'s, and another model needs the service started again.

Before the round the two models were the file's alone:

| Service | Model | Variables in `pipeline/.env` |
| --- | --- | --- |
| `/v1` (`building_inference`) | the design of each building (the drafter) | `PIPELINE_DRAFT_PROVIDER`, `PIPELINE_DRAFT_MODEL` |
| the planner (`settlement_planner`) | a settlement's layout (the composition) | `PIPELINE_PLANNER_LLM_PROVIDER`, `PIPELINE_PLANNER_LLM_MODEL` |

The Launch form's model fields were the agent's (`BRAIN_MODEL`, `BRAIN_PLANNER_MODEL`), and the Services cards of the
two started them with no argument.

## 2. The change

- `src/supervisor/programs.ts`: `inference` and `planner` take `model` and `modelProvider` from the page (checked: a
  model's name as the form's other model fields take one; openai or anthropic, the two the services know). A chosen one
  is put into the service's environment (`serviceModelEnv`), which wins over `pipeline/.env` in both services
  (pydantic-settings: a variable of the process before the env file); what is not chosen is not set. The command a card
  shows names the model ("its design model ...", "its layout model ...", or "pipeline/.env's"). `ProgramsView.models`
  tells the page the models `pipeline/.env` names (no key: only the four variables are read out of the parse).
- `ensureBuildServices` takes `models` and starts each service it starts with its model. A service that answers
  already is left as before; when a model was chosen for it the start says that it keeps its own and how to change it.
- `src/supervisor/runDescription.ts`: four fields of the run itself (`runOnly`, no variable, agents only), Design
  model, Design provider, Layout model, Layout provider, shown while Build tools is not off (`when` may say `not`).
  `serviceModelsOf` hands them to `runs.ts`'s start of the services; the review's step about the services names them.
  No variable reaches the agent's container.
- `pipeline/ui`: the Services cards of /v1 and the planner have the fields, with `pipeline/.env`'s model as the
  placeholder and the model a running one was started with; the Launch form reads `when.not`.
- `guide/building.md`: one paragraph.

## 3. Tests

- `src/supervisor/programs.test.ts`: the arguments checked and refused, the variables set and not set, the shown
  command, `pipeline/.env`'s models read without a key, and `ensureBuildServices` with models (started so; an answering
  one keeps its own and the line says so).
- `src/supervisor/bmod1.test.ts`: the four fields (run only, agents, the `when`), a launch's models to the services
  and none to the agent, the review's line, refusals.
- `src/supervisor/runDescription.test.ts` (every option set once) and `stage7Http.test.ts` (the view's new field).
- `npm run typecheck`; `npm test`; `npm run check` in `pipeline/ui` (0 errors) and its build into a scratch directory.

## 4. Open

- No supervisor of the round's code was started and the page was not looked at in a browser: the owner's supervisor
  held the port, and a second one would share its Docker and its directory.
- A model name is not checked against the provider: a name the key does not know fails at the service's first design
  or layout, in its log, as a wrong name in `pipeline/.env` does.
- The provider's key is `pipeline/.env`'s: choosing anthropic with no `ANTHROPIC_API_KEY` there fails the same way.
- `npm run up` and the admin mode still take the file's models.
