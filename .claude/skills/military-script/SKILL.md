---
name: military-script
description: Write scripts for the app's Military tab - calm 16:9 military-history documentaries (engineering, logistics, equipment, campaigns) cut from public-domain US government archive films, with [tags] for footage searches, title plates, quote cards and split screens. Use whenever the user gives a military topic, asks for a Military / quân sự script, or wants a script to paste into the Military tab.
---

# Writing a Military script

The user pastes the script into the Military tab (Editor → Military), gives a title and presses **1 · Plan**: Edge
reads it, the shots are cut on the sentences and each shot gets a moment of a US government film on archive.org.
They check the shots (Another / search / My file) and press **2 · Render**. The format is read by `parse`,
`plan_shots` and `overlays` in `military.py`; read them if anything below is unclear.

## Style (reference: the "corduroy roads" demo the user sent, 2026-12-24)

- A calm museum-documentary narration in English. No greeting, no "in this video".
- Sentence 1 is one concrete, surprising fact about the topic (≤ 14 words). The title tag comes after the first
  two or three sentences.
- Explain how and why, step by step: the problem, the solution, how it was done, its weakness, what came after.
  Real dates, units, places, field manuals and reports. Check every fact first; write nothing you could not check.
  A quote card must quote or closely paraphrase a real document, named with its date.
- Neutral wording: engineering, logistics, decisions. No glorifying violence, no gore, no politics.
- End parts on a short pull line ("There was another weakness.").
- 350–600 words (2.5–4 min) unless the user asks otherwise. Paragraphs separated by a blank line.

## Tags

Put each tag right before the words it belongs to.

- `[footage: phrase, phrase, phrase]` at the start and whenever the subject on screen changes (every 2–4
  sentences). Phrases that appear in titles of US government films: "military roads", "army engineers",
  "Ledo Road", "Sherman tank", "B-17", "landing craft", "Normandy invasion". Check what exists:
  `.venv\Scripts\python.exe -c "import military; print([f['title'] for f in military.search('<phrases>')][:10])"`.
- `[label: HEADLINE | small line]` 4–8 times: the key idea in 1–3 words.
- `[alert: SHORT WARNING]` 1–2 times: a weakness or a myth.
- `[quote: SOURCE · DATE | the line]` 2–3 times. It shows over the narration that follows; the narration
  should say the same idea.
- `[split: LEFT | RIGHT | WHAT DIFFERS]` 1–2 times when comparing two things; it lasts for its sentence.
- `[title: TOPIC | small line]` once.
- `[clip: <archive id> @ m:ss]` when you know the exact moment that must show (the id is in the archive.org URL).

## Deliver

Give the user the title, the script (in a copyable block) and a YouTube title / description that credits the
footage ("Footage: US National Archives / US Department of Defense, public domain"). Tell them to check every
shot in the plan: the automatic pick only matches the film, not the exact moment.
