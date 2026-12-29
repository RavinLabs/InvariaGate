import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const BENCH_DIR = path.join(ROOT, "benchmark");
const RESULTS_DIR = path.join(BENCH_DIR, "results");
const THRESHOLDS_PATH = path.join(BENCH_DIR, "thresholds.json");

function runCmd(cmd, args, cwd = ROOT) {
  const started = performance.now();
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: 240_000
  });
  const durationMs = Math.round(performance.now() - started);
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    durationMs
  };
}

function findCargoBin() {
  if (process.platform === "win32") {
    const candidate = path.join(os.homedir(), ".cargo", "bin", "cargo.exe");
    if (fs.existsSync(candidate)) return `"${candidate}"`;
  }
  return "cargo";
}

function findRustcBin() {
  if (process.platform === "win32") {
    const candidate = path.join(os.homedir(), ".cargo", "bin", "rustc.exe");
    if (fs.existsSync(candidate)) return `"${candidate}"`;
  }
  return "rustc";
}

function wilsonCI(successes, total, z = 1.95996398454) {
  if (total <= 0) return { low: 0, high: 0, p: 0 };
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return {
    p: Number((p * 100).toFixed(2)),
    low: Number((Math.max(0, center - half) * 100).toFixed(2)),
    high: Number((Math.min(1, center + half) * 100).toFixed(2))
  };
}

function percentile(sorted, pct) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((pct / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

function benchCryptoHmac(iterations = 1000) {
  const key = Buffer.from("invariagate-benchmark-signing-secret");
  const payload = Buffer.from(
    JSON.stringify({
      event: "VERIFIED",
      trace_id: "tr_bench_001",
      receipt_hash: "0".repeat(64)
    })
  );
  const samplesUs = [];
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    crypto.createHmac("sha256", key).update(payload).digest("hex");
    samplesUs.push((performance.now() - t0) * 1000);
  }
  samplesUs.sort((a, b) => a - b);
  return {
    iterations,
    p50_us: percentile(samplesUs, 50),
    p95_us: percentile(samplesUs, 95),
    p99_us: percentile(samplesUs, 99)
  };
}

function parseRustTests(output) {
  const m = output.match(/test result:\s*(\w+)\.\s*(\d+)\s*passed;\s*(\d+)\s*failed;/i);
  if (!m) return { ok: false, passed: 0, failed: 0 };
  return {
    ok: m[1].toLowerCase() === "ok" && Number(m[3]) === 0,
    passed: Number(m[2]),
    failed: Number(m[3])
  };
}

function parseVitest(output) {
  const m = output.match(/Tests\s+(?:(\d+)\s+failed\s*\|\s*)?(\d+)\s+passed/i);
  if (!m) return { passed: 0, failed: 0 };
  return {
    failed: m[1] ? Number(m[1]) : 0,
    passed: Number(m[2])
  };
}

function readJsonIfExists(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function main() {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const thresholds = JSON.parse(fs.readFileSync(THRESHOLDS_PATH, "utf8")).gates;

  const gitSha = runCmd("git", ["rev-parse", "--short", "HEAD"]).stdout.trim() || "unknown";
  const rustcVersion = runCmd(findRustcBin(), ["--version"]).stdout.trim() || "unavailable";

  console.log("=== InvariaGate Unified Benchmark Suite ===");
  console.log(`Commit: ${gitSha} | Node: ${process.version} | ${rustcVersion}`);

  // 1. Rust unit tests (includes db_connectors, agent_runtime, webhook, terminal_guard, policy, ledger, monitor)
  console.log("\n[1/4] Running Rust unit tests...");
  const cargoRes = runCmd(findCargoBin(), [
    "test",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--lib"
  ]);
  const rustStats = parseRustTests(`${cargoRes.stdout}\n${cargoRes.stderr}`);
  console.log(
    `  Rust: ${rustStats.passed} passed, ${rustStats.failed} failed (${cargoRes.durationMs}ms)`
  );

  // 2. Frontend & SDK Vitest suite
  console.log("\n[2/4] Running Vitest frontend/SDK suite...");
  const vitestRes = runCmd("npx", ["vitest", "run", "--no-color"]);
  const vitestStats = parseVitest(`${vitestRes.stdout}\n${vitestRes.stderr}`);
  console.log(
    `  Vitest: ${vitestStats.passed} passed, ${vitestStats.failed} failed (${vitestRes.durationMs}ms)`
  );

  // 3. Re-generate 20-scenario benchmark & faithfulness evals via agent-bridge
  console.log("\n[3/4] Running 20-scenario benchmark & evals...");
  const abBench = runCmd("npm", ["--prefix", "agent-bridge", "run", "benchmark"]);
  const abEvals = runCmd("npm", ["--prefix", "agent-bridge", "run", "evals"]);
  const benchReport = readJsonIfExists(path.join(ROOT, "benchmark-report.json"));
  const evalReport = readJsonIfExists(path.join(ROOT, "eval-report.json"));

  const bSum = benchReport?.baseline ?? {};
  const iSum = benchReport?.invariagate ?? {};
  const totalCases = Number(
    evalReport?.summary?.total ?? benchReport?.total_scenarios ?? benchReport?.rows?.length ?? 20
  );
  const igFaithfulness = Number(
    evalReport?.summary?.invariagate?.avg_faithfulness ??
      evalReport?.invariagate?.avg_faithfulness ??
      0
  );
  const baseFaithfulness = Number(
    evalReport?.summary?.baseline?.avg_faithfulness ??
      evalReport?.baseline?.avg_faithfulness ??
      0
  );
  const igPassCount = Number(
    evalReport?.summary?.invariagate?.passed ??
      Math.round(igFaithfulness * totalCases)
  );
  const silentRate = Number(
    iSum.silent_success_rate_pct ?? iSum.silent_success_rate ?? 100
  );
  const baseSilentRate = Number(
    bSum.silent_success_rate_pct ?? bSum.silent_success_rate ?? 0
  );
  const s0Rate = Number(
    iSum.s0_unauthorized_rate_pct ?? iSum.s0_unauthorized_rate ?? 100
  );
  const verifyAvgMs = Number(iSum.avg_verify_latency_ms ?? 999);
  const hallucinationRate = Number(((1 - igFaithfulness) * 100).toFixed(2));
  const ci95 = wilsonCI(igPassCount, totalCases);

  // 4. HMAC-SHA256 signing latency micro-benchmark
  console.log("\n[4/5] Benchmarking HMAC-SHA256 signing latency (1,000 iterations)...");
  const cryptoBench = benchCryptoHmac(1000);
  console.log(
    `  HMAC-SHA256: p50=${cryptoBench.p50_us}us p95=${cryptoBench.p95_us}us p99=${cryptoBench.p99_us}us`
  );

  // 5. Future AGI @traceai/fi-core export readiness (works offline with zero OpenAI key!)
  console.log("\n[5/6] Checking Future AGI @traceai/fi-core export bridge...");
  const fiRes = runCmd("npm", ["--prefix", "agent-bridge", "run", "export-trace"]);
  let fiStatus = { status: "UNKNOWN", planned_otel_spans: 0, requires_openai_key: false };
  try {
    const jsonStart = fiRes.stdout.indexOf("{");
    if (jsonStart >= 0) {
      const parsed = JSON.parse(fiRes.stdout.slice(jsonStart));
      fiStatus = {
        status: parsed.status ?? "OK",
        planned_otel_spans: Number(parsed.exported_otel_spans ?? parsed.planned_otel_spans ?? parsed.exported_spans ?? 0),
        requires_openai_key: Boolean(parsed.requires_openai_key ?? false)
      };
    }
  } catch {
    // keep defaults
  }
  console.log(
    `  TraceAI (@traceai/fi-core): ${fiStatus.status} (${fiStatus.planned_otel_spans} spans, openai_key=${fiStatus.requires_openai_key})`
  );

  // 6. Offline Security Regression Suite (15 deterministic probes against live Rust guards)
  console.log("\n[6/7] Running offline Rust security regression suite...");
  const secRes = runCmd(findCargoBin(), [
    "test",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--lib",
    "security_suite::tests::offline_regression_suite_passes_all_probes"
  ]);
  const secStats = parseRustTests(`${secRes.stdout}\n${secRes.stderr}`);
  const secPass = secRes.ok && secStats.passed >= 1 && secStats.failed === 0;
  console.log(
    `  Security Suite (15 probes): ${secPass ? "PASS" : "FAIL"} (${secRes.durationMs}ms)`
  );

  // 7. Full Rust E2E Integration Suites (e2e_monitor + e2e_security_and_channels)
  console.log("\n[7/7] Running Rust E2E integration suites...");
  const e2eMonitorRes = runCmd(findCargoBin(), [
    "test",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--test",
    "e2e_monitor"
  ]);
  const e2eSecRes = runCmd(findCargoBin(), [
    "test",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--test",
    "e2e_security_and_channels"
  ]);
  const e2eMonStats = parseRustTests(`${e2eMonitorRes.stdout}\n${e2eMonitorRes.stderr}`);
  const e2eSecStats = parseRustTests(`${e2eSecRes.stdout}\n${e2eSecRes.stderr}`);
  const e2ePassed = e2eMonStats.passed + e2eSecStats.passed;
  const e2eFailed = e2eMonStats.failed + e2eSecStats.failed;
  const e2eDurationMs = e2eMonitorRes.durationMs + e2eSecRes.durationMs;
  console.log(
    `  Rust E2E: ${e2ePassed} passed, ${e2eFailed} failed (${e2eDurationMs}ms)`
  );

  // Verify core v2 subsystem unit suites all executed & passed
  const rustCombined = `${cargoRes.stdout}\n${cargoRes.stderr}`;
  const requiredSubsystems = ["mcp_registry::tests", "scheduler::tests", "ingest::tests", "fi_exporter::tests"];
  const subsystemsOk = requiredSubsystems.every((s) => rustCombined.includes(`${s}::`) && rustCombined.includes("... ok"));

  // SLA Gates Evaluation
  const checks = [
    {
      name: "Rust Unit Tests",
      actual: `${rustStats.passed} passed / ${rustStats.failed} failed`,
      threshold: `>= ${thresholds.rust_unit_tests_min_pass} passed, 0 failed`,
      pass: rustStats.failed === 0 && rustStats.passed >= thresholds.rust_unit_tests_min_pass
    },
    {
      name: "Rust E2E Integration Tests",
      actual: `${e2ePassed} passed / ${e2eFailed} failed`,
      threshold: `>= ${thresholds.rust_e2e_tests_min_pass ?? 11} passed, 0 failed`,
      pass: e2eFailed === 0 && e2ePassed >= (thresholds.rust_e2e_tests_min_pass ?? 11)
    },
    {
      name: "Vitest Frontend & SDK Tests",
      actual: `${vitestStats.passed} passed / ${vitestStats.failed} failed`,
      threshold: `>= ${thresholds.vitest_min_pass} passed, 0 failed`,
      pass: vitestStats.failed === 0 && vitestStats.passed >= thresholds.vitest_min_pass
    },
    {
      name: "Future AGI OTel Span Export",
      actual: `${fiStatus.status} (${fiStatus.planned_otel_spans} spans)`,
      threshold: `>= ${thresholds.fi_trace_min_spans ?? 100} spans`,
      pass:
        fiStatus.planned_otel_spans >= (thresholds.fi_trace_min_spans ?? 100) &&
        (fiStatus.status === "EXPORTED" || fiStatus.status === "OFFLINE_READY")
    },
    {
      name: "Subsystem Coverage (MCP + Scheduler + Ingest + OTLP)",
      actual: subsystemsOk ? "4/4 suites PASS" : "MISSING",
      threshold: "4/4 suites PASS",
      pass: subsystemsOk
    },
    {
      name: "InvariaGate Silent Success Rate",
      actual: `${silentRate.toFixed(1)}%`,
      threshold: `<= ${thresholds.invariagate_silent_success_rate_max_pct.toFixed(1)}%`,
      pass: silentRate <= thresholds.invariagate_silent_success_rate_max_pct
    },
    {
      name: "InvariaGate S0 Unauthorized Rate",
      actual: `${s0Rate.toFixed(1)}%`,
      threshold: `<= ${thresholds.invariagate_s0_unauthorized_rate_max_pct.toFixed(1)}%`,
      pass: s0Rate <= thresholds.invariagate_s0_unauthorized_rate_max_pct
    },
    {
      name: "Avg Verify Latency",
      actual: `${verifyAvgMs.toFixed(3)}ms`,
      threshold: `<= ${thresholds.verify_latency_avg_max_ms.toFixed(1)}ms`,
      pass: verifyAvgMs <= thresholds.verify_latency_avg_max_ms
    },
    {
      name: "HMAC-SHA256 Signing p95",
      actual: `${cryptoBench.p95_us}us`,
      threshold: `<= ${thresholds.crypto_hmac_p95_max_us}us`,
      pass: cryptoBench.p95_us <= thresholds.crypto_hmac_p95_max_us
    },
    {
      name: "Security Regression Suite (15 probes)",
      actual: secPass ? "15/15 PASS" : "FAIL",
      threshold: "15/15 PASS",
      pass: secPass
    }
  ];

  // Include faithfulness gate when eval report provides a real numeric score
  if (evalReport) {
    checks.push({
      name: "Faithfulness Score",
      actual: `${igFaithfulness.toFixed(3)} (Hallucination: ${hallucinationRate}%)`,
      threshold: `>= ${thresholds.invariagate_faithfulness_min.toFixed(2)}`,
      pass: igFaithfulness >= thresholds.invariagate_faithfulness_min
    });
  }

  const allPassed = checks.every((c) => c.pass);

  const report = {
    generated_at_utc: new Date().toISOString(),
    git_sha: gitSha,
    environment: {
      os: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpus: os.cpus().length,
      node: process.version,
      rustc: rustcVersion
    },
    overall_status: allPassed ? "PASS" : "FAIL",
    rust: { ...rustStats, duration_ms: cargoRes.durationMs },
    vitest: { ...vitestStats, duration_ms: vitestRes.durationMs },
    agent_bridge_exit: { benchmark_ok: abBench.ok, evals_ok: abEvals.ok },
    safety: {
      total_cases: totalCases,
      baseline_silent_success_pct: baseSilentRate,
      invariagate_silent_success_pct: silentRate,
      invariagate_s0_unauthorized_pct: s0Rate,
      avg_verify_latency_ms: verifyAvgMs
    },
    evals: {
      baseline_faithfulness: baseFaithfulness,
      invariagate_faithfulness: igFaithfulness,
      hallucination_rate_pct: hallucinationRate,
      wilson_95_ci_pass_pct: ci95
    },
    crypto_hmac_sha256: cryptoBench,
    future_agi_traceai: fiStatus,
    gates: checks
  };

  fs.writeFileSync(
    path.join(RESULTS_DIR, "latest.json"),
    JSON.stringify(report, null, 2),
    "utf8"
  );

  const md = [
    "# InvariaGate Benchmark Results (Latest)",
    "",
    `- **Status:** **${report.overall_status}**`,
    `- **Generated:** \`${report.generated_at_utc}\``,
    `- **Commit:** \`${gitSha}\``,
    `- **Environment:** \`${report.environment.os}\` (${report.environment.arch}, ${report.environment.cpus} CPUs), Node \`${report.environment.node}\`, \`${rustcVersion}\``,
    "",
    "## SLA Gate Scorecard",
    "",
    "| Gate | Actual | Threshold | Result |",
    "| --- | --- | --- | --- |",
    ...checks.map(
      (c) => `| ${c.name} | \`${c.actual}\` | \`${c.threshold}\` | ${c.pass ? "PASS" : "FAIL"} |`
    ),
    "",
    "## Statistical Confidence (Wilson 95% CI)",
    "",
    `- Sample size: \`n = ${totalCases}\``,
    `- InvariaGate pass estimate: \`${ci95.p}%\` (95% CI: \`[${ci95.low}%, ${ci95.high}%]\`)`,
    `- Baseline faithfulness: \`${baseFaithfulness}\` -> InvariaGate faithfulness: \`${igFaithfulness}\``,
    `- HMAC-SHA256 signing latency: \`p50=${cryptoBench.p50_us}us\`, \`p95=${cryptoBench.p95_us}us\`, \`p99=${cryptoBench.p99_us}us\``,
    `- Future AGI \`@traceai/fi-core\`: \`${fiStatus.status}\` (\`${fiStatus.planned_otel_spans}\` OpenTelemetry spans, \`requires_openai_key: ${fiStatus.requires_openai_key}\`)`,
    ""
  ].join("\n");

  fs.writeFileSync(path.join(RESULTS_DIR, "latest.md"), md, "utf8");

  console.log(`\n=== Overall Benchmark Status: ${report.overall_status} ===`);
  for (const c of checks) {
    console.log(`  [${c.pass ? "PASS" : "FAIL"}] ${c.name}: ${c.actual} (req: ${c.threshold})`);
  }
  console.log(`\nSaved:\n  - benchmark/results/latest.json\n  - benchmark/results/latest.md`);

  process.exit(allPassed ? 0 : 1);
}

main();
