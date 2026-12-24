/**
 * How the assistant answers "how do I…?" without knowing about Help or the guide:
 * the app registers the answering here, and the assistant only asks.
 */

export interface GuideAnswer {
  topicId: string | null;
  lessonId: string | null;
  title: string;
  text: string;
  /** The nearest topics, offered when there is no answer. */
  more: { id: string; title: string }[];
  /** Whether "Show me" has something to point at. */
  canShow: boolean;
}

export interface AppHelp {
  /** Null when the message is not a question about using the app. */
  answer: (prompt: string) => GuideAnswer | null;
  /** By a topic or lesson id, as the model picks one. Null for an unknown id. */
  byId: (id: string) => GuideAnswer | null;
  show: (topicId: string) => void;
  start: (lessonId: string) => void;
  /** Offers the walkthroughs. */
  walk: () => void;
  /** Lets the user point at something to have it explained. */
  pick: () => void;
}

let registered: AppHelp | null = null;

export function registerAppHelp(help: AppHelp | null): void {
  registered = help;
}

export const appHelp = (): AppHelp | null => registered;
