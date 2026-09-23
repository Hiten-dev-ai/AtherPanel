// Stable viewport width, including nested native dialogs and Radix selects.
let locks = 0;
let restore: (() => void) | undefined;
export function lockPageScroll() {
  if (locks++ === 0) {
    const root = document.documentElement;
    const width = root.clientWidth, y = window.scrollY;
    const overflow = root.style.overflow, padding = root.style.paddingRight;
    root.style.overflow = "hidden";
    // Compensate for a classic scrollbar without leaving a visible scrollbar.
    root.style.paddingRight = `${Math.max(0, root.clientWidth - width)}px`;
    root.classList.add("page-scroll-locked");
    restore = () => { root.style.overflow = overflow; root.style.paddingRight = padding; root.classList.remove("page-scroll-locked"); window.scrollTo(0, y); };
  }
  let released = false;
  return () => { if (!released) { released = true; if (--locks === 0) { restore?.(); restore = undefined; } } };
}
