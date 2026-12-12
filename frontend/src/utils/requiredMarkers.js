// Adds a red asterisk to the label of every required form control, so mandatory
// fields are marked consistently across the whole app without touching each label.
const CONTROL_SELECTOR = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea';

function findControl(label) {
  if (label.htmlFor) return document.getElementById(label.htmlFor);
  // Wrapping label: <label>Text <input /></label>
  const inner = label.querySelector(CONTROL_SELECTOR);
  if (inner) return inner;
  // Sibling layout: <label/> followed by the control (or a wrapper around it)
  for (let el = label.nextElementSibling; el && el.tagName !== 'LABEL'; el = el.nextElementSibling) {
    if (el.matches(CONTROL_SELECTOR)) return el;
    const nested = el.querySelector(CONTROL_SELECTOR);
    if (nested) return nested;
  }
  return null;
}

function markLabels(root) {
  root.querySelectorAll('label').forEach((label) => {
    const control = findControl(label);
    label.classList.toggle('is-required', !!control && control.required);
  });
}

export function startRequiredMarkers() {
  let queued = false;
  const run = () => {
    queued = false;
    markLabels(document);
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  };
  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['required']
  });
  schedule();
}
