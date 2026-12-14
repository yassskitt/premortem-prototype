/** Load another page of the app, as following a link would. */
export function goTo(path: string): void {
  window.location.assign(path);
}
