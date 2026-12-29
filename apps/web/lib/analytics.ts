export type ColumnStats = {
  column: string;
  count: number;
  missing: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
};

export type Dataset = {
  headers: string[];
  rows: string[][];
  statistics: ColumnStats[];
};

/* ========================================
   CSV PARSER
   ======================================== */

export function parseCsv(
  input: string
): string[][] {
  if (
    input.length > 100_000
  ) {
    throw new Error(
      "CSV text must be at most 100000 characters."
    );
  }

  const text =
    input.replace(/^\uFEFF/, "");

  const rows: string[][] = [];

  let row: string[] = [];
  let field = "";

  let quoted = false;
  let closed = false;

  function pushField() {
    row.push(field);

    field = "";
    closed = false;

    if (row.length > 20) {
      throw new Error(
        "CSV supports at most 20 columns."
      );
    }
  }

  function pushRow() {
    pushField();

    if (
      row.some(
        cell => cell.trim()
      )
    ) {
      rows.push(row);
    }

    row = [];

    if (rows.length > 1001) {
      throw new Error(
        "CSV supports at most 1000 data rows."
      );
    }
  }

  for (
    let i = 0;
    i < text.length;
    i++
  ) {
    const char = text[i];

    if (quoted) {
      if (char === '"') {
        if (
          text[i + 1] === '"'
        ) {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        field += char;
      }

      continue;
    }

    if (
      char === ","
    ) {
      pushField();

      continue;
    }

    if (
      char === "\n" ||
      char === "\r"
    ) {
      if (
        char === "\r" &&
        text[i + 1] === "\n"
      ) {
        i++;
      }

      pushRow();

      continue;
    }

    if (closed) {
      throw new Error(
        "Invalid characters after a quoted CSV field."
      );
    }

    if (char === '"') {
      if (field.length) {
        throw new Error(
          "Invalid quoted CSV field."
        );
      }

      quoted = true;
    } else {
      field += char;
    }
  }

  if (quoted) {
    throw new Error(
      "Unclosed quoted CSV field."
    );
  }

  if (
    field.length ||
    row.length ||
    closed
  ) {
    pushRow();
  }

  if (
    rows.length < 2
  ) {
    throw new Error(
      "CSV requires a header and at least one data row."
    );
  }

  const columns =
    rows[0].length;

  if (
    rows.some(
      item =>
        item.length !== columns
    )
  ) {
    throw new Error(
      "Every CSV row must have the same number of columns."
    );
  }

  return rows;
}

/* ========================================
   NUMERIC VALIDATION
   ======================================== */

function numeric(
  value: string
): number | null {
  const text = value.trim();

  if (
    !text ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(
      text
    )
  ) {
    return null;
  }

  const number =
    Number(text);

  return (
    Number.isFinite(number) &&
    Math.abs(number) <= 1e12
  )
    ? number
    : null;
}

/* ========================================
   STATISTICS ENGINE
   ======================================== */

export function analyzeCsv(
  input: string
): Dataset {
  const parsed =
    parseCsv(input);

  const headers =
    parsed[0].map(
      value => value.trim()
    );

  if (
    headers.some(
      value =>
        !value ||
        value.length > 80
    ) ||

    new Set(headers).size !==
      headers.length
  ) {
    throw new Error(
      "CSV column names must be unique, nonempty and at most 80 characters."
    );
  }

  const rows =
    parsed.slice(1);

  const statistics: ColumnStats[] = [];

  for (
    let column = 0;
    column < headers.length;
    column++
  ) {
    const values =
      rows.map(
        row =>
          row[column].trim()
      );

    const nonempty =
      values.filter(Boolean);

    if (
      nonempty.length === 0
    ) {
      continue;
    }

    const numbers =
      nonempty.map(numeric);

    if (
      numbers.some(
        value => value === null
      )
    ) {
      continue;
    }

    const sorted =
      (numbers as number[])
        .sort(
          (a, b) => a - b
        );

    const count =
      sorted.length;

    const sum =
      sorted.reduce(
        (total, value) =>
          total + value,
        0
      );

    const middle =
      Math.floor(count / 2);

    const median =
      count % 2
        ? sorted[middle]
        : (
            sorted[middle - 1] +
            sorted[middle]
          ) / 2;

    statistics.push({
      column:
        headers[column],

      count,

      missing:
        rows.length - count,

      sum,

      mean:
        sum / count,

      median,

      min:
        sorted[0],

      max:
        sorted[count - 1],
    });
  }

  return {
    headers,
    rows,
    statistics,
  };
}

/* ========================================
   AI-SAFE ANALYTICS SUMMARY
   ======================================== */

export function analyticsSummary(
  dataset: Dataset
): string {
  return JSON.stringify({
    rows:
      dataset.rows.length,

    columns:
      dataset.headers.length,

    numericStatistics:
      dataset.statistics,

    calculationNotes:
      "Statistics exclude empty cells. Columns with nonnumeric nonempty values are excluded.",
  });
}