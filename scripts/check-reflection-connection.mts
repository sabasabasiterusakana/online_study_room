// Read-only checks: no inference request, no reservation, no credentials printed.
import { createRequire } from "node:module";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
const require = createRequire(import.meta.url);
require("@next/env").loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
let networkError = false;
try {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 10_000 });
  await client.models.retrieve("gpt-6-luna");
  console.log("OpenAI: key and gpt-6-luna access confirmed (no inference call)");
} catch (error) {
  if (error instanceof OpenAI.APIError) console.log(`OpenAI: HTTP ${error.status ?? "network_error"}; code=${error.code ?? "unknown"}`);
  else console.log("OpenAI: connection failed");
  if (!(error instanceof OpenAI.APIError) || !error.status) networkError = true;
}
try {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }) },
  });
  // An anonymous role has no EXECUTE permission; 42501 proves the function
  // exists without running it. PGRST202 indicates it is not installed yet.
  const { error } = await supabase.rpc("reflection_quality_version");
  console.log(`Supabase AI migration: ${error?.code === "42501" ? "installed; anonymous access denied" : error?.code === "PGRST202" ? "not applied" : `check required (${error?.code ?? "unexpected result"})`}`);
  if (error && !error.code) networkError = true;
} catch { console.log("Supabase: connection failed"); networkError = true; }
if (networkError) process.exitCode = 2;
