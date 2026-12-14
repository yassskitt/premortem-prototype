import { type FormEvent, useState } from "react";

import type {
  Board,
  BoardItem,
  BoardQuestion,
  ConsoleBoardPiece,
  ScreenPiece,
} from "../../api";
import { Button, Field, Group, GroupBoard, Piece } from "../../ui";

export const QUESTIONS_CLARIFY = "Questions clarify. They don't debate whether a reason counts.";
export const QUESTIONS_ONLY =
  "The facilitator may ask an author to clarify. Questions only, no debate. Choosing the lead is next.";

/** The console's actions on the board; each sends the board's version where it needs one. */
export interface BoardActions {
  merge: (items: number[]) => Promise<boolean>;
  keepSeparate: (piece: number) => Promise<boolean>;
  retitle: (item: number, title: string) => Promise<boolean>;
  ask: (piece: number, question: string) => Promise<boolean>;
}

function QuestionLine({ question }: { question: BoardQuestion }) {
  return (
    <li>
      <span className="label">Asked:</span> {question.text}
      <br />
      {question.answer !== null ? (
        <>
          <span className="label">Answer:</span> {question.answer}
        </>
      ) : (
        <span className="hint">{question.closed ? "Unanswered" : "Waiting for an answer"}</span>
      )}
    </li>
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
}: {
  piece: ConsoleBoardPiece;
  /** The item holds other pieces too, so this one can be kept separate. */
  grouped: boolean;
  actions: BoardActions;
  readOnly: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <li>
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
        {piece.questions.length > 0 && (
          <ul className="questions" aria-label={`Questions: ${piece.text}`}>
            {piece.questions.map((q) => (
              <QuestionLine key={q.id} question={q} />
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

/** The facilitator's board: select items and merge them, keep a piece separate, retitle, ask. */
export function ConsoleBoard({ board, actions, readOnly = false }: ConsoleBoardProps) {
  const [selected, setSelected] = useState<number[]>([]);
  // In board order, so the merged item is the one furthest left; items gone since are dropped.
  const chosen = board.items.map((i) => i.id).filter((id) => selected.includes(id));

  if (board.items.length === 0) {
    return <p role="status">Nothing was shared on the record</p>;
  }

  function toggle(id: number) {
    setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  }

  return (
    <>
      <p className="hint">{QUESTIONS_CLARIFY}</p>
      {!readOnly && (
        <p className="actions">
          <Button
            variant="secondary"
            disabled={chosen.length < 2}
            onClick={async () => {
              if (await actions.merge(chosen)) setSelected([]);
            }}
          >
            Merge selected
          </Button>
        </p>
      )}
      <GroupBoard>
        {board.items.map((item) => (
          <Group
            key={item.id}
            name={item.title}
            before={
              !readOnly && (
                <label className="select">
                  <input
                    type="checkbox"
                    checked={chosen.includes(item.id)}
                    onChange={() => toggle(item.id)}
                    aria-label={`Select ${item.title}`}
                  />
                  Select
                </label>
              )
            }
            head={readOnly ? undefined : <ItemTitle item={item} actions={actions} />}
          >
            {item.pieces.map((p) => (
              <ConsolePieceRow
                key={p.id}
                piece={p}
                grouped={item.pieces.length > 1}
                actions={actions}
                readOnly={readOnly}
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
      <p className="hint">{QUESTIONS_ONLY}</p>
    </>
  );
}
