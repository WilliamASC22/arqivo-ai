import { Fragment } from "react";

function inline(text: string) {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)
    .map((part, i) => {
      if (
        part.startsWith("`") &&
        part.endsWith("`")
      ) {
        return (
          <code key={i}>
            {part.slice(1, -1)}
          </code>
        );
      }

      if (
        part.startsWith("**") &&
        part.endsWith("**")
      ) {
        return (
          <strong key={i}>
            {part.slice(2, -2)}
          </strong>
        );
      }

      if (
        part.startsWith("*") &&
        part.endsWith("*")
      ) {
        return (
          <em key={i}>
            {part.slice(1, -1)}
          </em>
        );
      }

      return (
        <Fragment key={i}>
          {part}
        </Fragment>
      );
    });
}

function highlighted(code: string) {
  const pattern =
    /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|var|function|return|if|else|for|while|class|import|export|from|async|await|def|print|interface|type|SELECT|FROM|WHERE|JOIN|true|false|null|None)\b|\b\d+(?:\.\d+)?\b)/g;

  return code.split(pattern).map((p, i) =>
    i % 2 ? (
      <span
        className={
          /^\/\/|^#/.test(p)
            ? "syntax-comment"
            : /^["']/.test(p)
              ? "syntax-string"
              : /^\d/.test(p)
                ? "syntax-number"
                : "syntax-keyword"
        }
        key={i}
      >
        {p}
      </span>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    )
  );
}

export default function MessageMarkdown({
  text,
}: {
  text: string;
}) {
  const blocks = text.split(
    /(```[^\n]*\n[\s\S]*?(?:```|$))/g
  );

  return (
    <div className="aq-markdown">
      {blocks.map((block, index) => {
        if (block.startsWith("```")) {
          const end = block.indexOf("\n");

          const lang = block
            .slice(3, end)
            .trim();

          const code = block
            .slice(end + 1)
            .replace(/```$/, "");

          return (
            <div
              className="aq-code"
              key={index}
            >
              <div className="aq-code-head">
                <span>
                  {lang || "code"}
                </span>

                <button
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(code)
                      .catch(() => {})
                  }
                >
                  Copy
                </button>
              </div>

              <pre>
                <code>
                  {highlighted(code)}
                </code>
              </pre>
            </div>
          );
        }

        const lines = block.split("\n");

        const nodes = [];

        let i = 0;

        while (i < lines.length) {
          const line = lines[i];
          const key = i++;

          if (!line.trim()) {
            continue;
          }

          if (/^#{1,6}\s/.test(line)) {
            nodes.push(
              <h3 key={key}>
                {inline(
                  line.replace(
                    /^#{1,6}\s+/,
                    ""
                  )
                )}
              </h3>
            );

            continue;
          }

          if (
            /^\s*(?:[-*+] |\d+\. )/.test(line)
          ) {
            const ordered =
              /^\s*\d+\./.test(line);

            const pattern = ordered
              ? /^\s*\d+\. /
              : /^\s*[-*+] /;

            const items = [line];

            while (
              i < lines.length &&
              pattern.test(lines[i])
            ) {
              items.push(lines[i++]);
            }

            const children = items.map(
              (item, j) => (
                <li key={j}>
                  {inline(
                    item.replace(pattern, "")
                  )}
                </li>
              )
            );

            nodes.push(
              ordered ? (
                <ol key={key}>
                  {children}
                </ol>
              ) : (
                <ul key={key}>
                  {children}
                </ul>
              )
            );

            continue;
          }

          if (line.startsWith("> ")) {
            nodes.push(
              <blockquote key={key}>
                {inline(line.slice(2))}
              </blockquote>
            );

            continue;
          }

          nodes.push(
            <p key={key}>
              {inline(line)}
            </p>
          );
        }

        return (
          <Fragment key={index}>
            {nodes}
          </Fragment>
        );
      })}
    </div>
  );
}