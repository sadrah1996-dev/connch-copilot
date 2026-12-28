const endpoints = {
  internet: [
    { name: "Google", url: "https://www.google.com/generate_204" },
    { name: "Cloudflare", url: "https://1.1.1.1/cdn-cgi/trace" }
  ],
  dns: [
    "x.nl01.naproxen.bytheds.com",
    "nl01.naproxen.bytheds.com",
    "de01.naproxen.bytheds.com"
  ],
  servers: [
    { id: "server-ir", host: "x.nl01.naproxen.bytheds.com" },
    { id: "server-nl", host: "nl01.naproxen.bytheds.com" },
    { id: "server-de", host: "de01.naproxen.bytheds.com" }
  ]
};

const timeoutMs = 7000;
const runButton = document.querySelector("#run-check");
const overallStatus = document.querySelector("#overall-status");
const summary = document.querySelector("#status-summary");
const summaryText = summary.querySelector("span:last-child");
const buttonLabel = runButton.querySelector(".button-label");

function timedFetch(url, options = {}) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    window.clearTimeout(timer);
  });
}

function setCard(id, state, result, detail) {
  const card = document.querySelector(`#card-${id}`);
  card.dataset.state = state;
  card.querySelector(".status-pill").textContent = state.toUpperCase();
  card.querySelector("[data-result]").textContent = result;
  if (detail) card.querySelector(".card-foot").textContent = detail;
}

function setServer(server, state, result) {
  const row = document.getElementById(server.id);
  row.dataset.state = state;
  row.querySelector(".server-result").textContent = result;
}

async function checkInternet() {
  const results = await Promise.all(endpoints.internet.map(async endpoint => {
    const start = performance.now();
    try {
      await timedFetch(endpoint.url, { mode: "no-cors", cache: "no-store" });
      return { ok: true, ms: Math.round(performance.now() - start) };
    } catch {
      return { ok: false };
    }
  }));
  const succeeded = results.filter(result => result.ok);
  if (succeeded.length === 2) {
    const fastest = Math.min(...succeeded.map(result => result.ms));
    setCard("internet", "good", `Reachable · ${fastest} ms`, "Both public HTTPS probes responded");
    return { state: "good", message: "Public internet access responded from both independent probes." };
  }
  if (succeeded.length === 1) {
    setCard("internet", "warn", "Partial · 1 of 2 responded", "One endpoint may be blocked or unavailable");
    return { state: "warn", message: "Only one of two public endpoints responded; a single blocked endpoint may explain the partial result." };
  }
  setCard("internet", "bad", "No response", "Both public HTTPS probes failed");
  return { state: "bad", message: "Neither public endpoint responded. Check your connection, captive portal, firewall, or ISP." };
}

async function checkDns() {
  const results = await Promise.all(endpoints.dns.map(async host => {
    const query = new URL("https://dns.google/resolve");
    query.searchParams.set("name", host);
    query.searchParams.set("type", "A");
    try {
      const response = await timedFetch(query, { headers: { Accept: "application/dns-json" }, cache: "no-store" });
      if (!response.ok) return false;
      const data = await response.json();
      return data.Status === 0 && Array.isArray(data.Answer) && data.Answer.some(answer => answer.type === 1);
    } catch {
      return false;
    }
  }));
  const passed = results.filter(Boolean).length;
  if (passed === results.length) {
    setCard("dns", "good", "3 of 3 hostnames resolved", "Google Public DNS returned IPv4 records");
    return { state: "good", message: "Google Public DNS resolved all three server hostnames." };
  }
  if (passed > 0) {
    setCard("dns", "warn", `${passed} of 3 hostnames resolved`, "At least one reference lookup did not complete");
    return { state: "warn", message: `Google Public DNS resolved ${passed} of 3 server hostnames; check the affected hostname or retry.` };
  }
  setCard("dns", "bad", "No hostnames resolved", "Reference DNS lookup failed for all server hosts");
  return { state: "bad", message: "The public DNS reference check failed. The resolver, its route, or those DNS records may be unavailable." };
}

async function checkClock() {
  const localStart = Date.now();
  try {
    const response = await timedFetch(`${window.location.pathname}?clock=${localStart}`, {
      cache: "no-store",
      credentials: "same-origin"
    });
    const localEnd = Date.now();
    const serverDate = response.headers.get("date");
    if (!serverDate) throw new Error("The response did not include a Date header.");
    const serverTime = Date.parse(serverDate);
    if (!Number.isFinite(serverTime)) throw new Error("The Date header was not a valid date.");

    const midpoint = (localStart + localEnd) / 2;
    const differenceSeconds = Math.round((midpoint - serverTime) / 1000);
    const absoluteDifference = Math.abs(differenceSeconds);
    if (absoluteDifference <= 120) {
      setCard("clock", "good", `Within 2 minutes · ${absoluteDifference}s`, `Device: ${new Date(midpoint).toLocaleString()}`);
      return { state: "good", message: "Your device clock is within about two minutes of this site's server clock." };
    }
    setCard("clock", "warn", `Off by about ${absoluteDifference}s`, differenceSeconds > 0 ? "Your device clock appears ahead" : "Your device clock appears behind");
    return { state: "warn", message: `Your device clock differs from this site's server by about ${absoluteDifference} seconds. Check automatic date and time.` };
  } catch {
    setCard("clock", "warn", "Could not compare clocks", "The hosting response did not provide a readable Date header");
    return { state: "warn", message: "The site server's time could not be read, so this check cannot confirm your device clock." };
  }
}

function checkBrowser() {
  const online = navigator.onLine;
  const secure = window.isSecureContext;
  if (online && secure) {
    setCard("browser", "good", "Online · secure context", "Browser reports network access; page uses HTTPS");
    return { state: "good", message: "The browser reports online and this page is loaded in a secure context." };
  }
  const details = [online ? "online" : "offline", secure ? "secure context" : "not a secure context"].join(" · ");
  const state = online ? "warn" : "bad";
  setCard("browser", state, details, "Browser status is a hint, not a full network test");
  return { state, message: `Browser/device check: ${details}. Browser online status can be approximate.` };
}

async function checkServer(server) {
  const url = `https://${server.host}/?connch=${Date.now()}`;
  const start = performance.now();
  try {
    await timedFetch(url, { mode: "no-cors", cache: "no-store", redirect: "follow" });
    setServer(server, "good", `HTTPS responded · ${Math.round(performance.now() - start)} ms`);
    return { state: "good" };
  } catch {
    setServer(server, "warn", "No browser response");
    return { state: "warn" };
  }
}

function updateSummary(results) {
  const failedInternet = results.internet.state === "bad";
  const failedServers = results.servers.filter(result => result.state !== "good").length;
  const failedDns = results.dns.state !== "good";
  const clockOff = results.clock.state !== "good";

  if (failedInternet) {
    overallStatus.textContent = "CONNECTION ISSUE";
    overallStatus.dataset.state = "bad";
    summary.dataset.state = "bad";
    summaryText.textContent = "Internet probes did not respond. Start with Wi-Fi/mobile data, captive portal, firewall, or ISP; retry before drawing a conclusion.";
  } else if (failedServers || failedDns || clockOff || results.internet.state === "warn") {
    overallStatus.textContent = "CHECK DETAILS";
    overallStatus.dataset.state = "warn";
    summary.dataset.state = "warn";
    const clues = [];
    if (failedDns) clues.push("DNS reference lookup");
    if (failedServers) clues.push(`${failedServers} server probe${failedServers === 1 ? "" : "s"}`);
    if (clockOff) clues.push("clock comparison");
    if (results.internet.state === "warn") clues.push("partial internet access");
    summaryText.textContent = `${clues.join(", ")} need attention. See individual results; a failed browser probe alone cannot identify its exact cause.`;
  } else {
    overallStatus.textContent = "LOOKS GOOD";
    overallStatus.dataset.state = "good";
    summary.dataset.state = "good";
    summaryText.textContent = "All checks responded. If an app still fails, investigate that app, its VPN/proxy, firewall rules, or service status.";
  }
}

async function runChecks() {
  runButton.disabled = true;
  buttonLabel.textContent = "Checking connection…";
  overallStatus.textContent = "RUNNING";
  overallStatus.dataset.state = "";
  summary.dataset.state = "";
  summaryText.textContent = "Running internet, DNS, clock, browser, and server checks…";
  setCard("internet", "warn", "Checking…");
  setCard("dns", "warn", "Checking…");
  setCard("clock", "warn", "Checking…");
  setCard("browser", "warn", "Checking…");
  endpoints.servers.forEach(server => setServer(server, "warn", "CHECKING…"));

  try {
    const [internet, dns, clock, browser, ...servers] = await Promise.all([
      checkInternet(),
      checkDns(),
      checkClock(),
      Promise.resolve(checkBrowser()),
      ...endpoints.servers.map(checkServer)
    ]);
    updateSummary({ internet, dns, clock, browser, servers });
    document.querySelector("#run-meta").textContent = `Last checked ${new Date().toLocaleTimeString()} · Results stay in this browser`;
  } finally {
    runButton.disabled = false;
    buttonLabel.textContent = "Run connection check";
  }
}

runButton.addEventListener("click", runChecks);
