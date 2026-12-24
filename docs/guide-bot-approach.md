# Approach: a guide bot that walks users through BytePrism

**Status:** for review. No code and no phased plan yet.

## 1. Decisions already made

| Question | Answer |
| --- | --- |
| Job | Leads walkthroughs and answers questions at any point |
| Who acts | The user acts; the bot checks, then moves on |
| Where | Inside the existing Assistant |
| Answers | Scripted, with the AI model for unusual wording |
| Start | "Walk me through it" on the welcome cards; also from the Assistant and Help |
| Practice | On a temporary copy of the dashboard |
| Dynamic | Knows the screen, adapts the path, steps in when stuck, animated guide |

Everything built already stays: welcome cards, Help, hints, tips and Undo. The
only change to them is one added button on the welcome cards.

## 2. The idea

A coach, not a tour. A tour replays the same slides. A coach looks at where you
are, asks what you came to do, gives one small task, watches you do it, and
changes what comes next.

A short example:

> **Coach:** What brings you here? Find a problem · Build a dashboard · Just looking
> **You:** Find a problem
> **Coach:** 59 of 1200 devices are not reporting. Before trusting any average,
> see why. Select "59 silent". *(a spotlight travels to it)*
> **You:** *(select it)*
> **Coach:** Right. Those devices are left out, not counted as zero. Next, the
> peak cell temperature is over its critical limit. Open that panel.
> **You:** what is critical?
> **Coach:** *(answers, then)* Shall we carry on?

## 3. Four abilities

**Knows the screen.** The coach reads the project, view, range, device and what
each panel currently shows. "What is this?" works on whatever you point at or
select. Numbers come only from the same query results the panels draw, never from
the AI model.

**Adapts the path.** It asks your goal once. Lessons you have already shown you
can do, in a tour or by yourself, are skipped. Leaving keeps your place: "Carry
on where we stopped?"

**Steps in when stuck.** It offers, and never takes over. Signs: no progress on a
step for a while, several presses in the wrong place, a panel added and at once
deleted, an empty or failed result, the same Help search twice. At most one offer
per visit outside a walkthrough, and "Don't offer again" is one press.

**Animated guide.** A spotlight that travels from control to control with a
pointer showing the gesture: tap, drag, resize. With reduced motion it jumps and
does not animate. The rest of the page stays usable.

## 4. Walkthroughs

Small lessons of one to two minutes, mixed by goal:

| Lesson | You do |
| --- | --- |
| Is anything wrong? | Read a limit, open the silent count, expand a panel |
| Look closer | Change the range, pick one device, come back |
| Four views | Switch views and see what each answers |
| Ask for a panel | Type a request, refine the preview, add it |
| Make it yours | Move, resize, delete, undo |
| Investigate | Ask why a panel looks as it does |

"Find a problem" runs the first, second and last. "Build a dashboard" runs the
fourth, fifth and third. "Just looking" runs a three-minute taster.

## 5. How it works

- **Lessons are data.** Each step says what to point at, what to say, how to tell
  it is done, and a hint if stuck. They reuse the targets and topics Help already
  has, so one fact is written once.
- **Checking** watches the app's state ("a panel was added"), not mouse clicks,
  so keyboard and touch count the same.
- **Practice copy:** a temporary dashboard that is never saved. Ending, leaving
  or reloading returns your own, along with your range, device and view.
- **The AI model only chooses.** It maps your words to a known lesson or Help
  topic and writes none of the answer, as it does for requests today. Without a
  key, keyword matching does the same job less flexibly. Where neither finds an
  answer, the coach says so and offers the closest topics.
- **Layout.** The conversation lives in the Assistant. During a step, the
  Assistant shrinks to a small coach card so it does not cover what it points at,
  which matters most on a tablet. "Show chat" brings it back.

## 6. What keeps it honest

- A test walks every lesson in a browser, so a renamed control fails the build.
- The coach never says a step succeeded unless the app's state shows it.
- No new backend. Progress stays in the browser.

## 7. Risks

| Risk | Answer |
| --- | --- |
| Practice copy saved by mistake, or real work lost | Kept out of storage by design, with tests for reload and close mid-lesson |
| Coach is annoying | Offers are rare, dismissible and can be turned off |
| Changing the AI request format | Security and architecture review before it ships |
| Size | Ship in stages: walkthroughs first, then questions, then stuck detection |

## 8. Further ideas, not agreed

1. **A practice incident:** find the overheating model among 1200 devices.
2. **Voice:** read steps aloud for someone working on a vehicle.
3. **What's new:** a short lesson when a feature is added.

## 9. Still to settle

| Question | Suggestion |
| --- | --- |
| Is the shrink-to-card layout in section 5 acceptable? | Yes |
| Name of the coach | "Guide", with no character or face |
| Language | English only for now |
| Any of the further ideas? | The practice incident, later |
