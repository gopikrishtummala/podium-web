"""Practice packs and modes, as in the Android app (viva/app/exec .../data/Packs.kt)."""

MODES = {
    "script": {"label": "Read a script", "blurb": "Teleprompter, pace per sentence, what you skipped."},
    "topic": {"label": "Talk on a topic", "blurb": "Pick a prompt, prepare, then speak."},
    "qa": {"label": "Answer questions", "blurb": "Questions read aloud, you answer each one."},
}


def _t(title, prompt):
    return {"title": title, "prompt": prompt}


PACKS = {
    "executive": {
        "label": "Executive presence", "who": "Managers and leaders",
        "blurb": "Bottom line first, clear structure, confident language.",
        "accent": {"dark": "#C6BBFF", "light": "#5340C7"},
        "framework": "BLUF",
        "audiences": ["Board / VP", "Cross-functional Peers", "All-hands / Team"],
        "prep_checklist": [
            "State the decision or headline in sentence 1",
            "Give 3 supporting reasons max — no meandering",
            "End with a concrete ask, owner, and date",
        ],
        "default_target_s": 60,
        "mode_cards": {
            "script": {"label": "Exec script", "blurb": "Rehearse a board update, all-hands memo, or tough announcement with teleprompter pace."},
            "topic": {"label": "BLUF brief", "blurb": "Deliver a 60s executive update: bottom line first, 3 pillars, concrete ask."},
            "qa": {"label": "Board Q&A", "blurb": "Field tough funding, risk, and scope-cut questions read aloud."},
        },
        "scripts": [
            {"title": "Onboarding delay update", "text": "Good morning, everyone. Thank you for joining on short notice.\n\nHere is the bottom line: we will ship the new onboarding flow two weeks late, on the twelfth of March. The delay protects quality, and it does not change our quarterly target.\n\nThree things caused it. First, the payments provider changed its API in January. Second, we lost a senior engineer to another team. Third, our early testing showed that new users were confused by the second screen, and we decided to fix that before launch rather than after.\n\nWhat do I need from you? Two decisions today: approve the revised date, and lend us one engineer from the platform team for four weeks.\n\nThank you. I'm happy to take questions."},
            {"title": "Q3 Headcount & Budget Ask", "text": "Here is my recommendation: approve two senior platform engineers for Q3 to cut our deploy failure rate in half.\n\nRight now, weekly releases cost four hours of manual rollback and on-call triage. Adding two engineers unlocks automated canary checks, saving roughly twelve engineer-weeks per quarter.\n\nThe ask today is four hundred thousand in Q3 budget, with a hiring start target of July fifteenth. Happy to walk through the trade-offs."},
            {"title": "All-Hands Pivot Announcement", "text": "Team, I want to share an important change directly. Starting Monday, we are sunsetting the legacy reporting tool and moving the full squad onto the real-time insights product.\n\nWhy now? Eighty percent of new customer requests ask for live alerts, while legacy usage has dropped thirty percent this year.\n\nNo roles are being cut. Over the next two weeks, your leads will pair each of you with a new feature pod. Let's open it up for questions."},
        ],
        "rubric": ["Bottom line first", "Clear supporting reasons", "Concrete ask"],
        "questions": [
            "Why should we fund this now instead of next quarter?",
            "What is the biggest risk to this timeline, and how are you mitigating it?",
            "If you had to cut scope by half, what stays?",
        ],
        "topics": [
            _t("Weekly status update", "Give your team a 1-minute status update: what's done, what's at risk, what you need."),
            _t("Board pitch", "Pitch one initiative to the board: the problem, your proposal, the ask."),
            _t("All-hands opener", "Open an all-hands: one win, one challenge, and what happens next."),
            _t("Delivering bad news", "Tell your team a project is cancelled. Be direct, explain why, say what's next."),
            _t("Elevator pitch", "Explain what your team does and why it matters, in under a minute."),
            _t("Asking for budget", "Make the case for extra headcount: the cost of not doing it, and the return."),
        ],
    },
    "explain": {
        "label": "Explain it back", "who": "Students and self-learners",
        "blurb": "Teach a topic aloud to find the gaps in your understanding.",
        "accent": {"dark": "#5EEAD4", "light": "#0B7A6C"},
        "framework": "FEYNMAN",
        "prep_checklist": [
            "Open with the core idea in one plain sentence",
            "Anchor it with one concrete everyday analogy",
            "Define or replace any jargon on the spot",
        ],
        "mode_cards": {
            "script": {"label": "Read & simplify", "blurb": "Read an explanation script aloud and check pacing and clarity."},
            "topic": {"label": "Feynman teach-back", "blurb": "Explain a concept in plain language as if to a smart 12-year-old."},
            "qa": {"label": "Concept stress-test", "blurb": "Answer follow-ups on misconceptions and where the idea breaks down."},
        },
        "scripts": [
            {"title": "How vaccines train immunity", "text": "Think of a vaccine like a wanted poster for your immune system.\n\nInstead of letting a dangerous virus catch your body by surprise, a vaccine shows your cells a harmless look-alike first. Your immune system studies it, builds the right defenses, and remembers what it looks like.\n\nSo if the real virus ever shows up later, your body already knows how to stop it fast—before you get seriously sick."},
            {"title": "Compound interest in 60s", "text": "Compound interest simply means your money earns interest on top of previous interest.\n\nIf you plant one apple tree and eat every apple, you always have one tree. If you plant the seeds from those apples, soon you have an orchard growing new trees on its own.\n\nThat is why starting five years earlier matters far more than trying to save twice as much later."},
        ],
        "rubric": ["Plain-language core idea", "Concrete example", "No unexplained jargon"],
        "questions": [
            "How would you explain this to a smart 12-year-old?",
            "What is the most common misconception about this topic?",
            "Where does this break down in practice?",
        ],
        "topics": [
            _t("How vaccines work", "Explain how a vaccine trains the immune system, as if to a curious 12-year-old."),
            _t("Supply and demand", "Explain supply and demand with one everyday example."),
            _t("Photosynthesis", "Walk through photosynthesis: inputs, outputs and why it matters."),
            _t("Compound interest", "Explain compound interest and why starting early matters."),
            _t("Something you studied this week", "Pick a concept from this week and teach it back in your own words."),
        ],
    },
    "interview": {
        "label": "Interview practice", "who": "Job seekers",
        "blurb": "Behavioural, ML/AI and software engineering answers, structured and concise.",
        "accent": {"dark": "#FFC27A", "light": "#A85606"},
        "framework": "INTERVIEW",
        "default_track": "behavioral",
        "mode_cards": {
            "script": {"label": "Polish your pitch", "blurb": "Rehearse your 'Tell me about yourself' or project walkthrough script."},
            "topic": {"label": "Track deep-dive", "blurb": "Pick a Behavioral, ML/AI, Software, or Product prompt and speak."},
            "qa": {"label": "Mock interview Q&A", "blurb": "Questions read aloud from your chosen track, timed per answer."},
        },
        "scripts": [
            {"title": "Tell me about yourself (SWE/ML)", "text": "I'm a software and machine learning engineer with six years of experience building low-latency data and AI systems.\n\nMost recently, I led the ranking and evaluation pipeline for our search assistant, cutting p99 latency by forty percent while improving answer relevance by twelve points.\n\nBefore that, I built distributed ingestion services at scale. I'm excited about this role because your team is tackling real-time evals and reliability at the exact intersection I love."},
            {"title": "ML Project Walkthrough (RAG + Evals)", "text": "Let me walk through how we took our internal support copilot from prototype to production.\n\nWe started with a simple hybrid retrieval baseline—BM25 plus dense embeddings—before touching fine-tuning. To catch hallucinations early, we built a two-hundred-question golden eval set and tracked citation accuracy on every prompt change.\n\nThe biggest win wasn't a bigger model; it was chunking documents by section headers, which boosted retrieval recall by eighteen percent."},
            {"title": "System Design Summary (Rate Limiter)", "text": "To design a distributed rate limiter, I'd start with requirements: ten million active users, sub-five-millisecond overhead, and graceful degradation if the cache is unreachable.\n\nI'd use a sliding-window counter in Redis with Lua scripts for atomic increments, keyed by user ID and route. If Redis nodes fail over, we fail open for low-risk reads and enforce strict local token buckets on write endpoints."},
        ],
        "tracks": {
            "behavioral": {
                "label": "Behavioral & Leadership",
                "blurb": "STAR stories, ownership, conflict, and leadership judgment.",
                "rubric": ["Clear context (STAR)", "Your specific action", "Measurable result"],
                "questions": [
                    "Tell me about a time you disagreed with a senior decision and what happened.",
                    "Describe a project that missed its goal. What did you learn?",
                    "Why this role, and why now?",
                ],
                "topics": [
                    _t("Tell me about yourself", "Answer \"Tell me about yourself\" in about a minute: present, past, why this role."),
                    _t("A conflict you resolved", "Describe a conflict at work using Situation, Task, Action, Result."),
                    _t("Your biggest failure", "Talk about a failure, what you learned, and what you do differently now."),
                    _t("Why this company?", "Explain why you want this job, with two specific reasons."),
                ],
            },
            "ml": {
                "label": "ML & AI",
                "blurb": "Model trade-offs, evals, RAG vs fine-tuning, and production ML.",
                "rubric": ["Problem framing & constraints", "Trade-offs & baselines", "Evaluation & failure modes"],
                "questions": [
                    "Your model's offline AUC improved, but online CTR dropped after launch. How do you debug it?",
                    "When would you choose RAG over fine-tuning for an enterprise LLM feature?",
                    "How do you detect and prevent data leakage or train-serve skew?",
                ],
                "topics": [
                    _t("RAG vs fine-tuning", "Explain when to use prompt engineering, RAG, or fine-tuning — and the cost/latency trade-offs."),
                    _t("Offline vs online mismatch", "Walk through why offline metrics improve while production business metrics drop."),
                    _t("Designing an LLM eval suite", "How do you evaluate a generative AI assistant before shipping to users?"),
                    _t("Explain a model to a PM", "Explain precision/recall trade-offs and calibration to a non-technical stakeholder."),
                ],
            },
            "software": {
                "label": "General Software & System Design",
                "blurb": "Architecture, APIs, reliability, debugging, and scale trade-offs.",
                "rubric": ["Requirements & scale", "Architecture & trade-offs", "Bottlenecks & reliability"],
                "questions": [
                    "Walk me through how you would debug a sudden 10x p99 latency spike in production.",
                    "How do you design an idempotent payment or webhook API?",
                    "When do you choose eventual consistency over strong consistency?",
                ],
                "topics": [
                    _t("Design a URL shortener", "Talk through a system design for a URL shortener: requirements, API, storage, scaling."),
                    _t("Distributed rate limiter", "Design an API rate limiter: algorithms, Redis/state, and edge-case failure modes."),
                    _t("Debugging a P0 outage", "Walk through your first 15 minutes triaging, mitigating, and post-morteming a prod outage."),
                    _t("Monolith vs microservices", "Argue when to keep a modular monolith vs splitting into services."),
                ],
            },
            "product": {
                "label": "Product & Cross-functional",
                "blurb": "Prioritization, scope cuts, metrics, and stakeholder alignment.",
                "rubric": ["User & business goal", "Clear trade-off rationale", "Alignment & next step"],
                "questions": [
                    "A VP asks for a rush feature that threatens reliability. How do you respond?",
                    "How do you decide what to cut when a launch is two weeks behind?",
                    "What north-star metric would you pick for a new onboarding flow, and what guardrail metric?",
                ],
                "topics": [
                    _t("Cutting scope by half", "Explain to engineering and leadership which half of the roadmap ships this quarter and why."),
                    _t("Pitching a metrics shift", "Convince your team to optimize for retention instead of raw signups."),
                    _t("Launch vs quality call", "Present a go / no-go recommendation 48 hours before a major release."),
                ],
            },
        },
        "rubric": ["Clear context", "Your specific action", "Measurable result"],
        "questions": [
            "Tell me about a time you disagreed with a senior decision and what happened.",
            "Describe a project that missed its goal. What did you learn?",
            "Why this role, and why now?",
        ],
        "topics": [
            _t("Tell me about yourself", "Answer \"Tell me about yourself\" in about a minute: present, past, why this role."),
            _t("A conflict you resolved", "Describe a conflict at work using Situation, Task, Action, Result."),
            _t("Your biggest failure", "Talk about a failure, what you learned, and what you do differently now."),
            _t("Why this company?", "Explain why you want this job, with two specific reasons."),
            _t("Design a URL shortener", "Talk through a system design for a URL shortener: requirements, API, storage, scaling."),
        ],
    },
    "clear_speech": {
        "label": "Clear speech", "who": "Non-native speakers, international TAs",
        "blurb": "Thought groups, steady pace and lively intonation.",
        "accent": {"dark": "#7DD3FC", "light": "#0369A1"},
        "framework": "PHRASING",
        "target_band": {"low": 115, "high": 145},
        "recommended_lessons": ["melody", "emphasis", "breath"],
        "prep_checklist": [
            "Pause briefly at every comma and full stop (thought groups)",
            "Drop your pitch on full stops — avoid ending statements as questions",
            "Stretch and lift the 1–2 key words in each sentence",
        ],
        "mode_cards": {
            "script": {"label": "Phrasing script", "blurb": "Read pause-marked scripts aloud to practise thought groups and downward stops."},
            "topic": {"label": "Clear speaking drill", "blurb": "Speak at a steady 115–145 wpm with crisp signposting and key-word stress."},
            "qa": {"label": "Spontaneous Q&A", "blurb": "Answer everyday and academic questions without rushing."},
        },
        "scripts": [
            {"title": "Pause-marked research intro", "text": "Hello everyone. / Today I want to share / how our team makes battery charging / both faster / and safer.\n\nRight now, / fast charging creates heat, / and heat wears down the battery.\n\nOur approach / adjusts the current / every half second, / which keeps the temperature steady / and extends battery life / by twenty percent."},
            {"title": "3-Step Process Demo", "text": "Let's walk through this in three simple steps.\n\nFirst, / we collect the raw sensor readings / once every second. / Second, / we filter out background noise / before any analysis runs. / Finally, / we highlight only the anomalies / that need human review.\n\nNotice how each step / feeds cleanly into the next."},
        ],
        "rubric": ["Crisp thought groups", "Clear signposting", "Key words emphasised"],
        "questions": [
            "What does your team or research group work on?",
            "Walk me through the steps of a process you know well.",
            "What is one common question beginners ask in your field?",
        ],
        "topics": [
            _t("Introduce your research", "Introduce your research or work to a non-expert in short, clear phrases."),
            _t("Explain a process", "Explain step by step how to make your favourite dish. Pause between steps."),
            _t("Microteaching: 3 minutes", "Teach one concept from your field in 3 minutes, with one example."),
            _t("Give directions", "Give directions from your home to the nearest station, phrase by phrase."),
            _t("Describe a picture", "Describe the room you're in so someone could picture it."),
        ],
    },
    "presentations": {
        "label": "Presentations", "who": "Anyone giving a talk",
        "blurb": "Teleprompter, timing and pause marks for your script.",
        "accent": {"dark": "#F0ABFC", "light": "#9D177B"},
        "framework": "STAGE",
        "prep_checklist": [
            "Open with a concrete hook in the first 10 seconds",
            "Signpost transitions clearly (First, Second, Finally)",
            "Pause before and after your closing call to action",
        ],
        "mode_cards": {
            "script": {"label": "Teleprompter", "blurb": "Rehearse your talk script with live word tracking and pause marks."},
            "topic": {"label": "Stage segment", "blurb": "Practise an opening hook, product demo, or closing call to action."},
            "qa": {"label": "Audience Q&A", "blurb": "Handle skeptical or big-picture questions after your talk."},
        },
        "scripts": [
            {"title": "Keynote Hook & Roadmap", "text": "Every week, the average knowledge worker spends eleven hours just searching for information they already saw once.\n\nToday, I want to show you how we cut that eleven hours down to fifteen minutes.\n\nWe'll cover three things: first, why traditional folder search breaks down; second, a live demo of instant context linking; and third, how your team can roll it out on Monday."},
            {"title": "Product Demo Walkthrough", "text": "Let me show you three things this release changes immediately.\n\nFirst, onboarding takes two clicks instead of five forms. Second, every report exports cleanly to PDF or slides in one tap. Third, alerts fire in real time—so you catch regressions before your customers do."},
        ],
        "rubric": ["Engaging hook", "Clear signposting", "Memorable close"],
        "questions": [
            "What is the one thing you want the audience to remember tomorrow?",
            "Can you back up that claim with an example?",
            "What should listeners do first after leaving the room?",
        ],
        "topics": [
            _t("Introduce yourself at a meetup", "Introduce yourself and your work at a meetup in about a minute."),
            _t("Opening a talk", "Practise the first minute of a talk: a hook, why it matters, the roadmap."),
            _t("Wedding toast", "Give a short, warm toast for a friend's wedding."),
            _t("Product demo", "Walk an audience through the three things your product does best."),
            _t("Closing a talk", "Close a talk: summarise three points and end with one call to action."),
        ],
    },
}

SAMPLE_SCRIPT = """Good morning, everyone. Thank you for joining on short notice.

Here is the bottom line: we will ship the new onboarding flow two weeks late, on the twelfth of March. The delay protects quality, and it does not change our quarterly target.

Three things caused it. First, the payments provider changed its API in January. Second, we lost a senior engineer to another team. Third, our early testing showed that new users were confused by the second screen, and we decided to fix that before launch rather than after.

What do I need from you? Two decisions today: approve the revised date, and lend us one engineer from the platform team for four weeks.

Thank you. I'm happy to take questions."""
