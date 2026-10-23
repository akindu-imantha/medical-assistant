import { useEffect, useLayoutEffect, useRef, useState } from "react";

const EXIT_DURATION = 140;
const ENTER_DURATION = 160;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export default function usePageTransition() {
  const [view, setView] = useState("home");
  const [phase, setPhase] = useState("idle");
  const [height, setHeight] = useState(undefined);
  const mainRef = useRef(null);
  const contentRef = useRef(null);
  const previousView = useRef("home");
  const nextView = useRef("home");
  const isTransitioning = useRef(false);
  const timer = useRef(null);

  function navigate(destination) {
    // Lock immediately, including clicks that arrive before React renders again.
    if (isTransitioning.current || destination === view) return;
    nextView.current = destination;

    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      setView(destination);
      return;
    }

    isTransitioning.current = true;
    mainRef.current?.focus({ preventScroll: true });
    setHeight(contentRef.current.getBoundingClientRect().height);
    setPhase("exiting");

    timer.current = window.setTimeout(() => {
      // Swap only after the old page has faded out. Unmounting still clears files.
      setView(destination);
      setPhase("entering");
    }, EXIT_DURATION);
  }

  useLayoutEffect(() => {
    if (previousView.current !== view) {
      mainRef.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      previousView.current = view;
    }

    if (phase !== "entering") return;

    // Measure before paint so the new page never flashes at its natural height.
    setHeight(contentRef.current.getBoundingClientRect().height);
    const enterTimer = window.setTimeout(() => {
      setPhase("idle");
      setHeight(undefined);
      isTransitioning.current = false;
    }, ENTER_DURATION);
    timer.current = enterTimer;

    return () => window.clearTimeout(enterTimer);
  }, [phase, view]);

  useEffect(() => {
    const preference = window.matchMedia(REDUCED_MOTION_QUERY);

    function handlePreferenceChange(event) {
      if (event.matches && isTransitioning.current) {
        // Finish immediately if reduced motion is enabled mid-transition.
        window.clearTimeout(timer.current);
        setView(nextView.current);
        setPhase("idle");
        setHeight(undefined);
        isTransitioning.current = false;
      }
    }

    preference.addEventListener("change", handlePreferenceChange);
    return () => {
      window.clearTimeout(timer.current);
      preference.removeEventListener("change", handlePreferenceChange);
    };
  }, []);

  return {
    view,
    phase,
    navigate,
    mainRef,
    contentRef,
    transitionStyle: {
      height,
      "--page-exit-duration": `${EXIT_DURATION}ms`,
      "--page-enter-duration": `${ENTER_DURATION}ms`,
    },
  };
}
