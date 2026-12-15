import { type FormEvent, useState } from "react";

import type {
  Board,
  BoardItem,
  BoardQuestion,
  ConsoleBoardPiece,
  ScreenPiece,
} from "../../api";
import { Button, Chip, Field, Group, GroupBoard, Piece } from "../../ui";

export const QUESTIONS_CLARIFY = "Questions clarify. They don't debate whether a reason counts.";
export const QUESTIONS_ONLY =
  "The facilitator may ask an author to clarify. Questions only, no debate. Choosing the lead is next.";

/** The console's actions on the board; each sends the board's version where it needs one. */
export interface BoardActions {
  group: (pieces: number[], title: string) => Promise<boolean>;
  keepSeparate: (piece: number) => Promise<boolean>;
  retitle: (item: number, title: string) => Promise<boolean>;
  ask: (piece: number, question: string) => Promise<boolean>;
}

/** Where a question stands, in words. */
function questionStatus(question: BoardQuestion, author: string): string {
  if (question.aloud) return "✓ Answered out loud";
  if (question.answer !== null) return `✓ “${question.answer}”`;
  return question.closed ? "Unanswered" : `Waiting for ${author}…`;
}

interface AskedQuestion {
  question: BoardQuestion;
  piece: ConsoleBoardPiece;
}

/** Every question on the board, in the order asked, with where each stands. */
export function QuestionsPanel({ board, open }: { board: Board<ConsoleBoardPiece>; open: boolean }) {
  const asked: AskedQuestion[] = board.items
    .flatMap((item) => item.pieces)
    .flatMap((piece) => piece.questions.map((question) => ({ question, piece })))
    .sort((a, b) => a.question.id - b.question.id);
  return (
    <section className="questions-panel" aria-labelledby="clarifying-questions">
      <h2 id="clarifying-questions" className="ae-group-name">
        Clarifying questions {open && <Chip level="status">Open</Chip>}
      </h2>
      <p className="hint">{QUESTIONS_CLARIFY}</p>
      {asked.length > 0 && (
        <ol className="questions" aria-label="Questions asked">
          {asked.map(({ question, piece }) => (
            <li key={question.id}>
              <p className="label">To {piece.speaker}</p>
              <p className="hint">
                <q>{piece.text}</q>
              </p>
              <p>
                <q>{question.text}</q>
              </p>
              <p className="hint">{questionStatus(question, piece.speaker)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function AskForm({ piece, actions, onDone }: { piece: ConsoleBoardPiece; actions: BoardActions; onDone: () => void }) {
  const [text, setText] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The question stays in its field if it is refused, so nothing typed is lost.
    if (await actions.ask(piece.id, text)) onDone();
  }

  return (
    <form className="note-edit" onSubmit={onSubmit}>
      <Field
        label={`Ask ${piece.speaker} about this piece`}
        id={`question-${piece.id}`}
        multiline
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <span className="actions">
        <Button variant="secondary" type="submit">
          Send question
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </span>
    </form>
  );
}

function ConsolePieceRow({
  piece,
  grouped,
  actions,
  readOnly,
  tick,
}: {
  piece: ConsoleBoardPiece;
  /** The item holds other pieces too, so this one can be kept separate. */
  grouped: boolean;
  actions: BoardActions;
  readOnly: boolean;
  /** While a new group is being built: whether this piece is ticked for it, and the toggle. */
  tick?: { ticked: boolean; toggle: () => void };
}) {
  const [asking, setAsking] = useState(false);
  return (
    <li>
      {tick && (
        <label className="select">
          <input
            type="checkbox"
            checked={tick.ticked}
            onChange={tick.toggle}
            aria-label={`Select for new group: ${piece.text}`}
          />
        </label>
      )}
      <Piece text={piece.text} author={piece.speaker}>
        {piece.also_said.length > 0 && (
          <ul className="also-said" aria-label={`Already said by others: ${piece.text}`}>
            {piece.also_said.map((a, i) => (
              <li key={i}>
                {a.name}: {a.text}
              </li>
            ))}
          </ul>
        )}
        {readOnly ? null : asking ? (
          <AskForm piece={piece} actions={actions} onDone={() => setAsking(false)} />
        ) : (
          <span className="actions">
            {grouped && (
              <Button
                variant="secondary"
                aria-label={`Keep separate: ${piece.text}`}
                onClick={() => void actions.keepSeparate(piece.id)}
              >
                Keep separate
              </Button>
            )}
            <Button variant="secondary" aria-label={`Ask about: ${piece.text}`} onClick={() => setAsking(true)}>
              Ask
            </Button>
          </span>
        )}
      </Piece>
    </li>
  );
}

function ItemTitle({ item, actions }: { item: BoardItem<ConsoleBoardPiece>; actions: BoardActions }) {
  const [draft, setDraft] = useState<string>();

  if (draft === undefined) {
    return (
      <div className="item-heading">
        <h2 className="ae-group-name">{item.title}</h2>
        <Button
          variant="secondary"
          aria-label={`Retitle ${item.title}`}
          onClick={() => setDraft(item.title)}
        >
          Retitle
        </Button>
      </div>
    );
  }
  return (
    <form
      className="note-edit"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await actions.retitle(item.id, draft)) setDraft(undefined);
      }}
    >
      <Field
        label="Title"
        id={`title-${item.id}`}
        maxLength={120}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <span className="actions">
        <Button variant="secondary" type="submit">
          Save title
        </Button>
        <Button variant="secondary" onClick={() => setDraft(undefined)}>
          Cancel
        </Button>
      </span>
    </form>
  );
}

interface ConsoleBoardProps {
  board: Board<ConsoleBoardPiece>;
  actions: BoardActions;
  /** Looking back at a finished 06b: the board, its questions and answers, and no controls. */
  readOnly?: boolean;
}

/** Building a new group: how many pieces are ticked, its name, and Create. */
function NewGroupForm({
  count,
  name,
  onName,
  onCreate,
}: {
  count: number;
  name: string;
  onName: (name: string) => void;
  onCreate: () => void;
}) {
  return (
    <section aria-label="New group">
      <form
        className="note-edit"
        onSubmit={(event) => {
          event.preventDefault();
          onCreate();
        }}
      >
      <p className="label">New group · {count} selected</p>
      <Field
        label="Name for the new group"
        id="new-group-name"
        maxLength={120}
        placeholder="Name it, e.g. “No one owned the launch”"
        value={name}
        onChange={(e) => onName(e.target.value)}
      />
      <Button variant="solid" type="submit" disabled={count < 2 || name.trim() === ""}>
        Create group
      </Button>
      <p className="hint">Tick reasons below. They move in with their authors and +1s. Pick at least 2.</p>
      </form>
    </section>
  );
}

/** The facilitator's board: build a new group from ticked pieces, keep a piece separate, retitle,
 * ask. */
export function ConsoleBoard({ board, actions, readOnly = false }: ConsoleBoardProps) {
  const [building, setBuilding] = useState(false);
  const [ticked, setTicked] = useState<number[]>([]);
  const [name, setName] = useState("");
  // In board order; pieces gone since are dropped.
  const chosen = board.items.flatMap((i) => i.pieces.map((p) => p.id)).filter((id) => ticked.includes(id));

  if (board.items.length === 0) {
    return <p role="status">Nothing was shared on the record</p>;
  }

  function toggle(id: number) {
    setTicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  }

  function stop() {
    setBuilding(false);
    setTicked([]);
    setName("");
  }

  async function create() {
    // Refused, the ticks and the name stay, so nothing chosen is lost.
    if (await actions.group(chosen, name)) stop();
  }

  return (
    <>
      {!readOnly && (
        <p className="actions">
          <Button variant="secondary" onClick={building ? stop : () => setBuilding(true)}>
            {building ? "Cancel" : "+ New group"}
          </Button>
        </p>
      )}
      {building && <NewGroupForm count={chosen.length} name={name} onName={setName} onCreate={() => void create()} />}
      <GroupBoard>
        {board.items.map((item) => (
          <Group key={item.id} name={item.title} head={readOnly ? undefined : <ItemTitle item={item} actions={actions} />}>
            {item.pieces.map((p) => (
              <ConsolePieceRow
                key={p.id}
                piece={p}
                grouped={item.pieces.length > 1}
                actions={actions}
                readOnly={readOnly}
                tick={building ? { ticked: chosen.includes(p.id), toggle: () => toggle(p.id) } : undefined}
              />
            ))}
          </Group>
        ))}
      </GroupBoard>
    </>
  );
}

/** The shared screen's board: the groups under their titles, no questions or answers. */
export function ScreenBoard({ board }: { board: Board<ScreenPiece> }) {
  if (board.items.length === 0) {
    return <p className="hint">Nothing was shared on the record</p>;
  }
  return (
    <>
      <GroupBoard size="lg">
        {board.items.map((item) => (
          <Group key={item.id} name={item.title}>
            {item.pieces.map((p) => (
              <li key={p.id}>
                <Piece text={p.text} author={p.speaker}>
                  {p.also_said > 0 && <span className="hint">Also said by {p.also_said}</span>}
                </Piece>
              </li>
            ))}
          </Group>
        ))}
      </GroupBoard>
      <p className="hint">
        {QUESTIONS_ONLY} <Chip level="status">Questions open</Chip>
      </p>
    </>
  );
}
