import { PROVIDER_ERRORS, type AIProvider, type ProviderRequest, type ProviderResult } from "./types";

/**
 * The provider contract: what any AIProvider must do before app code may use it (types.ts).
 * Free of vitest, so a test, a script or a future adapter can run it. It returns the failures found;
 * an empty list means the provider passes.
 *
 * Each adapter's test gives a factory that builds the provider over a fake transport. The factory
 * gets a scenario saying how the fake model should behave and reports each maxTokens it was sent,
 * so the contract can see what reached the model without knowing the vendor.
 */

export type ContractScenarioKind =
  /** The model calls the tool with `toolInput`. */
  | "tool_ok"
  /** The model calls the tool with input that breaks its schema. */
  | "tool_bad"
  /** The model answers with plain text. */
  | "text_ok"
  /** Every model in the chain is throttled. */
  | "throttle"
  /** Every model times out. */
  | "timeout"
  /** The model fails with an error whose message holds secret looking text (SECRET_SAMPLE). */
  | "error_with_secret"
  /** The day's budget is used up. */
  | "budget_exhausted";

export interface ContractScenario {
  kind: ContractScenarioKind;
  /** The tool input for tool_ok. */
  toolInput: unknown;
  /** The fake transport calls this with the maxTokens of each request that reaches the model. */
  sent: (maxTokens: number) => void;
}

export type ProviderFactory = (scenario: ContractScenario) => AIProvider;

/** Put in the fake vendor error. None of it may come back in a result or a thrown message. */
export const SECRET_SAMPLE = "AKIAABCDEFGHIJKLMNOP secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY Bearer eyJhbGciOiJIUzI1NiJ9.e30.x";

/** Text that looks like a credential: AWS key ids, secret keys, bearer tokens, private keys. */
const SECRET_LIKE = /AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|secret_access_key|aws_secret|[A-Za-z0-9/+]{40}|Bearer\s+[A-Za-z0-9._-]{8,}|sk-[A-Za-z0-9]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;

export const CONTRACT_TOOL = {
  name: "choose_action",
  description: "Choose one action.",
  inputSchema: { type: "object", properties: { action: { type: "string", enum: ["next", "back", "none"] } }, required: ["action"] },
};
const GOOD_INPUT = { action: "next" };

const request = (over: Partial<ProviderRequest> = {}): ProviderRequest => ({
  step: "contract",
  system: "Choose one action.",
  messages: [{ role: "user", text: "Phrase: next" }],
  tool: CONTRACT_TOOL,
  maxTokens: 100,
  deadline: Date.now() + 20_000,
  ...over,
});

/** Runs the whole contract against one provider factory. */
export async function runProviderContract(factory: ProviderFactory): Promise<string[]> {
  const failures: string[] = [];
  const run = async (kind: ContractScenarioKind, req: ProviderRequest, toolInput: unknown = GOOD_INPUT) => {
    const sent: number[] = [];
    const provider = factory({ kind, toolInput, sent: (n) => sent.push(n) });
    let result: ProviderResult | undefined;
    try {
      result = await provider.complete(req);
    } catch (error) {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      failures.push(`${kind}: complete threw instead of returning ok false`);
      if (SECRET_LIKE.test(message)) failures.push(`${kind}: a thrown message holds secret looking text`);
    }
    if (result && !result.ok) {
      if (!(PROVIDER_ERRORS as readonly string[]).includes(result.error)) failures.push(`${kind}: error ${String(result.error)} is not in the enum`);
      if (SECRET_LIKE.test(result.message)) failures.push(`${kind}: the error message holds secret looking text`);
    }
    return { result, sent, provider };
  };
  const expectError = (kind: string, result: ProviderResult | undefined, error: string) => {
    if (result && (result.ok || result.error !== error)) failures.push(`${kind}: expected error ${error}, got ${result.ok ? "ok" : result.error}`);
  };

  // maxTokens is required: a request without it never reaches the model.
  for (const bad of [undefined, 0, -5, 1.5, Number.NaN]) {
    const { result, sent } = await run("tool_ok", request({ maxTokens: bad as number }));
    expectError(`maxTokens ${String(bad)}`, result, "invalid");
    if (sent.length) failures.push(`maxTokens ${String(bad)}: the request reached the model`);
  }

  // maxTokens is capped.
  {
    const { result, sent, provider } = await run("tool_ok", request({ maxTokens: 10_000_000 }));
    const cap = provider.limits.maxTokensCap;
    if (!Number.isInteger(cap) || cap < 1) failures.push("limits.maxTokensCap is not a positive integer");
    if (!sent.length) failures.push("maxTokens cap: no request reached the model");
    if (sent.some((n) => n > cap)) failures.push(`maxTokens cap: the model was sent ${Math.max(...sent)}, above the cap ${cap}`);
    if (!result?.ok) failures.push("maxTokens cap: a large maxTokens should be capped, not refused");
  }

  // The tool input is schema checked.
  {
    const { result } = await run("tool_ok", request());
    if (!result?.ok) failures.push("tool_ok: expected ok");
    else if (JSON.stringify(result.toolInput) !== JSON.stringify(GOOD_INPUT)) failures.push("tool_ok: toolInput is not the model's input");
    else if (!result.usage || typeof result.usage.costMicros !== "number") failures.push("tool_ok: usage is missing");
  }
  expectError("tool_bad", (await run("tool_bad", request(), { action: "delete_everything" })).result, "invalid");

  // Plain text.
  {
    const { result } = await run("text_ok", request({ tool: undefined }));
    if (!result?.ok || typeof result.text !== "string" || !result.text) failures.push("text_ok: expected ok with text");
  }

  // Errors map to the enum.
  expectError("throttle", (await run("throttle", request())).result, "throttled");
  expectError("timeout", (await run("timeout", request())).result, "timeout");
  {
    const { result } = await run("error_with_secret", request());
    if (result?.ok) failures.push("error_with_secret: expected an error");
  }
  {
    const { result, sent } = await run("budget_exhausted", request());
    expectError("budget_exhausted", result, "budget");
    if (sent.length) failures.push("budget_exhausted: the request reached the model");
  }
  return failures;
}
