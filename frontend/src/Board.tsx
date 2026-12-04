import { type FormEvent, useState } from "react";

import type {
  Board,
  BoardItem,
  BoardQuestion,
  ConsoleBoardPiece,
  ScreenPiece,
} from "./api";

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
      <label htmlFor={`question-${piece.id}`}>Ask {piece.speaker} about this piece</label>
      <textarea
        id={`question-${piece.id}`}
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <span className="actions">
        <button type="submit" className="pill pill-secondary">
          Send question
        </button>
        <button type="button" className="pill pill-secondary" onClick={onDone}>
          Cancel
        </button>
      </span>
    </form>
  );
}

function ConsolePieceRow({
  piece,
  grouped,
  actions,
}: {
  piece: ConsoleBoardPiece;
  /** The item holds other pieces too, so this one can be kept separate. */
  grouped: boolean;
  actions: BoardActions;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <li>
      <p className="board-piece">
        <strong>{piece.speaker}</strong>: {piece.text}
      </p>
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
      {asking ? (
        <AskForm piece={piece} actions={actions} onDone={() => setAsking(false)} />
      ) : (
        <span className="actions">
          {grouped && (
            <button
              type="button"
              className="pill pill-secondary"
              aria-label={`Keep separate: ${piece.text}`}
              onClick={() => void actions.keepSeparate(piece.id)}
            >
              Keep separate
            </button>
          )}
          <button
            type="button"
            className="pill pill-secondary"
            aria-label={`Ask about: ${piece.text}`}
            onClick={() => setAsking(true)}
          >
            Ask
          </button>
        </span>
      )}
    </li>
  );
}

function Title({ item, actions }: { item: BoardItem<ConsoleBoardPiece>; actions: BoardActions }) {
  const [draft, setDraft] = useState<string>();

  if (draft === undefined) {
    return (
      <div className="item-heading">
        <h2 className="item-title">{item.title}</h2>
        <button
          type="button"
          className="pill pill-secondary"
          aria-label={`Retitle ${item.title}`}
          onClick={() => setDraft(item.title)}
        >
          Retitle
        </button>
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
      <label htmlFor={`title-${item.id}`}>Title</label>
      <input id={`title-${item.id}`} maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <span className="actions">
        <button type="submit" className="pill pill-secondary">
          Save title
        </button>
        <button type="button" className="pill pill-secondary" onClick={() => setDraft(undefined)}>
          Cancel
        </button>
      </span>
    </form>
  );
}

/** The facilitator's board: select items and merge them, keep a piece separate, retitle, ask. */
export function ConsoleBoard({ board, actions }: { board: Board<ConsoleBoardPiece>; actions: BoardActions }) {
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
      <p className="actions">
        <button
          type="button"
          className="pill pill-secondary"
          disabled={chosen.length < 2}
          onClick={async () => {
            if (await actions.merge(chosen)) setSelected([]);
          }}
        >
          Merge selected
        </button>
      </p>
      <ol className="board" aria-label="Board">
        {board.items.map((item) => (
          <li key={item.id} className="board-item">
            <label className="select">
              <input
                type="checkbox"
                checked={chosen.includes(item.id)}
                onChange={() => toggle(item.id)}
                aria-label={`Select ${item.title}`}
              />
              Select
            </label>
            <Title item={item} actions={actions} />
            <ol className="rows" aria-label={`Pieces: ${item.title}`}>
              {item.pieces.map((p) => (
                <ConsolePieceRow key={p.id} piece={p} grouped={item.pieces.length > 1} actions={actions} />
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </>
  );
}

/** The shared screen's board: the groups under their titles, no questions or answers. */
export function ScreenBoard({ board }: { board: Board<ScreenPiece> }) {
  if (board.items.length === 0) {
    return <p className="hint">Nothing was shared on the record</p>;
  }
  return (
    <ol className="board" aria-label="Board">
      {board.items.map((item) => (
        <li key={item.id} className="board-item">
          <h2 className="item-title">{item.title}</h2>
          <ol className="rows" aria-label={`Pieces: ${item.title}`}>
            {item.pieces.map((p) => (
              <li key={p.id}>
                <span className="board-piece">
                  <strong>{p.speaker}</strong>: {p.text}
                </span>
                {p.also_said > 0 && <span className="hint">Also said by {p.also_said}</span>}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}
