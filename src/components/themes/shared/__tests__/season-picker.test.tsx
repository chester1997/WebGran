import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SeasonPicker, useSeasons } from "../SeasonPicker";

function Demo({ episodes }: { episodes: Array<{ id: string; season?: number }> }) {
  const { seasons, counts, season, setSeason, visible } = useSeasons(episodes);
  return (
    <div>
      <SeasonPicker seasons={seasons} counts={counts} value={season} onChange={setSeason} />
      <ul>{visible.map((e) => <li key={e.id}>{e.id}</li>)}</ul>
    </div>
  );
}

describe("SeasonPicker (mini app)", () => {
  it("com uma temporada só não aparece o botão e a lista fica igual a antes", () => {
    const html = renderToStaticMarkup(<Demo episodes={[{ id: "a" }, { id: "b" }]} />);
    expect(html).not.toContain("Temporada");
    expect(html).toContain("<li>a</li><li>b</li>");
  });

  it("com 2 ou mais aparece “1ª Temporada” e só os episódios dela", () => {
    const html = renderToStaticMarkup(<Demo episodes={[{ id: "a", season: 1 }, { id: "b", season: 2 }, { id: "c", season: 1 }]} />);
    expect(html).toContain("1ª Temporada");
    expect(html).toContain("<li>a</li><li>c</li>");
    expect(html).not.toContain("<li>b</li>");
  });
});
