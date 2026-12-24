/** Who read a message. The figures are the app's own either way. */
export const SOURCE = {
  model: "Read by the AI model",
  recorded: "Answered by built-in matching",
  local: "Answered by built-in matching",
  fallback: "The AI model didn't respond, so this uses built-in matching.",
} as const;

export const PRIVACY_NOTE = "Your messages and panel setup are sent to the AI model. Readings are not.";
