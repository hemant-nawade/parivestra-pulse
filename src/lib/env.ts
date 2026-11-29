// VITE_ARTIFACT=1 build: app ek sandboxed frame mein chalti hai (Claude artifact).
// Wahan URL paths kaam nahi karte, isliye routing memory mein hoti hai.
export const IS_ARTIFACT = import.meta.env.VITE_ARTIFACT === "1";

/** Login/logout ke baad poora app reload, taaki saare modules naye user ke saath load hon. */
export function hardNavigate(path: string) {
  if (IS_ARTIFACT) window.location.reload();
  else window.location.assign(path);
}
