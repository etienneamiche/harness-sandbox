/** Loads the page again. Alone in its file: the tests replace it, as jsdom cannot reload. */
export function reloadPage(): void {
  window.location.reload();
}
