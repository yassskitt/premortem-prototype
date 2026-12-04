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

function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

function post<T>(path: string, body?: unknown): Promise<T> {
  return send<T>("POST", path, body);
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
  /** How many notes they have written off the record; never the text. */
  notes: number;
}

export interface ConsoleState extends PressDaySummary {
  story: string;
  join_code: string;
  screen_url: string;
  /** The tunnel's https:// address, or null when no tunnel is running. */
  public_url: string | null;
  phases: Phase[];
  /** Writing time left in 04, in whole seconds; null in every other phase. */
  seconds_left: number | null;
  /** The prompt about "we" shows once this much writing time is left. */
  prompt_at_seconds_left: number;
  here: number;
  confidence_sealed: number;
  confidence_expected: number;
  contributors: ConsoleContributor[];
}

export interface NewPressDay {
  decision_name: string;
  edition_date: string;
  story: string;
}

export interface Note {
  id: number;
  text: string;
}

export interface JoinedPhoneState {
  removed: false;
  moved?: undefined;
  join_code: string;
  name: string;
  rejoin_code: string;
  decision_name: string;
  edition_date: string;
  story: string;
  phase: Phase;
  seconds_left: number | null;
  /** The prompt about "we" shows once this much writing time is left. */
  prompt_at_seconds_left: number;
  confidence_sealed: boolean;
  /** This contributor's own notes, oldest first. */
  notes: Note[];
}

/** `moved`: another browser has taken this browser's place with its rejoin code. */
export type PhoneState =
  | { removed: true; moved?: undefined }
  | { moved: true; removed?: undefined }
  | JoinedPhoneState;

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
  seconds_left: number | null;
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

export function sealConfidence(confidence: number): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/confidence/", { confidence });
}

export function addNote(text: string): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/notes/", { text });
}

export function editNote(id: number, text: string): Promise<PhoneState> {
  return send<PhoneState>("PATCH", `/api/phone/notes/${id}/`, { text });
}

export function deleteNote(id: number): Promise<PhoneState> {
  return send<PhoneState>("DELETE", `/api/phone/notes/${id}/`);
}
