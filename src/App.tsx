import { useEffect, useRef } from "preact/hooks";

import { AppHeader } from "./components/AppHeader";
import { BottomSheet } from "./components/BottomSheet";
import { ContextPanel } from "./components/ContextPanel";
import { Footer } from "./components/Footer";
import { Terms } from "./components/Terms";
import { DocumentSurface } from "./components/DocumentSurface";
import { ExecuteFlow } from "./components/ExecuteFlow";
import { PlansView } from "./components/PlansView";
import { PrintAll } from "./components/PrintAll";
import { PrintChecklist } from "./components/PrintChecklist";
import { Rail } from "./components/Rail";
import { PlanContext } from "./documents/shared/PlanContext";
import {
  activeDocument,
  activePlan,
  plans,
  storageNotice,
} from "./store/index";
import { activeFieldPath } from "./ui/editing";
import { fileError } from "./ui/files";
import { focusMainHeading } from "./ui/focus";
import { printAllPlanId } from "./ui/print";
import { view } from "./ui/view";
import { isNarrow } from "./ui/viewport";

const SKIP_LABELS: Record<typeof view.value, string> = {
  document: "Skip to document",
  plans: "Skip to plans",
  execute: "Skip to signing steps",
  print: "Skip to print checklist",
};

function useFocusHeadingOnViewChange(current: typeof view.value): void {
  const previous = useRef(current);
  useEffect(() => {
    if (previous.current === current) return;
    previous.current = current;
    focusMainHeading();
  }, [current]);
}

function StorageNotice() {
  const message = storageNotice.value;
  if (!message) return null;
  return (
    <div class="notice" role="status">
      {message}{" "}
      <button
        type="button"
        class="link-button"
        onClick={() => {
          view.value = "plans";
        }}
      >
        Plans
      </button>
    </div>
  );
}

// Scrolled into view because the button that failed may be far down the page.
function FileErrorNotice() {
  const message = fileError.value;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} class="notice" role="alert">
      {message}{" "}
      <button
        type="button"
        class="link-button"
        onClick={() => {
          fileError.value = null;
        }}
      >
        Dismiss
      </button>
    </div>
  );
}

export function App() {
  const doc = activeDocument.value;
  const plan = activePlan.value;
  const editorOpen = activeFieldPath.value !== null;
  const showPanel = editorOpen && !isNarrow.value;
  const showSheet = editorOpen && isNarrow.value;
  const printAllPlan = printAllPlanId.value
    ? plans.value[printAllPlanId.value]
    : undefined;
  const showPlans = view.value === "plans";
  const showExecute = view.value === "execute";
  const showPrintChecklist = view.value === "print";
  useFocusHeadingOnViewChange(view.value);

  return (
    <div>
      <a href="#main-content" class="skip-link">
        {SKIP_LABELS[view.value]}
      </a>
      <AppHeader />
      <StorageNotice />
      <FileErrorNotice />
      {printAllPlan ? (
        <PrintAll plan={printAllPlan} />
      ) : showPlans ? (
        <PlansView />
      ) : doc && plan ? (
        // `Field` (used by `ContextPanel`/`BottomSheet`, siblings of
        // `DocumentSurface`, and by `ExecuteFlow`) reads the plan via
        // `usePlan()`, so the provider has to sit above all of them, not
        // just inside `DocumentSurface`.
        <PlanContext.Provider value={plan}>
          {showExecute ? (
            <ExecuteFlow />
          ) : showPrintChecklist ? (
            <PrintChecklist />
          ) : (
            <>
              <div class={`app-body${showPanel ? " with-panel" : ""}`}>
                <Rail document={doc} plan={plan} />
                <DocumentSurface document={doc} plan={plan} />
                {showPanel ? <ContextPanel /> : null}
              </div>
              {showSheet ? <BottomSheet /> : null}
            </>
          )}
        </PlanContext.Provider>
      ) : null}
      <Footer root="../" />
      <Terms />
      <div id="a11y-status" class="sr-only" aria-live="polite" />
    </div>
  );
}
