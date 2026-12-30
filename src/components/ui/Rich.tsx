/** Text where `backticks` mean code. */
export function Rich({ text }: { text: string }) {
  return text.split("`").map((part, i) =>
    i % 2 ? (
      <code key={i} className="code">
        {part}
      </code>
    ) : (
      part
    ),
  );
}
