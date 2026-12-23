// Test the auto-switch fallback logic in ChatCompletions.ask()
// Simulates: primary model fails (timeout/429/5xx), fallback succeeds.
const ChatCompletions = require("../app/chat-completions");

// --- Mock callbacks ---
const events = [];
function makeCallbacks(extra) {
  return {
    status: (s) => events.push(["status", s]),
    done: (answer) => events.push(["done", answer]),
    fail: (msg) => events.push(["fail", msg]),
    error: (msg) => events.push(["error", msg]),
    cancel: () => {},
    frame: async () => null,
    prepare: () => {},
    arm: () => {},
    tr: (text) => text,
    preferences: "",
    language: "en",
    shortcuts: { match: () => null },
    numbers: () => null,
    point: () => null,
    workflow: () => null,
    partial: () => {},
    ...extra,
  };
}

// --- Mock request: fail primary with given error, succeed on fallback ---
function makeRequest(failPrimaryWith, failPrimaryStatus) {
  const calls = [];
  const request = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.model);
    if (body.model === "primary-model") {
      if (failPrimaryWith) throw failPrimaryWith;
      if (failPrimaryStatus)
        return { ok: false, status: failPrimaryStatus, body: null };
    }
    return { ok: true, status: 200, body: null };
  };
  request.calls = calls;
  return request;
}

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log("  PASS " + name);
  } else {
    fail++;
    console.log("  FAIL " + name, extra ?? "");
  }
}

async function run() {
  // Test 1: primary times out -> fallback succeeds
  console.log("Test 1: primary timeout -> fallback");
  {
    events.length = 0;
    const err = new Error("timeout");
    err.name = "TimeoutError";
    const request = makeRequest(err, null);
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check(
      "fallback model was called",
      request.calls.includes("fallback-model"),
    );
    check("primary was called first", request.calls[0] === "primary-model");
    check(
      "activeModel updated to fallback",
      client.activeModel === "fallback-model",
    );
  }

  // Test 2: primary 429 -> fallback succeeds
  console.log("Test 2: primary 429 -> fallback");
  {
    events.length = 0;
    const request = makeRequest(null, 429);
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check(
      "fallback model was called",
      request.calls.includes("fallback-model"),
    );
    check(
      "activeModel updated to fallback",
      client.activeModel === "fallback-model",
    );
  }

  // Test 3: primary 5xx -> fallback succeeds
  console.log("Test 3: primary 500 -> fallback");
  {
    events.length = 0;
    const request = makeRequest(null, 500);
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check(
      "fallback model was called",
      request.calls.includes("fallback-model"),
    );
    check(
      "activeModel updated to fallback",
      client.activeModel === "fallback-model",
    );
  }

  // Test 4: primary 401 -> NO fallback (auth error is not retryable)
  console.log("Test 4: primary 401 -> no fallback");
  {
    events.length = 0;
    const request = makeRequest(null, 401);
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check("fallback NOT called", !request.calls.includes("fallback-model"));
    check(
      "error reported",
      events.some(([t]) => t === "fail" || t === "error"),
    );
  }

  // Test 5: primary succeeds -> no fallback
  console.log("Test 5: primary succeeds -> no fallback");
  {
    events.length = 0;
    const request = makeRequest(null, null);
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check(
      "only primary called",
      request.calls.length === 1 && request.calls[0] === "primary-model",
    );
    check("activeModel stays primary", client.activeModel === "primary-model");
  }

  // Test 6: all models fail -> error reported
  console.log("Test 6: all models fail");
  {
    events.length = 0;
    const err = new Error("timeout");
    err.name = "TimeoutError";
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      async () => {
        throw err;
      },
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("hello");
    check(
      "error reported",
      events.some(([t]) => t === "fail" || t === "error"),
    );
  }

  // Test 7: activeModel remembered - second ask uses fallback directly
  console.log("Test 7: activeModel remembered across asks");
  {
    events.length = 0;
    const err = new Error("timeout");
    err.name = "TimeoutError";
    let calls = [];
    const request = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body.model);
      if (body.model === "primary-model") throw err;
      return { ok: true, status: 200, body: null };
    };
    const client = new ChatCompletions(
      "key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.fallbackModels = ["fallback-model"];
    client.read = async (res) => ({ content: "ok" });
    await client.ask("first");
    calls = [];
    await client.ask("second");
    check("second ask uses fallback directly", calls[0] === "fallback-model");
  }

  // Test 8: per-profile endpoint + key switching
  console.log("Test 8: multi-endpoint profile fallback (endpoint + key)");
  {
    events.length = 0;
    const err = new Error("timeout");
    err.name = "TimeoutError";
    const calls = [];
    const request = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({
        url,
        model: body.model,
        auth: init.headers.Authorization,
      });
      if (url === "https://primary.example/v1/chat/completions") throw err;
      return { ok: true, status: 200, body: null };
    };
    const client = new ChatCompletions(
      "primary-key",
      makeCallbacks({ model: "primary-model" }),
      request,
    );
    client.endpoint = "https://primary.example/v1/chat/completions";
    client.fallbacks = [
      {
        model: "qwen4-35b-a3b",
        endpoint: "https://internal.example/v1/chat/completions",
        key: "internal-key",
      },
    ];
    client.read = async () => ({ content: "ok" });
    await client.ask("hello");
    check(
      "primary hit its own endpoint with its own key",
      calls[0]?.url === "https://primary.example/v1/chat/completions" &&
        calls[0]?.auth === "Bearer primary-key",
    );
    check(
      "fallback hit its own endpoint with its own key",
      calls[1]?.url === "https://internal.example/v1/chat/completions" &&
        calls[1]?.auth === "Bearer internal-key" &&
        calls[1]?.model === "qwen4-35b-a3b",
    );
    check(
      "activeAttempt remembers the winning profile",
      client.activeAttempt?.model === "qwen4-35b-a3b" &&
        client.activeAttempt?.endpoint ===
          "https://internal.example/v1/chat/completions",
    );
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}

run().catch((e) => {
  console.error("Test crashed:", e);
  process.exit(1);
});
