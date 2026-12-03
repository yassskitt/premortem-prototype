export interface Task {
  id: number;
  title: string;
  done: boolean;
}

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken(),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

/** Ask Django to set the CSRF cookie; call once before the first write. */
export function primeCsrf(): Promise<unknown> {
  return request("/api/csrf/");
}

export async function listTasks(): Promise<Task[]> {
  return (await request<{ tasks: Task[] }>("/api/tasks/")).tasks;
}

export function createTask(title: string): Promise<Task> {
  return request<Task>("/api/tasks/", { method: "POST", body: JSON.stringify({ title }) });
}

export function setDone(id: number, done: boolean): Promise<Task> {
  return request<Task>(`/api/tasks/${id}/`, { method: "PATCH", body: JSON.stringify({ done }) });
}
