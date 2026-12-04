import { type FormEvent, useEffect, useState } from "react";

import { type Task, createTask, listTasks, setDone } from "./api";

export function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTasks()
      .then(setTasks)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const created = await createTask(title);
      setTasks((current) => [created, ...current]);
      setTitle("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function onToggle(task: Task) {
    setError(null);
    try {
      const updated = await setDone(task.id, !task.done);
      setTasks((current) => current.map((t) => (t.id === updated.id ? updated : t)));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section>
      <h2>Tasks</h2>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="title">New task</label>
          <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </div>
        <button type="submit" className="pill pill-secondary">
          Add
        </button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <label>
              <input type="checkbox" checked={task.done} onChange={() => onToggle(task)} />
              {task.title}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
