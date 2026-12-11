# GapToGrow

> **Find the gap. Walk the path. Watch them grow.**

**Gap** = the problem · **To** = the journey · **Grow** = the outcome
([read the story behind the name](ABOUT_THE_NAME.md))

GapToGrow is a smart education platform that helps students find their skill gaps and close them with a guided learning path. It was built for **Smart India Hackathon (SIH) 2026** (Problem Statement **SIH26101**, Smart Education, Software category).

---

## What it does

1. **Finds the gap:** compares a student's required score with their actual score across **9 competency domains** and classifies each shortfall as **Critical**, **Moderate** or **Minor**.
2. **Builds the path:** recommends curated YouTube video lessons for each gap, with AI-assisted guidance powered by Google Gemini.
3. **Tracks the growth:** shows progress on a dashboard so students can see their gaps shrink over time.

## Features

- Skill-gap analysis across 9 competency domains
- Gap severity levels: Critical, Moderate, Minor
- Learning path built from YouTube videos, shown through the official embedded player
- AI guidance using Gemini and LangChain
- PDF parsing with pdfplumber
- Virtual lab with an in-browser code editor (Monaco) and a sandboxed Python runner
- Progress charts with Chart.js

## Tech stack

| Layer | Technology |
| ------- | ------------ |
| Frontend | HTML, CSS, JavaScript, Tailwind CSS |
| Backend | Node.js, Express |
| Database | MongoDB |
| Auth | Session-based |
| AI | Google Gemini, LangChain |
| Documents | pdfplumber |

## How the gap is calculated

```text
gap = required_score - actual_score
```

The result is then classed as Critical, Moderate or Minor for each of the 9 domains.

## Content and credits

All learning videos belong to their original creators. GapToGrow only **embeds them through the official YouTube player** and links back to the source, always showing the creator's channel name. Videos are never downloaded, copied or re-hosted.

## Project status

Selected for the next round of SIH 2026 and under active development. The project's focus moved from working professionals to **students**, and learning content now comes from YouTube instead of a government course platform.

## About the name

GapToGrow was previously called *SkillBridge AI*. The full story of the new name is in [ABOUT_THE_NAME.md](ABOUT_THE_NAME.md).

## License

([read licence](licence.md))
