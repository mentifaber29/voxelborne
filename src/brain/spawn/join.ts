import { Body } from "../../body/body";
import type { EvalConfig } from "../../eval/config";
import { connectBot, disconnect } from "../../eval/runner";
import { brainBody } from "../brainBody";
import { setPerception, type Perception } from "../../body/perception";
import type { JoinedBody } from "./hive";

/**
 * A sub-agent's bot for `npm run agent`: it joins the server under its name as any player does (a
 * new name at the world spawn with nothing, a name that played before where it left, with what it
 * had), waits for the chunks around it (at most 20 s), and gets a body with the reflexes. No
 * command, no teleport. `perception` is its root's profile (5g): a sub-agent perceives as the
 * agent that started it (5h3: before, it got none, so open, in a vanilla run too).
 */
export async function joinServer(
  config: EvalConfig,
  name: string,
  onError: (error: Error) => void = () => undefined,
  perception?: Perception,
  /** Its own task tools on its body (w6: the build and package tools). */
  taskToolsFor?: (body: Body) => JoinedBody["taskTools"]
): Promise<JoinedBody> {
  const bot = await connectBot({ ...config, botUsername: name });
  if (perception) setPerception(bot, perception);
  // An "error" with no listener would end the process; a lost connection comes as "end" after it.
  bot.on("error", onError);
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    bot.waitForChunksToLoad().catch(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 20_000);
    })
  ]);
  clearTimeout(timer);
  const body = new Body(bot);
  let leaving = false;
  const taskTools = taskToolsFor?.(body);
  return {
    body: brainBody(body),
    ...(taskTools ? { taskTools } : {}),
    leave: async () => {
      leaving = true;
      body.reflexes.stop();
      await disconnect(bot);
    },
    onGone: (listener) => {
      bot.once("end", (reason) => {
        if (!leaving) listener(String(reason ?? "the connection ended"));
      });
    }
  };
}
