/** An error response from the API: the server's message, and the status it came with. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The join was refused because the name is taken; a rejoin code would take the place. */
    readonly needsRejoinCode = false,
  ) {
    super(message);
  }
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
    const body = (await response.json().catch(() => ({}))) as { error?: string; needs_rejoin_code?: boolean };
    throw new ApiError(
      body.error ?? `Request failed (${response.status})`,
      response.status,
      body.needs_rejoin_code === true,
    );
  }
  return (await response.json()) as T;
}

function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Ask Django to set the CSRF cookie; call once before the first write. */
export function primeCsrf(): Promise<unknown> {
  return request("/api/csrf/");
}

interface SignedIn {
  username: string | null;
}

/** The facilitator signed in on this browser, or null. */
export async function whoIsSignedIn(): Promise<string | null> {
  return (await request<SignedIn>("/api/auth/me/")).username;
}

export async function signIn(username: string, password: string): Promise<string | null> {
  return (await post<SignedIn>("/api/auth/sign-in/", { username, password })).username;
}

export async function signOut(): Promise<void> {
  await post<SignedIn>("/api/auth/sign-out/");
}

export interface Phase {
  code: string;
  name: string;
}

export interface PressDaySummary {
  id: number;
  decision_name: string;
  edition_date: string;
  phase: Phase;
}

export interface ConsoleContributor {
  id: number;
  name: string;
  joined_late: boolean;
  late_acknowledged: boolean;
  /** Too many wrong rejoin codes: nobody can take the place until the facilitator issues a new one. */
  locked: boolean;
}

export interface ConsoleState extends PressDaySummary {
  story: string;
  join_code: string;
  screen_url: string;
  /** The tunnel's https:// address, or null when no tunnel is running. */
  public_url: string | null;
  phases: Phase[];
  here: number;
  contributors: ConsoleContributor[];
}

export interface NewPressDay {
  decision_name: string;
  edition_date: string;
  story: string;
}

export interface JoinedState {
  removed: false;
  moved?: undefined;
  join_code: string;
  name: string;
  rejoin_code: string;
  decision_name: string;
  story: string;
  phase: Phase;
}

/** `moved`: another browser has taken this browser's place with its rejoin code. */
export type PhoneState = { removed: true; moved?: undefined } | { moved: true; removed?: undefined } | JoinedState;

/** A console reply to "New rejoin code", the one place the code is shown. */
export interface IssuedRejoinCode extends ConsoleState {
  issued_rejoin_code: { name: string; code: string };
}

export interface ScreenState {
  decision_name: string;
  edition_date: string;
  story: string;
  join_code: string;
  phase: Phase;
  here: number;
}

export async function listPressDays(): Promise<PressDaySummary[]> {
  return (await request<{ press_days: PressDaySummary[] }>("/api/press-days/")).press_days;
}

export function createPressDay(details: NewPressDay): Promise<ConsoleState> {
  return post<ConsoleState>("/api/press-days/", details);
}

export function consoleState(id: number): Promise<ConsoleState> {
  return request<ConsoleState>(`/api/press-days/${id}/`);
}

/** Move on from the phase the console is showing; refused if the press day has moved on. */
export function advance(id: number, showing: string): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/advance/`, { phase: showing });
}

export function removeContributor(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/contributors/${contributorId}/remove/`);
}

export function acknowledgeLateJoin(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/contributors/${contributorId}/acknowledge/`);
}

export function issueRejoinCode(id: number, contributorId: number): Promise<IssuedRejoinCode> {
  return post<IssuedRejoinCode>(`/api/press-days/${id}/contributors/${contributorId}/rejoin-code/`);
}

/** Join, or with `rejoinCode` take back the place of whoever joined with that name. */
export function join(code: string, name: string, rejoinCode?: string): Promise<PhoneState> {
  return post<PhoneState>("/api/join/", rejoinCode ? { code, name, rejoin_code: rejoinCode } : { code, name });
}

/** This browser's place in a press day; a 404 means it hasn't joined one. */
export function phoneState(): Promise<PhoneState> {
  return request<PhoneState>("/api/phone/");
}

export function screenState(token: string): Promise<ScreenState> {
  return request<ScreenState>(`/api/screen/${encodeURIComponent(token)}/`);
}
