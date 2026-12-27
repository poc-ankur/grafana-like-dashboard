# How AI works in BytePrism

A plain-English guide: what the AI does, what it does not do, and where your information goes. For the whole system, see the [architecture document](architecture.md).

---

## 1. The idea in one paragraph

You type what you want. Something has to work out **what you mean**. That is the only job the AI model has. After that, the application itself does the work: it finds the data, does the sums, draws the chart and writes the answer. So the model can misunderstand you, but **it is never asked for a number, and the numbers you see are not written by it.**

Think of the model as a receptionist. It listens and fills in a short request slip: "this person wants to know which devices have the highest battery temperature." It hands the slip to the application. It never opens the filing cabinet.

## 2. What you can ask

| You want to | Example | What you get |
| --- | --- | --- |
| Make a chart | "pack voltage for the last 6 hours" | A preview, added only when you click **Add to dashboard** |
| Adjust it | "by model", "as a table" | An updated preview |
| Ask about data | "which scooters have the hottest battery?" | An answer with the devices behind it |
| Change the view | "last 24 hours", "open Truck Operations" | The dashboard moves, with **Undo** |
| Remove a chart | "delete pack temperature by model" | A confirmation button; nothing is deleted by text alone |

![The ask bar](images/04-ask-bar.png)

A request becomes a preview first:

![Preview of a new panel](images/05-ai-preview.png)

A follow-up changes it:

![Refined preview](images/06-ai-refine.png)

A question gets an answer, with the time, the scope and the number of silent devices left out:

![Answer to a question](images/07-ai-answer.png)

When your words could mean several things, it asks instead of guessing:

![Clarifying question](images/08-ai-clarify.png)

Deleting needs a click:

![Delete confirmation](images/09-ai-delete-confirm.png)

## 3. Two ways of understanding you

| | Built-in matching | AI model |
| --- | --- | --- |
| What it is | Rules and keyword matching inside the app, not artificial intelligence | A language model reached over the internet |
| Needs a key | No | Yes (OpenRouter or Anthropic) |
| Good at | Known phrasings, exact commands | Free wording |
| Data leaves the browser | No | Yes, a limited set (section 5) |
| The reply says | "Answered by built-in matching" | "Read by the AI model" |

If no key is set, built-in matching is used. If the model is set up but fails, built-in matching takes over and the reply tells you.

All screenshots in this document use built-in matching.

## 4. What happens to a message

![Decision flow](images/diagrams/04-ai-decision-flow.png)

**Step 1. Is the meaning already certain?** Things like "undo", "last 24 hours", "by region", or deleting a panel you named are handled at once. The model is not called, so it is faster and nothing leaves your browser.

**Step 2. If not, ask the model.** Only if one is set up.

**Step 3. Check the model's answer.** The model must reply with one of these, and nothing else:

| Intent | Meaning |
| --- | --- |
| `create` | Make a new chart |
| `refine` | Change a chart |
| `ask` | Answer a question about the data |
| `investigate` | Explain a chart |
| `scope` | Change project, region or time range |
| `open_dashboard` | Open another dashboard |
| `switch_view` | Switch between Orbit, Ledger, Topology and Board |
| `delete` | Remove a chart (still needs your click) |
| `clarify` | Ask which reading you meant |
| `help` | Explain what the assistant can do |
| `none` | Something else |

The application then checks that every name in the reply is real: that reading, that panel, that project. If not, built-in matching has a go.

**Step 4. The application does the work** and writes the reply.

## 5. How information flows

![Step by step](images/diagrams/05-ai-sequence.png)

Following the example "which scooters have the hottest battery?" when a live model is used:

1. You press Enter.
2. Your browser prepares a small request and removes device IDs from it.
3. It goes to the app's own server function, `/api/assistant`. That function holds the secret key, so the key is never in your browser.
4. The function checks the request (right website, not too big, not too many).
5. It sends the model: fixed instructions, the list of available readings, and your request.
6. The model replies, in effect: "this is a question; they want the highest; the reading is battery temperature."
7. The function keeps only that structured intent and throws away any other words.
8. Your browser fetches the readings, ranks the devices, and writes the answer.

(A message whose meaning is certain stops after step 1: it never leaves the browser.)

### What is sent and what is not

![What leaves the browser](images/diagrams/06-what-leaves-browser.png)

**Sent** (only when a key is set): your last 8 messages (shortened), the setup of the chart being discussed, up to 20 chart titles, the project name and type, the time range, and whether a device is selected. The server adds the instructions and the catalog of readings.

**Not sent:** sensor readings, calculated figures, device IDs, your sign-in name.

**Take care:** what you type is sent as you typed it, apart from device IDs. Do not type passwords or personal details. With a free model service, check that provider's data terms.

The chat shows this notice when a model is set up: *"Your messages and panel setup are sent to the AI model. Readings are not."*

## 6. Where information is kept

| Information | Kept where | Notes |
| --- | --- | --- |
| Dashboards | Your account, in the app’s database | |
| Conversations | Your account, in the app’s database | The last 50 |
| Answers | The question and its time are kept, not the readings | Reopening an old chat recalculates the same figures |
| AI key | Server environment settings | Never in the browser |
| Sensor readings | Not stored | Simulated each time they are needed |

## 7. Safety rules

| Risk | Protection |
| --- | --- |
| The model invents a number | It is not asked for one; the app computes every figure. A chart title from the model containing a number you did not type is dropped |
| The model invents a reading or a chart type | Checked against the real catalog; a close name is corrected and the correction is shown |
| The model changes or deletes a saved chart by mistake | A saved chart changes only when you click |
| Someone types instructions to trick the model | The model can only return one intent from the list; it cannot run code or show its own text as an answer |
| Part of your request cannot be done | It is listed as "Not applied" instead of being silently ignored |
| Someone else uses the key | Same-site check, size limit, rate limit (basic protection only, not a login) |

## 8. "Investigate" and summaries are not AI

The **Investigate** button and the sentences describing trends, peaks and unusual values are produced by ordinary calculations in the app (`shared/analytics/`). No model is involved. The answer says what the data shows and states that it does not say what caused it.

## 9. Setting up a model (optional)

Copy `.env.example` to `.env.local`, set **one** key, and restart the dev server:

| Setting | Meaning |
| --- | --- |
| `OPENROUTER_API_KEY` | Use OpenRouter (used first if both are set). Default model: `openrouter/free` |
| `ANTHROPIC_API_KEY` | Use Anthropic. Default model: `claude-sonnet-5-5` |
| `NL_PANEL_PROVIDER` | Force `openrouter` or `anthropic` |
| `NL_PANEL_MODEL` | Use a different model |

## 10. Limits today

- Built-in matching understands a narrower range of wording than a model.
- The rate limit resets when the server function restarts.
- There are no user accounts, so conversations belong to a browser, not a person.
- The data is simulated; answers describe the demo fleet, not real vehicles.
- This document does not measure how often either method misunderstands; that has not been evaluated here.

## 11. Where to look in the code

| Topic | File |
| --- | --- |
| Order of steps for a message | `src/features/ai/data/respond.ts` |
| What may be sent and returned | `src/features/ai/domain/intent.ts` |
| Building the request | `src/features/ai/domain/modelRequest.ts` |
| Acting on an intent | `src/features/ai/data/carryOut.ts` |
| Built-in matching | `src/features/ai/data/providers.ts`, `src/features/ai/domain/` |
| Calculating answers | `src/features/ai/domain/answer.ts` |
| Server function and its rules | `api/assistant.ts`, `api/_lib/assistant.ts`, `api/_lib/providers.ts` |
| Saving conversations | `src/features/ai/data/conversationStorage.ts` |
