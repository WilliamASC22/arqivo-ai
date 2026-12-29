export interface Message {
  role: "user" | "assistant";
  content: string;
  model?: string;
}

export function recentHistory(
  messages: Message[]
) {
  const complete = messages.slice(
    0,
    messages.length - messages.length % 2
  );

  const selected: Message[] = [];

  let remaining = 6000;

  for (
    let i = complete.length - 2;
    i >= 0 && selected.length < 12;
    i -= 2
  ) {
    const a = complete[i];
    const b = complete[i + 1];

    if (
      a.role !== "user" ||
      b.role !== "assistant" ||
      a.content.length + b.content.length >
        remaining ||
      a.content.length > 12000 ||
      b.content.length > 12000
    ) {
      break;
    }

    selected.unshift(a, b);

    remaining -=
      a.content.length + b.content.length;
  }

  return selected.map(
    ({ role, content }) => ({
      role,
      content,
    })
  );
}