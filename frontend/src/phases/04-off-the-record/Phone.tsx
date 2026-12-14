import { type FormEvent, useState } from "react";

import { type JoinedPhoneState, type Note, addNote, deleteNote, editNote, moveNote } from "../../api";
import { OFF_THE_RECORD, formatCountdown } from "../../headline";
import { Button, Field, Kicker, OffRecordCard, PhaseTimer, Title, WritingPrompt } from "../../ui";
import type { PhoneAct as Act, PhoneViewProps } from "../types";

export const ONE_REASON_PER_NOTE = "One reason per note. Keep going until time runs out.";
export const NOTE_ONE_FIRST = "Note 1 is what you'll share first on the record.";
export const STILL_OFF_THE_RECORD = "Still off the record. Only you can see these.";

interface NoteRowProps {
  note: Note;
  number: number;
  /** Whether writing time is still open, so the note can change. */
  open: boolean;
  act: Act;
}

function NoteRow({ note, number, open, act }: NoteRowProps) {
  const [draft, setDraft] = useState<string>();

  // An edit under way stays on screen when writing closes, so a refused edit keeps its text.
  if (draft !== undefined) {
    return (
      <li>
        <form
          className="note-edit"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await act(() => editNote(note.id, draft))) setDraft(undefined);
          }}
        >
          <Field
            label={`Note ${number}`}
            id={`note-${note.id}`}
            multiline
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="actions">
            <Button variant="secondary" type="submit" disabled={!open}>
              Save
            </Button>
            <Button variant="secondary" onClick={() => setDraft(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <li>
      <span>
        <span className="note-number">{number}.</span> {note.text}
      </span>
      {open && (
        <span className="actions">
          {number > 1 && (
            <Button
              variant="secondary"
              aria-label={`Move note ${number} up`}
              onClick={() => void act(() => moveNote(note.id, number - 1))}
            >
              ↑
            </Button>
          )}
          <Button
            variant="secondary"
            aria-label={`Edit note ${number}`}
            onClick={() => setDraft(note.text)}
          >
            Edit
          </Button>
          <Button
            variant="secondary"
            aria-label={`Delete note ${number}`}
            onClick={() => void act(() => deleteNote(note.id))}
          >
            Delete
          </Button>
        </span>
      )}
    </li>
  );
}

export const WHAT_DID_WE_DO = "What did we do, or not do?";

/** The prompt's share of writing time: "2 minutes" when whole, else m:ss. */
export function promptLength(seconds: number): string {
  if (seconds % 60 !== 0) return formatCountdown(seconds);
  const minutes = seconds / 60;
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

function OffTheRecord({ state, act }: { state: JoinedPhoneState; act: Act }) {
  const [text, setText] = useState("");
  const secondsLeft = state.seconds_left ?? 0;
  const open = secondsLeft > 0;
  const prompted = secondsLeft <= state.prompt_at_seconds_left;
  // Each note keeps its number in the whole list, whichever group it shows in.
  const numbered = state.notes.map((note, i) => ({ note, number: i + 1 }));
  const groups = [
    { name: "Since the prompt", notes: numbered.filter(({ note }) => note.since_prompt) },
    { name: "Earlier", notes: numbered.filter(({ note }) => !note.since_prompt) },
  ];

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    // The text stays in the field if the note is refused, so nothing typed is lost.
    if (await act(() => addNote(text))) setText("");
  }

  return (
    <>
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      <PhaseTimer secondsLeft={secondsLeft} />
      {open && prompted && (
        <div className="kicker-row">
          <Kicker>New prompt</Kicker>
          <span className="hint">{promptLength(state.prompt_at_seconds_left)}</span>
        </div>
      )}
      <Title>{open && prompted ? <WritingPrompt /> : OFF_THE_RECORD}</Title>
      <p className="hint">{ONE_REASON_PER_NOTE}</p>
      {prompted ? (
        groups.map(
          (group) =>
            group.notes.length > 0 && (
              <section key={group.name} aria-label={group.name}>
                <Kicker tone="dim">{group.name}</Kicker>
                <ol className="rows notes">
                  {group.notes.map(({ note, number }) => (
                    <NoteRow key={note.id} note={note} number={number} open={open} act={act} />
                  ))}
                </ol>
              </section>
            ),
        )
      ) : (
        <ol className="rows notes" aria-label="My notes, most important first">
          {state.notes.map((note, i) => (
            <NoteRow key={note.id} note={note} number={i + 1} open={open} act={act} />
          ))}
        </ol>
      )}
      {state.notes.length > 0 && <p className="hint">{NOTE_ONE_FIRST}</p>}
      {!open && <p role="status">Writing time is over</p>}
      <form onSubmit={onAdd}>
        <Field
          className="field-wide"
          label={
            prompted
              ? WHAT_DID_WE_DO
              : state.notes.length
                ? `Another reason · ${state.notes.length} so far`
                : "One reason"
          }
          id="new-note"
          multiline
          rows={4}
          placeholder="It failed because…"
          value={text}
          disabled={!open}
          onChange={(e) => setText(e.target.value)}
        />
        <Button variant="primary" type="submit" disabled={!open}>
          Add to my notes
        </Button>
      </form>
      {prompted && <p className="hint">{STILL_OFF_THE_RECORD}</p>}
      <OffRecordCard />
    </>
  );
}

/** 04: the person's own notes, alone, while writing time runs. */
export function OffTheRecordPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      {chrome.alert}
      <OffTheRecord state={state} act={act} />
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
