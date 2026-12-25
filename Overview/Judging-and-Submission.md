# Judging & Submission Guide

Source: [Participant Guide (PDF)](https://spaces.geekroom.co.in/images/programs/future-agi-hacks/participant-guide.pdf) (page 6), [15 Dec Announcement](https://spaces.geekroom.co.in/dashboard/future-agi-hacks), and [Website](https://spaces.geekroom.co.in/hackathons/future-agi-hacks).

---

## Judging Criteria

| Criterion | What Judges Look For | Weight |
|-----------|----------------------|--------|
| **Real problem, real value** | A real user would want this, and the problem is clear | **25%** |
| **Works live** | The demo runs end to end, on screen, without faked steps | **25%** |
| **Doesn't hallucinate** | How the agent avoids, catches, or flags its own mistakes | **25%** |
| **Agent design** | Real agent behaviour: tools, memory, planning, human approval where it matters | **25%** |
| **Bonus** | Future AGI tracing and evals used during the build, shown in the demo | **+10** |

### What to Show for the Future AGI Bonus (+10)
From Participant Guide p.4:
1. A **trace** of one full run of your agent, step by step
2. **Evals** on a small test set, with the scores
3. **One thing you fixed** because a trace or eval showed it was wrong

> Note: While the Participant Guide frames tracing/evals as **+10 bonus points**, the website FAQ and 15 Dec announcement state *"Every project must use Future AGI."* Always integrate Future AGI so you meet the requirement **and** earn the bonus.

---

## How to Submit

- **Where:** Dashboard → **Future AGI Hacks → Project submission**  
  Direct link: [Project submission form](https://spaces.geekroom.co.in/dashboard/future-agi-hacks/forms/c4f8a2e1-9b3d-4e6f-8a7c-2d1e0f9b8a73)
- **Deadline:** **7 January 2027, 11:59 PM IST** (**07 Jan 2027, 07:29 PM GMT+1**)
- **Limit:** **One** submission per team (any team member can submit or edit until the deadline).
- **Current status:** `0 of 1 required form submitted` (**Incomplete**)

### Required Form Fields (per 15 Dec Announcement)
- Your **track** (one of the 6 tracks)
- A **short problem description**: the problem, who it's for, and how your agent solves it
- **Project name**
- A **public GitHub repository** with a README and setup steps

### Optional Form Fields
- **Demo video** (up to 3 minutes; guide recommends 2–3 minutes)
- **Live link**
- **Slides**

---

## Submission Checklist (by 7 Jan, 11:59 PM IST)

- [ ] Public GitHub repo with a clear `README.md`
- [ ] Setup steps another team could follow
- [ ] A **2–3 minute** demo video
- [ ] Your track, your stack, and the problem you solved clearly stated
- [ ] Screenshots of your **Future AGI traces and evals** (for the bonus)
- [ ] **One paragraph:** how your agent avoids hallucinating
- [ ] Verified no API keys committed (`.env` in `.gitignore`)
- [ ] Submitted via the [Spaces Project Submission Form](https://spaces.geekroom.co.in/dashboard/future-agi-hacks/forms/c4f8a2e1-9b3d-4e6f-8a7c-2d1e0f9b8a73)

---

## Good Habits (from Participant Guide)

- Turn on **tracing on day one**, not the night before
- Build a **small test set early** and eval against it
- Keep keys in `.env`, **never in the repo**
- Commit often so judges can see progress
- Scope small and **make it work live**
