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
        "blurb": "Behavioural and technical answers, structured and concise.",
        "accent": {"dark": "#FFC27A", "light": "#A85606"},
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
