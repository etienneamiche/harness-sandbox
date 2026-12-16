/** Puts the `dark` class of @marblestudio/ui on the page while the system asks for a dark
    scheme, and follows its changes. Returns the function that stops following. */
export function followColorScheme(root: HTMLElement = document.documentElement): () => void {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => root.classList.toggle('dark', query.matches);
  apply();
  query.addEventListener('change', apply);
  return () => query.removeEventListener('change', apply);
}
