# Tracks & Problem Statements

Source: [Future AGI Hacks Website](https://spaces.geekroom.co.in/hackathons/future-agi-hacks) and [Participant Guide (PDF)](https://spaces.geekroom.co.in/images/programs/future-agi-hacks/participant-guide.pdf) (pages 1–3, 7).

> **Theme for every track:** *"AI agents hallucinate. Build ones that don't."*  
> Whatever you build, show how your agent avoids or catches its own mistakes.

**How it works:**
1. **Pick a track** — Six broad tracks. Choose one, then pick any real problem inside it.
2. **Build your way** — Omega, LangGraph, CrewAI, OpenAI Agents SDK, or plain code; any model, any language.
3. **Trace and evaluate (Bonus / Required per announcement)** — Use Future AGI tracing and evals while you build, and show it in your demo.

*(Note: Ideas listed below are starting points, not a fixed list. Any real problem that fits a track counts.)*

---

## Track 01 — Real business problems

Agents that run part of a real business: orders, payments, sales, operations.  
Small and mid-size businesses lose money to missed follow-ups, manual data entry, and slow replies.

**Ideas to start from:**
- A WhatsApp shop assistant that takes orders and asks the owner before anything risky
- Invoice and payment follow-ups that run on a schedule
- Lead qualification that drafts the first reply for a sales team

**Judges will ask:**
- Who is the business, and what does it cost them today?
- What does the agent do on its own, and what needs a human?

**Omega starters:** `cookbook/63` · `cookbook/12` · `cookbook/42`

---

## Track 02 — Engineering at enterprise scale

Agents that solve real coding problems inside a company's codebase and workflow.  
Engineering teams drown in issue triage, reviews, flaky tests, on-call alerts, and old code nobody wants to touch.

**Ideas to start from:**
- A repo agent that triages issues, finds duplicates, and drafts small fixes
- A PR reviewer that checks the team's own rules, not generic advice
- An on-call agent that reads alerts and logs and suggests the first fix

**Judges will ask:**
- Does it work on a real repo, not a toy one?
- What stops it from pushing a bad change?

**Omega starters:** `durable-runs` · `omega-agents/coding-task` · `cookbook/54`

---

## Track 03 — Hiring and people

Agents that make hiring faster and fairer, from sourcing to onboarding.  
Recruiters spend hours on screening, scheduling, and follow-ups, and candidates wait weeks for an answer.

**Ideas to start from:**
- Screening that explains every score against the job description
- An interview scheduler that handles reschedules over email or chat
- An onboarding buddy that answers a new hire's questions from company docs

**Judges will ask:**
- Can a recruiter see why the agent made each call?
- How do you keep it fair: no screening on age, gender, college name, or photos?

**Omega starters:** `cookbook/12` · `cookbook/26`

---

## Track 04 — Customer support and experience

Agents that resolve customer issues, and get better at it over time.  
Support bots repeat the same wrong answers and make customers type "talk to a human".

**Ideas to start from:**
- A support agent that learns which answers actually solved tickets
- A voice or chat agent that hands over to a human with full context
- A returns and refunds agent that follows policy exactly

**Judges will ask:**
- How often does it resolve the issue without a human?
- What happens when it doesn't know the answer?

**Omega starters:** `self-improvement.ts` · `guard-a-support-agent`

---

## Track 05 — Research and knowledge work

Agents that find, check, and explain information people can trust.  
One agent writing a report will confidently make things up. People need answers they can check.

**Ideas to start from:**
- A research crew where a fact-checker must approve every claim, with a source
- Q&A over a company's documents that cites the exact page
- A weekly brief on a topic that runs by itself

**Judges will ask:**
- Does every claim link to a real source?
- How does it catch its own mistakes?

**Omega starters:** `crew.ts` · `omega-agents/research-report`

---

## Track 06 — Open innovation

Anything else. If an agent can solve it, build it.  
Health, education, climate, finance, government, your college, your city. If there's a real user with a real problem, it counts.

**Ideas to start from:**
- An agent for a problem you or someone you know actually has
- A tool for an underserved language or community
- Something the judges haven't thought of yet

**Judges will ask:**
- Who is the user, and have you talked to one?
- Why does this need an agent, not a simple script?

---

## Core Future AGI Platform Flow (from Website)

The website highlights five stages of making your agent reliable:

| Stage | What it does |
|-------|--------------|
| **Simulate** | Run thousands of tricky conversations before any real user (e.g., angry customer, noisy line, interruptions, out-of-policy refund requests). |
| **Evaluate** | Score every answer and pinpoint every hallucination. |
| **Guard** | Block bad outputs in milliseconds, live. |
| **Observe** | Trace every step of every run. |
| **Optimize** | Learn from production and ship a better agent. |
