const POS_VOICE_EVENT = "avsr-pos-voice-announcement";
const POS_VOICE_STORAGE_KEY = "avsr_pos_voice_announcement_v1";
const POS_VOICE_ANNOUNCED_KEY = "avsr_pos_voice_announced_v1";
const POS_VOICE_CHANNEL = "avsr_pos_cross_sync";
const POS_VOICE_MESSAGE = "POS_VOICE_ANNOUNCEMENT";
const POS_VOICE_TYPES = new Set(["order_received", "cooking_completed"]);
const MAX_ANNOUNCED_EVENT_IDS = 500;

function speakEnglishAnnouncement(message) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    console.warn("[Audio] SpeechSynthesis is not available in this browser.");
    return false;
  }

  try {
    const synthesis = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance;
    if (typeof synthesis.speak !== "function" || typeof Utterance !== "function") {
      console.warn("[Audio] SpeechSynthesis is not available in this browser.");
      return false;
    }

    const utterance = new Utterance(message);
    let voices = [];
    try {
      const availableVoices = synthesis.getVoices?.();
      if (Array.isArray(availableVoices)) voices = availableVoices;
    } catch (error) {
      console.warn("[Audio] Could not load speech voices; using the browser default:", error);
    }
    const englishVoices = voices.filter((voice) => /^en(?:-|$)/i.test(voice.lang));
    const preferredVoice =
      englishVoices.find((voice) => /natural|neural|google|microsoft|samantha|zira|aria|jenny|ava|emma/i.test(voice.name)) ||
      englishVoices.find((voice) => voice.default) ||
      englishVoices[0];

    utterance.lang = preferredVoice?.lang || "en-US";
    utterance.rate = 0.95;
    utterance.pitch = 1;
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.onstart = () => console.debug("[Audio] Speech announcement started.");
    utterance.onerror = (event) => {
      console.warn(`[Audio] Speech announcement failed: ${event?.error || "unknown error"}`);
    };

    synthesis.speak(utterance);
    return true;
  } catch (error) {
    console.warn("[Audio] Could not start speech announcement:", error);
    return false;
  }
}

function speakOrderAnnouncement(dailyOrderNumber, message) {
  const resolvedNumber = Number(dailyOrderNumber);
  if (!Number.isSafeInteger(resolvedNumber) || resolvedNumber < 1) {
    console.warn("[Audio] Cannot announce an order without its daily order number.");
    return false;
  }
  return speakEnglishAnnouncement(message(resolvedNumber));
}

export function announceOrderReceived(dailyOrderNumber) {
  return speakOrderAnnouncement(dailyOrderNumber, (number) => `Order ${number} has been received.`);
}

export function announceCookingCompleted(dailyOrderNumber) {
  return speakOrderAnnouncement(dailyOrderNumber, (number) => `Order ${number} cooking has been completed.`);
}

export function announcePaymentReceived(dailyOrderNumber) {
  return speakOrderAnnouncement(dailyOrderNumber, (number) => `Payment received for Order ${number}.`);
}

export function announcePosVoiceEvent(event) {
  if (!event || typeof event.eventId !== "string" || !POS_VOICE_TYPES.has(event.announcement)) {
    return false;
  }

  let announcedIds = [];
  try {
    announcedIds = JSON.parse(window.localStorage.getItem(POS_VOICE_ANNOUNCED_KEY) || "[]");
    if (!Array.isArray(announcedIds)) announcedIds = [];
    if (announcedIds.includes(event.eventId)) return false;
    window.localStorage.setItem(
      POS_VOICE_ANNOUNCED_KEY,
      JSON.stringify([...announcedIds.slice(-(MAX_ANNOUNCED_EVENT_IDS - 1)), event.eventId]),
    );
  } catch (error) {
    console.warn("[Audio] Could not persist announcement deduplication state:", error);
  }

  const started = event.announcement === "order_received"
    ? announceOrderReceived(event.dailyOrderNumber)
    : announceCookingCompleted(event.dailyOrderNumber);
  if (started) return true;

  try {
    window.localStorage.setItem(
      POS_VOICE_ANNOUNCED_KEY,
      JSON.stringify(announcedIds.filter((eventId) => eventId !== event.eventId)),
    );
  } catch (error) {
    console.warn("[Audio] Could not release failed announcement deduplication state:", error);
  }
  return false;
}

export function publishPosVoiceAnnouncement(announcement, details = {}) {
  if (!POS_VOICE_TYPES.has(announcement)) {
    throw new Error(`Unsupported POS voice announcement: ${announcement}`);
  }

  const eventId = details.orderId == null
    ? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    : announcement === "order_received"
      ? `${announcement}:${details.orderId}`
      : `${announcement}:${details.orderId}:${details.kotBatch ?? "default"}`;
  const event = {
    ...details,
    eventId,
    createdAt: Date.now(),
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

  try {
    const persistedEvent = JSON.parse(window.localStorage.getItem(POS_VOICE_STORAGE_KEY) || "null");
    const persistedAt = Number(persistedEvent?.createdAt ?? String(persistedEvent?.eventId || "").split("-")[0]);
    if (persistedAt > 0 && Date.now() - persistedAt <= 60_000) deliver(persistedEvent);
  } catch (error) {
    console.warn("[Audio] Could not restore a pending cross-tab voice announcement:", error);
  }

  return () => {
    window.removeEventListener(POS_VOICE_EVENT, handleLocalEvent);
    window.removeEventListener("storage", handleStorageEvent);
    channel?.close();
  };
}
