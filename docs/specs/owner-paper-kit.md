# Spec: Run your own pre-mortem, the paper kit

Issue: none · Depends on: none · Builder: person · Status: queued

**Deferred.** Agreed in a brainstorm on 15 Dec 2026 and parked to build later. `Builder: person` keeps it out of `/next`: most of the work is setting up Google and an email tool on the person's own accounts.

**Summary.** A free email course that walks a decision owner through preparing their own pre-mortem on paper, with no app. Five prep emails and a Google Doc template take them from "imagine it failed" to asking their team for the hour; from there they run it alone. Two weeks after the last email, one check-in asks how far they got, through one of three forms. Only owners who ran one hear about the app, once, two months later. The kit explains the method by having people do it, and its check-ins give the pilot a comparison group run by hand.

**Goal.** An owner who signs up can prepare and run a pre-mortem on a real decision without the app, and their answers can be compared with sessions run in the app.

## Assumptions

- The audience is the decision owner, not a facilitator. A facilitator track or certificate may follow; it isn't in this spec.
- The email tool is still to be chosen. It must send a timed series and fill the reader's email into a link.
- Kit content lives in the repo under `docs/kit/` so it is reviewed like code; the live copies sit in Google and the email tool.

## Acceptance criteria

- [ ] **Never mentions the app.** No email, template line or form before the demo invite names the app or links to it. From the outside the kit is the whole thing.
- [ ] **Sign-up** asks only for an email and the decision in a few words. It never asks for a meeting date: the kit holds no state about the meeting.
- [ ] **Five prep emails**, in order, each a short idea, one step of about 15 minutes, and a "Watch out for" line:
    1. Imagine it already failed: copy the template, write the story and the headline.
    2. Who needs to be in the room: 4 to 6 people including the owner (the app's room count includes the owner too), and why each.
    3. Find your facilitator: someone other than the owner; send them the rules and run sheet.
    4. Walk through the session: 15 minutes with the facilitator; turn order and what to print.
    5. Ask for the time: the 360-minute case (6 people × 60 minutes); send the invite from the template.
- [ ] **The template** is a Google Doc the owner copies, with the story, headline, who's in the room, the invite, the kit's eight paper rules (the brief's rules without the AI one, which paper can't hold, and with privacy split into private answers and destroyed notes), the run sheet (60 minutes for 6), the correction, the corrected edition, room totals and follow-ups. Its hints point to emails ("Fill in with email 2"), never to days or dates.
- [ ] **Check-in**, one email 2 weeks after email 5: "Have you held your pre-mortem?", with three links, each to its own Google Form, the reader's email already filled in.
    - **Held it:** people in the room, who facilitated, the room's average confidence before and after (0–100%), notes shared and notes never shared, notes written after the halfway prompt, risks after grouping, the owner's call (Proceed: go ahead as planned, with these fixes; Modify: change the plan before committing; Reconsider: step back, the plan needs rethinking), fixes assigned and each one's status (done, under way, not started). Paper only, with no app counterpart: decision type, which of the eight rules held, what was hardest, would you run another and why.
    - **Scheduled:** the date and anything in the way.
    - **Not yet:** what's holding it up (facilitator, time, decision changed, unsure it's worth it, ran out of prep time, other), and whether they want one reminder.
- [ ] **One follow-up at most** for those who haven't held it: Scheduled gets one email 2 days after their date; Not yet gets one in 2 weeks only if they asked. Both link only to the Held it form and say it's the last check-in.
- [ ] **Demo invite**, Held it only, sent once 60 days after their form, when the next decision is likely near: it names the rules they said slipped and offers a 20-minute call. Nobody else is ever offered the app.
- [ ] **Measures match the app's.** Each comparable measure uses the app's terms: confidence as room averages of a 0–100% rating over those who answered both, rounded, with the shift in points, and only with 4 or more people (`_confidence_total`); notes shared, never shared (`deleted_unshared`) and after the prompt; risks after grouping (`metrics.board.items`); the press-day call's three options (`CALLS`); fix status as done, under way or not started (`FixStatus`).

## Edge cases

- A reader opens a form link without their email filled in: the form asks for it.
- A reader submits two forms (Scheduled, then Held it): both are kept; the Held it answer counts and the scheduled follow-up still goes at most once.
- A room of fewer than 4: the template says to share totals only with 4 or more people.
- A reader replies to any email: it reaches the person, and replies to a follow-up count as the answer.

## Out of scope

- **A meeting-date countdown.** Dates move, and tracking them makes the kit an app with state. Owners schedule it themselves.
- **Day-of and day-after emails.** The kit doesn't know the date; the template carries the session and follow-ups.
- **A facilitator track or certificate.** It fits people who run sessions for others, not owners.
- **Any change to the app.** The comparison uses data the app already keeps in `PressDay.metrics`. Some of it (risks after grouping, the raw note counts) isn't shown to the owner, so comparing needs a database read or an export; the research export is Feature 3.
- **How many paper runs make a fair comparison.** A decision for the pilot plan, likely 10 or more a side.

## Test plan

- **Backend and frontend:** none; nothing in the app changes.
- **Outside `make check`:** sign up with a test address and receive the five emails in order; open each form from the check-in with the email filled in; submit Scheduled with a past date and Not yet with a reminder and confirm exactly one follow-up each; submit Held it and confirm the invite only after the 60 days (with the delay shortened for the test); search every email, template line and form for the app's name and find none before the invite.

## Deviations

- (none yet)
