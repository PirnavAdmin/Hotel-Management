const POS_VOICE_EVENT = "avsr-pos-voice-announcement";
const POS_VOICE_STORAGE_KEY = "avsr_pos_voice_announcement_v1";
const POS_VOICE_CHANNEL = "avsr_pos_cross_sync";
const POS_VOICE_MESSAGE = "POS_VOICE_ANNOUNCEMENT";
const POS_VOICE_TYPES = new Set(["order_received", "cooking_completed"]);

function speakEnglishAnnouncement(message) {
  if (
    typeof window === "undefined" ||
    !window.speechSynthesis ||
    typeof window.SpeechSynthesisUtterance !== "function"
  ) {
    console.warn("[Audio] SpeechSynthesis is not available in this browser.");
    return false;
  }

  const synthesis = window.speechSynthesis;
  const utterance = new window.SpeechSynthesisUtterance(message);
  const englishVoices = synthesis.getVoices().filter((voice) => /^en(?:-|$)/i.test(voice.lang));
  const preferredVoice =
    englishVoices.find((voice) => /natural|neural|google|microsoft|samantha|zira|aria|jenny|ava|emma/i.test(voice.name)) ||
    englishVoices.find((voice) => voice.default) ||
    englishVoices[0];

  utterance.lang = preferredVoice?.lang || "en-US";
  utterance.rate = 0.95;
  utterance.pitch = 1;
  if (preferredVoice) utterance.voice = preferredVoice;
  utterance.onerror = (event) => {
    console.warn(`[Audio] Speech announcement failed: ${event.error}`);
  };

  try {
    synthesis.speak(utterance);
    return true;
  } catch (error) {
    console.warn("[Audio] Could not start speech announcement:", error);
    return false;
  }
}

export function announceOrderReceived() {
  return speakEnglishAnnouncement("Your order has been received.");
}

export function announceCookingCompleted() {
  return speakEnglishAnnouncement("Cooking has been completed.");
}

export function announcePaymentReceived() {
  return speakEnglishAnnouncement("Your payment has been received.");
}

export function publishPosVoiceAnnouncement(announcement, details = {}) {
  if (!POS_VOICE_TYPES.has(announcement)) {
    throw new Error(`Unsupported POS voice announcement: ${announcement}`);
  }

  const event = {
    ...details,
    eventId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    announcement,
  };

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(POS_VOICE_EVENT, { detail: event }));
    try {
      window.localStorage.setItem(POS_VOICE_STORAGE_KEY, JSON.stringify(event));
    } catch (error) {
      console.warn("[Audio] Could not persist cross-tab voice announcement:", error);
    }
  }

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(POS_VOICE_CHANNEL);
      channel.postMessage({ type: POS_VOICE_MESSAGE, payload: event });
      channel.close();
    }
  } catch (error) {
    console.warn("[Audio] Could not broadcast cross-tab voice announcement:", error);
  }

  return event;
}

export function subscribeToPosVoiceAnnouncements(listener) {
  if (typeof window === "undefined") return () => {};

  const seenEventIds = new Set();
  const deliver = (event) => {
    if (
      !event ||
      typeof event.eventId !== "string" ||
      !POS_VOICE_TYPES.has(event.announcement) ||
      seenEventIds.has(event.eventId)
    ) {
      return;
    }
    seenEventIds.add(event.eventId);
    if (seenEventIds.size > 500) {
      seenEventIds.delete(seenEventIds.values().next().value);
    }
    listener(event);
  };
  const handleLocalEvent = (event) => deliver(event.detail);
  const handleStorageEvent = (event) => {
    if (event.key !== POS_VOICE_STORAGE_KEY || !event.newValue) return;
    try {
      deliver(JSON.parse(event.newValue));
    } catch (error) {
      console.warn("[Audio] Could not read cross-tab voice announcement:", error);
    }
  };
  const handleChannelMessage = (message) => {
    if (message.data?.type === POS_VOICE_MESSAGE) deliver(message.data.payload);
  };

  window.addEventListener(POS_VOICE_EVENT, handleLocalEvent);
  window.addEventListener("storage", handleStorageEvent);

  let channel = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(POS_VOICE_CHANNEL);
      channel.addEventListener("message", handleChannelMessage);
    }
  } catch (error) {
    console.warn("[Audio] Could not listen for cross-tab voice announcements:", error);
  }

  return () => {
    window.removeEventListener(POS_VOICE_EVENT, handleLocalEvent);
    window.removeEventListener("storage", handleStorageEvent);
    channel?.close();
  };
}
