const DEMO_OPENED_KEY = "pirnav_demo_form_opened";
const DEMO_SUBMITTED_KEY = "pirnav_demo_form_submitted";

function setSessionFlag(key) {
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Session storage may be unavailable; form behavior must still work.
  }
}

export function markDemoFormOpened() {
  setSessionFlag(DEMO_OPENED_KEY);
}

export function markDemoFormSubmitted() {
  setSessionFlag(DEMO_SUBMITTED_KEY);
}

export function hasDemoFormActivity() {
  try {
    return Boolean(
      window.sessionStorage.getItem(DEMO_OPENED_KEY) ||
      window.sessionStorage.getItem(DEMO_SUBMITTED_KEY)
    );
  } catch {
    return false;
  }
}
