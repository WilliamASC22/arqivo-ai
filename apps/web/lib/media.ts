/* ========================================
   IMAGE PREPROCESSING
   ======================================== */

export async function prepareImage(
  file: File
): Promise<{
  media: string;
  preview: string;
}> {
  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
    ].includes(file.type) ||
    file.size > 8_000_000
  ) {
    throw new Error(
      "Choose a JPEG, PNG or WebP image up to 8 MB."
    );
  }

  const bitmap =
    await createImageBitmap(file);

  try {
    if (
      bitmap.width *
        bitmap.height > 25_000_000
    ) {
      throw new Error(
        "Image resolution is too large."
      );
    }

    const scale = Math.min(
      1,
      1024 / bitmap.width,
      1024 / bitmap.height
    );

    const canvas =
      document.createElement("canvas");

    canvas.width = Math.max(
      1,
      Math.round(bitmap.width * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(bitmap.height * scale)
    );

    const context =
      canvas.getContext("2d");

    if (!context) {
      throw new Error(
        "Image processing is unavailable."
      );
    }

    context.fillStyle = "#ffffff";

    context.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    context.drawImage(
      bitmap,
      0,
      0,
      canvas.width,
      canvas.height
    );

    for (
      const quality of [
        0.85,
        0.7,
        0.5,
        0.35,
      ]
    ) {
      const preview =
        canvas.toDataURL(
          "image/jpeg",
          quality
        );

      const media =
        preview.split(",")[1];

      if (
        media &&
        media.length <= 600_000
      ) {
        return {
          media,
          preview,
        };
      }
    }

    throw new Error(
      "The image could not be compressed sufficiently."
    );
  } finally {
    bitmap.close();
  }
}

/* ========================================
   AUDIO PREPROCESSING
   ======================================== */

export async function prepareAudio(
  file: File
): Promise<{
  media: string;
  duration: number;
}> {
  if (
    file.size > 5_000_000
  ) {
    throw new Error(
      "Choose an audio clip up to 5 MB."
    );
  }

  const context =
    new AudioContext();

  try {
    const decoded =
      await context.decodeAudioData(
        await file.arrayBuffer()
      );

    if (
      decoded.duration <= 0 ||
      decoded.duration > 20
    ) {
      throw new Error(
        "Choose an audio clip no longer than 20 seconds."
      );
    }

    const rate = 16000;

    const length = Math.max(
      1,
      Math.min(
        320000,

        Math.ceil(
          decoded.duration * rate
        )
      )
    );

    const offline =
      new OfflineAudioContext(
        1,
        length,
        rate
      );

    const source =
      offline.createBufferSource();

    source.buffer = decoded;

    source.connect(
      offline.destination
    );

    source.start();

    const rendered =
      await offline.startRendering();

    const samples =
      rendered.getChannelData(0);

    const buffer =
      new ArrayBuffer(
        44 + samples.length * 2
      );

    const view =
      new DataView(buffer);

    function write(
      offset: number,
      value: string
    ) {
      for (
        let i = 0;
        i < value.length;
        i++
      ) {
        view.setUint8(
          offset + i,
          value.charCodeAt(i)
        );
      }
    }

    write(0, "RIFF");

    view.setUint32(
      4,
      buffer.byteLength - 8,
      true
    );

    write(8, "WAVE");
    write(12, "fmt ");

    view.setUint32(
      16,
      16,
      true
    );

    view.setUint16(
      20,
      1,
      true
    );

    view.setUint16(
      22,
      1,
      true
    );

    view.setUint32(
      24,
      rate,
      true
    );

    view.setUint32(
      28,
      rate * 2,
      true
    );

    view.setUint16(
      32,
      2,
      true
    );

    view.setUint16(
      34,
      16,
      true
    );

    write(36, "data");

    view.setUint32(
      40,
      samples.length * 2,
      true
    );

    for (
      let i = 0;
      i < samples.length;
      i++
    ) {
      const sample =
        Math.max(
          -1,
          Math.min(
            1,
            samples[i]
          )
        );

      view.setInt16(
        44 + i * 2,

        sample < 0
          ? sample * 32768
          : sample * 32767,

        true
      );
    }

    const bytes =
      new Uint8Array(buffer);

    let binary = "";

    for (
      let i = 0;
      i < bytes.length;
      i += 8192
    ) {
      binary +=
        String.fromCharCode(
          ...bytes.subarray(
            i,
            i + 8192
          )
        );
    }

    return {
      media:
        btoa(binary),

      duration:
        rendered.duration,
    };
  } finally {
    await context
      .close()
      .catch(() => {});
  }
}

/* ========================================
   TEXT SIZE LIMIT
   ======================================== */

function trimUtf8(
  value: string,
  limit: number
): {
  text: string;
  truncated: boolean;
} {
  const encoder =
    new TextEncoder();

  const bytes =
    encoder.encode(value);

  if (
    bytes.length <= limit
  ) {
    return {
      text: value,
      truncated: false,
    };
  }

  return {
    text:
      new TextDecoder()
        .decode(
          bytes.subarray(
            0,
            limit
          )
        )
        .replace(/\uFFFD$/, ""),

    truncated: true,
  };
}

/* ========================================
   DOCUMENT EXTRACTION
   ======================================== */

export async function extractDocument(
  file: File
): Promise<{
  text: string;
  notice: string;
}> {
  if (
    file.size > 5_000_000
  ) {
    throw new Error(
      "Documents must be at most 5 MB."
    );
  }

  if (
    /\.pdf$/i.test(file.name)
  ) {
    const pdfjs =
      await import("pdfjs-dist");

    pdfjs.GlobalWorkerOptions.workerSrc =
      "/pdf.worker.min.mjs";

    const loading =
      pdfjs.getDocument({
        data:
          new Uint8Array(
            await file.arrayBuffer()
          ),
      });

    try {
      const pdf =
        await loading.promise;

      const count =
        Math.min(
          pdf.numPages,
          5
        );

      const sections: string[] = [];

      for (
        let i = 1;
        i <= count;
        i++
      ) {
        const page =
          await pdf.getPage(i);

        const content =
          await page.getTextContent();

        const pageText =
          content.items
            .map(item =>
              "str" in item
                ? item.str +
                  (
                    item.hasEOL
                      ? "\n"
                      : " "
                  )
                : ""
            )
            .join("")
            .trim();

        if (pageText) {
          sections.push(
            `[Page ${i}]\n${pageText}`
          );
        }
      }

      if (
        sections.length === 0
      ) {
        throw new Error(
          "No extractable PDF text. Use Vision OCR on an image or screenshot of a scanned page."
        );
      }

      const result =
        trimUtf8(
          sections.join("\n\n"),
          12000
        );

      return {
        text:
          result.text,

        notice:
          `Read ${count} of ${pdf.numPages} pages. ` +
          `${sections.length} pages contained extractable text.` +
          (
            result.truncated
              ? " Text was truncated to 12000 bytes."
              : ""
          ),
      };
    } finally {
      await loading.destroy();
    }
  }

  if (
    !/\.(txt|md|csv|json|log)$/i.test(
      file.name
    )
  ) {
    throw new Error(
      "Choose a PDF, TXT, MD, CSV, JSON or LOG file."
    );
  }

  const result =
    trimUtf8(
      await file.text(),
      12000
    );

  if (
    !result.text.trim()
  ) {
    throw new Error(
      "The document is empty."
    );
  }

  return {
    text:
      result.text,

    notice:
      result.truncated
        ? "Text was truncated to 12000 bytes."
        : "Document extracted successfully.",
  };
}