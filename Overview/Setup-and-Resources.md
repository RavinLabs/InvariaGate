# Setup & Resources

Source: [Participant Guide (PDF)](https://spaces.geekroom.co.in/images/programs/future-agi-hacks/participant-guide.pdf) (pages 4, 5, 7), [23 Dec Announcement](https://spaces.geekroom.co.in/dashboard/future-agi-hacks), and [Future AGI / TrajectDB GitHub](https://github.com/future-agi).

---

## Step 0: Get Future AGI Platform Access

1. Create a free account at [https://app.futureagi.com](https://app.futureagi.com) (skip if you already have one).
2. Fill in the [Platform Access Form](https://docs.google.com/forms/d/e/1FAIpQLSdkH-RZ-WA0i9skaXMMxQbjgJUz-rzo7OoEcXui6SoV7TM-lg/viewform) with your **team name** and the **exact same email** you signed up with.

---

## 1. Add Future AGI Tracing (`traceAI`)

OpenTelemetry tracing for LLM calls, agents, tools, and retrieval. Works with OpenAI, Anthropic, LangChain/LangGraph, CrewAI, LlamaIndex, OpenAI Agents, and more.

### Python
```bash
pip install fi-instrumentation-otel traceai-openai
export FI_API_KEY=... FI_SECRET_KEY=... OPENAI_API_KEY=...
```

```python
from fi_instrumentation import register
from fi_instrumentation.fi_types import ProjectType
from traceai_openai import OpenAIInstrumentor

provider = register(project_name="my-hackathon-agent", project_type=ProjectType.OBSERVE)
OpenAIInstrumentor().instrument(tracer_provider=provider)
# ...run your agent as normal, then provider.shutdown() before exit
```

Using another framework? Swap in its package, such as `traceAI-langchain`, `traceAI-anthropic`, or `traceAI-crewai`.

### TypeScript
```bash
npm install @traceai/fi-core @traceai/openai
```

---

## 2. Add Future AGI Evals (`ai-evaluation`)

Run checks like **faithfulness** and **hallucination** on your agent's output, locally or with Future AGI's hosted models.

```bash
pip install ai-evaluation
```

```python
from fi.evals import evaluate

result = evaluate("faithfulness", output=agent_answer, context=source_text)
print(result.score, result.passed)
```

---

## 3. Optional Starting Point: Omega

[Omega](https://github.com/future-agi/omega) is Future AGI's open-source framework for agents that run for hours: event triggers, crash-proof runs, agent crews, memory, and guardrails.

### Prerequisites
- **Node.js 22.18.0** or later
- **pnpm 10.12.1** (source build only)
- **Git**, and **Docker** (for local Studio)
- Any one model provider key (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or `GROQ_API_KEY`) — or start keyless with the **73 keyless cookbooks** and the `echo` backend.

### Install the CLI (pick one)
```bash
# Option A: one-line installer
curl -fsSL https://raw.githubusercontent.com/future-agi/omega/main/scripts/install-remote.sh | sh -s -- --github

# Option B: Homebrew (macOS / Linux)
brew install future-agi/tap/omega

# Option C: build from source (needed for the examples in the guide)
git clone https://github.com/future-agi/omega.git && cd omega
pnpm install && pnpm build
```

> Note from guide: The global npm package (`npm install -g @future-agi/omega`) is marked "publishing next" in the repo. Use the installer, Homebrew, or a source build until it's live.

### First Run
```bash
omega setup                                        # pick a provider and add your key
omega chat                                         # talk to your first agent
echo "hello there" | omega chat --backend echo --json  # smoke test, no key
```

### Run Local Studio (Visual Debugger)
```bash
cp .env.example .env                               # add your model key here
docker compose up --build -d
docker compose exec omega-studio cat /data/serve-token  # login token
# Studio: http://localhost:4110 · Server: http://localhost:4100
```

### Omega Starters by Track
| Track | Start Here |
|-------|------------|
| **01 · Business** | `cookbook/63` · `cookbook/12` · `cookbook/42` |
| **02 · Engineering** | `durable-runs` · `omega-agents/coding-task` · `cookbook/54` |
| **03 · Hiring** | `cookbook/12` · `cookbook/26` |
| **04 · Support** | `self-improvement.ts` · `guard-a-support-agent` |
| **05 · Research** | `crew.ts` · `omega-agents/research-report` |

---

## 4. TrajectDB (Mentioned in 24 Dec Giveaway)

**TrajectDB** is Future AGI's open-source (Apache 2.0), Rust-based database for storing and querying AI agent trajectories, LLM telemetry, and multimodal traces.

- **Unified storage:** Combines LLM spans, tool executions, eval scores, voice/multimodal telemetry, and vector embeddings in a single binary.
- **ATQL (Agent Trajectory Query Language):** Extends PostgreSQL/ClickHouse SQL with `TRAJECTORY` pattern matching, `SHOW TREE`, `SHOW TIMELINE`, `DIFF TRAJECTORIES`, `REPLAY`, and `ANALYZE CACHE`.
- **Hybrid search:** Full-text (BM25) + vector similarity via Reciprocal Rank Fusion (RRF).
- **Deployment:** Embedded, WebAssembly (WASM < 215 KiB), standalone node, or cloud object storage (S3, GCS, MinIO).
- **Giveaway:** [Submit your X quote post](https://docs.google.com/forms/d/e/1FAIpQLSeP-f9N-6eoupT56VGPFHPHWVvPnQGbis6GSRtz6bWjUmZasQ/viewform) (top 5 win $50 each).

---

## 5. Official Links & Documentation

### Future AGI — Tracing, Evals & Platform
| Resource | URL |
|----------|-----|
| Future AGI App | [app.futureagi.com](https://app.futureagi.com) |
| Future AGI Docs | [docs.futureagi.com](https://docs.futureagi.com) |
| Future AGI GitHub Org | [github.com/future-agi](https://github.com/future-agi) |
| `traceAI` (Tracing) | [github.com/future-agi/traceAI](https://github.com/future-agi/traceAI) |
| `ai-evaluation` (Evals) | [github.com/future-agi/ai-evaluation](https://github.com/future-agi/ai-evaluation) |
| Future AGI Platform (Self-host) | [github.com/future-agi/future-agi](https://github.com/future-agi/future-agi) |

### Omega — Optional Framework
| Resource | URL |
|----------|-----|
| Omega Repo | [github.com/future-agi/omega](https://github.com/future-agi/omega) |
| Docs Home | `docs/public-docs/index.md` (in repo) |
| Quickstart & Installation | `get-started/quickstart.md` · `installation.md` (in repo) |
| All 73 Cookbooks | `examples/cookbook/README.md` (in repo) |
| Report a Bug | [github.com/future-agi/omega/issues](https://github.com/future-agi/omega/issues) |

### Hackathon & Community
| Resource | URL |
|----------|-----|
| Hackathon Page | [spaces.geekroom.co.in/hackathons/future-agi-hacks](https://spaces.geekroom.co.in/hackathons/future-agi-hacks) |
| Participant Guide (PDF) | [participant-guide.pdf](https://spaces.geekroom.co.in/images/programs/future-agi-hacks/participant-guide.pdf) |
| Spaces Dashboard | [spaces.geekroom.co.in/dashboard/future-agi-hacks](https://spaces.geekroom.co.in/dashboard/future-agi-hacks) |
| Project Submission Form | [Submit Form](https://spaces.geekroom.co.in/dashboard/future-agi-hacks/forms/c4f8a2e1-9b3d-4e6f-8a7c-2d1e0f9b8a73) |
| WhatsApp Participants Group | [Join Group](https://chat.whatsapp.com/G2J3QqjIP9X9cf0YPvTsrZ?mode=gi_t) |
| Geek Room Contact | `team@geekroom.co.in` |
